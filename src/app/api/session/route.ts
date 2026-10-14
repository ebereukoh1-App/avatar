import { requireViewer, safeError, tenantStore } from "@/lib/tenancy/server";
import { json } from "@/lib/workspace/http";
import { WorkspaceError } from "@/lib/workspace/validation";
import { getAuthService } from "@/lib/auth/server";
export async function GET(request: Request) {
  try {
    const { viewer, emailVerificationRequired } = await requireViewer(
      request,
      false,
      true,
    );
    return json({
      viewer,
      emailVerificationRequired,
      companies:
        emailVerificationRequired && !viewer.emailVerified
          ? []
          : tenantStore().companies(viewer.id),
    });
  } catch (error) {
    if (error instanceof WorkspaceError && error.status === 401)
      return json({
        viewer: null,
        companies: [],
        emailVerificationRequired: (await getAuthService())
          .emailVerificationRequired,
      });
    return safeError(error);
  }
}
