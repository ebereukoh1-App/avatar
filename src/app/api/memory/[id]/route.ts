import { readJson } from "@/lib/workspace/http";
import { protectedRoute } from "@/lib/tenancy/server";
import { parseNote } from "@/lib/workspace/validation";

type Context = { params: Promise<{ id: string }> };

export function PUT(request: Request, context: Context) {
  return protectedRoute(request, async ({ store }) =>
    store.saveNote(
      parseNote(await readJson(request)),
      (await context.params).id,
    ),
  );
}

export function DELETE(request: Request, context: Context) {
  return protectedRoute(request, async ({ store }) => {
    store.deleteNote((await context.params).id);
    return { deleted: true };
  });
}
