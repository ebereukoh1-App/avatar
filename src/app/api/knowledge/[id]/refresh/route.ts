import { protectedRoute } from "@/lib/tenancy/server";
import { refreshWebsite } from "@/lib/knowledge/imports";
export function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return protectedRoute(request, async ({ store }) =>
    refreshWebsite(store, (await context.params).id, request.signal),
  );
}
