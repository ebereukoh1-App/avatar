import { protectedRoute } from "@/lib/tenancy/server";

export function GET(request: Request) {
  return protectedRoute(request, ({ registry, companyId, viewer }) =>
    registry.auditHistory(
      companyId,
      viewer.id,
      new URL(request.url).searchParams,
    ),
  );
}
