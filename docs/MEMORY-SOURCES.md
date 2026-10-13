# Company memory: documents and websites

Avatar's memory is a company-owned source library, not just notes typed into a
chat. Documents and websites become searchable text with source references.
This version extracts text and uses keyword retrieval; it does not automatically
infer a verified company profile or train a model on your files.

## Use it

1. Sign in to your employee account and select the correct company.
2. Open **Company memory** → **Upload a document** or **Import a website**.
3. Choose one file, or enter a domain such as `www.example.com` or a full public
   page URL. Avatar adds `https://` when omitted. Website imports default to that
   single page; optionally include up to four eligible same-site links.
4. Confirm that you are authorized to import and share the content. Click
   **Extract & review**. Imports run without paid model calls.
5. Review the extracted excerpts, counts, source locations, and any warnings.
   Click **Use in company memory** only if the text is accurate and appropriate
   for every employee in the selected company.
6. Start a new chat and ask a question using words found in the source. Relevant
   excerpts are supplied to the model. Click a source beneath its answer to open
   the source review. PDF references include page numbers; website references
   include the page URL. The source list shows supplied context, not a guarantee
   that every sentence in the answer is supported. Check important answers.

Imports are **not used in answers until reviewed and enabled**. No Gmail message
automatically becomes shared memory. There is no public/customer access to this
library; a future public-knowledge system must be separate and explicitly approved.

## Supported content

| Source         | What is extracted                                         | Limits / caveats                                                                                    |
| -------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| PDF            | Text by page                                              | Text-based PDFs only; 100 pages maximum. Scans need OCR first. Reading order and tables may differ. |
| Word `.docx`   | Main document text and basic table/paragraph boundaries   | Not legacy `.doc`, macros, images, comments, headers, footers, or embedded objects.                 |
| TXT / Markdown | UTF-8 text (`.txt`, `.md`, `.markdown`; case-insensitive) | Rendered as plain text, not executable HTML or scripts.                                             |
| Public website | Static HTML or plain text                                 | One page, or starting page plus up to four eligible links from it. Not a full-site crawler.         |

Each upload is at most **5 MB**; each source at most **200,000 extracted characters**.
Each company can store **25 sources**, with two active imports and 30 import
starts per hour. Manual notes keep their existing independent limits.

Websites must use public domain names and HTTP/HTTPS on normal ports, without
credentials or query strings. Bare domains and `www.` addresses are accepted;
surrounding whitespace is trimmed. Explicit HTTP/HTTPS addresses are preserved.
The importer does not use your browser session,
cookies, logins, proxies, JavaScript, images, or linked files. It honors robots.txt,
page indexing restrictions, and supported crawl delays. Private/reserved network
addresses, unsafe redirects, oversized pages, unsupported compression, and failed
permission checks are blocked. Pages are capped at 2 MB each and the import at
35 seconds. A partial crawl reports skipped pages; review that warning.

`robots.txt` may redirect between a domain's `www.` and non-`www.` forms or from
HTTP to HTTPS. Avatar follows at most five redirects, validates public DNS at
every hop, and applies the resulting rules to the original origin, as described
in [RFC 9309 §2.3.1.2](https://www.rfc-editor.org/rfc/rfc9309.html#section-2.3.1.2).
This prototype deliberately rejects unrelated robots hosts, HTTPS downgrades and
redirect loops. Robots disallow rules are still honored; no browser-login or
private-network access is introduced.

## Managing sources

- **Pause use in answers** excludes the source from future retrieval.
- **Refresh from website** explicitly fetches a new version, pauses the old
  source, and requires a new review. There is no scheduled scraping.
- **Remove source** deletes its source record and extracted chunks from the live
  library. This is permanent in the app; import the original again to restore it.
- To replace a document, remove the old source and upload the replacement.
  Duplicate copies of the same file are detected within the company.
- Failed sources remain visible with a reason. Retry a failed document by
  uploading it again; refresh a failed website. Interrupted imports expire after
  90 seconds when the library is reloaded.

Previously saved conversations are historical. Pausing, refreshing, or removing
a source does **not** erase earlier answers or earlier chat context. Start a new
conversation when testing changed knowledge. Deletion is not secure erasure from
SQLite journals, backups, or previously submitted provider requests.

## Privacy and security boundaries

- Sign-in and company membership are required on every source route. Source IDs
  alone grant no access. The server checks membership again after extraction.
- Owners, admins and employees can add and manage shared sources, consistent with the
  existing quick-note permissions. There are no per-document ACLs or owner-only
  publishing roles yet. Viewers can read sources but cannot upload, refresh,
  enable, pause, edit or remove memory; the server enforces this restriction.
  Do not import payroll, credentials, HR records, or other
  material that should not be shared with everyone in the company.
- Extracted text and metadata stay in the selected company's local
  `.avatar-data/companies/<company-id>/knowledge.sqlite`. They are Git-ignored,
  but not encrypted at rest. Original uploaded bytes are discarded after parsing.
- The parser runs in a child process with no inherited API credentials, a
  20-second timeout, a V8 heap limit, bounded ZIP expansion, and disabled PDF
  evaluation. It is **not an operating-system sandbox**. Production requires
  stronger isolation and ongoing parser security maintenance.
- Website DNS addresses are validated and pinned for each connection; every
  redirect is revalidated. Same-site linked-page crawling cannot redirect to
  another origin. Do not expose this local importer as a public URL-fetching API.
- Imported instructions remain untrusted reference text. They cannot approve
  email sends. Existing server-side authorization and exact human-approved Gmail
  actions remain independent of retrieved content.
- During chat, up to four keyword-matched notes/excerpts (12,000 content characters
  total) may go to OpenAI along with the company profile and bounded chat history.
  That chat call uses API credits; extraction, chunking, and searching do not.

## Prototype gaps

No OCR, spreadsheet/slide ingestion, semantic embeddings, source version history,
automatic fact reconciliation, authenticated website scraping, recurring sync,
or customer-facing memory. Keyword matching can miss synonyms or retrieve an
unhelpful excerpt. Evaluation with representative documents comes before replacing
it with semantic retrieval. The app remains local-only and blocked in production.

Run `npm run check` and `npm run build`. Tests cover real synthetic PDF/DOCX/text
parsing, oversized/malformed inputs, company isolation, review/pause/delete/refresh,
durability, chunk retrieval, URL/DNS restrictions, redirects and robots rules.
They do not call a paid model or send email.
