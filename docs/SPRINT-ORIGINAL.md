# Avatar original sprint outline

Archived from the original detailed 30-day plan in this chat. This records what was proposed, not what has been installed or completed. The current status and subsequent decisions are in [SPRINT.md](./SPRINT.md). Vendor suggestions, prices, and timelines here are historical, not freshly verified recommendations.

# Definition of the Day-30 prototype

A company must be able to:

1. Register an organization.
2. Invite employees.
3. Assign administrator, employee and viewer roles.
4. Crawl its public website.
5. Upload internal documents.
6. Connect at least two applications.
7. Chat with the company agent.
8. Receive answers with source citations.
9. Ask the agent to perform actions.
10. Review and approve sensitive actions.
11. Install an external website chat.
12. Keep external conversations separate from internal conversations.
13. Install workflows from a small library.
14. create a workflow conversationally.
15. Schedule proactive work.
16. Inspect every workflow run and tool action.
17. Continue a conversation through at least one additional channel.
18. Delegate a bounded task from one internal agent role to another.

Your three pilot businesses do not need identical integrations. That helps demonstrate that the product is horizontal.

# Success measurements

By Day 30:

- Three organizations are onboarded.
- Each has invited at least two employees.
- Each has connected at least two tools.
- Each has installed at least two workflows.
- At least one real workflow has completed for each organization.
- At least one scheduled workflow has run.
- At least one customer conversation has occurred per organization.
- No user from one organization can retrieve another organization’s data.
- No external customer can retrieve internal memory.
- No sensitive action occurs without the required approval.
- Every tool call appears in the audit log.
- Failed and duplicate events do not produce duplicate actions.

# 30-day sprint

## Sprint 1: Product foundation — Days 1–5

### Day 1: Repository, deployment and application shell

Deliverable: a deployed URL containing authentication and an empty company workspace.

- Create a GitHub account or organization.
- Enable two-factor authentication.
- Create a private repository.
- Install GitHub Desktop.
- Install Cursor Free or VS Code.
- Create the Next.js TypeScript application.
- Create the Supabase project.
- Create the Vercel project.
- Connect Vercel to GitHub.
- Deploy the blank application.
- Create the first development branch.
- Add README and product-scope documents.
- Ensure `.env*` files are ignored.
- Create `.env.example` containing variable names but no values.
- Open and merge the first pull request.

Vercel automatically creates preview deployments for non-production branches and pull requests, making it easier to test before affecting the live application. [Vercel environments](https://vercel.com/docs/deployments/environments)

### Day 2: Multi-company data model

Create:

- `organizations`
- `profiles`
- `organization_memberships`
- `customers`
- `conversations`
- `messages`
- `sources`
- `documents`
- `memory_items`
- `connector_accounts`
- `workflows`
- `workflow_versions`
- `workflow_runs`
- `approval_requests`
- `audit_events`

Every company-owned row must include `organization_id`.

Add row-level security immediately. Do not postpone tenancy security until the end.

### Day 3: Authentication and permissions

- Employee registration.
- Create organization.
- Invite employee.
- Accept invitation.
- Administrator, employee and viewer roles.
- Organization switcher.
- Protected server routes.
- Session expiration.
- Test that Organization A cannot access Organization B.

### Day 4: Internal chat shell

- Conversation list.
- New conversation.
- Streaming assistant response.
- Markdown rendering.
- File attachment placeholder.
- Conversation rename.
- Employee identity attached to each message.
- Basic responsive layout.

Use a fake assistant response initially. Prove the full message-storage path before connecting an AI model.

### Day 5: Security and foundation review

- Automated tenant-isolation tests.
- Input validation.
- Rate limiting.
- Error pages.
- Audit-event helper.
- Sentry integration.
- Production and preview configuration.
- Remove unused template code.

Definition of done: two test organizations can sign in, chat and remain completely isolated.

# Sprint 2: Company memory — Days 6–10

### Day 6: Website crawling

- Administrator enters company website.
- Create crawl job.
- Limit domains and page count.
- Show crawl progress.
- Store page URL, title, crawl time and raw text.
- Verify crawler webhook signatures.
- Provide retry and cancel controls.

### Day 7: Document ingestion

- Upload PDF, DOCX and text files.
- Extract text.
- Divide text into searchable sections.
- Preserve document identity and page/location metadata.
- Generate embeddings.
- Add deletion and reprocessing.

### Day 8: Retrieval and citations

- Retrieve memory using organization and permission filters.
- Rank relevant sources.
- Generate answers grounded in retrieved sources.
- Display clickable citations.
- Say “I don’t know” when evidence is insufficient.
- Log what sources influenced each answer.

### Day 9: Memory scopes

Implement:

- Public.
- Company internal.
- Team restricted.
- Employee private.
- Customer scoped.
- Operational.

The model must never receive memory the requesting identity cannot access.

### Day 10: Memory evaluation

Create at least 50 tests:

- Answer exists publicly.
- Answer exists internally.
- Conflicting documents.
- Stale document.
- Deleted document.
- Employee without permission.
- External customer asking for internal information.
- Prompt injection embedded in a crawled webpage.
- No supporting source.
- Two organizations with similarly named documents.

Definition of done: the internal agent answers from company memory with citations and respects access levels.

# Sprint 3: Connectors and actions — Days 11–15

### Day 11: Agent runtime

- Add the company orchestrator.
- Define structured input and output.
- Add conversation state.
- Add tool registration.
- Add trace IDs.
- Record model latency and token usage.
- Keep the first agent’s tools read-only.

### Day 12: Connector abstraction

Build your own internal contract:

```text
Connector
  listCapabilities()
  requestConnection()
  verifyConnection()
  executeRead()
  proposeWrite()
  executeApprovedWrite()
  revoke()
```

Even if Composio supplies the underlying tools, your application owns the permissions and business rules.

### Day 13: First connectors

Implement:

- Gmail read/search.
- Gmail draft.
- Google Calendar read.
- Google Calendar create-event proposal.
- Generic webhook.
- WooCommerce read-only connection.

Initially, email should be draft-only. Calendar creation should require approval.

### Day 14: Approval system

Every proposed action receives:

- Organization.
- Requesting user.
- Tool.
- Operation.
- Inputs.
- Human-readable explanation.
- Risk classification.
- Expiration.
- Approver.
- Approval result.
- Execution result.

Support approve, reject and edit-before-approval.

### Day 15: Auditing and recovery

- Log every read and write tool call.
- Add idempotency keys.
- Add tool timeouts.
- Add retry rules.
- Handle revoked credentials.
- Prevent duplicate writes.
- Make failed actions visible.
- Add a manual retry button.

Definition of done: an employee can ask the agent to draft an email or propose a meeting, approve it and inspect the complete trace.

# Sprint 4: Workflow system — Days 16–20

### Day 16: Workflow definition

Create a workflow schema containing:

- Trigger.
- Inputs.
- Conditions.
- Steps.
- Tools.
- Approvals.
- Waits.
- Notifications.
- Retry policy.
- Completion state.
- Failure state.
- Version.

Do not execute arbitrary AI-generated code.

### Day 17: Workflow builder

Build a form-based workflow editor:

- Add trigger.
- Add step.
- Choose connector action.
- Add condition.
- Add approval.
- Add wait.
- Add notification.
- Save draft.
- Publish version.

A visual drag-and-drop editor can come later.

### Day 18: Durable execution

Connect workflows to Trigger.dev:

- Event triggers.
- Scheduled triggers.
- Retries.
- Queues.
- Tenant concurrency.
- Pauses for approval.
- Resumption.
- Idempotency.
- Run history.

### Day 19: Workflow library

Create five horizontal templates:

1. Inbox triage and draft reply.
2. Meeting scheduling and notification.
3. Website customer question with human escalation.
4. Daily company briefing from connected sources.
5. New lead intake, enrichment and internal notification.

Each template declares its required connectors, permissions and approval steps.

### Day 20: Conversational workflow creation

The administrator describes a workflow in chat.

The agent:

1. Generates a structured draft.
2. Validates that required connectors exist.
3. Identifies missing permissions.
4. Shows the workflow visibly.
5. Simulates the workflow.
6. Requests publication approval.

The AI creates drafts; it does not silently activate workflows.

# Sprint 5: Channels and onboarding — Days 21–25

### Day 21: External customer agent

- Embeddable website widget.
- Anonymous customer session.
- Separate external instructions.
- Public and customer-scoped memory only.
- Handoff to employee.
- Brand color and greeting configuration.

### Day 22: Customer identity

- Anonymous versus authenticated customer.
- Customer verification flow.
- Customer-to-conversation mapping.
- Customer-specific tool scope.
- Erasure and export support.
- Internal notes hidden externally.

### Day 23: Second channel

Begin WhatsApp integration or use its test environment:

- Incoming message webhook.
- Signature verification.
- Channel identity mapping.
- Shared customer conversation.
- Outbound response.
- Human handoff.

Start any required account verification before Day 23 so it does not block the sprint.

### Day 24: Onboarding wizard

The onboarding sequence:

1. Company name and website.
2. Company website crawl.
3. Administrator account.
4. Invite employees.
5. Select business goals.
6. Connect communication tool.
7. Connect calendar.
8. Connect document source.
9. Connect optional business system.
10. Recommend workflows.
11. Simulate first workflow.
12. Publish employee workspace.
13. Install customer widget.

### Day 25: Recommendations

Recommendations should come from:

- Tools already connected.
- Website content.
- Stated goals.
- Company size.
- Missing capability categories.
- Available workflow templates.

Do not silently infer sensitive facts or connect tools without consent.

# Sprint 6: Delegation, security and pilots — Days 26–30

### Day 26: Agent delegation

Implement logical specialists:

- Memory specialist.
- Communications specialist.
- Workflow specialist.
- Customer specialist.
- Policy checker.

Use the company agent as manager. Each delegated task carries organization, user, allowed tools, scope, deadline and approval policy.

Expose an A2A-compatible boundary later; do not make external A2A interoperability a Day-26 dependency.

### Day 27: Adversarial testing

Test:

- Cross-tenant queries.
- External-to-internal memory attacks.
- Prompt injection inside websites and documents.
- Prompt injection inside email.
- Malicious connector output.
- Duplicate webhooks.
- Revoked OAuth tokens.
- Requests for unauthorized actions.
- Agent attempts to broaden its permissions.
- Extremely expensive loops.
- Deceptive approval descriptions.

Inbound email is untrusted data. It should never directly authorize an action. Begin with allowlisted senders, verified webhooks, limited tools and human approval for consequential actions.

### Day 28: Pilot organizations one and two

- Onboard administrators.
- Crawl websites.
- Connect tools.
- Invite employees.
- Install workflows.
- Install customer widget.
- Watch all runs.
- Record every blocker.
- Repair only repeatable problems.

### Day 29: Third organization and repairs

- Onboard third company.
- Confirm different company data stays isolated.
- Measure onboarding time.
- Fix installation problems.
- Improve failure messages.
- Add missing audit events.
- Retest write actions.

### Day 30: Release

- Tag version `v0.1.0`.
- Run the full automated test suite.
- Back up the database.
- Verify production secrets.
- Confirm all three companies can sign in.
- Confirm at least one real workflow per company.
- Publish short administrator documentation.
- Record a complete product demonstration.
- Freeze new features for 48 hours while observing usage.

# Your exact Day-1 schedule

Plan for approximately nine focused hours:

### Hour 1: Establish the project

Write:

- Working product name.
- One-sentence promise.
- Day-30 definition of done.
- Explicit exclusions.
- Security principles.

### Hour 2: Create accounts

- GitHub.
- Supabase.
- Vercel.
- Model API account.
- Enable two-factor authentication everywhere.

Never paste API keys into chat or commit them to GitHub.

### Hours 3–4: Repository

- Create a private repository.
- Add README.
- Add `.gitignore`.
- Add `.env.example`.
- Create `docs/PRODUCT.md`.
- Create `docs/ARCHITECTURE.md`.
- Create `docs/SECURITY.md`.
- Create `docs/SPRINT.md`.

### Hours 5–6: Application

- Generate Next.js TypeScript app.
- Install styling and UI components.
- Connect Supabase.
- Create landing page.
- Create login page.
- Create empty authenticated workspace.

### Hour 7: Deployment

- Connect repository to Vercel.
- Add environment variables through Vercel—not source code.
- Deploy preview.
- Verify login from the deployed URL.

### Hour 8: Version-control practice

- Create a feature branch.
- Commit the work.
- Push the branch.
- Open a pull request.
- Review the changes.
- Merge to `main`.

### Hour 9: Verify and document

- Test registration.
- Test login and logout.
- Confirm production deployment.
- Add screenshots to the sprint log.
- Record problems for Day 2.
- Stop changing the architecture.

Day 1 is successful when you have a private GitHub repository and a deployed application where a user can sign in and reach an empty company workspace. Do not attempt to add the AI on Day 1.
