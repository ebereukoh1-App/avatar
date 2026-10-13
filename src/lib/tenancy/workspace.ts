import type { TenantStore } from "./store.ts";
import type { WorkspaceStore } from "../workspace/store.ts";
import type { CompanyProfile, MemorySource } from "../workspace/types.ts";
import type { CompanyWorkspace } from "./types.ts";

// Separate company memory databases and employee chat databases provide an
// additional isolation boundary. Every operation still re-checks membership.
export class CompanyAccess {
  private registry: TenantStore;
  readonly companyId: string;
  readonly userId: string;
  private memory: WorkspaceStore;
  private chats: WorkspaceStore;
  constructor(
    registry: TenantStore,
    companyId: string,
    userId: string,
    memory: WorkspaceStore,
    chats: WorkspaceStore,
  ) {
    this.registry = registry;
    this.companyId = companyId;
    this.userId = userId;
    this.memory = memory;
    this.chats = chats;
  }
  private check(owner = false) {
    return this.registry.member(this.companyId, this.userId, owner);
  }
  snapshot(): CompanyWorkspace {
    const role = this.check();
    return {
      companyId: this.companyId,
      role,
      profile: this.registry.profile(this.companyId, this.userId),
      notes: this.memory.snapshot().notes,
      conversations: this.chats.snapshot().conversations,
    };
  }
  saveProfile(profile: CompanyProfile) {
    this.check(true);
    this.registry.saveProfile(this.companyId, this.userId, profile);
  }
  saveNote(note: { title: string; content: string }, id?: string) {
    this.check();
    return this.memory.saveNote(note, id);
  }
  deleteNote(id: string) {
    this.check();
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
}
