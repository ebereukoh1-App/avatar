import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { TenantStore } from "../src/lib/tenancy/store.ts";
import { CompanyAccess } from "../src/lib/tenancy/workspace.ts";
import { WorkspaceStore } from "../src/lib/workspace/store.ts";
import { KnowledgeStore } from "../src/lib/knowledge/store.ts";
import { GmailClient } from "../src/lib/connectors/gmail.ts";
import {
  AUDIT_PAGE_SIZE,
  parseAuditQuery,
  safeAuditDetails,
} from "../src/lib/tenancy/audit.ts";

const person = (id: string) => ({ id, name: id, email: `${id}@example.test` });
const profile = {
  name: "Fictional audit company",
  description: "Test only",
  timezone: "Africa/Nairobi",
};
const tokens = {
  accessToken: "SECRET_ACCESS_TOKEN",
  refreshToken: "SECRET_REFRESH_TOKEN",
  expiresAt: Date.now() + 3600_000,
};
const draft = {
  to: "secret-recipient@example.test",
  subject: "SECRET_SUBJECT",
  body: "SECRET_BODY",
};
const config = {
  clientId: "fake",
  clientSecret: "fake",
  redirectUri: "http://localhost:3000/api/connectors/gmail/callback",
};
function fixture(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "avatar-audit-"));
  const path = join(directory, "tenants.sqlite");
  const store = new TenantStore(path, randomBytes(32).toString("base64"));
  const db = new DatabaseSync(path);
  const company = store.createCompany(person("owner"), profile);
  for (const [id, role] of [
    ["admin", "admin"],
    ["employee", "employee"],
    ["viewer", "viewer"],
  ] as const)
    store.acceptInvite(
      person(id),
      store.invite(company, "owner", person(id).email, role),
    );
  const other = store.createCompany(person("outsider"), profile);
  t.after(() => {
    db.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const history = (category = "All", actor = "owner") =>
    store.auditHistory(company, actor, new URLSearchParams({ category }));
  return { store, db, company, other, history };
}
function memoryFixture(t: TestContext, store: TenantStore, company: string) {
  const memory = new WorkspaceStore(":memory:");
  const chats = new WorkspaceStore(":memory:");
  const knowledge = new KnowledgeStore(":memory:");
  t.after(() => {
    memory.close();
    chats.close();
    knowledge.close();
  });
  return {
    access: new CompanyAccess(
      store,
      company,
      "employee",
      memory,
      chats,
      knowledge,
    ),
    memory,
    knowledge,
  };
}
function denyEvent(db: DatabaseSync, event: string, phase?: string) {
  // Test-only trusted constants, never used for runtime SQL.
  db.exec(
    `CREATE TRIGGER deny_audit BEFORE INSERT ON audit WHEN NEW.event='${event}'${phase ? ` AND json_extract(NEW.details,'$.phase')='${phase}'` : ""} BEGIN SELECT RAISE(ABORT, 'test audit unavailable'); END;`,
  );
}

test("audit filters reject unbounded, repeated, forged and malformed parameters", () => {
  assert.deepEqual(parseAuditQuery(new URLSearchParams()), { category: "All" });
  assert.deepEqual(
    parseAuditQuery(new URLSearchParams("category=Team&before=42")),
    { category: "Team", before: 42 },
  );
  for (const query of [
    "limit=99999",
    "userId=employee",
    "companyId=other",
    "before=0",
    "before=-1",
    "before=1.5",
    "before=1e4",
    "before=9007199254740992",
    "before=",
    "category=unknown",
    "category=All&category=Team",
    "before=1&before=2",
    "before=1%20OR%201=1",
  ])
    assert.throws(
      () => parseAuditQuery(new URLSearchParams(query)),
      /Invalid audit/,
    );
});

test("audit history is restricted to current managers in the selected company", (t) => {
  const { store, company, other, history } = fixture(t);
  assert.ok(history().entries.length);
  assert.ok(history("Team", "admin").entries.length);
  for (const actor of ["employee", "viewer", "outsider"])
    assert.throws(
      () => store.auditHistory(company, actor),
      /Only the company owner|not found/,
    );
  assert.throws(() => store.auditHistory(other, "owner"), /not found/);
  store.changeMemberRole(company, "owner", "admin", "employee", "admin");
  assert.throws(() => history("All", "admin"), /Only the company owner/);
  store.removeMember(company, "owner", "admin");
  assert.throws(() => history("All", "admin"), /not found/);
});

test("company audit never exposes another person's Gmail events or email contents", (t) => {
  const { store, db, company, history } = fixture(t);
  for (const user of ["owner", "admin", "employee"]) {
    store.connect(company, user, person(user).email, tokens);
    const action = store.propose(company, user, draft);
    store.reject(company, user, action.id);
  }
  for (const user of ["owner", "admin"]) {
    const entries = history("My Gmail", user).entries;
    assert.equal(entries.length, 3);
    assert.ok(entries.every((entry) => entry.actorId === user));
    assert.ok(
      history("All", user)
        .entries.filter(
          (entry) =>
            entry.event.startsWith("email.") ||
            entry.event.startsWith("gmail."),
        )
        .every((entry) => entry.actorId === user),
    );
  }
  const raw = JSON.stringify(db.prepare("SELECT * FROM audit").all());
  for (const value of [
    tokens.accessToken,
    tokens.refreshToken,
    draft.to,
    draft.subject,
    draft.body,
  ])
    assert.ok(!raw.includes(value));
});

test("unknown legacy events are hidden; old details and action IDs are projected safely", (t) => {
  const { db, company, history } = fixture(t);
  const insert = db.prepare(
    "INSERT INTO audit(companyId,userId,event,at,actionId,details) VALUES(?,?,?,?,?,?)",
  );
  insert.run(
    company,
    "employee",
    "gmail.future_private",
    new Date().toISOString(),
    "SECRET",
    '{"body":"SECRET"}',
  );
  insert.run(
    company,
    "employee",
    "member.role_changed",
    new Date().toISOString(),
    "SECRET",
    JSON.stringify({
      targetId: "employee",
      role: "viewer",
      previousRole: "employee",
      body: "SECRET",
      accessToken: "SECRET",
      operationId: "<script>",
    }),
  );
  insert.run(
    company,
    "employee",
    "company.updated",
    new Date().toISOString(),
    null,
    "invalid JSON",
  );
  const entries = history().entries;
  assert.ok(!JSON.stringify(entries).includes("SECRET"));
  assert.deepEqual(
    entries.find((entry) => entry.event === "member.role_changed")?.details,
    { targetId: "employee", role: "viewer", previousRole: "employee" },
  );
  assert.equal(entries[0].actionId, null);
  assert.deepEqual(
    safeAuditDetails({
      role: "superadmin",
      phase: "SECRET",
      reason: "SECRET",
      sourceId: "../../secrets",
    }),
    {},
  );
});

test("keyset pages filter before limiting and remain stable when newer events arrive", (t) => {
  const { store, company, other, history } = fixture(t);
  for (let n = 0; n < 65; n++) store.saveProfile(company, "owner", profile);
  for (let n = 0; n < 30; n++) store.saveProfile(other, "outsider", profile);
  store.connect(company, "employee", person("employee").email, tokens);
  const first = history("Company");
  assert.equal(first.entries.length, AUDIT_PAGE_SIZE);
  assert.ok(first.nextCursor);
  store.saveProfile(company, "owner", profile);
  const entries = [...first.entries];
  let cursor: number | null = first.nextCursor;
  while (cursor) {
    const page = store.auditHistory(
      company,
      "owner",
      new URLSearchParams({ category: "Company", before: String(cursor) }),
    );
    entries.push(...page.entries);
    cursor = page.nextCursor;
  }
  assert.equal(entries.length, 66);
  assert.equal(new Set(entries.map((entry) => entry.id)).size, 66);
  assert.ok(
    entries.every(
      (entry, index) =>
        entry.actorId === "owner" &&
        (!index || entries[index - 1].id > entry.id),
    ),
  );
});

test("repeated invitation acceptance by an existing member does not invent another join", (t) => {
  const { store, company, history } = fixture(t);
  const before = history("Team").entries.filter(
    (entry) => entry.event === "member.joined",
  ).length;
  store.acceptInvite(
    person("employee"),
    store.invite(company, "owner", person("employee").email),
  );
  assert.equal(
    history("Team").entries.filter((entry) => entry.event === "member.joined")
      .length,
    before,
  );
});

test("mail changes roll back atomically when their audit write fails", (t) => {
  const { store, db, company, history } = fixture(t);
  denyEvent(db, "gmail.connected");
  assert.throws(
    () => store.connect(company, "owner", person("owner").email, tokens),
    /audit unavailable/,
  );
  assert.equal(store.connection(company, "owner"), null);
  db.exec("DROP TRIGGER deny_audit");
  store.connect(company, "owner", person("owner").email, tokens);
  denyEvent(db, "email.proposed");
  assert.throws(
    () => store.propose(company, "owner", draft),
    /audit unavailable/,
  );
  assert.equal(store.actions(company, "owner").length, 0);
  db.exec("DROP TRIGGER deny_audit");
  const action = store.propose(company, "owner", draft);
  denyEvent(db, "email.approved_and_claimed");
  assert.throws(
    () => store.claimSend(company, "owner", action.id, action.digest),
    /audit unavailable/,
  );
  assert.equal(store.action(company, "owner", action.id).status, "pending");
  db.exec("DROP TRIGGER deny_audit");
  denyEvent(db, "email.rejected");
  assert.throws(
    () => store.reject(company, "owner", action.id),
    /audit unavailable/,
  );
  assert.equal(store.action(company, "owner", action.id).status, "pending");
  db.exec("DROP TRIGGER deny_audit");
  denyEvent(db, "gmail.disconnected");
  assert.throws(() => store.disconnect(company, "owner"), /audit unavailable/);
  assert.ok(store.connection(company, "owner"));
  assert.equal(store.action(company, "owner", action.id).status, "pending");
  assert.ok(
    !history("My Gmail").entries.some(
      (entry) => entry.event === "email.cancelled",
    ),
  );
});

test("send results are atomic, scoped and do not log ghost or duplicate outcomes", (t) => {
  const { store, db, company, history } = fixture(t);
  store.connect(company, "owner", person("owner").email, tokens);
  const action = store.propose(company, "owner", draft);
  store.claimSend(company, "owner", action.id, action.digest);
  denyEvent(db, "email.sent");
  assert.throws(
    () =>
      store.finishSend(
        company,
        "owner",
        action.id,
        "sent",
        "provider-id",
        null,
      ),
    /audit unavailable/,
  );
  assert.equal(store.action(company, "owner", action.id).status, "sending");
  db.exec("DROP TRIGGER deny_audit");
  store.finishSend(company, "employee", action.id, "sent", "wrong", null);
  store.finishSend(company, "owner", "missing", "sent", "wrong", null);
  store.finishSend(company, "owner", action.id, "sent", "provider-id", null);
  store.finishSend(company, "owner", action.id, "sent", "provider-id", null);
  store.finishSend(
    company,
    "owner",
    action.id,
    "uncertain",
    null,
    "late error",
  );
  assert.equal(store.action(company, "owner", action.id).status, "sent");
  assert.equal(
    history("My Gmail").entries.filter((entry) => entry.event === "email.sent")
      .length,
    1,
  );
  assert.ok(
    !history("My Gmail").entries.some(
      (entry) => entry.event === "email.uncertain",
    ),
  );
});

test("interrupted sends and permission cancellations have one truthful private audit event", (t) => {
  const { store, db, company, history } = fixture(t);
  store.connect(company, "owner", person("owner").email, tokens);
  const action = store.propose(company, "owner", draft);
  store.claimSend(company, "owner", action.id, action.digest);
  db.prepare("UPDATE actions SET startedAt=0 WHERE id=?").run(action.id);
  store.actions(company, "owner");
  store.actions(company, "owner");
  const uncertain = history("My Gmail").entries.filter(
    (entry) => entry.event === "email.uncertain",
  );
  assert.equal(uncertain.length, 1);
  assert.equal(uncertain[0].details.reason, "process_interrupted");
  assert.equal(uncertain[0].actorName, "System");
  assert.equal(uncertain[0].actorId, null);
  store.connect(company, "admin", person("admin").email, tokens);
  const cancelled = store.propose(company, "admin", draft);
  store.changeMemberRole(company, "owner", "admin", "viewer", "admin");
  assert.equal(store.action(company, "admin", cancelled.id).status, "rejected");
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM audit WHERE event='email.cancelled' AND actionId=?",
      )
      .get(cancelled.id)?.n,
    1,
  );
  assert.ok(!JSON.stringify(history()).includes(cancelled.id));
});

test("memory writes log intent and outcomes without note or document content", (t) => {
  const { store, db, company, history } = fixture(t);
  const { access } = memoryFixture(t, store, company);
  const note = access.saveNote({
    title: "SECRET_TITLE",
    content: "SECRET_DOCUMENT",
  });
  access.deleteNote(note.id);
  assert.throws(() => access.deleteNote("missing"), /not found/);
  const source = access.startSource({
    kind: "file",
    title: "SECRET_FILENAME",
    locator: "SECRET_LOCATOR",
    sourceKey: "SECRET_KEY",
    crawl: false,
  });
  access.completeSource(source.id, source.lease, {
    pages: [
      { text: "SECRET_DOCUMENT", label: "Page 1", locator: "SECRET_LOCATOR" },
    ],
  });
  access.enableSource(source.id, true);
  access.enableSource(source.id, false);
  access.deleteSource(source.id);
  const entries = history("Memory").entries;
  assert.equal(entries.length, 16);
  assert.equal(
    entries.filter((entry) => entry.details.phase === "failed").length,
    1,
  );
  for (const end of entries.filter(
    (entry) => entry.details.phase !== "started",
  ))
    assert.ok(
      entries.some(
        (entry) =>
          entry.details.operationId === end.details.operationId &&
          entry.details.phase === "started",
      ),
    );
  assert.ok(
    !JSON.stringify(db.prepare("SELECT * FROM audit").all()).includes("SECRET"),
  );
  assert.ok(
    entries.some(
      (entry) =>
        entry.event === "memory.import_started" &&
        entry.details.sourceId === source.id,
    ),
  );
  assert.ok(
    entries.some(
      (entry) =>
        entry.event === "memory.note_saved" && entry.details.noteId === note.id,
    ),
  );
});

test("stale import failure callbacks are logged as unchanged, not a source failure", (t) => {
  const { store, company, history } = fixture(t);
  const { access } = memoryFixture(t, store, company);
  const source = access.startSource({
    kind: "file",
    title: "Test",
    locator: "test.md",
    sourceKey: "file:test",
    crawl: false,
  });
  access.completeSource(source.id, source.lease, {
    pages: [{ text: "Test content", label: "Page 1", locator: "test.md" }],
  });
  assert.equal(
    access.failSource(source.id, source.lease, "Late callback"),
    false,
  );
  assert.equal(access.source(source.id).status, "review");
  assert.equal(history("Memory").entries[0].details.phase, "unchanged");
});

test("Gmail rejects zero or negative refreshed token lifetimes before any mailbox request", async (t) => {
  const { store, company } = fixture(t);
  for (const expiry of [0, -10]) {
    store.connect(company, "owner", person("owner").email, {
      ...tokens,
      expiresAt: 0,
    });
    let calls = 0;
    const client = new GmailClient(
      store,
      company,
      "owner",
      config,
      async () => {
        calls++;
        return Response.json({ access_token: "fake", expires_in: expiry });
      },
    );
    await assert.rejects(() => client.read("message"), /Reconnect Gmail/);
    assert.equal(calls, 1);
  }
});

test("memory fails closed before mutation if audit intent cannot be recorded", (t) => {
  const { store, db, company } = fixture(t);
  const { access, memory } = memoryFixture(t, store, company);
  denyEvent(db, "memory.note_saved", "started");
  assert.throws(
    () => access.saveNote({ title: "Test", content: "Test only" }),
    /audit unavailable/,
  );
  assert.equal(memory.snapshot().notes.length, 0);
});

test("a cross-database outcome failure preserves intent and warns against retry", (t) => {
  const { store, db, company, history } = fixture(t);
  const { access, memory } = memoryFixture(t, store, company);
  denyEvent(db, "memory.note_saved", "completed");
  assert.throws(
    () => access.saveNote({ title: "Test", content: "Test only" }),
    /may have been saved/,
  );
  assert.equal(memory.snapshot().notes.length, 1);
  assert.deepEqual(
    history("Memory").entries.map((entry) => entry.details.phase),
    ["started"],
  );
});

test("Gmail reads log safe outcomes with mocked providers, including failed requests", async (t) => {
  const { store, db, company, history } = fixture(t);
  store.connect(company, "owner", person("owner").email, tokens);
  const client = new GmailClient(store, company, "owner", config, async () =>
    Response.json({ id: "message", snippet: "SECRET_INBOUND" }),
  );
  assert.equal((await client.read("message")).text, "SECRET_INBOUND");
  const failed = new GmailClient(store, company, "owner", config, async () => {
    throw new Error("SECRET_PROVIDER_ERROR");
  });
  await assert.rejects(
    () => failed.search("SECRET_QUERY"),
    /SECRET_PROVIDER_ERROR/,
  );
  const entries = history("My Gmail").entries;
  assert.ok(
    entries.some(
      (entry) =>
        entry.event === "gmail.read" && entry.details.phase === "completed",
    ),
  );
  assert.ok(
    entries.some(
      (entry) =>
        entry.event === "gmail.search" && entry.details.phase === "failed",
    ),
  );
  assert.ok(
    !JSON.stringify(db.prepare("SELECT * FROM audit").all()).includes("SECRET"),
  );
  denyEvent(db, "gmail.read", "started");
  let calls = 0;
  const guarded = new GmailClient(store, company, "owner", config, async () => {
    calls++;
    return Response.json({});
  });
  await assert.rejects(() => guarded.read("message"), /audit unavailable/);
  assert.equal(calls, 0);
});
