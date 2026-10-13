import { requireViewer, safeError, tenantStore } from "@/lib/tenancy/server";
import { json } from "@/lib/workspace/http";
import { WorkspaceError } from "@/lib/workspace/validation";
export async function GET(request: Request) {
  try {
    const { viewer } = await requireViewer(request);
    return json({ viewer, companies: tenantStore().companies(viewer.id) });
  } catch (error) {
    if (error instanceof WorkspaceError && error.status === 401)
      return json({ viewer: null, companies: [] });
    return safeError(error);
  }
}
