# BriefReady --- Three-Feature End-to-End Reliability UAT

**Purpose:** Prove that Misunderstanding Simulator, Scope Time Machine,
and Definition of Done work together reliably, preserve evidence, and
retain decisions across refresh and re-login.

**Environment:** Prefer staging and a disposable test account. If using
production, create a clearly labelled synthetic project and clean it up
safely afterward.\
**Project:** Northstar Yoga Studio Booking Platform\
**Project type:** Website\
**Analysis depth:** Thorough\
**Data:** Fictional test data only.

## 1. Acceptance objective

This test must verify the complete chain:

1.  Submit a realistic client brief.
2.  Generate and resolve misunderstandings.
3.  Publish approved scope baseline v1.
4.  Submit a later client message that changes existing requirements.
5.  Verify Scope Time Machine classifies changes correctly.
6.  Approve the scope change and publish the next version.
7.  Verify Definition of Done flags affected criteria.
8.  Re-verify affected criteria with evidence and human review.
9.  Confirm historical versions, decisions, and evidence remain intact.
10. Confirm persistence after refresh, logout, and sign-in.

Do not mark a step passed merely because a button responds. Verify the
resulting saved state through the UI and, where possible, the API or
database.

------------------------------------------------------------------------

## 2. Initial client brief

Create a new brief with the following exact fictional request.

**Project name:** Northstar Yoga Studio Booking Platform\
**Project type:** Website\
**Analysis depth:** Thorough

### Client request

> We need a website for Northstar Yoga Studio so members can discover
> classes and book their places.
>
> The website should show our weekly class timetable, including the
> class name, instructor, date, time, duration, and available spaces.
> Members should be able to book a class and receive a booking
> confirmation by email.
>
> We offer drop-in classes and monthly memberships. Members should be
> able to see the difference between these options and understand what
> each one includes before booking.
>
> The booking experience should be quick and simple. People should not
> have to go through too many steps.
>
> If a class is full, visitors should be able to join a waitlist and be
> notified if a place becomes available.
>
> We need an About page explaining the studio, our instructors, and our
> approach to yoga. We also need a contact page with our location,
> opening hours, email address, and a contact form.
>
> The design should feel calm, premium, welcoming, and uncluttered. It
> should work well on phones because many of our members book on mobile.
>
> We want the first version ready before our spring open day. Our team
> will provide the class descriptions, instructor biographies, studio
> photographs, and membership prices.
>
> Initially, we expect around 12 classes per week and approximately 150
> members. Later, we may want gift cards, class packages, and the
> ability for instructors to manage their own schedules.
>
> The studio manager must approve the final design before the website
> goes live.

## 3. Phase A --- Brief extraction

1.  Create the brief using the exact project name and request above.
2.  Confirm Website and Thorough are selected.
3.  Analyse the request.
4.  Inspect requirements, vague terms, missing information,
    clarification questions, dependencies, and suggestions.

**Expected:** Original wording is preserved. Explicit requirements are
distinguishable from ambiguity, missing information, and optional future
ideas. Missing details must not be presented as confirmed client intent.

Check: - \[ \] Project type remains Website. - \[ \] Original request is
preserved. - \[ \] Extracted requirements retain source evidence where
applicable. - \[ \] Missing information is not treated as confirmed. -
\[ \] Suggestions are distinguishable from committed scope. - \[ \]
Refresh does not lose the analysis.

Record project ID, analysis ID, item counts, and evidence.

## 4. Phase B --- Misunderstanding Simulator

Use this ambiguous wording:

> The booking experience should be quick and simple. People should not
> have to go through too many steps.

1.  Open Misunderstanding Simulator from the brief shortcut.
2.  Confirm it opens the ambiguity-analysis experience, not merely a
    generic clarification list.
3.  Open the ambiguity associated with "quick and simple."
4.  Generate or load possible interpretations.
5.  Inspect the original wording, source context, and each
    interpretation.
6.  Select one interpretation.
7.  Close and reopen the simulator to verify persistence.

Possible interpretations for evaluation (not mandatory AI output):

-   **Fewer booking steps:** choose a class, enter/confirm details, and
    receive confirmation without unnecessary screens.
-   **Faster page interaction:** timetable and booking pages load and
    respond quickly, especially on mobile.
-   **Clear booking journey:** next actions, availability, pricing, and
    confirmation states are obvious.

**Test decision:** Select **Fewer booking steps**.

Record this as a test decision only. Do not claim that the real client
confirmed it unless the product explicitly records a client-approved
clarification.

Pass criteria: - \[ \] Shortcut opens the correct simulator
experience. - \[ \] Original client wording is accurate. - \[ \]
Interpretations are meaningfully distinct. - \[ \] Suggestions are
grounded in the source, not invented evidence. - \[ \] The system does
not claim the client confirmed an interpretation. - \[ \]
Selection/rejection is recorded correctly. - \[ \] Decision persists
after reopening. - \[ \] Related requirement or clarification can be
opened.

## 5. Phase C --- Resolve clarifications

Enter these fictional answers through the clarification workflow:

  -----------------------------------------------------------------------
  Clarification                       Test answer
  ----------------------------------- -----------------------------------
  What does "quick and simple" mean?  Members should book in no more than
                                      three main steps: choose class,
                                      enter/confirm booking details,
                                      receive confirmation.

  What is the spring open day date?   20 March 2027.

  What happens when a class is full?  Visitors can join a waitlist.
                                      Notify the next eligible person by
                                      email when a place becomes
                                      available.

  Which membership options launch?    Drop-in booking and one monthly
                                      membership option. Exact prices
                                      will be supplied by the client.

  Who approves the final design?      The studio manager.
  -----------------------------------------------------------------------

1.  Resolve the corresponding questions.
2.  Verify each answer is attached to the correct question.
3.  Confirm open clarification counts update.
4.  Re-review requirements and decisions.
5.  Accept only requirements supported by the request or explicit test
    clarification.
6.  Leave optional suggestions unapproved unless explicitly included.

Pass criteria: - \[ \] Answers are saved against the correct
questions. - \[ \] Counts update accurately. - \[ \] Original wording
and clarification history remain available. - \[ \] Clarification
answers do not overwrite the original request. - \[ \] Unresolved or
optional items are not silently approved. - \[ \] Decisions persist
after refresh.

## 6. Phase D --- Publish approved baseline v1

1.  Open Scope Time Machine.
2.  Review the proposed approved requirements.
3.  Publish the approved scope.
4.  Confirm Version 1 is created.
5.  Reopen it and inspect its requirements and approval metadata.
6.  Export/download the version if supported.

Expected v1 launch scope: - Weekly class timetable with class details
and available spaces. - Class booking and email confirmation. - Drop-in
and monthly membership option presentation. - Waitlist and availability
notification. - About page. - Contact page and contact form. -
Responsive mobile experience. - Three-main-step booking journey based on
the test clarification. - Studio manager design approval.

Pass criteria: - \[ \] Version 1 is created with the correct version
number. - \[ \] Only approved requirements are included. - \[ \]
Requirements are traceable to source evidence or explicit
clarification. - \[ \] Approval metadata is recorded. - \[ \] Version 1
can be reopened. - \[ \] Version 1 remains unchanged after later
submissions.

Record version number, timestamp, approver, requirement count, and
exported baseline.

## 7. Phase E --- Submit a later client update

Submit this exact fictional message through Scope Time Machine:

### New client update

> We reviewed the booking plan and need to make a few changes before
> development continues.
>
> First, the booking journey should now allow members to book up to
> three classes in one transaction instead of booking each class
> separately.
>
> We also want the timetable to include a filter for class type, such as
> Hatha, Vinyasa, and Yin.
>
> The waitlist should remain part of the first release, but
> notifications should be sent by both email and SMS.
>
> The studio manager has decided that instructor self-service schedule
> management can wait until a later phase. The launch team will manage
> the timetable manually.
>
> Everything else in the previously approved scope should remain as
> agreed.

Expected change classifications:

  -----------------------------------------------------------------------
  Update                              Expected classification
  ----------------------------------- -----------------------------------
  Book up to three classes in one     Modified existing requirement
  transaction                         

  Filter timetable by class type      New requirement

  Add SMS waitlist notification       Modified existing requirement

  Instructor self-service moved to    Deferred/out of launch scope, with
  later phase                         decision history

  All other approved requirements     Unchanged
  -----------------------------------------------------------------------

The update must not be treated as a replacement for the entire original
scope.

## 8. Phase F --- Validate Scope Time Machine

1.  Submit the update.
2.  Inspect the proposed comparison.
3.  Expand original and proposed wording.
4.  Inspect evidence and classification rationale.
5.  Check unchanged requirements.
6.  Check whether any uncertainty requires clarification.
7.  Do not approve the changes yet.

Pass criteria: - \[ \] Booking requirement is classified as modified. -
\[ \] Class-type filtering is classified as new. - \[ \] Waitlist
notification change is classified as modified. - \[ \] Instructor
self-service is not silently deleted without a recorded decision. - \[
\] Unchanged requirements remain unchanged. - \[ \] Every proposed
change is traceable to the new message. - \[ \] Uncertain changes
require clarification or explicit review. - \[ \] Submitting the update
does not mutate v1.

**Separate rejection test:** If supported, submit a separate disposable
proposed change and reject it. Verify the approved baseline remains
unchanged and the rejection appears in history. Do not reject the main
update.

## 9. Phase G --- Approve and publish the next version

1.  Return to the main update.
2.  Resolve any required uncertainty.
3.  Approve the supported changes as a human reviewer.
4.  Confirm the next approved version is published.
5.  Compare it with v1.

Expected new version: - Booking up to three classes in one
transaction. - Class-type timetable filtering. - Email and SMS waitlist
notifications. - Instructor self-service excluded from launch scope or
explicitly deferred. - All unchanged approved requirements retained.

Pass criteria: - \[ \] Human approval is explicit and attributable. - \[
\] Version number increments correctly. - \[ \] v1 remains intact. - \[
\] New version contains only approved changes. - \[ \] Rejected or
uncertain changes are not silently included. - \[ \] Submission and
approval history is recorded. - \[ \] Both versions persist after
refresh.

## 10. Phase H --- Definition of Done impact detection

1.  Open Definition of Done.
2.  Inspect existing criteria for booking, waitlist, and timetable.
3.  Check whether the approved scope change flags affected criteria for
    review/re-verification.
4.  Inspect unaffected criteria.
5.  Generate or update criteria for newly approved requirements.

Expected impact:

  -----------------------------------------------------------------------
  Scope change                        Expected DoD impact
  ----------------------------------- -----------------------------------
  Multiple-class booking              Existing booking criterion must be
                                      updated and re-verified.

  Class-type filtering                New acceptance criterion should be
                                      created.

  SMS waitlist notification           Existing notification criterion
                                      must be updated and re-verified.

  Instructor self-service deferred    Launch criterion must be
                                      deferred/out of scope or otherwise
                                      explicitly handled, with history
                                      preserved.
  -----------------------------------------------------------------------

Example criteria:

**Multiple-class booking:** A member can select up to three classes and
complete one transaction. Booking records and confirmation accurately
reflect all selected classes.

**Class-type filtering:** A visitor can filter by Hatha, Vinyasa, and
Yin. Results show matching classes, and clearing the filter restores the
full timetable.

**Email and SMS waitlist notifications:** When a place becomes
available, the next eligible waitlisted member receives the configured
email and SMS notifications. Notification outcomes are recorded.

These are test criteria, not proof that the functionality has been
implemented.

Pass criteria: - \[ \] Affected criteria are identified against the
approved scope version. - \[ \] Unaffected criteria are not
unnecessarily invalidated. - \[ \] New requirements receive criteria. -
\[ \] Criteria remain linked to their requirements. - \[ \] Previous
criteria and review history remain accessible. - \[ \] Scope approval
alone does not mark criteria Passed.

## 11. Phase I --- Re-verify with evidence

Use test evidence; do not fabricate proof of a real implementation.
Attach a clearly labelled test report, file, URL, or notes using the
application's supported evidence mechanism.

  -----------------------------------------------------------------------
  Criterion                           Example evidence
  ----------------------------------- -----------------------------------
  Multiple-class booking              Test report showing one transaction
                                      with three selected classes.

  Class-type filtering                Test report showing Hatha, Vinyasa,
                                      and Yin filter results.

  Email and SMS waitlist              Test report showing both
                                      notification channels and recorded
                                      outcomes.
  -----------------------------------------------------------------------

For each affected criterion:

1.  Open it and confirm its status and linked scope version.
2.  Start/reopen verification.
3.  Attach relevant evidence.
4.  Enter verification notes.
5.  Submit for review.
6.  Record a human Pass or Fail decision.
7.  Reopen the criterion and inspect its history.

Negative test: submit incomplete or irrelevant evidence for one
criterion. It must not silently become Passed; the reviewer must be able
to reject it or request more evidence.

Pass criteria: - \[ \] Evidence attaches to the correct criterion. - \[
\] Evidence metadata persists. - \[ \] Criterion references the correct
scope version. - \[ \] Human review is explicit. - \[ \] Incomplete
evidence cannot silently produce Passed. - \[ \] Reviewer and timestamp
are recorded. - \[ \] Previous verification attempts remain accessible.

## 12. Phase J --- Historical integrity

1.  Reopen v1 and the newer approved version.
2.  Compare their contents.
3.  Inspect submission, approval, and rejection history.
4.  Open Definition of Done.
5.  Inspect previous criteria and review history.
6.  Inspect evidence attached before and after the scope change.

Pass criteria: - \[ \] v1 has not been overwritten. - \[ \] New version
contains approved changes. - \[ \] Rejected submissions remain
recorded. - \[ \] Approval metadata remains intact. - \[ \] Previous
criteria and evidence remain accessible. - \[ \] Re-verification does
not erase earlier decisions. - \[ \] Deferred requirements retain
historical context. - \[ \] No duplicate or orphaned criteria appear.

## 13. Phase K --- Refresh, logout, and sign-in

1.  Refresh the project page.
2.  Reopen the simulator and inspect saved decisions.
3.  Inspect both scope versions and submission history.
4.  Inspect DoD statuses, evidence, and review history.
5.  Log out.
6.  Sign in again using the same test account.
7.  Reopen the same project and repeat the checks.
8.  If a second test account is available, attempt to access the first
    account's project.

Pass criteria: - \[ \] Project remains in the account's brief list. - \[
\] Original client request remains intact. - \[ \] Simulator decisions
persist. - \[ \] Clarification answers persist. - \[ \] Scope versions
and submission history persist. - \[ \] DoD criteria, evidence, and
review history persist. - \[ \] Another account cannot access the
project's private data. - \[ \] Refresh/re-login does not create
duplicate projects.

## 14. Phase L --- Failure and concurrency tests

Run in disposable data or an isolated test environment.

  -----------------------------------------------------------------------
  Test                    Action                  Expected behaviour
  ----------------------- ----------------------- -----------------------
  Duplicate submission    Submit same update      No accidental duplicate
                          twice                   approval/version.

  Stale scope approval    Approve in one session, Stale approval
                          then approve stale      rejected; latest
                          session                 version intact.

  Stale simulator update  Save decision from      Conflict detected;
                          outdated revision       newer decision not
                                                  overwritten.

  Stale DoD update        Update criterion using  Conflict detected;
                          old revision            latest criterion
                                                  intact.

  Rejected scope change   Reject a proposed       Approved scope
                          change                  unchanged.

  Incomplete evidence     Submit insufficient     Cannot silently become
                          evidence                Passed.

  Refresh during review   Refresh after saving    Saved state recovers;
                                                  unsaved state is not
                                                  falsely reported as
                                                  saved.

  Cross-account access    Access another          Access denied without
                          account's project       data disclosure.

  Empty update            Submit whitespace-only  Clear validation error;
                          update                  no new version.

  Provider failure        Simulate provider       Clear error/documented
                          outage where supported  fallback; no corrupted
                                                  partial state.
  -----------------------------------------------------------------------

Record actual response, status code, and persisted state.

## 15. Final acceptance checklist

### Misunderstanding Simulator

-   [ ] Correct navigation.
-   [ ] Original wording preserved.
-   [ ] Distinct interpretations generated.
-   [ ] Evidence grounding verified.
-   [ ] Selection and rejection work.
-   [ ] Decisions persist.
-   [ ] No invented client confirmation.

### Scope Time Machine

-   [ ] Baseline v1 published.
-   [ ] New update compared against v1.
-   [ ] Modified, new, unchanged, and deferred items classified
    correctly.
-   [ ] Human approval required.
-   [ ] New version published correctly.
-   [ ] Previous version remains immutable.
-   [ ] Concurrent approval protection works.

### Definition of Done

-   [ ] Criteria generated from approved scope.
-   [ ] Affected criteria identified after scope change.
-   [ ] New requirements receive criteria.
-   [ ] Unaffected criteria remain valid.
-   [ ] Evidence attaches correctly.
-   [ ] Human review required.
-   [ ] Pass/Fail decisions persist.
-   [ ] Historical verification remains intact.

### End-to-end integrity

-   [ ] All three features work together.
-   [ ] Refresh persistence verified.
-   [ ] Logout/login persistence verified.
-   [ ] Cross-account isolation verified.
-   [ ] No data loss.
-   [ ] No silent scope mutation.
-   [ ] No invented evidence or client approval.
-   [ ] No unresolved critical defects.

## 16. Execution report --- complete only after running

Do not pre-fill this section with assumed successes.

| Field | Actual result |
| --- | --- |
| Test date/time | 19 December 2026, approximately 18:18 IST (workspace clock) |
| Environment | Local FastAPI application and disposable in-memory SQLite, with the configured Gemini and Adaption providers. Playwright failed during startup. |
| Application version / commit | Local working tree based on `eb7bf19`, including pre-existing local changes |
| Test account identifier | Disposable `northstar-…@example.test` account, registration HTTP `200` |
| Project ID / Analysis ID | None created. The authenticated project list contained zero projects after the attempt. |
| Initial / updated scope versions | Phase A blocked creation of v1 and subsequent versions. |
| Simulator result | Northstar workflow blocked. Local backend regression tests passed. |
| Scope Time Machine result | Northstar comparison and approvals blocked. Local backend regression tests passed. |
| Definition of Done result | Northstar impact assessment and evidence review blocked. Local backend regression tests passed. |
| Persistence result | Failed extraction left no project in the account. Browser refresh and re-login on the Northstar project remain unverified. |
| Concurrency result | Local backend tests passed for stale scope approvals, simulator updates, and DoD reviews. Northstar concurrency remains unverified. |
| Cross-account isolation result | Local backend tests passed for private project data. Northstar isolation remains unverified. |
| Failed tests | Phase A extraction returned HTTP `503`. Playwright could not launch a child process (`spawn EPERM`), including a direct Edge launch. Backend suite reported **36 passed in 70.02 s**. |
| Open defects | Two environment blockers. Evidence was insufficient to attribute either blocker to a BriefReady defect. |
| Final verdict | **NOT RUN** for full acceptance under the verdict rules below. Phase A was attempted and phases B–L of the Northstar workflow could not be completed. |

The backend suite ran `test_scope_history.py`, `test_simulation.py`,
`test_definition_of_done.py`, and `test_auth.py` with fixture-controlled
provider responses. It verified scope version history, simulator decisions,
DoD evidence and human review, stale-write protection, and account isolation.
The Northstar extraction attempt used the configured providers directly.

### Retry on 19 December 2026 at approximately 18:40 IST

The exact Northstar brief was resubmitted with Website and Thorough on a
fresh disposable local account. Gemini and Adaption each exhausted three
connection attempts. The API again returned HTTP `503`, and the account
contained zero saved projects. Playwright also returned `spawn EPERM` when
launching Chrome. A read-only request to the deployed homepage could not
connect through the configured local proxy. The acceptance verdict remains
**NOT RUN**.

### Defect log

| Phase and reproduction | Expected and observed | Severity and data integrity |
| --- | --- | --- |
| A. Register a disposable account and call `POST /api/analyse` with the §2 brief, Website, and Thorough. | Expected HTTP `201` and a saved analysis. Gemini and Adaption each exhausted three connection attempts. The API returned HTTP `503` with `A network error prevented reaching Adaption. Please try again.` The project list contained zero projects. | High for completing UAT. The failed extraction left no project or scope state. |
| A–L. Run the Playwright API project with Edge and the flagship workflow filter, then try launching Edge directly through Playwright. | Expected a browser session. Both attempts stopped with `spawn EPERM` before browser assertions could run. | High for browser coverage. No project writes occurred through Playwright. |

### Verdict rules

**PASS:** All critical feature, workflow, persistence, and security
checks pass. No unresolved critical/high defects remain.

**PASS WITH MINOR LIMITATIONS:** All critical workflows and
data-integrity checks pass. Only documented non-blocking issues remain.

**FAIL:** Any flagship feature loses/corrupts data, silently changes
approved scope, invents client approval/evidence, bypasses human review,
loses history, or permits unauthorised project access.

**NOT RUN:** The test has not been executed or evidence is insufficient.

------------------------------------------------------------------------

## Instructions to the testing/implementation agent

1.  Read existing code, API contracts, database models, migrations, and
    tests before changing anything.
2.  Execute this exact fictional brief and update against the actual
    application.
3.  Exercise the real frontend, backend, and persistence; do not replace
    the flagship workflows with mocked implementations.
4.  Use isolated test data and clean up synthetic records/accounts
    safely after recording results.
5.  Never weaken validation, remove human approval gates, or alter
    historical records to make a test pass.
6.  When a defect appears, reproduce it, identify root cause, make the
    smallest appropriate fix, add a regression test, and rerun relevant
    suites.
7.  Report a test as passed only after verifying its expected persisted
    state.
8.  Separate verified results, unverified checks, environment
    limitations, and known defects.
9.  Do not claim production readiness based solely on mocked AI
    responses or unit tests.

**The objective is not to make the test green by changing expected
behaviour. It is to prove that BriefReady reliably preserves client
intent, approved scope, and verification history through the entire
project lifecycle.**
