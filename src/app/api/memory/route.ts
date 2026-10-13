import { readJson } from "@/lib/workspace/http";
import { protectedRoute } from "@/lib/tenancy/server";
import { parseNote } from "@/lib/workspace/validation";

export function POST(request: Request) {
  return protectedRoute(request, async ({ store }) =>
    store.saveNote(parseNote(await readJson(request))),
  );
}
