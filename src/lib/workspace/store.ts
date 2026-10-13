import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type {
  CompanyProfile,
  Conversation,
  ConversationSummary,
  MemoryNote,
  MemorySource,
  SavedMessage,
  WorkspaceSnapshot,
} from "./types.ts";
import { WorkspaceError } from "./validation.ts";

// Single local workspace only. Do not reuse this store as multi-tenant authorization.
export class WorkspaceStore {
  private db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path, { timeout: 5_000 });
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS memory (id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL, updatedAt TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, updatedAt TEXT NOT NULL, lease TEXT, leaseUntil INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS messages (sequence INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, conversationId TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK(role IN ('user', 'assistant')), content TEXT NOT NULL, sources TEXT NOT NULL DEFAULT '[]', createdAt INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS messages_conversation ON messages(conversationId, sequence);
      CREATE INDEX IF NOT EXISTS messages_created ON messages(createdAt);
    `);
  }

  close() {
    this.db.close();
  }

  private transaction<T>(operation: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = operation();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  snapshot(): WorkspaceSnapshot {
    const profile = this.db
      .prepare("SELECT data FROM profile WHERE id = 1")
      .get();
    return {
      profile: profile
        ? (JSON.parse(String(profile.data)) as CompanyProfile)
        : null,
      notes: this.db
        .prepare("SELECT * FROM memory ORDER BY updatedAt DESC")
        .all() as MemoryNote[],
      conversations: this.db
        .prepare(
          "SELECT id, title, updatedAt FROM conversations ORDER BY updatedAt DESC",
        )
        .all() as ConversationSummary[],
    };
  }

  saveProfile(profile: CompanyProfile) {
    this.db
      .prepare(
        "INSERT INTO profile (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data",
      )
      .run(JSON.stringify(profile));
  }

  saveNote(note: { title: string; content: string }, id?: string): MemoryNote {
    return this.transaction(() => {
      if (id && !this.db.prepare("SELECT id FROM memory WHERE id = ?").get(id))
        throw new WorkspaceError("Memory note not found.", 404);
      if (
        !id &&
        Number(
          this.db.prepare("SELECT COUNT(*) AS count FROM memory").get()?.count,
        ) >= 100
      )
        throw new WorkspaceError(
          "This local prototype supports up to 100 memory notes.",
          409,
        );
      const saved = {
        id: id ?? randomUUID(),
        ...note,
        updatedAt: new Date().toISOString(),
      };
      this.db
        .prepare(
          "INSERT INTO memory (id, title, content, updatedAt) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, content=excluded.content, updatedAt=excluded.updatedAt",
        )
        .run(saved.id, saved.title, saved.content, saved.updatedAt);
      return saved;
    });
  }

  deleteNote(id: string) {
    if (!this.db.prepare("DELETE FROM memory WHERE id = ?").run(id).changes)
      throw new WorkspaceError("Memory note not found.", 404);
  }

  conversation(id: string): Conversation {
    const row = this.db
      .prepare("SELECT id, title, updatedAt FROM conversations WHERE id = ?")
      .get(id) as ConversationSummary | undefined;
    if (!row) throw new WorkspaceError("Conversation not found.", 404);
    const messages = this.db
      .prepare(
        "SELECT id, role, content, sources FROM messages WHERE conversationId = ? ORDER BY sequence",
      )
      .all(id)
      .map((message) => ({
        ...message,
        sources: JSON.parse(String(message.sources)),
      })) as SavedMessage[];
    return { ...row, messages };
  }

  beginTurn(content: string, conversationId?: string) {
    return this.transaction(() => {
      if (!this.db.prepare("SELECT id FROM profile WHERE id = 1").get())
        throw new WorkspaceError("Set up your company workspace first.", 409);
      const recent = Number(
        this.db
          .prepare(
            "SELECT COUNT(*) AS count FROM messages WHERE role = 'user' AND createdAt > ?",
          )
          .get(Date.now() - 60_000)?.count,
      );
      if (recent >= 6)
        throw new WorkspaceError(
          "Please wait a minute. This prototype allows six messages per minute to limit costs.",
          429,
        );
      if (
        Number(
          this.db
            .prepare(
              "SELECT COUNT(*) AS count FROM conversations WHERE leaseUntil > ?",
            )
            .get(Date.now())?.count,
        ) >= 2
      )
        throw new WorkspaceError(
          "Two replies are already running. Please wait.",
          429,
        );
      const id = conversationId ?? randomUUID();
      const now = new Date().toISOString();
      if (!conversationId) {
        if (
          Number(
            this.db.prepare("SELECT COUNT(*) AS count FROM conversations").get()
              ?.count,
          ) >= 100
        )
          throw new WorkspaceError(
            "This local prototype has reached its 100-conversation limit.",
            409,
          );
        this.db
          .prepare(
            "INSERT INTO conversations (id, title, updatedAt) VALUES (?, ?, ?)",
          )
          .run(id, content.slice(0, 70), now);
      }
      const conversation = this.conversation(id);
      if (conversation.messages.length >= 500)
        throw new WorkspaceError(
          "This conversation is full. Start a new one.",
          409,
        );
      const lease = randomUUID();
      const acquired = this.db
        .prepare(
          "UPDATE conversations SET lease = ?, leaseUntil = ?, updatedAt = ? WHERE id = ? AND leaseUntil <= ?",
        )
        .run(lease, Date.now() + 120_000, now, id, Date.now());
      if (!acquired.changes)
        throw new WorkspaceError(
          "Avatar is already replying in this conversation. Please wait.",
          409,
        );
      const userMessage: SavedMessage = {
        id: randomUUID(),
        role: "user",
        content,
        sources: [],
      };
      this.db
        .prepare(
          "INSERT INTO messages (id, conversationId, role, content, createdAt) VALUES (?, ?, 'user', ?, ?)",
        )
        .run(userMessage.id, id, content, Date.now());
      return {
        conversationId: id,
        lease,
        userMessage,
        messages: [...conversation.messages, userMessage],
      };
    });
  }

  finishTurn(
    id: string,
    lease: string,
    content: string,
    sources: MemorySource[],
  ): SavedMessage {
    return this.transaction(() => {
      if (
        !this.db
          .prepare(
            "UPDATE conversations SET lease = NULL, leaseUntil = 0, updatedAt = ? WHERE id = ? AND lease = ?",
          )
          .run(new Date().toISOString(), id, lease).changes
      )
        throw new WorkspaceError("This reply expired. Please try again.", 409);
      const message: SavedMessage = {
        id: randomUUID(),
        role: "assistant",
        content,
        sources,
      };
      this.db
        .prepare(
          "INSERT INTO messages (id, conversationId, role, content, sources, createdAt) VALUES (?, ?, 'assistant', ?, ?, ?)",
        )
        .run(message.id, id, content, JSON.stringify(sources), Date.now());
      return message;
    });
  }

  failTurn(id: string, lease: string) {
    this.db
      .prepare(
        "UPDATE conversations SET lease = NULL, leaseUntil = 0 WHERE id = ? AND lease = ?",
      )
      .run(id, lease);
  }
}
