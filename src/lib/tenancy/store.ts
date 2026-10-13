import { randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { hash, seal, unseal } from "../connectors/secrets.ts";
import { WorkspaceError } from "../workspace/validation.ts";
import { parseEmail } from "../connectors/validation.ts";
import {
  canAssignRole,
  canManageMember,
  canManageTeam,
  parseAssignableRole,
  parseInviteRole,
} from "./roles.ts";
import { migrateRoles } from "./migrations.ts";
import {
  AUDIT_EVENTS,
  AUDIT_PAGE_SIZE,
  parseAuditQuery,
  safeAuditDetails,
  type AuditEvent,
  type AuditOperationEvent,
  type MemoryAuditEvent,
  type AuditPage,
} from "./audit.ts";
import type { CompanyProfile } from "../workspace/types.ts";
import type {
  EmailAction,
  EmailDraft,
  GmailConnection,
  GmailTokens,
  MemberInfo,
  Membership,
  Viewer,
} from "./types.ts";

export class TenantStore {
  private db: DatabaseSync;
  private key: string;
  constructor(path: string, encryptionKey: string) {
    this.key = encryptionKey;
    this.db = new DatabaseSync(path, { timeout: 5000 });
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS companies(id TEXT PRIMARY KEY, profile TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS members(companyId TEXT REFERENCES companies(id), userId TEXT REFERENCES people(id), role TEXT CHECK(role IN ('owner','employee')), PRIMARY KEY(companyId,userId));
      CREATE TABLE IF NOT EXISTS invitations(id TEXT PRIMARY KEY, companyId TEXT REFERENCES companies(id), email TEXT NOT NULL, tokenHash TEXT UNIQUE NOT NULL, expiresAt INTEGER NOT NULL, usedAt INTEGER);
      CREATE TABLE IF NOT EXISTS connections(id TEXT UNIQUE NOT NULL, companyId TEXT NOT NULL, userId TEXT NOT NULL, email TEXT NOT NULL, secret TEXT NOT NULL, connectedAt TEXT NOT NULL, PRIMARY KEY(companyId,userId), FOREIGN KEY(companyId,userId) REFERENCES members(companyId,userId) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS oauth(stateHash TEXT PRIMARY KEY, companyId TEXT NOT NULL, userId TEXT NOT NULL, sessionId TEXT NOT NULL, verifier TEXT NOT NULL, expiresAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS actions(id TEXT PRIMARY KEY, companyId TEXT NOT NULL, userId TEXT NOT NULL, connectionId TEXT NOT NULL, sender TEXT NOT NULL, payload TEXT NOT NULL, digest TEXT NOT NULL, status TEXT NOT NULL, createdAt TEXT NOT NULL, expiresAt INTEGER NOT NULL, startedAt INTEGER, providerId TEXT, detail TEXT);
      CREATE INDEX IF NOT EXISTS actions_owner ON actions(companyId,userId,createdAt);
      CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, companyId TEXT NOT NULL, userId TEXT NOT NULL, actionId TEXT, event TEXT NOT NULL, at TEXT NOT NULL);
    `);
    migrateRoles(this.db);
    this.db.exec(
      "CREATE INDEX IF NOT EXISTS audit_company_sequence ON audit(companyId,id DESC)",
    );
  }
  close() {
    this.db.close();
  }
  private tx<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      return value;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  registerViewer(viewer: Viewer) {
    this.db
      .prepare(
        "INSERT INTO people(id,email,name) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email,name=excluded.name",
      )
      .run(viewer.id, viewer.email.toLowerCase(), viewer.name);
  }
  companies(userId: string): Membership[] {
    return this.db
      .prepare(
        "SELECT c.id AS companyId,json_extract(c.profile,'$.name') AS name,m.role FROM companies c JOIN members m ON m.companyId=c.id WHERE m.userId=? ORDER BY name",
      )
      .all(userId) as Membership[];
  }
  member(companyId: string, userId: string, owner = false): Membership["role"] {
    const membership = this.db
      .prepare("SELECT role FROM members WHERE companyId=? AND userId=?")
      .get(companyId, userId);
    if (!membership)
      throw new WorkspaceError("Company not found or access revoked.", 404);
    if (owner && membership.role !== "owner")
      throw new WorkspaceError("Only the company owner can do this.", 403);
    return membership.role as Membership["role"];
  }
  profile(companyId: string, userId: string): CompanyProfile {
    this.member(companyId, userId);
    return JSON.parse(
      String(
        this.db
          .prepare("SELECT profile FROM companies WHERE id=?")
          .get(companyId)?.profile,
      ),
    );
  }
  requireContributor(companyId: string, userId: string) {
    if (this.member(companyId, userId) === "viewer")
      throw new WorkspaceError(
        "Viewer access is read-only. Ask the company owner for help with changes or actions.",
        403,
      );
  }
  requireManager(companyId: string, userId: string) {
    const role = this.member(companyId, userId);
    if (!canManageTeam(role))
      throw new WorkspaceError(
        "Only the company owner or an admin can do this.",
        403,
      );
    return role;
  }
  private manageableMember(
    companyId: string,
    actorId: string,
    targetId: string,
  ) {
    const actorRole = this.requireManager(companyId, actorId);
    if (actorId === targetId)
      throw new WorkspaceError(
        "You cannot remove or change your own membership.",
        409,
      );
    const targetRole = this.member(companyId, targetId);
    if (!canManageMember(actorRole, targetRole))
      throw new WorkspaceError(
        "The owner is protected; only the owner can manage admins.",
        403,
      );
    return { actorRole, targetRole };
  }
  createCompany(viewer: Viewer, profile: CompanyProfile) {
    return this.tx(() => {
      this.registerViewer(viewer);
      if (this.companies(viewer.id).length >= 10)
        throw new WorkspaceError(
          "This prototype allows ten companies per account.",
          409,
        );
      const id = randomUUID();
      this.db
        .prepare("INSERT INTO companies(id,profile) VALUES(?,?)")
        .run(id, JSON.stringify(profile));
      this.db
        .prepare(
          "INSERT INTO members(companyId,userId,role) VALUES(?,?,'owner')",
        )
        .run(id, viewer.id);
      this.record(id, viewer.id, "company.created");
      return id;
    });
  }
  saveProfile(companyId: string, userId: string, profile: CompanyProfile) {
    this.tx(() => {
      this.requireManager(companyId, userId);
      this.db
        .prepare("UPDATE companies SET profile=? WHERE id=?")
        .run(JSON.stringify(profile), companyId);
      this.record(companyId, userId, "company.updated");
    });
  }
  members(companyId: string, userId: string): MemberInfo[] {
    this.requireManager(companyId, userId);
    return this.db
      .prepare(
        "SELECT m.userId,p.email,p.name,m.role FROM members m JOIN people p ON p.id=m.userId WHERE m.companyId=? ORDER BY m.role DESC,p.name",
      )
      .all(companyId) as MemberInfo[];
  }
  auditHistory(
    companyId: string,
    userId: string,
    params = new URLSearchParams(),
  ): AuditPage {
    return this.tx(() => {
      this.requireManager(companyId, userId);
      const query = parseAuditQuery(params);
      const events = (Object.keys(AUDIT_EVENTS) as AuditEvent[]).filter(
        (event) =>
          query.category === "All" || AUDIT_EVENTS[event][0] === query.category,
      );
      const shared = events.filter(
        (event) => AUDIT_EVENTS[event][0] !== "My Gmail",
      );
      const privateEvents = events.filter(
        (event) => AUDIT_EVENTS[event][0] === "My Gmail",
      );
      const placeholders = (items: string[]) =>
        items.map(() => "?").join(",") || "NULL";
      const rows = this.db
        .prepare(
          `SELECT a.id,a.event,a.at,a.userId AS actorId,p.name AS actorName,a.actionId,a.details FROM audit a LEFT JOIN people p ON p.id=a.userId WHERE a.companyId=? AND a.id<? AND (a.event IN (${placeholders(shared)}) OR (a.userId=? AND a.event IN (${placeholders(privateEvents)}))) ORDER BY a.id DESC LIMIT ?`,
        )
        .all(
          companyId,
          query.before ?? Number.MAX_SAFE_INTEGER,
          ...shared,
          userId,
          ...privateEvents,
          AUDIT_PAGE_SIZE + 1,
        );
      const entries = rows.slice(0, AUDIT_PAGE_SIZE).map((row) => {
        let details: unknown;
        try {
          details = JSON.parse(String(row.details));
        } catch {
          details = null;
        }
        const event = row.event as AuditEvent;
        const safeDetails = safeAuditDetails(details);
        const automatic = ["access_revoked", "process_interrupted"].includes(
          safeDetails.reason,
        );
        return {
          id: Number(row.id),
          event,
          at: String(row.at),
          actorId: automatic ? null : String(row.actorId),
          actorName: automatic
            ? "System"
            : String(row.actorName ?? "Former member").slice(0, 100),
          actionId:
            AUDIT_EVENTS[event][0] === "My Gmail" && row.actionId
              ? String(row.actionId).slice(0, 100)
              : null,
          details: safeDetails,
        };
      });
      return {
        entries,
        nextCursor: rows.length > AUDIT_PAGE_SIZE ? entries.at(-1)!.id : null,
      };
    });
  }
  // Cross-database memory work and remote reads cannot share a transaction with
  // this database. Persist intent first; an unmatched start means outcome unknown.
  beginAuditOperation(
    companyId: string,
    userId: string,
    event: AuditOperationEvent,
  ) {
    this.requireContributor(companyId, userId);
    const operationId = randomUUID();
    this.record(companyId, userId, event, null, {
      operationId,
      phase: "started",
    });
    return (
      phase: "completed" | "failed" | "unchanged",
      details: Record<string, string> = {},
    ) => {
      this.record(companyId, userId, event, null, {
        ...details,
        operationId,
        phase,
      });
    };
  }
  auditedMemory<T>(
    companyId: string,
    userId: string,
    event: MemoryAuditEvent,
    operation: () => T,
    details: Record<string, string> = {},
  ): T {
    const finish = this.beginAuditOperation(companyId, userId, event);
    let result: T;
    try {
      result = operation();
    } catch (error) {
      finish("failed", details);
      throw error;
    }
    // Deliberately outside catch: a log failure must not label a saved change failed.
    try {
      const references = { ...details };
      if (
        result &&
        typeof result === "object" &&
        "id" in result &&
        typeof result.id === "string"
      ) {
        if (event === "memory.note_saved") references.noteId = result.id;
        if (event === "memory.import_started") references.sourceId = result.id;
      }
      finish(result === false ? "unchanged" : "completed", references);
    } catch {
      throw new WorkspaceError(
        "The change may have been saved, but its audit outcome could not be recorded. Refresh before retrying.",
        503,
      );
    }
    return result;
  }
  invite(
    companyId: string,
    userId: string,
    email: string,
    roleInput?: unknown,
  ) {
    return this.tx(() => {
      const actorRole = this.requireManager(companyId, userId);
      const role = parseInviteRole(roleInput);
      if (!canAssignRole(actorRole, role))
        throw new WorkspaceError(
          "Only the company owner can appoint admins.",
          403,
        );
      if (
        Number(
          this.db
            .prepare(
              "SELECT COUNT(*) AS n FROM invitations WHERE companyId=? AND usedAt IS NULL AND expiresAt>?",
            )
            .get(companyId, Date.now())?.n,
        ) >= 50
      )
        throw new WorkspaceError("Too many pending invitations.", 429);
      const token = randomBytes(32).toString("base64url");
      const invitationId = randomUUID();
      this.db
        .prepare(
          "INSERT INTO invitations(id,companyId,email,tokenHash,expiresAt,role,invitedBy) VALUES(?,?,?,?,?,?,?)",
        )
        .run(
          invitationId,
          companyId,
          email.toLowerCase(),
          hash(token),
          Date.now() + 24 * 60 * 60 * 1000,
          role,
          userId,
        );
      this.record(companyId, userId, "member.invited", null, {
        invitationId,
        role,
      });
      return token;
    });
  }
  acceptInvite(viewer: Viewer, token: string) {
    return this.tx(() => {
      const invitation = this.db
        .prepare(
          "SELECT * FROM invitations WHERE tokenHash=? AND usedAt IS NULL AND expiresAt>?",
        )
        .get(hash(token), Date.now());
      if (!invitation || invitation.email !== viewer.email.toLowerCase())
        throw new WorkspaceError(
          "Invitation is invalid, expired, or intended for another email.",
          403,
        );
      const companyId = String(invitation.companyId);
      const role = parseAssignableRole(invitation.role);
      if (invitation.invitedBy) {
        const issuer = this.db
          .prepare("SELECT role FROM members WHERE companyId=? AND userId=?")
          .get(companyId, String(invitation.invitedBy));
        if (!issuer || !canAssignRole(issuer.role as Membership["role"], role))
          throw new WorkspaceError(
            "Invitation authority was revoked. Ask for a new invitation.",
            403,
          );
      } else if (role === "admin") {
        // Only legacy Employee/Viewer invitations may lack an issuer.
        throw new WorkspaceError(
          "An admin invitation must have an authorized issuer.",
          403,
        );
      }
      this.registerViewer(viewer);
      const joined = this.db
        .prepare(
          "INSERT INTO members(companyId,userId,role) VALUES(?,?,?) ON CONFLICT(companyId,userId) DO NOTHING",
        )
        .run(String(invitation.companyId), viewer.id, role);
      this.db
        .prepare("UPDATE invitations SET usedAt=? WHERE id=?")
        .run(Date.now(), String(invitation.id));
      if (joined.changes)
        this.record(companyId, viewer.id, "member.joined", null, { role });
      return String(invitation.companyId);
    });
  }
  removeMember(companyId: string, userId: string, removedUserId: string) {
    this.tx(() => {
      const { targetRole } = this.manageableMember(
        companyId,
        userId,
        removedUserId,
      );
      this.db
        .prepare("DELETE FROM members WHERE companyId=? AND userId=?")
        .run(companyId, removedUserId);
      this.revokeCapabilities(companyId, removedUserId, userId);
      this.invalidateInvitations(companyId, removedUserId, true);
      this.record(companyId, userId, "member.removed", null, {
        targetId: removedUserId,
        previousRole: targetRole,
      });
    });
  }
  changeMemberRole(
    companyId: string,
    actorId: string,
    targetId: string,
    input: unknown,
    expected: unknown,
  ) {
    return this.tx(() => {
      const { actorRole, targetRole } = this.manageableMember(
        companyId,
        actorId,
        targetId,
      );
      const role = parseAssignableRole(input);
      const expectedRole = parseAssignableRole(expected);
      if (!canAssignRole(actorRole, role))
        throw new WorkspaceError(
          "Only the company owner can appoint admins.",
          403,
        );
      if (targetRole !== expectedRole)
        throw new WorkspaceError(
          "This member's role changed. Refresh the team and try again.",
          409,
        );
      if (targetRole === role) return { changed: false, role };
      this.db
        .prepare("UPDATE members SET role=? WHERE companyId=? AND userId=?")
        .run(role, companyId, targetId);
      if (role === "viewer")
        this.revokeCapabilities(companyId, targetId, actorId);
      this.invalidateInvitations(companyId, targetId, !canManageTeam(role));
      this.record(companyId, actorId, "member.role_changed", null, {
        targetId,
        previousRole: targetRole,
        role,
      });
      return { changed: true, role };
    });
  }
  private revokeCapabilities(
    companyId: string,
    userId: string,
    initiatorId: string,
  ) {
    this.db
      .prepare("DELETE FROM connections WHERE companyId=? AND userId=?")
      .run(companyId, userId);
    this.db
      .prepare("DELETE FROM oauth WHERE companyId=? AND userId=?")
      .run(companyId, userId);
    const cancelled = this.db
      .prepare(
        "UPDATE actions SET status='rejected',detail='Company action access revoked.' WHERE companyId=? AND userId=? AND status='pending' RETURNING id",
      )
      .all(companyId, userId);
    for (const row of cancelled)
      this.record(companyId, userId, "email.cancelled", String(row.id), {
        reason: "access_revoked",
        initiatorId,
      });
  }
  private invalidateInvitations(
    companyId: string,
    userId: string,
    revokeIssued: boolean,
  ) {
    this.db
      .prepare(
        "UPDATE invitations SET usedAt=? WHERE companyId=? AND usedAt IS NULL AND (email=(SELECT email FROM people WHERE id=?) OR (?=1 AND invitedBy=?))",
      )
      .run(Date.now(), companyId, userId, Number(revokeIssued), userId);
  }
  connection(companyId: string, userId: string): GmailConnection | null {
    this.requireContributor(companyId, userId);
    return (
      (this.db
        .prepare(
          "SELECT id,email,connectedAt FROM connections WHERE companyId=? AND userId=?",
        )
        .get(companyId, userId) as GmailConnection | undefined) ?? null
    );
  }
  connect(
    companyId: string,
    userId: string,
    email: string,
    tokens: GmailTokens,
  ) {
    return this.tx(() => {
      this.requireContributor(companyId, userId);
      const id = randomUUID();
      const secret = seal(tokens, this.key, `${companyId}:${userId}:${id}`);
      this.db
        .prepare(
          "INSERT INTO connections(id,companyId,userId,email,secret,connectedAt) VALUES(?,?,?,?,?,?) ON CONFLICT(companyId,userId) DO UPDATE SET id=excluded.id,email=excluded.email,secret=excluded.secret,connectedAt=excluded.connectedAt",
        )
        .run(id, companyId, userId, email, secret, new Date().toISOString());
      this.record(companyId, userId, "gmail.connected");
      return this.connection(companyId, userId)!;
    });
  }
  tokens(companyId: string, userId: string, connectionId: string): GmailTokens {
    this.requireContributor(companyId, userId);
    const row = this.db
      .prepare(
        "SELECT secret FROM connections WHERE companyId=? AND userId=? AND id=?",
      )
      .get(companyId, userId, connectionId);
    if (!row)
      throw new WorkspaceError(
        "Gmail connection changed or was disconnected. Reconnect and prepare a new action.",
        409,
      );
    return unseal(
      String(row.secret),
      this.key,
      `${companyId}:${userId}:${connectionId}`,
    );
  }
  updateTokens(
    companyId: string,
    userId: string,
    connectionId: string,
    tokens: GmailTokens,
  ) {
    this.requireContributor(companyId, userId);
    if (
      !this.db
        .prepare(
          "UPDATE connections SET secret=? WHERE companyId=? AND userId=? AND id=?",
        )
        .run(
          seal(tokens, this.key, `${companyId}:${userId}:${connectionId}`),
          companyId,
          userId,
          connectionId,
        ).changes
    )
      throw new WorkspaceError("Gmail was disconnected.", 409);
  }
  disconnect(companyId: string, userId: string) {
    this.tx(() => {
      this.requireContributor(companyId, userId);
      this.db
        .prepare("DELETE FROM connections WHERE companyId=? AND userId=?")
        .run(companyId, userId);
      this.db
        .prepare("DELETE FROM oauth WHERE companyId=? AND userId=?")
        .run(companyId, userId);
      const cancelled = this.db
        .prepare(
          "UPDATE actions SET status='rejected',detail='Gmail disconnected.' WHERE companyId=? AND userId=? AND status='pending' RETURNING id",
        )
        .all(companyId, userId);
      for (const row of cancelled)
        this.record(companyId, userId, "email.cancelled", String(row.id), {
          reason: "gmail_disconnected",
        });
      this.record(companyId, userId, "gmail.disconnected");
    });
  }
  createOAuthState(
    companyId: string,
    userId: string,
    sessionId: string,
    verifier: string,
  ) {
    this.requireContributor(companyId, userId);
    const state = randomBytes(32).toString("base64url");
    this.db
      .prepare(
        "DELETE FROM oauth WHERE expiresAt<? OR (companyId=? AND userId=?)",
      )
      .run(Date.now(), companyId, userId);
    this.db
      .prepare("INSERT INTO oauth VALUES(?,?,?,?,?,?)")
      .run(
        hash(state),
        companyId,
        userId,
        sessionId,
        seal(verifier, this.key, hash(state)),
        Date.now() + 600_000,
      );
    return state;
  }
  consumeOAuthState(state: string, userId: string, sessionId: string) {
    return this.tx(() => {
      const row = this.db
        .prepare(
          "SELECT * FROM oauth WHERE stateHash=? AND userId=? AND sessionId=? AND expiresAt>?",
        )
        .get(hash(state), userId, sessionId, Date.now());
      if (!row)
        throw new WorkspaceError(
          "Gmail authorization expired or belongs to a different session. Start again.",
          403,
        );
      this.requireContributor(String(row.companyId), userId);
      this.db.prepare("DELETE FROM oauth WHERE stateHash=?").run(hash(state));
      return {
        companyId: String(row.companyId),
        verifier: unseal<string>(String(row.verifier), this.key, hash(state)),
      };
    });
  }
  propose(companyId: string, userId: string, draft: EmailDraft): EmailAction {
    return this.tx(() => {
      this.requireContributor(companyId, userId);
      draft = parseEmail(draft);
      const connection = this.connection(companyId, userId);
      if (!connection)
        throw new WorkspaceError("Connect your Gmail account first.", 409);
      if (
        Number(
          this.db
            .prepare(
              "SELECT COUNT(*) AS n FROM actions WHERE companyId=? AND userId=? AND createdAt>?",
            )
            .get(
              companyId,
              userId,
              new Date(Date.now() - 60 * 60 * 1000).toISOString(),
            )?.n,
        ) >= 30
      )
        throw new WorkspaceError(
          "This prototype allows 30 email proposals per hour.",
          429,
        );
      const id = randomUUID();
      const digest = hash(
        JSON.stringify({
          id,
          companyId,
          userId,
          connectionId: connection.id,
          sender: connection.email,
          ...draft,
        }),
      );
      this.db
        .prepare(
          "INSERT INTO actions(id,companyId,userId,connectionId,sender,payload,digest,status,createdAt,expiresAt) VALUES(?,?,?,?,?,?,?,'pending',?,?)",
        )
        .run(
          id,
          companyId,
          userId,
          connection.id,
          connection.email,
          JSON.stringify(draft),
          digest,
          new Date().toISOString(),
          Date.now() + 30 * 60 * 1000,
        );
      this.record(companyId, userId, "email.proposed", id);
      return this.action(companyId, userId, id);
    });
  }
  action(companyId: string, userId: string, id: string): EmailAction {
    this.member(companyId, userId);
    const row = this.db
      .prepare(
        "SELECT id,connectionId,sender,payload,digest,status,createdAt,expiresAt,providerId,detail FROM actions WHERE companyId=? AND userId=? AND id=?",
      )
      .get(companyId, userId, id);
    if (!row) throw new WorkspaceError("Action not found.", 404);
    const { payload, ...rest } = row;
    return { ...rest, ...JSON.parse(String(payload)) } as EmailAction;
  }
  actions(companyId: string, userId: string): EmailAction[] {
    return this.tx(() => {
      this.member(companyId, userId);
      const interrupted = this.db
        .prepare(
          "UPDATE actions SET status='uncertain',detail='Send process interrupted. Check Gmail Sent; Avatar will not resend automatically.' WHERE companyId=? AND userId=? AND status='sending' AND startedAt<? RETURNING id",
        )
        .all(companyId, userId, Date.now() - 120_000);
      for (const row of interrupted)
        this.record(companyId, userId, "email.uncertain", String(row.id), {
          reason: "process_interrupted",
        });
      return this.db
        .prepare(
          "SELECT id FROM actions WHERE companyId=? AND userId=? ORDER BY createdAt DESC LIMIT 50",
        )
        .all(companyId, userId)
        .map((row) => this.action(companyId, userId, String(row.id)));
    });
  }
  claimSend(companyId: string, userId: string, id: string, digest: string) {
    return this.tx(() => {
      this.requireContributor(companyId, userId);
      const action = this.action(companyId, userId, id);
      if (digest !== action.digest)
        throw new WorkspaceError(
          "Email content does not match the reviewed approval.",
          409,
        );
      if (action.status !== "pending")
        throw new WorkspaceError(
          "This action has already been handled. It will not be sent again.",
          409,
        );
      if (action.expiresAt < Date.now())
        throw new WorkspaceError("Approval expired. Prepare a new email.", 409);
      if (this.connection(companyId, userId)?.id !== action.connectionId)
        throw new WorkspaceError(
          "The sending account changed. Prepare a new email.",
          409,
        );
      this.db
        .prepare(
          "UPDATE actions SET status='sending',startedAt=? WHERE id=? AND status='pending'",
        )
        .run(Date.now(), id);
      this.record(companyId, userId, "email.approved_and_claimed", id);
      return action;
    });
  }
  reject(companyId: string, userId: string, id: string) {
    this.tx(() => {
      this.requireContributor(companyId, userId);
      if (
        !this.db
          .prepare(
            "UPDATE actions SET status='rejected' WHERE companyId=? AND userId=? AND id=? AND status='pending'",
          )
          .run(companyId, userId, id).changes
      )
        throw new WorkspaceError("Action is not pending.", 409);
      this.record(companyId, userId, "email.rejected", id);
    });
  }
  finishSend(
    companyId: string,
    userId: string,
    id: string,
    status: "sent" | "uncertain" | "failed",
    providerId: string | null,
    detail: string | null,
  ) {
    // Record the outcome even if membership was revoked while Google's response was in flight.
    this.tx(() => {
      const result = this.db
        .prepare(
          "UPDATE actions SET status=?,providerId=?,detail=? WHERE companyId=? AND userId=? AND id=? AND status IN ('sending','uncertain') AND status<>?",
        )
        .run(status, providerId, detail, companyId, userId, id, status);
      if (result.changes) this.record(companyId, userId, `email.${status}`, id);
    });
  }
  private record(
    companyId: string,
    userId: string,
    event: AuditEvent,
    actionId: string | null = null,
    details: Record<string, string> | null = null,
  ) {
    this.db
      .prepare(
        "INSERT INTO audit(companyId,userId,actionId,event,at,details) VALUES(?,?,?,?,?,?)",
      )
      .run(
        companyId,
        userId,
        actionId,
        event,
        new Date().toISOString(),
        details ? JSON.stringify(safeAuditDetails(details)) : null,
      );
  }
}
