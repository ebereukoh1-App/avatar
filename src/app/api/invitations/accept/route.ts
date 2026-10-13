import { requireViewer, safeError, tenantStore } from "@/lib/tenancy/server";
import { json, readJson } from "@/lib/workspace/http";
import { object, textField } from "@/lib/workspace/validation";
export async function POST(request: Request) {
  try {
    const { viewer } = await requireViewer(request);
    return json({
      companyId: tenantStore().acceptInvite(
        viewer,
        textField(
          object(await readJson(request)).token,
          "Invitation code",
          100,
        ),
      ),
    });
  } catch (error) {
    return safeError(error);
  }
}
