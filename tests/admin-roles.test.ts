import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { TenantStore } from "../src/lib/tenancy/store.ts";
import { CompanyAccess } from "../src/lib/tenancy/workspace.ts";
import { WorkspaceStore } from "../src/lib/workspace/store.ts";
import { KnowledgeStore } from "../src/lib/knowledge/store.ts";
import { WorkspaceError } from "../src/lib/workspace/validation.ts";
import {
  canAssignRole,
  canManageMember,
  canManageTeam,
  parseAssignableRole,
} from "../src/lib/tenancy/roles.ts";
import { hash } from "../src/lib/connectors/secrets.ts";
import type { CompanyRole } from "../src/lib/tenancy/types.ts";

const person = (id: string) => ({ id, name: id, email: `${id}@example.test` });
const profile = {
  name: "Fictional team",
  description: "Tests only",
  timezone: "Africa/Nairobi",
};
const tokens = {
  accessToken: "fake",
  refreshToken: "fake",
  expiresAt: Date.now() + 3600_000,
};
const draft = { to: "test@example.test", subject: "Test", body: "Never sent" };
const status = (code: number) => (e: unknown) =>
  e instanceof WorkspaceError && e.status === code;
function fixture(path = ":memory:") {
  const store = new TenantStore(path, randomBytes(32).toString("base64"));
  const id = store.createCompany(person("owner"), profile);
  for (const [user, role] of [
    ["admin", "admin"],
    ["peer", "admin"],
    ["employee", "employee"],
    ["viewer", "viewer"],
  ] as const)
    store.acceptInvite(
      person(user),
      store.invite(id, "owner", person(user).email, role),
    );
  return { store, id };
}

test("role helper matrix and required edit input reject forged ownership", () => {
  const roles: CompanyRole[] = ["owner", "admin", "employee", "viewer"];
  for (const actor of roles) {
    assert.equal(canManageTeam(actor), actor === "owner" || actor === "admin");
    for (const target of roles) {
      assert.equal(
        canManageMember(actor, target),
        target !== "owner" &&
          (actor === "owner" || (actor === "admin" && target !== "admin")),
      );
      if (target !== "owner")
        assert.equal(
          canAssignRole(actor, target),
          actor === "owner" || (actor === "admin" && target !== "admin"),
        );
    }
  }
  for (const value of [undefined, null, "owner", "ADMIN", {}, true])
    assert.throws(() => parseAssignableRole(value), status(400));
});

test("owners delegate admins; admins manage only Employees and Viewers", (t) => {
  const { store, id } = fixture();
  t.after(() => store.close());
  assert.equal(store.members(id, "admin").length, 5);
  store.saveProfile(id, "admin", { ...profile, name: "Admin changed details" });
  assert.equal(store.profile(id, "owner").name, "Admin changed details");
  store.changeMemberRole(id, "owner", "employee", "admin", "employee");
  assert.equal(store.member(id, "employee"), "admin");
  store.changeMemberRole(id, "owner", "employee", "employee", "admin");
  store.changeMemberRole(id, "admin", "employee", "viewer", "employee");
  store.changeMemberRole(id, "admin", "employee", "employee", "viewer");
  store.acceptInvite(
    person("new"),
    store.invite(id, "admin", person("new").email, "viewer"),
  );
  assert.equal(store.member(id, "new"), "viewer");
  assert.throws(
    () => store.invite(id, "admin", person("new-admin").email, "admin"),
    status(403),
  );
  store.removeMember(id, "admin", "new");
  assert.throws(() => store.member(id, "new"), status(404));
  store.removeMember(id, "owner", "peer");
  assert.throws(() => store.member(id, "peer"), status(404));
});

test("server role editing protects self, owner, peer admins and other companies", (t) => {
  const { store, id } = fixture();
  t.after(() => store.close());
  for (const actor of ["employee", "viewer"]) {
    assert.throws(
      () => store.changeMemberRole(id, actor, "admin", "viewer", "admin"),
      status(403),
    );
    assert.throws(() => store.members(id, actor), status(403));
  }
  for (const actor of ["owner", "admin"]) {
    assert.throws(
      () => store.changeMemberRole(id, actor, actor, "viewer", actor),
      status(409),
    );
    assert.throws(() => store.removeMember(id, actor, actor), status(409));
  }
  for (const target of ["owner", "peer"]) {
    assert.throws(
      () =>
        store.changeMemberRole(
          id,
          "admin",
          target,
          "viewer",
          target === "owner" ? "owner" : "admin",
        ),
      status(403),
    );
    assert.throws(() => store.removeMember(id, "admin", target), status(403));
  }
  assert.throws(
    () => store.changeMemberRole(id, "admin", "employee", "admin", "employee"),
    status(403),
  );
  const other = store.createCompany(person("outside"), profile);
  store.acceptInvite(
    person("employee"),
    store.invite(other, "outside", person("employee").email),
  );
  assert.throws(
    () =>
      store.changeMemberRole(other, "admin", "employee", "viewer", "employee"),
    status(404),
  );
  assert.throws(() => store.removeMember(id, "owner", "outside"), status(404));
  assert.throws(
    () => store.changeMemberRole(id, "owner", "employee", "owner", "employee"),
    status(400),
  );
  assert.equal(store.member(other, "employee"), "employee");
  assert.equal(store.member(id, "owner"), "owner");
});

test("stale edits fail, successful changes persist with actor/target audit, and no-ops do not duplicate events", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "avatar-admin-audit-"));
  const path = join(directory, "tenants.sqlite");
  const { store, id } = fixture(path);
  const db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  assert.throws(
    () => store.changeMemberRole(id, "owner", "employee", "viewer", undefined),
    status(400),
  );
  assert.equal(
    store.changeMemberRole(id, "owner", "employee", "admin", "employee")
      .changed,
    true,
  );
  assert.throws(
    () => store.changeMemberRole(id, "owner", "employee", "viewer", "employee"),
    status(409),
  );
  assert.equal(
    store.changeMemberRole(id, "owner", "employee", "admin", "admin").changed,
    false,
  );
  const events = db
    .prepare("SELECT * FROM audit WHERE event='member.role_changed'")
    .all();
  assert.equal(events.length, 1);
  assert.equal(events[0].userId, "owner");
  assert.equal(events[0].companyId, id);
  assert.deepEqual(JSON.parse(String(events[0].details)), {
    targetId: "employee",
    previousRole: "employee",
    role: "admin",
  });
  const reopened = new TenantStore(path, randomBytes(32).toString("base64"));
  try {
    assert.equal(reopened.member(id, "employee"), "admin");
  } finally {
    reopened.close();
  }
});

test("Viewer downgrade atomically revokes Gmail, OAuth and pending actions without recalling in-flight sends", (t) => {
  const { store, id } = fixture();
  t.after(() => store.close());
  store.connect(id, "employee", person("employee").email, tokens);
  const pending = store.propose(id, "employee", draft);
  const sending = store.propose(id, "employee", {
    ...draft,
    subject: "In flight",
  });
  store.claimSend(id, "employee", sending.id, sending.digest);
  const oauth = store.createOAuthState(id, "employee", "session", "verifier");
  store.changeMemberRole(id, "admin", "employee", "viewer", "employee");
  assert.equal(store.action(id, "employee", pending.id).status, "rejected");
  assert.equal(store.action(id, "employee", sending.id).status, "sending");
  assert.throws(
    () => store.claimSend(id, "employee", pending.id, pending.digest),
    status(403),
  );
  assert.throws(() => store.requireContributor(id, "employee"), status(403));
  store.changeMemberRole(id, "owner", "employee", "employee", "viewer");
  assert.equal(store.connection(id, "employee"), null);
  assert.throws(() => store.consumeOAuthState(oauth, "employee", "session"));
  assert.throws(
    () => store.claimSend(id, "employee", pending.id, pending.digest),
    status(409),
  );
  store.finishSend(id, "employee", sending.id, "sent", "fake-provider", null);
  assert.equal(store.action(id, "employee", sending.id).status, "sent");
});

test("downgrade/removal invalidate invitations issued by the admin and stale invitations for a changed member", (t) => {
  const { store, id } = fixture();
  t.after(() => store.close());
  const issued = store.invite(id, "admin", person("new").email);
  const stalePromotion = store.invite(
    id,
    "owner",
    person("admin").email,
    "admin",
  );
  store.changeMemberRole(id, "owner", "admin", "employee", "admin");
  assert.throws(() => store.acceptInvite(person("new"), issued), status(403));
  assert.throws(
    () => store.acceptInvite(person("admin"), stalePromotion),
    status(403),
  );
  // Re-promoting does not resurrect old invitations.
  store.changeMemberRole(id, "owner", "admin", "admin", "employee");
  assert.throws(() => store.acceptInvite(person("new"), issued), status(403));
  const removed = store.invite(id, "admin", person("new").email, "viewer");
  store.removeMember(id, "owner", "admin");
  assert.throws(() => store.acceptInvite(person("new"), removed), status(403));
});

test("admin access never exposes another member's mailbox, actions or chat", (t) => {
  const { store, id } = fixture();
  const memory = new WorkspaceStore(":memory:"),
    privateChats = new WorkspaceStore(":memory:"),
    adminChats = new WorkspaceStore(":memory:"),
    knowledge = new KnowledgeStore(":memory:");
  t.after(() => {
    memory.close();
    privateChats.close();
    adminChats.close();
    knowledge.close();
    store.close();
  });
  const employee = new CompanyAccess(
    store,
    id,
    "employee",
    memory,
    privateChats,
    knowledge,
  );
  const admin = new CompanyAccess(
    store,
    id,
    "admin",
    memory,
    adminChats,
    knowledge,
  );
  admin.saveProfile(profile);
  const turn = employee.beginTurn("Private");
  employee.finishTurn(turn.conversationId, turn.lease, "Private", []);
  assert.deepEqual(admin.snapshot().conversations, []);
  assert.throws(() => admin.conversation(turn.conversationId), status(404));
  const connection = store.connect(
    id,
    "employee",
    person("employee").email,
    tokens,
  );
  const action = store.propose(id, "employee", draft);
  assert.equal(store.connection(id, "admin"), null);
  assert.deepEqual(store.actions(id, "admin"), []);
  assert.throws(() => store.tokens(id, "admin", connection.id));
  assert.throws(() => store.action(id, "admin", action.id), status(404));
  assert.throws(() => store.claimSend(id, "admin", action.id, action.digest));
});

test("Viewer-era migration preserves old roles, invitation hashes and audit rows", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "avatar-admin-migration-"));
  const path = join(directory, "tenants.sqlite");
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE people(id TEXT PRIMARY KEY,email TEXT,name TEXT);
    CREATE TABLE companies(id TEXT PRIMARY KEY,profile TEXT);
    CREATE TABLE members(companyId TEXT REFERENCES companies(id), userId TEXT REFERENCES people(id), role TEXT NOT NULL CHECK(role IN ('owner','employee','viewer')), PRIMARY KEY(companyId,userId));
    CREATE TABLE invitations(id TEXT PRIMARY KEY,companyId TEXT REFERENCES companies(id),email TEXT NOT NULL,tokenHash TEXT UNIQUE NOT NULL,expiresAt INTEGER NOT NULL,usedAt INTEGER,role TEXT NOT NULL DEFAULT 'employee' CHECK(role IN ('employee','viewer')));
    CREATE TABLE audit(id INTEGER PRIMARY KEY,companyId TEXT NOT NULL,userId TEXT NOT NULL,actionId TEXT,event TEXT NOT NULL,at TEXT NOT NULL);
    INSERT INTO people VALUES('owner','owner@example.test','Owner');
    INSERT INTO people VALUES('viewer','viewer@example.test','Viewer');
    INSERT INTO audit VALUES(1,'old','owner',NULL,'company.created','2026-10-13');
  `);
  db.prepare("INSERT INTO companies VALUES('old',?)").run(
    JSON.stringify(profile),
  );
  db.exec(
    "INSERT INTO members VALUES('old','owner','owner'),('old','viewer','viewer')",
  );
  db.prepare(
    "INSERT INTO invitations VALUES('invite','old','legacy@example.test',?,?,NULL,'viewer')",
  ).run(hash("legacy-code"), Date.now() + 3600_000);
  db.close();
  const store = new TenantStore(path, randomBytes(32).toString("base64"));
  try {
    assert.equal(store.member("old", "viewer"), "viewer");
    store.acceptInvite(person("legacy"), "legacy-code");
    assert.equal(store.member("old", "legacy"), "viewer");
    store.changeMemberRole("old", "owner", "legacy", "admin", "viewer");
  } finally {
    store.close();
  }
  const check = new DatabaseSync(path);
  try {
    assert.equal(
      check.prepare("SELECT event FROM audit WHERE id=1").get()?.event,
      "company.created",
    );
    assert.deepEqual(check.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    check.close();
  }
});

test("a failed audit write rolls back the role and capability revocation together", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "avatar-role-rollback-"));
  const path = join(directory, "tenants.sqlite");
  const { store, id } = fixture(path);
  const db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const connection = store.connect(
    id,
    "employee",
    person("employee").email,
    tokens,
  );
  const action = store.propose(id, "employee", draft);
  const state = store.createOAuthState(id, "employee", "session", "verifier");
  db.exec(
    "CREATE TRIGGER fail_role_audit BEFORE INSERT ON audit WHEN NEW.event='member.role_changed' BEGIN SELECT RAISE(ABORT,'simulated storage failure'); END",
  );
  assert.throws(
    () => store.changeMemberRole(id, "owner", "employee", "viewer", "employee"),
    /simulated storage failure/,
  );
  assert.equal(store.member(id, "employee"), "employee");
  assert.equal(store.connection(id, "employee")?.id, connection.id);
  assert.equal(store.action(id, "employee", action.id).status, "pending");
  assert.ok(store.consumeOAuthState(state, "employee", "session"));
});

test("invitation redemption rechecks the issuer's current authority even after an out-of-band downgrade", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "avatar-invite-authority-"));
  const path = join(directory, "tenants.sqlite");
  const { store, id } = fixture(path);
  const db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const invitation = store.invite(id, "admin", person("new").email);
  db.prepare(
    "UPDATE members SET role='employee' WHERE companyId=? AND userId='admin'",
  ).run(id);
  assert.throws(
    () => store.acceptInvite(person("new"), invitation),
    status(403),
  );
  assert.throws(() => store.member(id, "new"), status(404));
});
