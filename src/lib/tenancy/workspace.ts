import type { TenantStore } from "./store.ts";
import type { WorkspaceStore } from "../workspace/store.ts";
import type { CompanyProfile, MemorySource } from "../workspace/types.ts";
import type { CompanyWorkspace } from "./types.ts";
import type { KnowledgeStore } from "../knowledge/store.ts";
import type { MemoryAuditEvent } from "./audit.ts";

// Separate company memory databases and employee chat databases provide an
// additional isolation boundary. Every operation still re-checks membership.
export class CompanyAccess {
  private registry: TenantStore;
  readonly companyId: string;
  readonly userId: string;
  private memory: WorkspaceStore;
  private chats: WorkspaceStore;
  private knowledge: KnowledgeStore;
  constructor(
    registry: TenantStore,
    companyId: string,
    userId: string,
    memory: WorkspaceStore,
    chats: WorkspaceStore,
    knowledge: KnowledgeStore,
  ) {
    this.registry = registry;
    this.companyId = companyId;
    this.userId = userId;
    this.memory = memory;
    this.chats = chats;
    this.knowledge = knowledge;
  }
  private check(owner = false) {
    return this.registry.member(this.companyId, this.userId, owner);
  }
  requireWrite() {
    this.registry.requireContributor(this.companyId, this.userId);
  }
  private audit<T>(
    event: MemoryAuditEvent,
    operation: () => T,
    details: Record<string, string> = {},
  ) {
    return this.registry.auditedMemory(
      this.companyId,
      this.userId,
      event,
      operation,
      details,
    );
  }
  snapshot(): CompanyWorkspace {
    const role = this.check();
    return {
      companyId: this.companyId,
      role,
      profile: this.registry.profile(this.companyId, this.userId),
      notes: this.memory.snapshot().notes,
      conversations: this.chats.snapshot().conversations,
      sources: this.knowledge.sources(),
    };
  }
  saveProfile(profile: CompanyProfile) {
    this.registry.saveProfile(this.companyId, this.userId, profile);
  }
  saveNote(note: { title: string; content: string }, id?: string) {
    this.requireWrite();
    return this.audit(
      "memory.note_saved",
      () => this.memory.saveNote(note, id),
      id ? { noteId: id } : {},
    );
  }
  deleteNote(id: string) {
    this.requireWrite();
    this.audit("memory.note_removed", () => this.memory.deleteNote(id), {
      noteId: id,
    });
  }
  conversation(id: string) {
    this.check();
    return this.chats.conversation(id);
  }
  beginTurn(content: string, id?: string) {
    this.check();
    this.chats.saveProfile(this.registry.profile(this.companyId, this.userId));
    return this.chats.beginTurn(content, id);
  }
  finishTurn(
    id: string,
    lease: string,
    content: string,
    sources: MemorySource[],
  ) {
    this.check();
    return this.chats.finishTurn(id, lease, content, sources);
  }
  failTurn(id: string, lease: string) {
    this.chats.failTurn(id, lease);
  }
  retrievalNotes() {
    this.check();
    return [
      ...this.memory.snapshot().notes,
      ...this.knowledge.retrievalNotes(),
    ];
  }
  source(id: string) {
    this.check();
    return this.knowledge.source(id);
  }
  sourceDetail(id: string) {
    this.check();
    return this.knowledge.detail(id);
  }
  startSource(
    input: Omit<Parameters<KnowledgeStore["start"]>[0], "createdBy">,
    refreshId?: string,
  ) {
    this.requireWrite();
    return this.audit(
      "memory.import_started",
      () =>
        this.knowledge.start({ ...input, createdBy: this.userId }, refreshId),
      refreshId ? { sourceId: refreshId } : {},
    );
  }
  completeSource(...args: Parameters<KnowledgeStore["complete"]>) {
    this.requireWrite();
    return this.audit(
      "memory.import_completed",
      () => this.knowledge.complete(...args),
      { sourceId: args[0] },
    );
  }
  failSource(...args: Parameters<KnowledgeStore["fail"]>) {
    this.requireWrite();
    return this.audit(
      "memory.import_failed",
      () => this.knowledge.fail(...args),
      { sourceId: args[0] },
    );
  }
  enableSource(id: string, enabled: boolean) {
    this.requireWrite();
    return this.audit(
      enabled ? "memory.source_enabled" : "memory.source_paused",
      () => this.knowledge.enable(id, enabled),
      { sourceId: id },
    );
  }
  deleteSource(id: string) {
    this.requireWrite();
    this.audit("memory.source_removed", () => this.knowledge.remove(id), {
      sourceId: id,
    });
  }
}
