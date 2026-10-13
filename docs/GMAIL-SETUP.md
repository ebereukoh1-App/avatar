# Connect Gmail to Avatar

This is the first connector in Avatar's **local, internal prototype**. Each
employee connects their own Gmail within a selected company. A company owner
cannot read another employee's mailbox or approve their emails. No real email
is sent during automated tests.

## One-time setup by Avatar's developer

Use the founder's **personal Chrome profile and personal Google account**, not
a work account or any Noodle Seed project. OAuth app credentials are separate
from Gmail consent and from OpenAI API credentials.

1. Open the [Google Cloud console](https://console.cloud.google.com/). Create a
   separate project named **Avatar Personal** (Google assigns a unique project ID).
2. In **APIs & Services → Library**, enable **Gmail API** for that project.
3. Configure **Google Auth Platform / OAuth consent**. Use **Avatar** as the app
   name and your personal email for developer contact. For ordinary Gmail
   accounts, choose an **External** audience and keep the app in **Testing**.
4. Add only the personal Gmail accounts you intend to test as **test users**.
   Do not add coworkers or customers without their agreement.
5. Configure these two scopes:
   - `https://www.googleapis.com/auth/gmail.readonly`
   - `https://www.googleapis.com/auth/gmail.send`
6. Create an **OAuth client ID → Web application**, named
   **Avatar local development**. Add this exact authorized redirect URI:

   ```text
   http://localhost:3000/api/connectors/gmail/callback
   ```

   Avatar uses a server-side authorization-code flow. Do not use a desktop
   client or change the redirect to the OpenAI callback.

7. Put the client ID and client secret into the existing, Git-ignored `.env.local`:

   ```text
   AVATAR_GOOGLE_CLIENT_ID=your_avatar_google_client_id
   AVATAR_GOOGLE_CLIENT_SECRET=your_avatar_google_client_secret
   ```

   Keep the existing OpenAI values. Do not paste secrets in chat, screenshots,
   GitHub, browser JavaScript, or a `NEXT_PUBLIC_` variable. These credentials
   configure the app; they do not give it access to a mailbox yet.

8. Restart `npm run dev`, then open **http://localhost:3000**. Use `localhost`,
   not `127.0.0.1`, so the session cookie and OAuth callback use the same host.

Google may change its console labels. See its
[web-server OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server)
and [Gmail scope definitions](https://developers.google.com/workspace/gmail/api/auth/scopes).
The read-only scope is restricted; this development consent setup is **not**
approval for a public Gmail integration. Before launch, review Google's OAuth
verification, restricted-scope requirements, data policies, and any applicable
security assessment. Testing-mode refresh tokens can expire after seven days
for these scopes, requiring the tester to reconnect.

## Connect and safely test a mailbox

1. Create your Avatar employee account with a unique password (12–128 characters).
   Save it in a password manager. This local build has no password-reset service.
2. Create or select your Avatar company. Open **My Gmail → Continue with Google**.
3. Select your personal test account. Read Google's permissions and approve only
   if you want Avatar to read mail and send the messages you explicitly approve.
   After returning, verify the connected email shown in Avatar.
4. Search `in:inbox`. Up to five results are shown; open one non-sensitive email.
   This manual view does not call OpenAI. HTML, links, and attachments are not opened.
5. For an AI-assisted test, enable **Use my Gmail** in chat and ask for a specific
   search. This can send retrieved email data to OpenAI. Relevant content may
   persist in your private chat. Turning off the checkbox stops new Gmail tools,
   but does not remove email content already in that conversation's history.
6. Prepare an email to an address **you control**, using either the Gmail form
   or a direct chat request. Confirm it appears as **pending**, not sent.
7. Open **My approvals → Review email**. Check the exact From, To, Subject, and
   Message. **Reject email** tests cancellation. Only press **Approve & send
   email** when you intend that real email to be sent.
8. A **sent** status means Gmail accepted it, not that the recipient received it.
   Verify the message in Gmail's Sent folder. An **uncertain** status means the
   outcome is unknown. Check Gmail before preparing another email; Avatar never
   automatically retries a send or reuses an approval.

## Approval and storage boundaries

- Proposals expire after 30 minutes and cannot be edited in place. Reject and
  prepare a new version to change a recipient or body. Single recipient only;
  no attachments, CC, BCC, reply-threading, or automated inbox triggers yet.
- The model has only search, read, and propose tools. There is no model-accessible
  approval or sending tool. Prompt instructions alone are not treated as security.
- Session, company membership, mailbox ownership, connection version, immutable
  content digest, and action state are checked server-side before a send.
- OAuth uses PKCE and a ten-minute, single-use state bound to the employee's
  session and company. Tokens are encrypted with AES-256-GCM on this Mac.
- Disconnect removes Avatar's stored tokens and rejects pending proposals. It
  cannot recall an email already in flight. To revoke Google's grant too, remove
  Avatar from your [Google Account connections](https://myaccount.google.com/connections).
- Membership removal blocks company access and removes that employee's stored
  Gmail connection. Existing chats and action history remain on disk; deletion
  and retention controls are a future milestone.
- Back up the entire `.avatar-data` directory privately while Avatar is stopped.
  `secrets.json` holds the encryption key and auth secret. Losing it prevents
  decrypting existing Gmail credentials and invalidates login cookies. Never
  commit this directory or its backups. The encryption key shares the machine
  with the database; this does not protect against a compromised Mac.

## Current deployment boundary

The development server is bound to loopback. Business and authentication APIs
remain disabled in production. Do not publish, tunnel, or expose this prototype
to a LAN. Public deployment needs verified email, recovery, managed secrets,
hosted storage and migrations, HTTPS, distributed abuse controls, backups,
privacy/retention decisions, and Google's required verification. Local employee
email addresses are not independently verified; invitation codes are sensitive,
one-time credentials to share privately with trusted testers only.
