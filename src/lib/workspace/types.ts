export type CompanyProfile = {
  name: string;
  description: string;
  timezone: string;
};

export type MemoryNote = {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
  sourceId?: string;
  locator?: string;
  page?: number;
};

export type MemorySource = Pick<
  MemoryNote,
  "id" | "title" | "updatedAt" | "sourceId" | "locator" | "page"
>;

export type SavedMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: MemorySource[];
};

export type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
};
export type Conversation = ConversationSummary & { messages: SavedMessage[] };
export type WorkspaceSnapshot = {
  profile: CompanyProfile | null;
  notes: MemoryNote[];
  conversations: ConversationSummary[];
};

export type ChatEvent =
  | {
      type: "started";
      conversationId: string;
      userMessage: SavedMessage;
      sources: MemorySource[];
    }
  | { type: "delta"; text: string }
  | { type: "completed"; message: SavedMessage }
  | { type: "error"; message: string };
