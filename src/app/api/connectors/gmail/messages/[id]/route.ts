import { gmailClient } from "@/lib/connectors/server";
import { protectedRoute } from "@/lib/tenancy/server";
export function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return protectedRoute(request, async ({ companyId, viewer }) =>
    gmailClient(companyId, viewer.id).read((await context.params).id),
  );
}
