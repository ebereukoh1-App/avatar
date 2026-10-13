import type { CompanyProfile, WorkspaceSnapshot } from "../workspace/types.ts";
import type { KnowledgeSource } from "../knowledge/types.ts";

export type Viewer = { id: string; email: string; name: string };
export type Membership = {
  companyId: string;
  name: string;
  role: "owner" | "employee";
};
export type SessionInfo = { viewer: Viewer | null; companies: Membership[] };
export type CompanyWorkspace = WorkspaceSnapshot & {
  sources: KnowledgeSource[];
  companyId: string;
  role: "owner" | "employee";
  profile: CompanyProfile;
};
export type MemberInfo = {
  userId: string;
  email: string;
  name: string;
  role: "owner" | "employee";
};
export type GmailConnection = {
  id: string;
  email: string;
  connectedAt: string;
};
export type GmailTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};
export type EmailDraft = { to: string; subject: string; body: string };
export type EmailAction = EmailDraft & {
  id: string;
  sender: string;
  connectionId: string;
  digest: string;
  status: "pending" | "rejected" | "sending" | "sent" | "uncertain" | "failed";
  createdAt: string;
  expiresAt: number;
  providerId: string | null;
  detail: string | null;
};
