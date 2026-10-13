import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { TenantStore } from "../src/lib/tenancy/store.ts";
import { CompanyAccess } from "../src/lib/tenancy/workspace.ts";
import { parseInviteRole } from "../src/lib/tenancy/roles.ts";
import { migrateRoles } from "../src/lib/tenancy/migrations.ts";
import { WorkspaceStore } from "../src/lib/workspace/store.ts";
import { WorkspaceError } from "../src/lib/workspace/validation.ts";
import { KnowledgeStore } from "../src/lib/knowledge/store.ts";
import {
  uploadSource,
  websiteSource,
  refreshWebsite,
} from "../src/lib/knowledge/imports.ts";
import { hash, seal } from "../src/lib/connectors/secrets.ts";
import { GmailClient } from "../src/lib/connectors/gmail.ts";
import { gmailTools } from "../src/lib/connectors/gmail-tools.ts";

const owner = { id: "owner", email: "owner@example.test", name: "Owner" };
const viewer = { id: "viewer", email: "viewer@example.test", name: "Viewer" };
const profile = {
  name: "Role test company",
  description: "Fictional",
  timezone: "Africa/Nairobi",
};
const tokens = {
  accessToken: "fake-access",
  refreshToken: "fake-refresh",
  expiresAt: Date.now() + 3600_000,
};
const draft = {
  to: "test@example.test",
  subject: "Test",
  body: "No real email.",
};
const config = {
  clientId: "fake",
  clientSecret: "fake",
  redirectUri: "http://localhost/callback",
};
const source = {
  kind: "website" as const,
  title: "Handbook",
  locator: "https://example.com/",
  sourceKey: "test",
  crawl: false,
};
const extracted = {
  pages: [{ text: "The office opens at nine.", label: "Page 1", page: 1 }],
};
const denied = (error: unknown) =>
  error instanceof WorkspaceError && error.status === 403;

test("only owner-issued invitations determine a new member's role", () => {
  const store = new TenantStore(":memory:", randomBytes(32).toString("base64"));
  try {
    const id = store.createCompany(owner, profile);
    assert.equal(parseInviteRole(undefined), "employee");
    for (const value of ["owner", "admin", "VIEWER", null, {}, true]) {
      assert.throws(() => parseInviteRole(value));
      assert.throws(() => store.invite(id, owner.id, viewer.email, value));
    }
    const token = store.invite(id, owner.id, viewer.email, "viewer");
    store.acceptInvite(viewer, token);
    assert.equal(store.member(id, viewer.id), "viewer");
    assert.equal(
      store.members(id, owner.id).find((m) => m.userId === viewer.id)?.role,
      "viewer",
    );
    assert.throws(() => store.invite(id, viewer.id, "x@example.test"), denied);
    assert.throws(() => store.saveProfile(id, viewer.id, profile), denied);
    assert.throws(() => store.removeMember(id, viewer.id, owner.id), denied);
    // Reinviting must not silently promote an existing member.
    store.acceptInvite(
      viewer,
      store.invite(id, owner.id, viewer.email, "employee"),
    );
    assert.equal(store.member(id, viewer.id), "viewer");
    assert.throws(() => store.acceptInvite(viewer, token), /invalid/);
    store.removeMember(id, owner.id, viewer.id);
    assert.throws(() => store.member(id, viewer.id), /revoked/);
  } finally {
    store.close();
  }
});

test("viewers can read shared memory and keep private chats but cannot mutate knowledge", async (t) => {
  const store = new TenantStore(":memory:", randomBytes(32).toString("base64"));
  const memory = new WorkspaceStore(":memory:");
  const chats = new WorkspaceStore(":memory:");
  const ownerChats = new WorkspaceStore(":memory:");
  const knowledge = new KnowledgeStore(":memory:");
  t.after(() => {
    knowledge.close();
    memory.close();
    chats.close();
    ownerChats.close();
    store.close();
  });
  const id = store.createCompany(owner, profile);
  store.acceptInvite(
    viewer,
    store.invite(id, owner.id, viewer.email, "viewer"),
  );
  const own = new CompanyAccess(
    store,
    id,
    owner.id,
    memory,
    ownerChats,
    knowledge,
  );
  const access = new CompanyAccess(
    store,
    id,
    viewer.id,
    memory,
    chats,
    knowledge,
  );
  const note = own.saveNote({ title: "Office", content: "Open at nine" });
  const job = own.startSource(source);
  own.completeSource(job.id, job.lease, extracted);
  own.enableSource(job.id, true);
  assert.equal(access.snapshot().role, "viewer");
  assert.equal(access.snapshot().notes[0].id, note.id);
  assert.equal(
    access.sourceDetail(job.id).excerpts[0].content,
    extracted.pages[0].text,
  );
  assert.ok(access.retrievalNotes().length >= 2);
  const turn = access.beginTurn("What are the opening hours?");
  access.finishTurn(turn.conversationId, turn.lease, "Nine.", []);
  assert.equal(access.conversation(turn.conversationId).messages.length, 2);
  assert.equal(own.snapshot().conversations.length, 0);
  for (const write of [
    () => access.saveNote({ title: "Denied", content: "Denied" }),
    () => access.saveNote({ title: "Changed", content: "Changed" }, note.id),
    () => access.deleteNote(note.id),
    () => access.startSource({ ...source, sourceKey: "new" }),
    () => access.completeSource(job.id, job.lease, extracted),
    () => access.failSource(job.id, job.lease, "forged failure"),
    () => access.enableSource(job.id, false),
    () => access.deleteSource(job.id),
  ])
    assert.throws(write, denied);
  // Authorization precedes parsing uploaded content or opening a URL.
  const request = new Request("http://localhost/api/knowledge/upload", {
    method: "POST",
    body: "invalid upload",
  });
  await assert.rejects(uploadSource(access, request), denied);
  assert.equal(request.bodyUsed, false);
  await assert.rejects(websiteSource(access, "not-a-url", false), denied);
  await assert.rejects(refreshWebsite(access, job.id), denied);
  assert.equal(own.snapshot().notes[0].content, "Open at nine");
  assert.equal(own.source(job.id).enabled, true);
  store.removeMember(id, owner.id, viewer.id);
  assert.throws(() => access.snapshot(), /revoked/);
  assert.throws(() => access.retrievalNotes(), /revoked/);
  assert.throws(() => access.beginTurn("Denied"), /revoked/);
});

test("viewer connector attempts and model tool calls fail before any provider request", async (t) => {
  const store = new TenantStore(":memory:", randomBytes(32).toString("base64"));
  t.after(() => store.close());
  const id = store.createCompany(owner, profile);
  store.acceptInvite(
    viewer,
    store.invite(id, owner.id, viewer.email, "viewer"),
  );
  let requests = 0;
  const client = new GmailClient(store, id, viewer.id, config, async () => {
    requests++;
    throw new Error("Must not reach provider");
  });
  for (const write of [
    () => store.connect(id, viewer.id, viewer.email, tokens),
    () => store.createOAuthState(id, viewer.id, "session", "verifier"),
    () => store.tokens(id, viewer.id, "connection"),
    () => store.updateTokens(id, viewer.id, "connection", tokens),
    () => store.disconnect(id, viewer.id),
    () => store.propose(id, viewer.id, draft),
    () => store.claimSend(id, viewer.id, "action", "digest"),
    () => store.reject(id, viewer.id, "action"),
  ])
    assert.throws(write, denied);
  await assert.rejects(client.search("in:inbox"), denied);
  await assert.rejects(client.read("message"), denied);
  const tools = gmailTools(client, store, id, viewer.id);
  for (const name of [
    "search_gmail",
    "read_gmail_message",
    "propose_gmail_email",
  ])
    assert.match(
      JSON.parse(await tools.execute(name, JSON.stringify(draft))).error,
      /read-only/,
    );
  assert.equal(requests, 0);
  const other = store.createCompany({ ...owner, id: "other" }, profile);
  assert.throws(() => store.requireContributor(other, viewer.id), /not found/);
});

test("role changes are rechecked before an old pending action or OAuth state can execute", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "avatar-role-test-"));
  const path = join(directory, "tenants.sqlite");
  const store = new TenantStore(path, randomBytes(32).toString("base64"));
  const db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const id = store.createCompany(owner, profile);
  store.acceptInvite(viewer, store.invite(id, owner.id, viewer.email));
  store.connect(id, viewer.id, viewer.email, tokens);
  const action = store.propose(id, viewer.id, draft);
  const state = store.createOAuthState(id, viewer.id, "session", "verifier");
  // Role-editing UI is not part of this increment; emulate an administrative
  // change in an isolated fixture to prove authorization isn't cached.
  db.prepare(
    "UPDATE members SET role='viewer' WHERE companyId=? AND userId=?",
  ).run(id, viewer.id);
  assert.throws(
    () => store.consumeOAuthState(state, viewer.id, "session"),
    denied,
  );
  assert.throws(
    () => store.claimSend(id, viewer.id, action.id, action.digest),
    denied,
  );
  let requests = 0;
  const client = new GmailClient(store, id, viewer.id, config, async () => {
    requests++;
    throw new Error("Must not send");
  });
  await assert.rejects(client.sendApproved(action.id, action.digest), denied);
  assert.equal(requests, 0);
  assert.equal(store.action(id, viewer.id, action.id).status, "pending");
});

const legacySchema = `
  PRAGMA foreign_keys=ON;
  CREATE TABLE people(id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL);
  CREATE TABLE companies(id TEXT PRIMARY KEY, profile TEXT NOT NULL);
  CREATE TABLE members(companyId TEXT REFERENCES companies(id), userId TEXT REFERENCES people(id), role TEXT CHECK(role IN ('owner','employee')), PRIMARY KEY(companyId,userId));
  CREATE TABLE invitations(id TEXT PRIMARY KEY, companyId TEXT REFERENCES companies(id), email TEXT NOT NULL, tokenHash TEXT UNIQUE NOT NULL, expiresAt INTEGER NOT NULL, usedAt INTEGER);
  CREATE TABLE connections(id TEXT UNIQUE NOT NULL, companyId TEXT NOT NULL, userId TEXT NOT NULL, email TEXT NOT NULL, secret TEXT NOT NULL, connectedAt TEXT NOT NULL, PRIMARY KEY(companyId,userId), FOREIGN KEY(companyId,userId) REFERENCES members(companyId,userId) ON DELETE CASCADE);
`;

test("legacy upgrade preserves companies, memberships, encrypted connections and pending invitations across reopening", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "avatar-role-migration-"));
  const path = join(directory, "tenants.sqlite");
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const key = randomBytes(32).toString("base64");
  const legacy = new DatabaseSync(path);
  legacy.exec(legacySchema);
  legacy
    .prepare("INSERT INTO people VALUES(?,?,?)")
    .run(owner.id, owner.email, owner.name);
  legacy
    .prepare("INSERT INTO companies VALUES(?,?)")
    .run("company", JSON.stringify(profile));
  legacy
    .prepare("INSERT INTO members VALUES(?,?,'owner')")
    .run("company", owner.id);
  legacy
    .prepare("INSERT INTO connections VALUES(?,?,?,?,?,?)")
    .run(
      "connection",
      "company",
      owner.id,
      owner.email,
      seal(tokens, key, `company:${owner.id}:connection`),
      "2026-10-13T00:00:00Z",
    );
  legacy
    .prepare("INSERT INTO invitations VALUES(?,?,?,?,?,NULL)")
    .run(
      "invitation",
      "company",
      viewer.email,
      hash("old-invitation-code"),
      Date.now() + 3600_000,
    );
  legacy.close();
  for (let pass = 0; pass < 2; pass++) {
    const store = new TenantStore(path, key);
    try {
      assert.deepEqual(store.profile("company", owner.id), profile);
      assert.equal(store.member("company", owner.id), "owner");
      assert.equal(store.connection("company", owner.id)?.id, "connection");
      assert.deepEqual(store.tokens("company", owner.id, "connection"), tokens);
      if (pass === 0) store.acceptInvite(viewer, "old-invitation-code");
      assert.equal(store.member("company", viewer.id), "employee");
    } finally {
      store.close();
    }
  }
  const check = new DatabaseSync(path);
  assert.deepEqual(check.prepare("PRAGMA foreign_key_check").all(), []);
  check.exec("PRAGMA foreign_keys=ON");
  check
    .prepare("DELETE FROM members WHERE companyId=? AND userId=?")
    .run("company", owner.id);
  assert.equal(
    check.prepare("SELECT COUNT(*) AS n FROM connections").get()?.n,
    0,
  );
  check.close();
});

test("failed migration rolls back without losing legacy rows or disabling foreign keys", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(legacySchema);
    db.prepare("INSERT INTO people VALUES(?,?,?)").run(
      owner.id,
      owner.email,
      owner.name,
    );
    db.prepare("INSERT INTO companies VALUES(?,?)").run(
      "company",
      JSON.stringify(profile),
    );
    db.exec("INSERT INTO members VALUES('company','owner',NULL)");
    assert.throws(() => migrateRoles(db), /NOT NULL/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM members").get()?.n, 1);
    assert.equal(
      db
        .prepare("PRAGMA table_info(invitations)")
        .all()
        .some((c) => c.name === "role"),
      false,
    );
    assert.equal(db.prepare("PRAGMA foreign_keys").get()?.foreign_keys, 1);
    assert.equal(db.isTransaction, false);
  } finally {
    db.close();
  }
});
