import { readJson } from "@/lib/workspace/http";
import { protectedRoute } from "@/lib/tenancy/server";
import { parseProfile } from "@/lib/workspace/validation";

export function GET(request: Request) {
  return protectedRoute(request, ({ store }) => store.snapshot());
}

export function PUT(request: Request) {
  return protectedRoute(request, async ({ store }) => {
    store.saveProfile(parseProfile(await readJson(request)));
    return store.snapshot();
  });
}
