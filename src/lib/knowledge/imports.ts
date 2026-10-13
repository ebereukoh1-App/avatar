import { createHash } from "node:crypto";
import type { CompanyAccess } from "../tenancy/workspace.ts";
import type { ExtractedSource } from "./types.ts";
import { extractDocument, readUpload } from "./documents.ts";
import { importWebsite, publicUrl } from "./websites.ts";
import { WorkspaceError } from "../workspace/validation.ts";

async function complete(
  store: CompanyAccess,
  job: { id: string; lease: string },
  extract: () => Promise<ExtractedSource>,
) {
  try {
    return store.completeSource(job.id, job.lease, await extract());
  } catch (e) {
    const message =
      e instanceof WorkspaceError
        ? e.message
        : "Import could not finish. Check the source and try again.";
    store.failSource(job.id, job.lease, message);
    throw new WorkspaceError(
      message,
      e instanceof WorkspaceError ? e.status : 422,
    );
  }
}
export async function uploadSource(store: CompanyAccess, request: Request) {
  store.requireWrite();
  const { name, bytes } = await readUpload(request);
  const key = createHash("sha256").update(bytes).digest("hex");
  const job = store.startSource({
    kind: "file",
    title: name,
    locator: name,
    sourceKey: `file:${key}`,
    crawl: false,
  });
  return complete(store, job, () =>
    extractDocument(bytes, name, request.signal),
  );
}
export async function websiteSource(
  store: CompanyAccess,
  urlInput: string,
  crawl: boolean,
  signal?: AbortSignal,
) {
  store.requireWrite();
  const url = publicUrl(urlInput).toString();
  const job = store.startSource({
    kind: "website",
    title: new URL(url).hostname + new URL(url).pathname,
    locator: url,
    sourceKey: `website:${url}`,
    crawl,
  });
  return complete(store, job, () => importWebsite(url, crawl, signal));
}
export async function refreshWebsite(
  store: CompanyAccess,
  id: string,
  signal?: AbortSignal,
) {
  store.requireWrite();
  const source = store.source(id);
  if (source.kind !== "website")
    throw new WorkspaceError(
      "Re-upload the document to replace its extracted text.",
    );
  const job = store.startSource(
    {
      kind: "website",
      title: source.title,
      locator: source.locator,
      sourceKey: `website:${source.locator}`,
      crawl: source.crawl,
    },
    id,
  );
  return complete(store, job, () =>
    importWebsite(source.locator, source.crawl, signal),
  );
}
