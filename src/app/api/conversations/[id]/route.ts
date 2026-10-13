import { localRoute } from "@/lib/workspace/http";
import { workspaceStore } from "@/lib/workspace/server";

export function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return localRoute(request, async () =>
    workspaceStore().conversation((await context.params).id),
  );
}
