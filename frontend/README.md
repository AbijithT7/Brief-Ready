# BriefReady frontend

BriefReady is a React and Vite workspace for reviewing a client request, tracing requirements to their source and exporting a project brief.

## Run locally

From the `frontend` directory, install the locked dependencies and start Vite.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Configure `VITE_DATA_MODE` and
`VITE_API_BASE_URL` in `.env.local`; the checked-in `.env.example` connects to the
FastAPI service. Set `VITE_DATA_MODE=mock` for browser-local demo data.

## Try the review workflow

1. Select **Load example**, then **Analyse request**, to create a brief with authored sample findings. **Explore an example brief** opens a separate reusable example.
2. Select a requirement to highlight its source quote. Edit the description or accept and reject items independently of their classification. An edited item retains its original wording for reference.
3. Review vague terms and client questions. Add an answer to resolve a question, or skip it for now.
4. Use **Deliverables** to generate tasks from approved requirements, edit work items, track completion or add a manual item. Generated tasks retain links to their source requirements.
5. Select **Export brief** to preview, copy or download Markdown, or download a PDF containing approved scope, answers, open questions and the deliverables checklist.

Custom messages in demo mode become unanalysed drafts with their original source text. Demo briefs and review decisions are saved in the current browser and can be reopened from **Brief library**.

## Connect the FastAPI service

Copy `.env.example` to `.env.local`, set the following values and restart Vite.

```dotenv
VITE_DATA_MODE=api
VITE_API_BASE_URL=http://localhost:8000
```

The adapter in `src/services/api.js` uses the analyse, retrieve, list, project update, item update, question update, deliverables generation, Markdown export and PDF export endpoints. The service must allow the frontend origin when served from a different origin. A new brief opens from the POST response and its submitted source text. Reloading or reopening it retrieves the saved analysis.

Project names, clarification answers and checklist changes persist in the API database. Browser storage retains original item wording and migrates older browser-only manual checklist entries to the API. API exports include the persisted checklist; the explicitly labelled example remains available in either mode.

## Verification

```sh
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

The Playwright suite starts isolated Vite servers on ports 5185 and 5186. It exercises desktop and mobile review, source highlighting, edits, persistence, clipboard and file export, empty states and layout widths from 320 to 1440 pixels. API-mode tests intercept HTTP requests with contract fixtures. To use an installed Chrome browser, set `PLAYWRIGHT_CHANNEL=chrome` before running the tests.
