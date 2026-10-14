import { getAuthService } from "@/lib/auth/server";
import { accountEmailStatus } from "@/lib/auth/http";
import { localRoute } from "@/lib/workspace/http";

export function GET(request: Request) {
  return localRoute(request, async () =>
    accountEmailStatus((await getAuthService()).emailVerificationRequired),
  );
}
