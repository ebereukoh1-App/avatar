import type { TenantStore } from "./store.ts";
import type { WorkspaceStore } from "../workspace/store.ts";
import type { CompanyProfile, MemorySource } from "../workspace/types.ts";
import type { CompanyWorkspace } from "./types.ts";
import type { KnowledgeStore } from "../knowledge/store.ts";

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
    this.check(true);
    this.registry.saveProfile(this.companyId, this.userId, profile);
  }
  saveNote(note: { title: string; content: string }, id?: string) {
    this.requireWrite();
    return this.memory.saveNote(note, id);
  }
  deleteNote(id: string) {
    this.requireWrite();
    this.memory.deleteNote(id);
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
    return this.knowledge.start(
      { ...input, createdBy: this.userId },
      refreshId,
    );
  }
  completeSource(...args: Parameters<KnowledgeStore["complete"]>) {
    this.requireWrite();
    return this.knowledge.complete(...args);
  }
  failSource(...args: Parameters<KnowledgeStore["fail"]>) {
    this.requireWrite();
    return this.knowledge.fail(...args);
  }
  enableSource(id: string, enabled: boolean) {
    this.requireWrite();
    return this.knowledge.enable(id, enabled);
  }
  deleteSource(id: string) {
    this.requireWrite();
    this.knowledge.remove(id);
  }
}
