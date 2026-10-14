import { getAuthService } from "@/lib/auth/server";
import { verifyAccount } from "@/lib/auth/http";

export function POST(request: Request) {
  return verifyAccount(request, getAuthService);
}
