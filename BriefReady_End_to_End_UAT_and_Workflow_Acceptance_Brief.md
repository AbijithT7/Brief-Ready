# BriefReady --- End-to-End Product Validation & Workflow Acceptance Brief

**Purpose:** Use this document as the source of truth for testing the
real BriefReady experience, identifying gaps, and implementing only the
changes needed to make the product match its promised workflow.

**Execution rule:** Do not stop after writing a test report. Inspect the
existing application, run the workflows, compare actual behaviour with
the acceptance criteria below, and implement focused fixes where the
product falls short. Preserve working functionality.

------------------------------------------------------------------------

## 1. Product promise

BriefReady turns messy client messages into a reviewable,
evidence-backed project brief.

The intended journey is:

1.  A user submits a client message and project name.
2.  BriefReady analyses the message without inventing requirements.
3.  The user reviews confirmed requirements and ambiguous wording.
4.  The user answers or skips clarification questions.
5.  The user reviews proposed scope changes and approval history.
6.  The user turns approved requirements into deliverables.
7.  The user verifies deliverables against measurable acceptance
    criteria and evidence.
8.  The user exports a clear brief that the team can act on.

The three differentiating tools must work together as one connected
workflow:

-   **Misunderstanding Simulator:** exposes ambiguous wording and
    plausible interpretations.
-   **Scope Time Machine:** records requested scope changes, decisions
    and versions.
-   **Definition of Done:** verifies completion against criteria and
    evidence.

These are not three decorative dashboard cards. Each must lead to
useful, working functionality backed by the existing application data
and APIs.

------------------------------------------------------------------------

## 2. Test scenario: Northline Studio website

Use this as a realistic end-to-end test brief. Create it through the
normal UI, not by inserting fabricated records directly into the
database.

### Project details

-   **Project name:** Northline Studio website
-   **Project type:** Website
-   **Client message:**

> We need a new website for Northline Studio. It should have a portfolio
> gallery that feels quick to browse. Please include an about page and a
> contact form. We want the first version ready before our spring
> campaign. The gallery should show our best projects, and the creative
> director needs to approve the first design. We have around 20 projects
> to start with. Later, we may want filters and a way for the team to
> add projects themselves. Keep the design premium but simple.

### What the analysis should do

It should distinguish what the client explicitly said from what remains
unclear. It must not silently convert suggestions or possibilities into
confirmed requirements.

Expected examples:

  -----------------------------------------------------------------------
  Message detail          Expected treatment      Why
  ----------------------- ----------------------- -----------------------
  "include an about page" Confirmed requirement   Explicit request

  "include a contact      Confirmed requirement   Explicit request
  form"                                           

  "around 20 projects to  Confirmed, retaining    The client said
  start with"             approximate wording     "around"; do not turn
                                                  it into an exact fixed
                                                  count

  "feels quick to browse" Ambiguous / vague term  "Quick" needs an agreed
                                                  meaning

  "best projects"         Clarification needed    The selection method is
                                                  unspecified

  "before our spring      Missing date detail /   No exact launch date is
  campaign"               clarification           supplied

  "creative director      Confirmed approval      Explicit approval role
  needs to approve the    dependency              
  first design"                                   

  "may want filters"      Possible future scope,  "May want" is not an
                          not confirmed           approved current
                                                  requirement

  "way for the team to    Future possibility /    Do not assume a CMS or
  add projects            clarify whether in      admin feature is
  themselves"             current scope           approved

  "premium but simple"    Subjective design       Preserve as client
                          direction               language; ask for
                                                  references or concrete
                                                  direction if needed
  -----------------------------------------------------------------------

**Critical rule:** Project type (Website, Mobile app, Dashboard or
Internal tool) is context only. It must not generate requirements,
evidence, gaps or platform features by itself.

------------------------------------------------------------------------

## 3. Expected navigation and information architecture

### A. Project Workspace overview

The workspace overview should provide:

-   Project name and project type.
-   Overall review progress.
-   Counts for requirements, open clarifications and deliverables.
-   Clear entry points to the three core tools.
-   A concise summary of what needs attention next.

The three tool entry points should navigate to their corresponding
working sections or views:

  -----------------------------------------------------------------------
  Entry point             Expected destination    Must not do
  ----------------------- ----------------------- -----------------------
  Misunderstanding        Ambiguity analysis /    Merely open a generic
  Simulator               vague terms and         unanswered-questions
                          interpretation          list
                          comparison              

  Scope Time Machine      Scope change proposals, Show only a static
                          decisions and version   explanation or empty
                          timeline                decorative panel

  Definition of Done      Deliverable checklist,  Show only a generic
                          acceptance criteria,    deliverables list
                          evidence and            without verification
                          verification            context
  -----------------------------------------------------------------------

The existing Clarifications tab remains the place to answer actual
questions that need client input. It is related to ambiguity, but it is
not identical to the Misunderstanding Simulator.

If the current implementation uses tabs within one workspace page,
preserve that architecture if it is clear and reliable. The important
requirement is that the selected destination and visible content match
the feature the user clicked.

### B. Misunderstanding Simulator --- expected flow

1.  User clicks **Misunderstanding Simulator**.
2.  The app opens the ambiguity analysis view and makes its active state
    obvious.
3.  Show the exact original client phrase, with the source passage
    available.
4.  Show at least two plausible interpretations when the data supports
    them.
5.  Explain the practical difference between interpretations without
    pretending either is confirmed.
6.  Show a focused clarification question.
7.  Allow the user to record or select the confirmed interpretation only
    through an explicit supported action.
8.  Show the resulting confirmation state and connect it to the relevant
    requirement.
9.  Preserve the source evidence and decision after refresh.

For the phrase **"quick to browse"**, possible interpretations might
include: - Fast page loading. - Easy navigation through the portfolio. -
Filtering and sorting projects.

These are illustrative possibilities, not requirements. The UI must
clearly label them as interpretations awaiting confirmation.

### C. Clarifications --- expected flow

1.  User opens **Questions / Clarifications**.
2.  Questions are grouped or prioritised clearly.
3.  Each question shows its linked requirement or source context when
    available.
4.  User can enter an answer and save/resolve it, or skip it if
    supported.
5.  Resolved answers remain visible and editable if the current product
    supports editing.
6.  Status and counts update immediately and persist after refresh.

Do not mark a question resolved merely because the user opened it or
visited the simulator.

### D. Scope Time Machine --- expected flow

1.  User opens **Scope Time Machine**.
2.  Show the current approved scope and its version number.
3.  A new client request can be compared with the approved scope.
4.  Highlight additions, removals and wording changes.
5.  Explain recorded impact only when supported by the data; do not
    invent cost, schedule or effort estimates.
6.  Allow the authorised user to approve or reject the proposed change
    using the existing workflow.
7.  Record the decision and preserve the previous approved version.
8.  Show a chronological version timeline.
9.  Refresh must retain the decision and version history.

For testing, simulate a client asking: **"Could we also add filters for
project category?"**

Expected behaviour: - This is presented as a proposed change, not
silently added to approved scope. - The original approved scope remains
accessible. - The proposal can be reviewed and decided through the
existing approval mechanism. - Approval creates or updates the
appropriate version according to the current backend design. - Rejection
does not alter the approved scope.

### E. Definition of Done --- expected flow

1.  User opens **Definition of Done**.
2.  Show deliverables derived from approved requirements or explicitly
    added by the user.
3.  Each deliverable has measurable acceptance criteria where available.
4.  Show expected outcome and evidence separately.
5.  Allow evidence to be attached or linked using existing supported
    functionality.
6.  Verification must distinguish pending, passed and failed states.
7.  Human sign-off must be explicit and must not be inferred from a
    checkbox or evidence upload alone.
8.  Completion progress updates and persists after refresh.

Example: - Requirement: Include a contact form. - Acceptance criteria: A
visitor can submit the required fields and receives the configured
confirmation state. - Evidence: A test result or screenshot attached by
the reviewer. - Verification: Pending until a reviewer actually checks
the evidence. - Sign-off: Explicit human approval.

Do not claim a deliverable is verified just because it is marked
approved or checked off.

------------------------------------------------------------------------

## 4. Guided requirement review

The Requirements view should support a continuous review workflow.

When a reviewer accepts/approves a requirement:

1.  Persist the approval through the existing API.
2.  Update the status and progress from the saved result.
3.  Show brief success feedback.
4.  Move focus to the next requirement that still needs review.
5.  Scroll it into view without hiding it beneath the sticky header.
6.  Briefly highlight the next requirement.
7.  Show progress such as **Reviewing 2 of 4**.
8.  Do not skip pending requirements or accidentally focus an already
    reviewed item.
9.  If no pending requirements remain, show a completion state and links
    to the next useful actions, such as open clarifications or
    Definition of Done.
10. Do not automatically change page or tab at the end.

If the save fails, do not advance as though approval succeeded. Show an
actionable error and preserve the user's input.

Rejection must retain its existing distinct behaviour. Do not treat
rejection as approval or count it as reviewed unless the product's
existing status model explicitly defines it that way.

Respect keyboard accessibility, mobile layouts and
`prefers-reduced-motion`.

------------------------------------------------------------------------

## 5. Cross-feature consistency rules

Verify these invariants across the full workflow:

-   Every confirmed requirement remains traceable to source wording.
-   Ambiguous interpretations are not presented as confirmed facts.
-   Clarification answers do not silently rewrite the original client
    message.
-   Future possibilities are not treated as approved scope.
-   Scope changes do not overwrite historical approved versions.
-   Deliverables are derived from approved requirements or explicit user
    additions.
-   Evidence does not automatically equal verification.
-   Verification does not automatically equal human sign-off.
-   Counts, progress indicators and status badges agree with persisted
    records.
-   Project type remains attached to the project after navigation,
    reload, rename and export.
-   Demo data is clearly identified and isolated from personal user
    data.

------------------------------------------------------------------------

## 6. Export and final brief

Test the final export after completing the workflow.

The exported brief should, where supported by the existing product,
clearly separate:

-   Project overview and project type.
-   Original client request or source references.
-   Confirmed requirements.
-   Ambiguous items and their current resolution state.
-   Open and resolved clarification questions.
-   Approved scope and relevant version information.
-   Deliverables.
-   Acceptance criteria.
-   Evidence and verification state.
-   Outstanding decisions and risks.

Do not export unresolved assumptions as confirmed requirements. Do not
omit important pending decisions simply to make the brief look complete.

Check that Markdown export is readable, structured and consistent with
what the workspace shows.

------------------------------------------------------------------------

## 7. Test execution checklist

Run the following as a real user would:

### Core journey

-   [ ] Create the Northline Studio brief through the UI.
-   [ ] Confirm Website is selected by default.
-   [ ] Confirm the analysis preserves the original wording.
-   [ ] Review confirmed requirements.
-   [ ] Accept a requirement and verify automatic movement to the next
    pending one.
-   [ ] Reject a requirement and verify its distinct state.
-   [ ] Open Misunderstanding Simulator from the workspace overview.
-   [ ] Confirm it opens ambiguity analysis, not only the generic
    Clarifications list.
-   [ ] Inspect an ambiguous phrase and its possible interpretations.
-   [ ] Open Clarifications and resolve one question.
-   [ ] Open Scope Time Machine and review a proposed scope change.
-   [ ] Approve or reject the change and verify the version history.
-   [ ] Open Definition of Done and inspect acceptance criteria.
-   [ ] Attach or inspect evidence using the supported flow.
-   [ ] Verify a deliverable and record human sign-off where supported.
-   [ ] Export the brief.
-   [ ] Refresh the browser and verify all saved states remain correct.

### Navigation and usability

-   [ ] Every feature card opens the correct destination.
-   [ ] Active tab/section matches the selected feature.
-   [ ] Back navigation returns to a sensible place.
-   [ ] Sticky header does not cover section headings or focused
    requirements.
-   [ ] No dead-end screens or misleading empty states.
-   [ ] Buttons have clear labels and distinct primary/secondary
    hierarchy.
-   [ ] Counts and progress update after actions.
-   [ ] Loading, success and failure states are visible.
-   [ ] Keyboard focus is visible and logical.

### Responsive and regression

-   [ ] Desktop layout.
-   [ ] Tablet layout.
-   [ ] Mobile at narrow widths, including 320px and 390px where
    supported.
-   [ ] No horizontal overflow.
-   [ ] No clipped dialogs, menus or action buttons.
-   [ ] Reduced-motion behaviour.
-   [ ] Existing authentication, demo isolation, Brief Library, rename,
    search, delete and export flows still work.

------------------------------------------------------------------------

## 8. Required implementation approach

1.  Inspect the current frontend, backend contracts, tests and existing
    product/spec documents before editing.
2.  Map each workspace entry point to its actual route, tab or
    component.
3.  Run the current tests first and record baseline failures.
4.  Execute the end-to-end scenario using the real UI and configured
    backend.
5.  Compare actual behaviour against this document.
6.  Fix genuine gaps in navigation, state handling, persistence,
    accessibility and visual clarity.
7.  Reuse existing components, APIs and data models wherever possible.
8.  Add or update regression tests for every bug fixed.
9.  Do not replace real functionality with mock data, hard-coded success
    states or decorative interactions.
10. Do not rewrite unrelated pages or perform a broad redesign.

If a promised capability is not supported by the current backend, do not
fake it. Identify the gap, explain the smallest safe implementation
needed, and implement it only if it fits the existing architecture
without breaking compatibility. Otherwise document it as blocked.

------------------------------------------------------------------------

## 9. Completion report

When finished, provide:

-   Each workflow tested and its result.
-   Every mismatch found between the current app and this specification.
-   Files changed and why.
-   Backend/API/database changes, if any.
-   Tests added or updated.
-   Lint and build results.
-   Browser test results, including any environment-related failures.
-   Screenshots for the workspace overview and each of the three core
    tools.
-   Remaining limitations or unverified behaviour.

**Do not claim a test passed if it was not actually run.** If Playwright
or browser launch is blocked, report that clearly and still run the
checks that are available.

## 10. Definition of acceptance

This phase is complete only when a user can move through the product
naturally:

**Client message → Analysis → Requirements review → Misunderstanding
Simulator → Clarifications → Scope Time Machine → Definition of Done →
Exported brief**

The workflow must be understandable, traceable, persistent and honest
about what is confirmed, pending, rejected or verified.

After implementing and verifying the necessary fixes, stop for visual
review. Do not deploy.
