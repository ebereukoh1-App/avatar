import { spawn } from "node:child_process";
import { join } from "node:path";
import { WorkspaceError } from "../workspace/validation.ts";
import { MAX_FILE_BYTES } from "./types.ts";
import type { ExtractedSource } from "./types.ts";

export function documentKind(filename: string) {
  const kind = filename.split(".").at(-1)?.toLowerCase();
  if (!kind || !["pdf", "docx", "txt", "md"].includes(kind))
    throw new WorkspaceError("Upload a PDF, DOCX, TXT, or Markdown file.", 415);
  return kind;
}
export async function extractDocument(
  bytes: Uint8Array,
  filename: string,
  signal?: AbortSignal,
): Promise<ExtractedSource> {
  const kind = documentKind(filename);
  if (!bytes.length || bytes.length > MAX_FILE_BYTES)
    throw new WorkspaceError("Upload a document between 1 byte and 5 MB.", 413);
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        "--max-old-space-size=192",
        join(process.cwd(), "scripts/extract-document.mjs"),
        kind,
      ],
      {
        env: { LANG: "en_US.UTF-8", TZ: "UTC", NODE_ENV: "production" },
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    const chunks: Buffer[] = [];
    let size = 0,
      settled = false;
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      reject(new WorkspaceError(message, 422));
    };
    const timer = setTimeout(
      () =>
        fail(
          "Document parsing exceeded 20 seconds. Split the document into smaller files.",
        ),
      20_000,
    );
    const abort = () =>
      fail("Import cancelled. Upload the document again when ready.");
    signal?.addEventListener("abort", abort, { once: true });
    child.on("error", () =>
      fail("Document parser could not start. Restart Avatar and try again."),
    );
    child.stdin.on("error", () => {
      /* Child exit is handled below. */
    });
    child.stderr.resume(); // Never log document bytes or parser diagnostics.
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_500_000) fail("Extracted document is too large.");
      else chunks.push(chunk);
    });
    child.on("close", () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (settled) return;
      settled = true;
      try {
        const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (result.error) reject(new WorkspaceError(String(result.error), 422));
        else if (!Array.isArray(result.pages)) throw new Error();
        else resolve(result as ExtractedSource);
      } catch {
        reject(
          new WorkspaceError(
            "Document parser stopped safely. Try a smaller text-based file.",
            422,
          ),
        );
      }
    });
    child.stdin.end(bytes);
  });
}

export async function readUpload(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data;"))
    throw new WorkspaceError("Upload the document using the file picker.", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new WorkspaceError("Choose a document to upload.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > MAX_FILE_BYTES + 65_536) {
        await reader.cancel();
        throw new WorkspaceError(
          "Document exceeds the 5 MB upload limit.",
          413,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  let data: FormData;
  try {
    data = await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": contentType },
    }).formData();
  } catch {
    throw new WorkspaceError("The document upload is malformed.");
  }
  const files = data.getAll("file");
  if (files.length !== 1 || typeof files[0] === "string")
    throw new WorkspaceError("Upload one document at a time.");
  const file = files[0];
  documentKind(file.name);
  if (file.size === 0 || file.size > MAX_FILE_BYTES)
    throw new WorkspaceError("Upload a document between 1 byte and 5 MB.", 413);
  const name = file.name
    .replace(/\\/g, "/")
    .split("/")
    .at(-1)!
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim()
    .slice(0, 180);
  if (!name) throw new WorkspaceError("The document needs a filename.");
  return { name, bytes: new Uint8Array(await file.arrayBuffer()) };
}
