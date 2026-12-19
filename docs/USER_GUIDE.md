# BriefReady User Guide

BriefReady helps freelancers, agencies, and product teams turn messy client messages into clear, evidence-backed project briefs and verified deliverables.

## 1. Getting Started

- **Explore without an account**: Visit **Example brief** (`/example`) from the header or library to inspect a preloaded sample brief.
- **Demo workspace**: On `/login`, use **Fill Demo Credentials** or **Explore demo** (when demo access is enabled on the server) to explore preloaded sample projects (`NOIR e-commerce` and `Northline studio`). Demo accounts are read-only for AI generation.
- **Personal account**: Visit `/register` (or switch to **Register with your email** on `/login`) and create an account with a valid email and a password of at least 12 characters.

## 2. Creating a Brief

1. Click **Start a Brief** (`/new`).
2. Enter a **Project name** (up to 200 characters).
3. Select a **Project type** (`Website`, `Mobile app`, `Dashboard`, or `Internal tool`). This gives the AI context without treating the label as a client requirement.
4. Choose an **Analysis depth** (`Quick scan`, `Standard`, or `Thorough`).
5. Paste the client's email, chat log, or notes, and optionally attach up to **4 reference files** (text PDF, DOCX, or UTF-8 TXT, up to 1 MB each). Images and scanned PDFs without selectable text are not supported (OCR is unavailable). Click **Analyse request**.
6. BriefReady extracts text from attachments (labeled `[Attachment N: filename]` in `source_text`), combines it with the typed request, extracts requirements, vague terms, missing details, suggestions, and prioritized clarification questions (`P1`–`P4`), and verifies every supporting quote against the exact source text.

## 3. Reviewing Requirements, Vague Terms & Questions

Inside any project workspace (`/analyses/:id`):

- **Requirements**: Items are grouped into *Confirmed*, *Unclear*, *Missing*, and *Suggested*. Click any item to highlight its exact supporting quote in the **Original request** panel. Accept, reject, or edit the description (original AI wording is always preserved).
- **Vague terms**: Inspect subjective phrases (such as "modern" or "fast") with context, why they need clarification, and linked follow-up questions.
- **Questions**: Record concrete client answers and click **Save & Resolve**, **Skip for Now**, or **Reopen**. Vague or non-concrete answers (e.g., "maybe", "TBD", "fast") are saved while keeping the question `open` to prevent false certainty. Changing an answer preserves full history and re-queues linked requirements for review.

## 4. Misunderstanding Simulator

Open **Misunderstanding Simulator** from the overview banner, a vague term card, or a clarification question card.

1. BriefReady generates **2–3 genuinely distinct, speculative interpretations** grounded strictly in the client's wording (no invented features).
2. Each option displays its explanation, possible implementation, practical scope implications, material/minimal impact badge, related requirements, and verbatim client quote.
3. Select an interpretation, reject all interpretations, or copy the clarification question to send to your client.
4. When the client responds, paste their wording into **Actual client answer**, click **Record client answer**, then **Mark resolved**.
5. If the linked requirement is already part of an approved scope baseline, BriefReady automatically stages a **pending scope change** in the Scope Time Machine and shows a **Review scope change** button.

## 5. Scope Time Machine

Open **Scope Time Machine** from the workspace overview banner (available on saved briefs).

1. **Publish Version 1**: Once at least one requirement is accepted, click **Publish approved scope baseline**.
2. **Submit a new client message**: Paste any follow-up email or change request and click **Analyse scope update**. BriefReady classifies each diff (`new`, `modified`, `replaced`, `removed`, `unchanged`, `contradiction`, `uncertain`) and lists impacted deliverables/decisions.
3. **Approve or reject**: Review side-by-side *Previously agreed* vs *Proposed wording* and click **Approve** or **Reject**. Contradictions and uncertain updates cannot be approved until clarified.
4. **Version history**: Every approved change publishes a new immutable version (`v2`, `v3`, …). Switch between historical versions using the selector or timeline, and download any version as a PDF snapshot.

## 6. Definition of Done

Open the **Deliverables** tab inside a personal saved brief to manage both your deliverable checklist and **Definition of Done** acceptance criteria.

1. **Checklist**: Confirmed requirements automatically generate draft deliverables; accepted requirements promote them to approved. You can add manual items, edit, delete, or check them off.
2. **Generate criteria**: Choose an approved requirement from the latest scope version and click **Generate acceptance criteria**.
3. **Review & approve definition** (`Not Started`): Edit title, verification steps, or expected result if needed, then click **Approve criterion** and **Start verification**.
4. **Verify & attach evidence** (`In Progress`): Add an evidence label plus verification notes and/or a validated `http`/`https` link, click **Attach evidence**, then **Submit for review**.
5. **Human sign-off** (`Needs Review`): Review the evidence and click **Mark passed** or **Mark failed** (failure requires a written review note and allows restarting verification).
6. **Scope change tracking**: If a requirement changes in a newer approved scope version, affected criteria move to **Previous criteria** with a *Re-verification needed* (or *Removed from approved scope*) notice linking directly to the approved scope change.

## 7. Exporting Briefs

Click **Export brief** in the project header to copy or download:

- **Markdown (`.md`)**: Includes requirements grouped by status with blockquoted evidence, vague terms, clarification questions, resolved answers, latest approved scope version, deliverables, and Definition of Done criteria with status and evidence counts.
- **PDF (`.pdf`)**: Searchable, paginated A4 Business Requirements Document (also downloadable per historical scope version from the Scope Time Machine).

## 8. Abira Assistant

Use the **Abira** guide button to ask questions about the current brief (missing requirements, vague terms, open questions, or deliverables) or jump directly to relevant sections. When `GUIDE_API_KEY` and `GUIDE_MODEL` are configured on the server, Abira uses Gemini; otherwise it returns grounded keyword matches from the saved brief.

## 9. Managing Your Brief Library

Visit **Brief Library** (`/library`) to search by project name, sort by updated/created/name, filter by review status (*All*, *Needs review*, *Reviewed*, *Drafts*), rename briefs, or delete individual/multiple briefs (bulk deletion uses a press-and-hold confirmation control).
