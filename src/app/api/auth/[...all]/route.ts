import { getAuthService } from "@/lib/auth/server";
import { handleAvatarAuth } from "@/lib/auth/http";

async function handler(request: Request) {
  return handleAvatarAuth(request, getAuthService);
}
export const GET = handler;
export const POST = handler;
