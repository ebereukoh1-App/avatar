import { protectedRoute } from "@/lib/tenancy/server";
import { readJson } from "@/lib/workspace/http";
import { object, textField } from "@/lib/workspace/validation";
import { emailAddress } from "@/lib/connectors/validation";
export function GET(request: Request) {
  return protectedRoute(request, ({ registry, companyId, viewer }) =>
    registry.members(companyId, viewer.id),
  );
}
export function POST(request: Request) {
  return protectedRoute(request, async ({ registry, companyId, viewer }) => ({
    token: registry.invite(
      companyId,
      viewer.id,
      emailAddress(object(await readJson(request)).email),
    ),
  }));
}
export function DELETE(request: Request) {
  return protectedRoute(request, async ({ registry, companyId, viewer }) => {
    registry.removeMember(
      companyId,
      viewer.id,
      textField(object(await readJson(request)).userId, "Member ID", 100),
    );
    return { removed: true };
  });
}
