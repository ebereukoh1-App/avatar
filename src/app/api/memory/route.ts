import { localRoute, readJson } from "@/lib/workspace/http";
import { workspaceStore } from "@/lib/workspace/server";
import { parseNote } from "@/lib/workspace/validation";

export function POST(request: Request) {
  return localRoute(request, async () =>
    workspaceStore().saveNote(parseNote(await readJson(request))),
  );
}
