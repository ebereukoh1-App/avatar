import { protectedRoute } from "@/lib/tenancy/server";

export function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return protectedRoute(request, async ({ store }) =>
    store.conversation((await context.params).id),
  );
}
