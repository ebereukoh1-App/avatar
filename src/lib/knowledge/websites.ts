import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { Parser } from "htmlparser2";
import robotsParser from "robots-parser";
import { WorkspaceError } from "../workspace/validation.ts";
import type { ExtractedSource } from "./types.ts";
import { MAX_SOURCE_CHARACTERS } from "./types.ts";

const USER_AGENT = "AvatarMemory/0.1";
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
export type WebResponse = {
  status: number;
  url: string;
  headers: Record<string, string>;
  text: string;
};
export type PageLoader = (
  url: URL,
  signal: AbortSignal,
) => Promise<WebResponse>;

export function publicUrl(input: string): URL {
  if (input.length > 2000) throw new WorkspaceError("Website URL is too long.");
  const value = input.trim();
  if (!value || /[\p{Cc}\\]/u.test(value))
    throw new WorkspaceError("Enter a valid public website URL.");
  let url: URL;
  try {
    url = new URL(
      value.startsWith("//")
        ? `https:${value}`
        : /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
          ? value
          : `https://${value}`,
    );
  } catch {
    throw new WorkspaceError("Enter a valid public website URL.");
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    url.search
  )
    throw new WorkspaceError(
      "Use a public HTTP/HTTPS page without credentials, custom ports, or query strings.",
    );
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    !host.includes(".") ||
    isIP(host) ||
    /\.(localhost|local|internal|test|invalid|example|onion)$/.test(host) ||
    host.endsWith(".")
  )
    throw new WorkspaceError(
      "Only public website domain names can be imported.",
    );
  url.hash = "";
  return url;
}

export function publicAddress(address: string) {
  try {
    const parsed = ipaddr.parse(address);
    return (
      parsed.range() === "unicast" &&
      (parsed.kind() !== "ipv6" ||
        (parsed as ipaddr.IPv6).match(ipaddr.parseCIDR("2000::/3")))
    );
  } catch {
    return false;
  }
}

export async function resolvePublic(
  host: string,
  signal: AbortSignal,
  resolver = lookup,
) {
  signal.throwIfAborted();
  let abort: () => void = () => {};
  try {
    const entries = await Promise.race([
      resolver(host, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        abort = () =>
          reject(new WorkspaceError("Website request timed out.", 504));
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
      }),
    ]);
    if (
      !entries.length ||
      entries.some((entry) => !publicAddress(entry.address))
    )
      throw new WorkspaceError(
        "This website resolves to a private or reserved network address. Import blocked.",
        403,
      );
    return entries.find((entry) => entry.family === 4) ?? entries[0];
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

// No browser session/cookies, environment proxy, or automatic redirect following.
// DNS is validated and the selected public address is pinned for this connection.
export const loadPublicPage: PageLoader = async (input, signal) => {
  const url = publicUrl(input.toString());
  const address = await resolvePublic(url.hostname, signal);
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? httpsRequest : httpRequest;
    const request = transport(
      url,
      {
        agent: false,
        family: address.family,
        lookup: (_host, _options, callback) =>
          callback(null, address.address, address.family),
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,text/plain;q=0.9",
          "Accept-Encoding": "identity",
        },
        signal,
      },
      (response) => {
        const status = response.statusCode ?? 502;
        const headers: Record<string, string> = {};
        for (const [key, value] of Object.entries(response.headers))
          if (typeof value === "string") headers[key] = value;
        if (status >= 300 && status < 400) {
          response.destroy();
          resolve({ status, url: url.toString(), headers, text: "" });
          return;
        }
        if (
          headers["content-encoding"] &&
          headers["content-encoding"] !== "identity"
        ) {
          response.destroy();
          reject(
            new WorkspaceError(
              "This website requires an unsupported compressed response. Try a text export.",
              422,
            ),
          );
          return;
        }
        if (Number(headers["content-length"]) > MAX_PAGE_BYTES) {
          response.destroy();
          reject(
            new WorkspaceError("Website page exceeds the 2 MB limit.", 413),
          );
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_PAGE_BYTES)
            response.destroy(
              new WorkspaceError("Website page exceeds the 2 MB limit.", 413),
            );
          else chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () =>
          resolve({
            status,
            url: url.toString(),
            headers,
            text: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    request.setTimeout(8000, () =>
      request.destroy(
        new WorkspaceError("Website did not respond in time.", 504),
      ),
    );
    request.on("error", reject);
    request.end();
  });
};

export function extractHtml(html: string, url: string) {
  let text = "",
    main = "",
    title = "",
    inTitle = false,
    mainDepth = 0,
    noIndex = false,
    noFollow = false;
  const blocked: string[] = [],
    links: string[] = [];
  const ignore = new Set([
    "script",
    "style",
    "noscript",
    "template",
    "svg",
    "canvas",
    "nav",
    "header",
    "footer",
    "aside",
    "form",
    "button",
  ]);
  const blocks = new Set([
    "p",
    "div",
    "br",
    "li",
    "h1",
    "h2",
    "h3",
    "h4",
    "section",
    "tr",
    "td",
    "article",
    "main",
  ]);
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (
          name === "meta" &&
          /^(robots|avatarmemory)$/i.test(attrs.name ?? "")
        ) {
          noIndex ||= /\b(noindex|noai|noarchive|none)\b/i.test(
            attrs.content ?? "",
          );
          noFollow ||= /\b(nofollow|none)\b/i.test(attrs.content ?? "");
        }
        const hidden =
          ignore.has(name) ||
          "hidden" in attrs ||
          attrs["aria-hidden"] === "true" ||
          /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attrs.style ?? "");
        blocked.push(blocked.at(-1) === "1" || hidden ? "1" : "0");
        if (name === "title") inTitle = true;
        if (name === "main" || name === "article") mainDepth++;
        if (blocked.at(-1) === "1") return;
        if (blocks.has(name)) {
          text += "\n";
          if (mainDepth) main += "\n";
        }
        if (
          name === "a" &&
          attrs.href &&
          !/nofollow/i.test(attrs.rel ?? "") &&
          links.length < 100
        ) {
          try {
            const link = publicUrl(new URL(attrs.href, url).toString());
            if (link.origin === new URL(url).origin)
              links.push(link.toString());
          } catch {
            /* Non-public/query/action URLs are not crawl targets. */
          }
        }
      },
      ontext(value) {
        if (inTitle) title += value;
        if (blocked.at(-1) !== "1") {
          text += value;
          if (mainDepth) main += value;
        }
        if (text.length > MAX_SOURCE_CHARACTERS * 2)
          throw new WorkspaceError(
            "Website text is too large. Import a smaller page.",
            413,
          );
      },
      onclosetag(name) {
        if (name === "title") inTitle = false;
        if (blocks.has(name) && blocked.at(-1) !== "1") {
          text += "\n";
          if (mainDepth) main += "\n";
        }
        if (name === "main" || name === "article")
          mainDepth = Math.max(0, mainDepth - 1);
        blocked.pop();
      },
    },
    { decodeEntities: true },
  );
  parser.end(html);
  const cleaned = (main.trim().length >= 80 ? main : text)
    .replace(/[\t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return {
    text: cleaned,
    title: title.trim().slice(0, 180),
    links: [...new Set(links)],
    noIndex,
    noFollow,
  };
}

export async function importWebsite(
  input: string,
  crawl: boolean,
  outerSignal?: AbortSignal,
  loader: PageLoader = loadPublicPage,
): Promise<ExtractedSource> {
  const signal = AbortSignal.any([
    AbortSignal.timeout(35_000),
    ...(outerSignal ? [outerSignal] : []),
  ]);
  const robots = new Map<string, ReturnType<typeof robotsParser>>();
  async function permitted(url: URL) {
    if (!robots.has(url.origin)) {
      let robotsUrl = new URL("/robots.txt", url),
        response: WebResponse | undefined;
      for (let hop = 0; hop <= 5; hop++) {
        response = await loader(robotsUrl, signal);
        if (
          response.status >= 300 &&
          response.status < 400 &&
          response.headers.location
        ) {
          const next = publicUrl(
            new URL(response.headers.location, robotsUrl).toString(),
          );
          // Canonical www/apex redirects and HTTP -> HTTPS are common. Keep
          // rules scoped to the ORIGINAL origin (RFC 9309 section 2.3.1.2).
          // Deliberately reject unrelated hosts and HTTPS downgrades; the
          // loader revalidates/pins public DNS for every permitted hop.
          if (
            next.hostname.replace(/^www\./, "") !==
              url.hostname.replace(/^www\./, "") ||
            (robotsUrl.protocol === "https:" && next.protocol !== "https:")
          )
            throw new WorkspaceError(
              "robots.txt redirects to an unrelated site or insecure connection. Import blocked for review.",
              403,
            );
          if (hop === 5)
            throw new WorkspaceError(
              "robots.txt redirected too many times. Import blocked for review.",
              403,
            );
          robotsUrl = next;
          continue;
        }
        break;
      }
      if (!response || ![200, 404, 410].includes(response.status))
        throw new WorkspaceError(
          "Could not verify this website's robots.txt permissions. Try again later.",
          403,
        );
      if (response.text.length > 100_000)
        throw new WorkspaceError(
          "robots.txt exceeds the import safety limit.",
          413,
        );
      robots.set(
        url.origin,
        robotsParser(
          new URL("/robots.txt", url).toString(),
          response.status === 200 ? response.text : "",
        ),
      );
    }
    const rules = robots.get(url.origin)!;
    if (rules.isAllowed(url.toString(), USER_AGENT) === false)
      throw new WorkspaceError(
        "This page disallows crawling in robots.txt.",
        403,
      );
    const delay = rules.getCrawlDelay(USER_AGENT) ?? 0;
    if (delay > 5)
      throw new WorkspaceError(
        "This site's crawl delay exceeds this prototype's request window. Upload an authorized document export instead.",
        403,
      );
    if (delay > 0)
      await new Promise<void>((resolve, reject) => {
        const abort = () => {
          clearTimeout(timer);
          reject(new WorkspaceError("Website import timed out.", 504));
        };
        const timer = setTimeout(() => {
          signal.removeEventListener("abort", abort);
          resolve();
        }, delay * 1000);
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
      });
  }
  async function page(url: URL, allowedOrigin?: string) {
    for (let hop = 0; hop < 4; hop++) {
      signal.throwIfAborted();
      await permitted(url);
      const response = await loader(url, signal);
      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.location
      ) {
        const next = publicUrl(
          new URL(response.headers.location, url).toString(),
        );
        if (allowedOrigin && next.origin !== allowedOrigin)
          throw new WorkspaceError(
            "Linked page redirects outside this website.",
            403,
          );
        if (url.protocol === "https:" && next.protocol !== "https:")
          throw new WorkspaceError(
            "Website redirects to an insecure connection.",
            403,
          );
        url = next;
        continue;
      }
      if (response.status !== 200)
        throw new WorkspaceError(
          `Website returned HTTP ${response.status}. Use a publicly accessible page.`,
          422,
        );
      if (
        /noindex|noai|noarchive|\bnone\b/i.test(
          response.headers["x-robots-tag"] ?? "",
        )
      )
        throw new WorkspaceError(
          "This page requests that its content not be indexed or reused.",
          403,
        );
      const contentType = response.headers["content-type"] ?? "";
      if (
        !/^(text\/html|text\/plain|application\/xhtml\+xml)\b/i.test(
          contentType,
        )
      )
        throw new WorkspaceError(
          "Import an HTML or plain-text webpage. Download documents and use Upload document instead.",
          415,
        );
      const extracted = /text\/plain/i.test(contentType)
        ? {
            text: response.text,
            title: url.hostname,
            links: [] as string[],
            noIndex: false,
            noFollow: false,
          }
        : extractHtml(response.text, url.toString());
      if (extracted.noIndex)
        throw new WorkspaceError(
          "This page requests that its content not be indexed or reused.",
          403,
        );
      if (!extracted.text.trim())
        throw new WorkspaceError(
          "No readable page text found. JavaScript-only pages need a document export.",
          422,
        );
      return {
        ...extracted,
        url: url.toString(),
        follow:
          !extracted.noFollow &&
          !/nofollow|\bnone\b/i.test(response.headers["x-robots-tag"] ?? ""),
      };
    }
    throw new WorkspaceError("Website redirected too many times.", 422);
  }
  const first = await page(publicUrl(input));
  const pages: ExtractedSource["pages"] = [
    {
      text: first.text,
      label: first.title || new URL(first.url).pathname,
      locator: first.url,
    },
  ];
  let total = first.text.length,
    skipped = 0;
  if (total > MAX_SOURCE_CHARACTERS)
    throw new WorkspaceError(
      "Website exceeds 200,000 characters. Import a smaller page.",
      413,
    );
  if (crawl && first.follow) {
    const links = first.links
      .filter(
        (link) =>
          link !== first.url &&
          !/\/(logout|signout|login|signin|cart|checkout)(\/|$)/i.test(
            new URL(link).pathname,
          ),
      )
      .slice(0, 4);
    for (const link of links) {
      try {
        const next = await page(publicUrl(link), new URL(first.url).origin);
        if (
          new URL(next.url).origin !== new URL(first.url).origin ||
          pages.some((p) => p.locator === next.url)
        ) {
          skipped++;
          continue;
        }
        if (total + next.text.length > MAX_SOURCE_CHARACTERS) {
          skipped++;
          continue;
        }
        total += next.text.length;
        pages.push({
          text: next.text,
          label: next.title || new URL(next.url).pathname,
          locator: next.url,
        });
      } catch {
        skipped++;
      }
    }
  }
  return {
    pages,
    warning: `Imported ${pages.length} page(s)${skipped ? `; ${skipped} linked page(s) were skipped due to permissions, errors, duplicates, or limits` : ""}. Static text only; no login, cookies, scripts, files, or images. ${crawl ? "Crawl is limited to the first four eligible links on the starting page, not the entire website." : "Only the entered page was imported."}`,
  };
}
