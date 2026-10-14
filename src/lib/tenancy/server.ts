import "server-only";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { getAuthService, dataDirectory, localSecrets } from "../auth/server";
import { requireVerifiedAccount } from "../auth/http";
import { hash } from "../connectors/secrets";
import { json, requireLocalWorkspace } from "../workspace/http";
import { WorkspaceStore } from "../workspace/store";
import { WorkspaceError } from "../workspace/validation";
import { TenantStore } from "./store";
import { CompanyAccess } from "./workspace";
import { KnowledgeStore } from "../knowledge/store";

const runtime = globalThis as typeof globalThis & {
  avatarTenants?: TenantStore;
  avatarWorkspaces?: Map<string, WorkspaceStore>;
  avatarKnowledge?: Map<string, KnowledgeStore>;
};
export function tenantStore() {
  runtime.avatarTenants ??= new TenantStore(
    join(dataDirectory(), "tenants.sqlite"),
    localSecrets().connectors,
  );
  return runtime.avatarTenants;
}
export async function requireViewer(
  request: Request,
  oauthReturn = false,
  allowUnverified = false,
) {
  requireLocalWorkspace(request, process.env.NODE_ENV, oauthReturn);
  const service = await getAuthService();
  const session = await service.auth.api.getSession({
    headers: request.headers,
  });
  if (!session) throw new WorkspaceError("Sign in to Avatar to continue.", 401);
  if (!allowUnverified)
    requireVerifiedAccount(
      service.emailVerificationRequired,
      session.user.emailVerified,
    );
  const viewer = {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    emailVerified: session.user.emailVerified,
  };
  tenantStore().registerViewer(viewer);
  return {
    viewer,
    sessionId: session.session.id,
    emailVerificationRequired: service.emailVerificationRequired,
  };
}
export function accessCompany(companyId: string, userId: string) {
  tenantStore().member(companyId, userId);
  const directory = join(dataDirectory(), "companies", companyId);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  runtime.avatarWorkspaces ??= new Map();
  runtime.avatarKnowledge ??= new Map();
  const knowledgePath = join(directory, "knowledge.sqlite");
  let knowledge = runtime.avatarKnowledge.get(knowledgePath);
  if (!knowledge) {
    knowledge = new KnowledgeStore(knowledgePath);
    runtime.avatarKnowledge.set(knowledgePath, knowledge);
  }
  function db(name: string) {
    const path = join(directory, name);
    let db = runtime.avatarWorkspaces!.get(path);
    if (!db) {
      db = new WorkspaceStore(path);
      runtime.avatarWorkspaces!.set(path, db);
    }
    return db;
  }
  return new CompanyAccess(
    tenantStore(),
    companyId,
    userId,
    db("memory.sqlite"),
    db(`chat-${hash(userId)}.sqlite`),
    knowledge,
  );
}
export async function requireCompany(request: Request) {
  const { viewer, sessionId } = await requireViewer(request);
  const companyId = request.headers.get("x-avatar-company");
  if (!companyId || !/^[a-f0-9-]{36}$/.test(companyId))
    throw new WorkspaceError("Select a company workspace.", 400);
  return {
    viewer,
    sessionId,
    companyId,
    store: accessCompany(companyId, viewer.id),
    registry: tenantStore(),
  };
}
export async function protectedRoute(
  request: Request,
  action: (
    context: Awaited<ReturnType<typeof requireCompany>>,
  ) => unknown | Promise<unknown>,
) {
  try {
    const context = await requireCompany(request);
    const result = await action(context);
    // Async connector work can outlive a membership. Do not return private data
    // after a concurrent removal (already-started external sends cannot be recalled).
    context.registry.member(context.companyId, context.viewer.id);
    return json(result);
  } catch (error) {
    return safeError(error);
  }
}
export function safeError(error: unknown) {
  return json(
    {
      error:
        error instanceof WorkspaceError
          ? error.message
          : "Avatar could not complete the request. Please try again.",
    },
    error instanceof WorkspaceError ? error.status : 500,
  );
}
