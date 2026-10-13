import { protectedRoute } from "@/lib/tenancy/server";
import { readJson } from "@/lib/workspace/http";
import { object, textField, WorkspaceError } from "@/lib/workspace/validation";
import { websiteSource } from "@/lib/knowledge/imports";
export function POST(request: Request) {
  return protectedRoute(request, async ({ store }) => {
    const data = object(await readJson(request));
    if (typeof data.crawl !== "boolean")
      throw new WorkspaceError("Choose a single page or a small crawl.");
    return websiteSource(
      store,
      textField(data.url, "Website URL", 2000),
      data.crawl,
      request.signal,
    );
  });
}
