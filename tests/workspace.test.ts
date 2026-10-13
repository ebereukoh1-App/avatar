import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { WorkspaceStore } from "../src/lib/workspace/store.ts";
import {
  boundedHistory,
  retrieveNotes,
} from "../src/lib/workspace/retrieval.ts";
import {
  localRoute,
  readJson,
  requireLocalWorkspace,
} from "../src/lib/workspace/http.ts";
import {
  parseChat,
  parseNote,
  parseProfile,
} from "../src/lib/workspace/validation.ts";
import type { MemoryNote, SavedMessage } from "../src/lib/workspace/types.ts";

const profile = {
  name: "Test workspace",
  description: "Fictional test data",
  timezone: "Africa/Nairobi",
};
function store() {
  const db = new WorkspaceStore(":memory:");
  db.saveProfile(profile);
  return db;
}

test("profile validates and trims fields; invalid timezone rejected", () => {
  assert.equal(parseProfile({ ...profile, name: " Test " }).name, "Test");
  assert.throws(() => parseProfile({ ...profile, timezone: "not/a/timezone" }));
  assert.throws(() => parseProfile({ ...profile, name: " " }));
  assert.throws(() =>
    parseProfile({ ...profile, description: "x".repeat(2001) }),
  );
});

test("memory and messages enforce bounds and types", () => {
  assert.throws(() => parseNote({ title: "A", content: "x".repeat(8001) }));
  assert.throws(() => parseNote({ title: " ", content: "A" }));
  assert.throws(() => parseChat({ message: ["fake"] }));
  assert.throws(() => parseChat({ message: "x".repeat(8001) }));
  assert.throws(() =>
    parseChat({ message: "hi", conversationId: "../../other" }),
  );
  assert.deepEqual(parseChat({ message: " Hi " }), {
    message: "Hi",
    conversationId: undefined,
  });
});

test("memory create, edit and delete; SQL text stays data", () => {
  const db = store();
  try {
    const note = db.saveNote({
      title: "'); DROP TABLE memory;--",
      content: "Friday check-in is at 09:30 EAT.",
    });
    assert.equal(db.snapshot().notes.length, 1);
    db.saveNote(
      { title: "Weekly check-in", content: "Now 10:00 EAT." },
      note.id,
    );
    assert.equal(db.snapshot().notes[0].content, "Now 10:00 EAT.");
    db.deleteNote(note.id);
    assert.deepEqual(db.snapshot().notes, []);
    assert.throws(() => db.deleteNote(note.id));
    assert.throws(() => db.saveNote({ title: "a", content: "b" }, note.id));
  } finally {
    db.close();
  }
});

test("database persists profile, notes, chats and source metadata across reopen", () => {
  const directory = mkdtempSync(join(tmpdir(), "avatar-store-test-"));
  const path = join(directory, "test.sqlite");
  const first = new WorkspaceStore(path);
  first.saveProfile(profile);
  const note = first.saveNote({
    title: "Weekly check-in",
    content: "Friday at 09:30 EAT.",
  });
  const turn = first.beginTurn("When is our check-in?");
  const source = { id: note.id, title: note.title, updatedAt: note.updatedAt };
  first.finishTurn(
    turn.conversationId,
    turn.lease,
    "Friday at 09:30 EAT. [1]",
    [source],
  );
  first.close();
  const second = new WorkspaceStore(path);
  try {
    assert.deepEqual(second.snapshot().profile, profile);
    assert.equal(second.snapshot().notes.length, 1);
    const conversation = second.conversation(turn.conversationId);
    assert.equal(conversation.messages.length, 2);
    assert.deepEqual(conversation.messages[1].sources, [source]);
  } finally {
    second.close();
    rmSync(directory, { recursive: true });
  }
});

test("requires onboarding; unknown conversations are not silently created", () => {
  const db = new WorkspaceStore(":memory:");
  try {
    assert.throws(() => db.beginTurn("hello"), /Set up/);
    db.saveProfile(profile);
    assert.throws(() => db.beginTurn("hello", "missing"), /not found/);
    assert.equal(db.snapshot().conversations.length, 0);
  } finally {
    db.close();
  }
});

test("in-flight replies cannot overlap; failed replies keep only the user question", () => {
  const db = store();
  try {
    const turn = db.beginTurn("First");
    assert.throws(
      () => db.beginTurn("Second", turn.conversationId),
      /already replying/,
    );
    assert.equal(db.conversation(turn.conversationId).messages.length, 1);
    db.failTurn(turn.conversationId, "wrong-lease");
    assert.throws(
      () => db.beginTurn("Second", turn.conversationId),
      /already replying/,
    );
    db.failTurn(turn.conversationId, turn.lease);
    const next = db.beginTurn("Try again", turn.conversationId);
    assert.throws(() =>
      db.finishTurn(next.conversationId, "wrong-lease", "Not saved", []),
    );
    db.finishTurn(next.conversationId, next.lease, "Saved reply", []);
    assert.equal(db.conversation(turn.conversationId).messages.length, 3);
  } finally {
    db.close();
  }
});

test("two simultaneous replies and six requests per minute are the prototype limits", () => {
  const db = store();
  try {
    const a = db.beginTurn("A");
    const b = db.beginTurn("B");
    assert.throws(() => db.beginTurn("C"), /Two replies/);
    db.failTurn(a.conversationId, a.lease);
    db.failTurn(b.conversationId, b.lease);
    for (let index = 0; index < 4; index++) {
      const turn = db.beginTurn("Another", a.conversationId);
      db.failTurn(turn.conversationId, turn.lease);
    }
    assert.throws(() => db.beginTurn("Over limit"), /six messages/);
  } finally {
    db.close();
  }
});

test("memory cannot grow past the prototype cap", () => {
  const db = store();
  try {
    for (let index = 0; index < 100; index++)
      db.saveNote({ title: String(index), content: "Test" });
    assert.throws(
      () => db.saveNote({ title: "Over limit", content: "Test" }),
      /100 memory/,
    );
    const existing = db.snapshot().notes[0];
    db.saveNote({ title: "Can still edit", content: "Updated" }, existing.id);
    assert.equal(db.snapshot().notes.length, 100);
  } finally {
    db.close();
  }
});

test("retrieval ranks title matches and does not attach irrelevant notes", () => {
  const notes: MemoryNote[] = [
    {
      id: "a",
      title: "Weekly check-in",
      content: "Friday at 09:30 EAT",
      updatedAt: "2026-10-13",
    },
    {
      id: "b",
      title: "Equipment",
      content: "Laptop process",
      updatedAt: "2026-10-13",
    },
  ];
  assert.deepEqual(
    retrieveNotes(notes, "When is our weekly check-in?").map((note) => note.id),
    ["a"],
  );
  assert.deepEqual(retrieveNotes(notes, "What is our leave policy?"), []);
  assert.deepEqual(retrieveNotes(notes, "and the company"), []);
});

test("retrieval bounds sources and context; multilingual words work", () => {
  const notes = Array.from({ length: 8 }, (_, index) => ({
    id: String(index),
    title: "Mkutano meeting",
    content: "x".repeat(8000),
    updatedAt: "2026-10-13",
  }));
  const result = retrieveNotes(notes, "Mkutano");
  assert.ok(result.length <= 4);
  assert.equal(
    result.reduce((sum, note) => sum + note.content.length, 0),
    12000,
  );
});

test("long conversation context is bounded to recent turns", () => {
  const messages: SavedMessage[] = Array.from({ length: 60 }, (_, index) => ({
    id: String(index),
    role: index % 2 ? "assistant" : "user",
    content: "x".repeat(4000),
    sources: [],
  }));
  const result = boundedHistory(messages);
  assert.equal(result.length, 8);
  assert.equal(result.at(-1)?.id, "59");
  assert.equal(
    boundedHistory(
      messages.map((message) => ({ ...message, content: "short" })),
    ).length,
    24,
  );
});

test("production, remote hosts, and cross-site requests fail closed", () => {
  assert.throws(
    () =>
      requireLocalWorkspace(
        new Request("http://localhost:3000/api/workspace"),
        "production",
      ),
    /disabled in production/,
  );
  assert.throws(() =>
    requireLocalWorkspace(
      new Request("http://attacker.example/api/workspace"),
      "development",
    ),
  );
  assert.throws(() =>
    requireLocalWorkspace(
      new Request("http://localhost:3000/api/workspace", {
        headers: { Origin: "https://attacker.example" },
      }),
      "development",
    ),
  );
  assert.throws(() =>
    requireLocalWorkspace(
      new Request("http://localhost:3000/api/workspace", {
        headers: { "sec-fetch-site": "cross-site" },
      }),
      "development",
    ),
  );
  assert.doesNotThrow(() =>
    requireLocalWorkspace(
      new Request("http://localhost:3000/api/workspace", {
        headers: { Origin: "http://localhost:3000" },
      }),
      "development",
    ),
  );
});

test("request body limits do not trust content-length", async () => {
  const request = (body: string) =>
    new Request("http://localhost:3000/api/workspace", {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json", "Content-Length": "1" },
    });
  await assert.rejects(
    readJson(request(JSON.stringify({ message: "x".repeat(40000) }))),
    /too large/,
  );
  await assert.rejects(readJson(request("invalid")), /valid JSON/);
  await assert.rejects(
    readJson(
      new Request("http://localhost:3000", { method: "POST", body: "plain" }),
    ),
    /application\/json/,
  );
  assert.deepEqual(await readJson(request('{"name":"Test"}')), {
    name: "Test",
  });
});

test("local API errors have safe messages and no-store headers", async () => {
  const response = await localRoute(
    new Request("http://other.example"),
    () => ({ secret: "never expose" }),
  );
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.json()).secret, undefined);
});
