import { gmailClient } from "@/lib/connectors/server";
import { protectedRoute } from "@/lib/tenancy/server";
import { textField } from "@/lib/workspace/validation";
export function GET(request: Request) {
  return protectedRoute(request, ({ companyId, viewer }) => {
    const query = new URL(request.url).searchParams.get("q") ?? "in:inbox";
    return gmailClient(companyId, viewer.id).search(
      textField(query, "Gmail search", 300),
    );
  });
}
