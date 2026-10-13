import { protectedRoute } from "@/lib/tenancy/server";
import { uploadSource } from "@/lib/knowledge/imports";
export function POST(request: Request) {
  return protectedRoute(request, ({ store }) => uploadSource(store, request));
}
