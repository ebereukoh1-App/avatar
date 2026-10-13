import { protectedRoute } from "@/lib/tenancy/server";
import { readJson } from "@/lib/workspace/http";
import { object, WorkspaceError } from "@/lib/workspace/validation";
type Context = { params: Promise<{ id: string }> };
export function GET(request: Request, context: Context) {
  return protectedRoute(request, async ({ store }) =>
    store.sourceDetail((await context.params).id),
  );
}
export function PATCH(request: Request, context: Context) {
  return protectedRoute(request, async ({ store }) => {
    const data = object(await readJson(request));
    if (typeof data.enabled !== "boolean")
      throw new WorkspaceError("Choose whether to use this source.");
    return store.enableSource((await context.params).id, data.enabled);
  });
}
export function DELETE(request: Request, context: Context) {
  return protectedRoute(request, async ({ store }) => {
    store.deleteSource((await context.params).id);
    return { removed: true };
  });
}
