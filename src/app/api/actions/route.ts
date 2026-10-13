import { protectedRoute } from "@/lib/tenancy/server";
import { readJson } from "@/lib/workspace/http";
import { parseEmail } from "@/lib/connectors/validation";
export function GET(request: Request) {
  return protectedRoute(request, ({ registry, companyId, viewer }) =>
    registry.actions(companyId, viewer.id),
  );
}
export function POST(request: Request) {
  return protectedRoute(request, async ({ registry, companyId, viewer }) =>
    registry.propose(companyId, viewer.id, parseEmail(await readJson(request))),
  );
}
