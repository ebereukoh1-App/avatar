import { requireViewer, safeError, tenantStore } from "@/lib/tenancy/server";
import { json, readJson } from "@/lib/workspace/http";
import { parseProfile } from "@/lib/workspace/validation";
export async function POST(request: Request) {
  try {
    const { viewer } = await requireViewer(request);
    const companyId = tenantStore().createCompany(
      viewer,
      parseProfile(await readJson(request)),
    );
    return json({ companyId }, 201);
  } catch (error) {
    return safeError(error);
  }
}
