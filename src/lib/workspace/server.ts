import "server-only";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { WorkspaceStore } from "./store";

let store: WorkspaceStore | undefined;
export function workspaceStore() {
  if (!store) {
    const directory = join(process.cwd(), ".avatar-data");
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    store = new WorkspaceStore(join(directory, "workspace.sqlite"));
  }
  return store;
}
