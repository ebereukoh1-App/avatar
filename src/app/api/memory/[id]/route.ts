import { localRoute, readJson } from "@/lib/workspace/http";
import { workspaceStore } from "@/lib/workspace/server";
import { parseNote } from "@/lib/workspace/validation";

type Context = { params: Promise<{ id: string }> };

export function PUT(request: Request, context: Context) {
  return localRoute(request, async () =>
    workspaceStore().saveNote(
      parseNote(await readJson(request)),
      (await context.params).id,
    ),
  );
}

export function DELETE(request: Request, context: Context) {
  return localRoute(request, async () => {
    workspaceStore().deleteNote((await context.params).id);
    return { deleted: true };
  });
}
