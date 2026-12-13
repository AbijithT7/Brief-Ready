# BriefReady frontend

BriefReady is a React and Vite workspace for reviewing a client request, tracing requirements to their source and exporting a project brief.

## Run locally

From the `frontend` directory, install the locked dependencies and start Vite.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The default configuration runs in demo mode.

## Try the review workflow

1. Select **Load example**, then **Analyse request**, to create a brief with authored sample findings. **Explore an example brief** opens a separate reusable example.
2. Select a requirement to highlight its source quote. Edit the description or accept and reject items independently of their classification. An edited item retains its original wording for reference.
3. Review vague terms and client questions. Accept the questions you want to include.
4. Use **Deliverables** to edit work items, track completion or add a manual item. Edits to a requirement-backed deliverable also update its requirement.
5. Select **Export brief** to preview, copy or download Markdown. The demo export groups accepted requirements by classification and includes verified evidence, vague terms, accepted questions and accepted or manually added deliverables.

Custom messages in demo mode become unanalysed drafts with their original source text. Demo briefs and review decisions are saved in the current browser and can be reopened from **Brief library**.

## Connect the FastAPI service

Copy `.env.example` to `.env.local`, set the following values and restart Vite.

```dotenv
VITE_DATA_MODE=api
VITE_API_BASE_URL=http://localhost:8000
```

The adapter in `src/services/api.js` uses the documented analyse, retrieve, list, item update, question update and Markdown export endpoints. The service must allow the frontend origin when served from a different origin. A new brief opens from the POST response and its submitted source text. Reloading or reopening it retrieves the saved analysis.

Checklist completion, manually added deliverables and the original wording captured around edits use browser storage scoped to the analysis and API URL. The API contract provides no checklist endpoint. API exports preserve the server’s Markdown and include local checklist progress. The explicitly labelled example remains available in either mode.

## Verification

```sh
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

The Playwright suite starts isolated Vite servers on ports 5185 and 5186. It exercises desktop and mobile review, source highlighting, edits, persistence, clipboard and file export, empty states and layout widths from 320 to 1440 pixels. API-mode tests intercept HTTP requests with contract fixtures. To use an installed Chrome browser, set `PLAYWRIGHT_CHANNEL=chrome` before running the tests.
