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
  return protectedRoute(request, async ({ registry, companyId, viewer }) => {
    const input = object(await readJson(request));
    return {
      token: registry.invite(
        companyId,
        viewer.id,
        emailAddress(input.email),
        input.role,
      ),
    };
  });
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

export function PATCH(request: Request) {
  return protectedRoute(request, async ({ registry, companyId, viewer }) => {
    const input = object(await readJson(request));
    return registry.changeMemberRole(
      companyId,
      viewer.id,
      textField(input.userId, "Member ID", 100),
      input.role,
      input.expectedRole,
    );
  });
}
