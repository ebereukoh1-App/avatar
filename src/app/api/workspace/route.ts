import { localRoute, readJson } from "@/lib/workspace/http";
import { workspaceStore } from "@/lib/workspace/server";
import { parseProfile } from "@/lib/workspace/validation";

export function GET(request: Request) {
  return localRoute(request, () => workspaceStore().snapshot());
}

export function PUT(request: Request) {
  return localRoute(request, async () => {
    workspaceStore().saveProfile(parseProfile(await readJson(request)));
    return workspaceStore().snapshot();
  });
}
