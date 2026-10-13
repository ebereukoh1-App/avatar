import { protectedRoute } from "@/lib/tenancy/server";
import { googleConfigured } from "@/lib/connectors/server";
export function GET(request: Request) {
  return protectedRoute(request, ({ registry, companyId, viewer }) => ({
    configured: googleConfigured(),
    connection: registry.connection(companyId, viewer.id),
  }));
}
export function DELETE(request: Request) {
  return protectedRoute(request, ({ registry, companyId, viewer }) => {
    registry.disconnect(companyId, viewer.id);
    return { disconnected: true };
  });
}
