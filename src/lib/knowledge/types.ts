export type SourceKind = "file" | "website";
export type SourceStatus = "processing" | "review" | "ready" | "failed";
export type KnowledgeSource = {
  id: string;
  kind: SourceKind;
  title: string;
  locator: string;
  status: SourceStatus;
  enabled: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  characters: number;
  chunks: number;
  pages: number;
  crawl: boolean;
  warning: string | null;
  error: string | null;
};
export type ExtractedPage = {
  text: string;
  label: string;
  locator?: string;
  page?: number;
};
export type ExtractedSource = { pages: ExtractedPage[]; warning?: string };
export type KnowledgeChunk = {
  id: string;
  sourceId: string;
  title: string;
  content: string;
  locator: string;
  page?: number;
  updatedAt: string;
};
export type SourceDetail = KnowledgeSource & { excerpts: KnowledgeChunk[] };
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_SOURCE_CHARACTERS = 200_000;
export const MAX_SOURCES = 25;

export function chunkPages(pages: ExtractedPage[]) {
  const result: {
    content: string;
    label: string;
    locator: string;
    page?: number;
  }[] = [];
  for (const page of pages) {
    const text = page.text
      .replace(/\u0000/g, "")
      .replace(/\r\n?/g, "\n")
      .trim();
    for (let start = 0; start < text.length;) {
      let end = Math.min(start + 2000, text.length);
      if (end < text.length) {
        const space = text.lastIndexOf(" ", end);
        if (space > start + 1200) end = space;
      }
      result.push({
        content: text.slice(start, end).trim(),
        label: page.label,
        locator: page.locator ?? "",
        page: page.page,
      });
      if (end === text.length) break;
      start = end - 160;
    }
  }
  return result;
}
