import { WorkspaceError } from "../workspace/validation.ts";

// Native pickers can identify Markdown by extension or MIME type. Keep the
// browser hint and the server's extension allowlist in the same small module.
export const DOCUMENT_ACCEPT = [
  ".pdf",
  ".docx",
  ".txt",
  ".md",
  ".markdown",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/x-markdown",
].join(",");

export function documentKind(filename: string) {
  const extension = filename.split(".").at(-1)?.toLowerCase();
  const kind = extension === "markdown" ? "md" : extension;
  if (
    !filename.includes(".") ||
    !kind ||
    !["pdf", "docx", "txt", "md"].includes(kind)
  )
    throw new WorkspaceError(
      "Upload a PDF, DOCX, TXT, or Markdown (.md / .markdown) file.",
      415,
    );
  return kind;
}
