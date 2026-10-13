import { protectedRoute } from "@/lib/tenancy/server";
import { readJson } from "@/lib/workspace/http";
import { object, textField, WorkspaceError } from "@/lib/workspace/validation";
import { gmailClient } from "@/lib/connectors/server";
export function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return protectedRoute(request, async ({ registry, companyId, viewer }) => {
    const { id } = await context.params;
    const body = object(await readJson(request));
    if (body.decision === "reject") {
      registry.reject(companyId, viewer.id, id);
      return registry.action(companyId, viewer.id, id);
    }
    if (body.decision !== "approve")
      throw new WorkspaceError("Choose approve or reject.");
    return gmailClient(companyId, viewer.id).sendApproved(
      id,
      textField(body.digest, "Approval digest", 64),
    );
  });
}
