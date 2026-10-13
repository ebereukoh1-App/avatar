import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { WorkspaceError } from "../workspace/validation.ts";
import { chunkPages, MAX_SOURCE_CHARACTERS, MAX_SOURCES } from "./types.ts";
import type {
  ExtractedSource,
  KnowledgeChunk,
  KnowledgeSource,
  SourceDetail,
  SourceKind,
} from "./types.ts";

// One instance/database per company. Access is always mediated by CompanyAccess.
export class KnowledgeStore {
  private db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path, { timeout: 5000 });
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS sources(id TEXT PRIMARY KEY, sourceKey TEXT UNIQUE NOT NULL,kind TEXT NOT NULL,title TEXT NOT NULL,locator TEXT NOT NULL,status TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 0,createdBy TEXT NOT NULL,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL,characters INTEGER NOT NULL DEFAULT 0,chunks INTEGER NOT NULL DEFAULT 0,pages INTEGER NOT NULL DEFAULT 0,crawl INTEGER NOT NULL DEFAULT 0,warning TEXT,error TEXT,lease TEXT,startedAt INTEGER);
      CREATE TABLE IF NOT EXISTS chunks(id TEXT PRIMARY KEY,sourceId TEXT REFERENCES sources(id) ON DELETE CASCADE,ordinal INTEGER NOT NULL,title TEXT NOT NULL,content TEXT NOT NULL,locator TEXT NOT NULL,page INTEGER);
      CREATE INDEX IF NOT EXISTS source_chunks ON chunks(sourceId,ordinal);
      CREATE TABLE IF NOT EXISTS imports(at INTEGER NOT NULL);
    `);
  }
  close() {
    this.db.close();
  }
  private tx<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  private expire() {
    this.db
      .prepare(
        "UPDATE sources SET status='failed',enabled=0,lease=NULL,error='Import interrupted. Re-upload the document or refresh the website.' WHERE status='processing' AND startedAt<?",
      )
      .run(Date.now() - 90_000);
  }
  sources(): KnowledgeSource[] {
    this.expire();
    return this.db
      .prepare("SELECT id FROM sources ORDER BY updatedAt DESC")
      .all()
      .map((row) => this.source(String(row.id)));
  }
  source(id: string): KnowledgeSource {
    const row = this.db
      .prepare(
        "SELECT id,kind,title,locator,status,enabled,createdBy,createdAt,updatedAt,characters,chunks,pages,crawl,warning,error FROM sources WHERE id=?",
      )
      .get(id);
    if (!row) throw new WorkspaceError("Memory source not found.", 404);
    return {
      ...row,
      enabled: Boolean(row.enabled),
      crawl: Boolean(row.crawl),
    } as KnowledgeSource;
  }
  detail(id: string): SourceDetail {
    this.expire();
    return {
      ...this.source(id),
      excerpts: this.db
        .prepare(
          "SELECT c.id,c.sourceId,c.title,c.content,c.locator,c.page,s.updatedAt FROM chunks c JOIN sources s ON s.id=c.sourceId WHERE c.sourceId=? ORDER BY ordinal",
        )
        .all(id)
        .map((row) => ({
          ...row,
          page: row.page ?? undefined,
        })) as KnowledgeChunk[],
    };
  }
  start(
    input: {
      kind: SourceKind;
      title: string;
      locator: string;
      sourceKey: string;
      crawl: boolean;
      createdBy: string;
    },
    refreshId?: string,
  ) {
    return this.tx(() => {
      this.expire();
      this.db
        .prepare("DELETE FROM imports WHERE at<?")
        .run(Date.now() - 3600_000);
      if (
        Number(this.db.prepare("SELECT COUNT(*) AS n FROM imports").get()?.n) >=
        30
      )
        throw new WorkspaceError(
          "This company has reached its 30 imports per hour limit. Try later.",
          429,
        );
      if (
        Number(
          this.db
            .prepare(
              "SELECT COUNT(*) AS n FROM sources WHERE status='processing'",
            )
            .get()?.n,
        ) >= 2
      )
        throw new WorkspaceError(
          "Two imports are already running. Please wait.",
          429,
        );
      const previous = refreshId
        ? this.source(refreshId)
        : this.db
            .prepare("SELECT id,status FROM sources WHERE sourceKey=?")
            .get(input.sourceKey);
      if (previous && previous.status !== "failed" && !refreshId)
        throw new WorkspaceError(
          "This source is already in the library. Use Refresh for a website, or remove the existing document before re-importing it.",
          409,
        );
      if (previous?.status === "processing")
        throw new WorkspaceError("This source is already importing.", 409);
      if (
        !previous &&
        Number(this.db.prepare("SELECT COUNT(*) AS n FROM sources").get()?.n) >=
          MAX_SOURCES
      )
        throw new WorkspaceError(
          `This prototype supports ${MAX_SOURCES} sources per company. Remove one first.`,
          409,
        );
      const id = previous?.id ? String(previous.id) : randomUUID(),
        lease = randomUUID(),
        now = new Date().toISOString();
      this.db
        .prepare(
          "INSERT INTO sources(id,sourceKey,kind,title,locator,status,createdBy,createdAt,updatedAt,crawl,lease,startedAt) VALUES(?,?,?,?,?,'processing',?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status='processing',enabled=0,error=NULL,warning=NULL,lease=excluded.lease,startedAt=excluded.startedAt,updatedAt=excluded.updatedAt",
        )
        .run(
          id,
          input.sourceKey,
          input.kind,
          input.title,
          input.locator,
          input.createdBy,
          now,
          now,
          Number(input.crawl),
          lease,
          Date.now(),
        );
      this.db.prepare("INSERT INTO imports(at) VALUES(?)").run(Date.now());
      return { id, lease };
    });
  }
  complete(id: string, lease: string, extracted: ExtractedSource) {
    this.tx(() => {
      const row = this.db
        .prepare(
          "SELECT title,locator FROM sources WHERE id=? AND lease=? AND status='processing'",
        )
        .get(id, lease);
      if (!row)
        throw new WorkspaceError("This import was removed or superseded.", 409);
      const characters = extracted.pages.reduce((n, p) => n + p.text.length, 0);
      if (characters > MAX_SOURCE_CHARACTERS)
        throw new WorkspaceError(
          "Source exceeds 200,000 extracted characters. Split it into smaller documents.",
          413,
        );
      const chunks = chunkPages(extracted.pages);
      if (!chunks.length)
        throw new WorkspaceError(
          "No readable text was found. Scans need OCR first; dynamic websites may need a text export.",
          422,
        );
      this.db.prepare("DELETE FROM chunks WHERE sourceId=?").run(id);
      chunks.forEach((chunk, i) =>
        this.db
          .prepare(
            "INSERT INTO chunks(id,sourceId,ordinal,title,content,locator,page) VALUES(?,?,?,?,?,?,?)",
          )
          .run(
            randomUUID(),
            id,
            i,
            `${String(row.title)} · ${chunk.label}`.slice(0, 300),
            chunk.content,
            chunk.locator || String(row.locator),
            chunk.page ?? null,
          ),
      );
      this.db
        .prepare(
          "UPDATE sources SET status='review',enabled=0,characters=?,chunks=?,pages=?,warning=?,error=NULL,updatedAt=?,lease=NULL WHERE id=?",
        )
        .run(
          characters,
          chunks.length,
          extracted.pages.length,
          extracted.warning ?? null,
          new Date().toISOString(),
          id,
        );
    });
    return this.source(id);
  }
  fail(id: string, lease: string, error: string) {
    return Boolean(
      this.db
        .prepare(
          "UPDATE sources SET status='failed',enabled=0,error=?,lease=NULL WHERE id=? AND lease=?",
        )
        .run(error.slice(0, 300), id, lease).changes,
    );
  }
  enable(id: string, enabled: boolean) {
    const source = this.source(id);
    if (!["ready", "review"].includes(source.status))
      throw new WorkspaceError(
        "Wait for a successful import before using this source.",
        409,
      );
    this.db
      .prepare("UPDATE sources SET enabled=?,status=?,updatedAt=? WHERE id=?")
      .run(
        Number(enabled),
        enabled ? "ready" : "review",
        new Date().toISOString(),
        id,
      );
    return this.source(id);
  }
  remove(id: string) {
    if (!this.db.prepare("DELETE FROM sources WHERE id=?").run(id).changes)
      throw new WorkspaceError("Memory source not found.", 404);
  }
  retrievalNotes(): KnowledgeChunk[] {
    return this.db
      .prepare(
        "SELECT c.id,c.sourceId,c.title,c.content,c.locator,c.page,s.updatedAt FROM chunks c JOIN sources s ON s.id=c.sourceId WHERE s.enabled=1 AND s.status='ready' ORDER BY s.updatedAt DESC,c.ordinal",
      )
      .all()
      .map((row) => ({
        ...row,
        page: row.page ?? undefined,
      })) as KnowledgeChunk[];
  }
}
