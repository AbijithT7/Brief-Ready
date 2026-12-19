# BriefReady --- Frontend Redesign Specification

## 1. Goal

Redesign the BriefReady frontend so it feels polished, distinctive,
responsive and intuitive without changing its established visual
identity.

**This is a refinement, not a rebrand.** Improve layout, typography,
spacing, hierarchy, components and interaction quality while preserving
the existing look and feel.

## 2. Non-negotiable: preserve the current identity

Keep these exactly as they are unless a genuine bug requires a minimal
adjustment:

- Existing page background and pixel-grid pattern.
- Existing colour palette and signature accents.
- Existing overall template and brand identity.
- Existing pixel-style headline treatment and logo.
- Existing content, routes, product functionality and navigation
  behaviour.

Do **not** introduce a new theme, noir aesthetic, unrelated gradients, a
different background, or a generic SaaS template. Do not replace the
current identity with a new visual concept.

## 3. What needs improvement

The current interface feels ordinary and overly presentation-like.
Address:

- Excessive vertical whitespace and sections that each feel like
  separate slides.
- Repetitive centred headings followed by identical rows of cards.
- Generic rounded boxes and unnecessary borders.
- Weak typography hierarchy and ordinary-looking body text.
- Inconsistent spacing, alignment, sizing and component proportions.
- Illustrations that look like abstract flowcharts rather than
  understandable product examples.
- Overly large or repetitive content areas and footer elements.
- Dense or confusing workflows in the workspace.

Use content-driven section heights. Avoid full-viewport sections unless
the content genuinely needs them.

## 4. Design system

Before redesigning individual pages, inspect the existing CSS,
components and design tokens. Create or consolidate a small, consistent
system that works with the existing identity.

### Typography

- Keep the existing pixel treatment for the brand and designated
  display headlines.
- Introduce a highly readable, characterful sans-serif for regular
  text (for example, Geist or Space Grotesk, subject to compatibility
  and visual testing).
- Define consistent styles for page titles, section headings, body
  text, labels, helper text and buttons.
- Improve line height, contrast, wrapping and small-screen
  readability.
- Avoid using pixel fonts for paragraphs, form labels or dense data.

### Layout and spacing

- Use a consistent spacing scale and alignment system.
- Establish clear content widths and responsive gutters.
- Reduce unnecessary vertical gaps.
- Align headings, descriptions, cards, forms and actions
  intentionally.
- Use varied layouts where appropriate; do not make every section a
  three-card grid.
- Prefer compact, useful content over decorative empty space.

### Components

- Standardise button height, padding, radius, typography and
  interaction states.
- Make primary, secondary, tertiary and destructive actions visually
  distinct.
- Improve input fields, tabs, badges, menus, dialogs, cards, tables
  and empty states.
- Use borders and surfaces sparingly; preserve the current palette.
- Ensure visible hover, focus, active, disabled, loading and error
  states.

## 5. Landing page

Make the landing page cohesive and concise rather than a sequence of
presentation slides.

### Hero

- Preserve the current hero identity, background and headline style.
- Improve composition, alignment, text width and spacing.
- Keep the brief composer prominent and easy to understand.
- Reserve a deliberate area for the future interactive 3D robot
  mascot; do not add a placeholder that disrupts the layout.
- Keep calls to action clear and visually prioritised.

### Outputs and feature explanation

- Remove repetitive layouts and unnecessary vertical gaps.
- Integrate the outputs and three advanced features into a compact,
  coherent page structure.
- Keep the "From confusion to clarity" explanation, but make each
  feature understandable at a glance through realistic mini-examples
  rather than abstract flowcharts.

Explain the features in plain language:

1.  **Misunderstanding Simulator**\
    Client says "advanced search" → BriefReady shows plausible meanings
    → user clarifies what the client means.

2.  **Scope Time Machine**\
    Original agreement → client requests a change → team reviews and
    approves/rejects it → approved versions remain available.

3.  **Definition of Done Engine**\
    Requirement → measurable test → evidence → human review and verified
    result.

Use compact product-like visuals, concise labels and minimal copy. Avoid
technical terms such as "REQ", "FSM" or unexplained version jargon in
visitor-facing content.

### Page length

- Aim for approximately 2--3 desktop viewport heights for the landing
  page, depending on final content.
- Do not force every section to occupy a full screen.
- Keep navigation and footer compact and functional.
- Remove duplicate content and ensure counts/headings match what is
  actually displayed.

## 6. Dashboard

Make the dashboard feel like a useful working environment, not a
collection of generic cards.

- Prioritise "Start a new brief" and recent/active projects.
- Make project status and next actions immediately understandable.
- Use compact project rows or varied layouts where they improve
  scanability.
- Keep search and frequently used actions easy to find.
- Provide clear empty, loading, error and success states.
- Preserve demo/personal account distinctions and all existing project
  isolation.

## 7. Project workspace

The workspace is where the product's value must become obvious.

- Keep Requirements, Vague Terms, Questions and Deliverables easy to
  navigate.
- Make Scope Time Machine, Misunderstanding Simulator and Definition
  of Done understandable without requiring users to learn technical
  terminology.
- Show the next recommended action where useful.
- Make source quotations, evidence, scope status and approval history
  easy to scan.
- Distinguish AI suggestions from confirmed client answers and
  human-approved decisions.
- Make approve/reject actions prominent, accessible and responsive.
- Explain irreversible or consequential actions before confirmation.
- Avoid hiding important workflow state inside dense cards or menus.

### Feature-specific clarity

- **Misunderstanding Simulator:** Show the original client wording,
  possible interpretations, what differs, and the
  clarification/confirmation action.
- **Scope Time Machine:** Show what changed, what was previously
  agreed, the proposed wording, evidence, and approval status. Make
  version history understandable.
- **Definition of Done:** Show the requirement, measurable acceptance
  criteria, evidence, reviewer and current status. Make the transition
  from work to review to pass/fail obvious.

## 8. Login, registration and account menu

- Preserve current authentication behaviour and routes.
- Make login and registration visually consistent with the rest of
  BriefReady.
- Keep demo credentials easy to find; the fill-demo action should
  populate fields without automatically submitting.
- Keep the account menu visible and usable on authenticated pages and
  mobile layouts.
- Ensure session restoration, intended-destination redirects, logout
  and error states continue working.

## 9. Interaction design toolkit

Use these patterns where they improve usability. Do not add effects
merely for decoration.

### Micro-interactions

- **Toggle squash:** subtle compression when switches change.
- **Hold to confirm:** only for genuinely consequential actions;
  provide clear progress and an accessible alternative.
- **Magnetic button:** subtle pointer attraction for selected
  prominent desktop CTAs; disable on touch/reduced-motion.
- **Tap pill glide:** smooth active indicator for tabs and segmented
  controls.
- **Skeleton handoff:** transition loading skeletons into real content
  without layout jumps.
- **Button to progress:** show immediate progress for brief analysis,
  generation, submission and export.
- **Origin-aware menu:** menus open from their trigger and remain
  within the viewport.
- **Search expand:** compact search expands when activated, without
  shifting or obscuring essential content.
- **Velocity tilt:** very subtle tilt for selected illustrations or
  the future mascot; never apply to dense content or essential
  controls.
- **Liquid heart:** optional feedback reaction only if a genuine
  feedback interaction exists.
- **Pulse to confirm:** restrained confirmation pulse after successful
  saves or approvals.
- **Expand the same element:** expand cards/details in place rather
  than navigating unnecessarily.
- **Crossfade icons with blur:** use for state changes where the icon
  meaning changes.
- **Rubber-band past the edge:** use native/platform-appropriate
  overscroll behaviour; do not create disorienting custom scroll
  effects.
- **Reveal with masks:** use for selected illustrations and section
  reveals, keeping text accessible.
- **Stage the focus:** guide users through multi-step tasks by
  progressively highlighting the next action.

### Motion rules

- Keep animations short, purposeful and consistent.
- Avoid constant motion, excessive parallax, bouncing, and distracting
  effects.
- Respect `prefers-reduced-motion` and the app's existing
  reduced-motion setting.
- Do not make animation the only way to communicate state.
- Ensure touch, keyboard and screen-reader users receive equivalent
  feedback.

## 10. UX principles

Apply these principles throughout the product:

- **Fitts's Law:** Make frequent and important actions easy to reach
  and large enough to target.
- **Hick's Law:** Reduce simultaneous choices; group or progressively
  reveal secondary actions.
- **Doherty Threshold:** Provide immediate feedback and perceived
  responsiveness. Use skeletons/progress states for longer operations;
  never fake completion.
- **Frequency of use:** Keep common actions visible and quick; place
  rare/destructive actions in appropriate secondary locations.
- Maintain clear visual hierarchy, predictable navigation,
  understandable labels and recoverable errors.

## 11. Future 3D robot mascot

The mascot is a planned signature element, not a reason to change the
brand.

- Design its placement and surrounding layout now, but integrate the
  actual 3D mascot as a later dedicated task.
- It should feel like a friendly robot doll/character, not a generic
  chatbot icon.
- Keep it visually consistent with the existing pixel identity and
  palette.
- Use interaction sparingly: subtle idle movement, pointer/touch
  response and contextual reactions.
- Do not let it obscure the composer, navigation, text or primary
  actions.
- Provide a static/fallback representation for low-powered devices,
  mobile constraints and reduced-motion settings.
- Do not load a heavy 3D asset on every page if it is only needed on
  the landing page.

## 12. Responsive and accessible behaviour

- Test desktop, tablet and mobile layouts.
- No horizontal overflow, clipped menus, overlapping controls or tiny
  tap targets.
- Keep navigation and account access usable on mobile.
- Forms must remain readable and usable without zooming.
- Ensure visible keyboard focus, semantic controls, appropriate labels
  and sufficient contrast.
- Support reduced motion.
- Avoid hover-only functionality.

## 13. Technical constraints

- Inspect the existing codebase before changing components.
- Reuse existing components and tokens where sensible; avoid adding
  dependencies without a clear need.
- Preserve all existing routes, API contracts, authentication, session
  handling, project ownership, demo isolation and feature workflows.
- Do not modify backend logic or database schemas as part of this
  frontend redesign.
- Do not remove working functionality to simplify the design.
- Avoid broad rewrites when targeted component changes are safer.
- Keep performance in mind: avoid unnecessary animation libraries,
  oversized assets and layout shifts.

## 14. Suggested implementation order

Work in reviewable stages:

1.  Audit current frontend components, styles, routes and screenshots.
2.  Establish typography, spacing and component tokens while preserving
    the existing background, colours and branding.
3.  Redesign the landing page composition and feature explanations.
4.  Redesign dashboard layout and project discovery.
5.  Redesign workspace navigation and the three feature workflows.
6.  Polish login, registration and account menus.
7.  Integrate the 3D robot mascot as a separate final visual task.
8.  Complete responsive, accessibility and performance polish.

Do not attempt an uncontrolled, one-shot rewrite of every page. Keep
each stage coherent and test it before proceeding.

## 15. Verification checklist

For each stage:

- Run frontend lint and production build.
- Run relevant Playwright tests.
- Check desktop and mobile screenshots.
- Verify no horizontal overflow or clipped content.
- Verify navigation, login, logout, session persistence and account
  menu.
- Verify brief creation and project resume.
- Verify all three feature workflows still function.
- Verify loading, error, empty and success states.
- Verify keyboard navigation and reduced-motion behaviour.
- Confirm the existing background, palette, pixel grid, logo and
  headline identity remain intact.

## 16. Definition of success

The redesign is successful when:

- It unmistakably still looks like BriefReady.
- The existing background, colours, pixel grid and branding are
  preserved.
- The landing page feels like one cohesive website, not stacked
  presentation slides.
- Typography, spacing, alignment and hierarchy feel intentional.
- Visitors can understand the three advanced features in seconds.
- Dashboard and workspace actions are easier to discover and use.
- Interactions feel responsive and satisfying without becoming
  distracting.
- Desktop and mobile experiences are polished.
- No existing product functionality is broken.

**Final instruction:** Improve the experience without replacing the
identity. BriefReady should look and feel like a much more mature
version of itself---not a different product.

## 17. Critical correction: visual regressions and reference fidelity

The first redesign attempts introduced regressions: the original pixel-grid background was replaced by a gradient, the page content became excessively narrow and tiny, and the feature illustrations were replaced with compressed text rows. These outcomes are explicitly unacceptable.

### Source of truth

- Treat the **original BriefReady landing page screenshot supplied before the redesign** as the visual baseline for the background, palette, page width, overall scale and brand identity.
- Do not use the later regressed screenshots as design references.
- Inspect the actual existing CSS, background assets, layout components and Git history before editing. Identify the exact original background implementation and preserve it.
- If the original background or layout was accidentally changed, restore the original implementation from Git/history or the existing source assets rather than approximating it with a new gradient or pattern.

### Absolutely do not do these things

- Do not replace, recolour, blur, fade, crop or substantially alter the original pixel-grid background.
- Do not introduce a new gradient background or a different visual theme.
- Do not constrain the whole landing page to a narrow documentation-style column.
- Do not shrink headings, body text, controls or illustrations to make all content fit into one viewport.
- Do not turn the feature explanations into plain text tables, compressed rows or documentation blocks.
- Do not remove the existing product illustrations and replace them with text-only descriptions.
- Do not redesign unrelated pages or change working functionality while correcting the landing page.

### Required landing-page composition

- Retain the original full-width page composition and generous but intentional use of the available viewport.
- Keep the hero headline large and pixel-styled, with readable supporting copy and a prominent composer.
- Keep content widths, font sizes and spacing at a comfortable desktop scale; use responsive adjustments only where needed for smaller screens.
- Explain the three features with compact, clear, product-like illustrations or mini-interactions—not abstract flowcharts and not text-only rows.
- The feature area should feel like part of the same website, not three presentation slides or a separate documentation page.
- Use the existing colours and surface treatments. Improve hierarchy and alignment without changing the visual identity.
- Do not force the whole landing page into one screen. A natural page scroll is acceptable; avoid both excessive section height and extreme compression.

### Safe recovery workflow

1. Inspect the current diff and identify which changes caused the visual regression.
2. Compare the current implementation with the original screenshot and original source implementation.
3. Revert only the regressive landing-page/CSS changes. Preserve unrelated working code and features.
4. Restore the original pixel-grid background, full-width proportions, headline scale and brand colours first.
5. Reintroduce the three feature explanations as visual mini-stories while keeping their copy concise and understandable.
6. Make one focused visual change at a time. Do not perform another wholesale redesign.
7. Capture desktop and mobile screenshots and compare them side by side with the original baseline.
8. Check that text and illustrations are legible at normal browser zoom, content is not squeezed into a narrow column, and there is no horizontal overflow.
9. Run lint, build and relevant landing-page browser tests. Report any checks not run; do not claim visual verification without inspecting screenshots.

### Approval gate

Do not proceed to the dashboard, workspace, login or mascot redesign until the landing page has been visually reviewed and approved. First deliver a restored, polished landing page that clearly preserves the original BriefReady identity. If the original background or layout cannot be confidently restored, stop and report what is missing instead of inventing a replacement.

#PHASE 1

# BRIEFREADY — FRONTEND POLISH PHASE

Implement three coordinated improvements across the existing BriefReady frontend:

1. Typography overhaul
2. Unified button and interaction system
3. Abira AI assistant and mascot refinement

IMPORTANT: This is a refinement of the existing product, NOT a complete redesign.

## NON-NEGOTIABLE DESIGN RULES

Preserve the existing:

- WebGL pixel-grid background.
- Dark visual identity.
- Existing colour palette and ice-blue accents.
- Prism and aurora effects.
- Logo and branding.
- Overall page layouts and compositions.
- Existing functionality and navigation.

Do not replace the existing visual template or introduce a different design language.

---

# 1. TYPOGRAPHY OVERHAUL

Create a consistent typography system throughout the application.

### Font direction

- Geist or Inter for regular interface text.
- Space Grotesk for selected headings where appropriate.
- Existing pixel font retained for the BriefReady logo and signature display headings.

### Improvements

- Establish consistent font sizes and weights.
- Improve heading hierarchy.
- Refine line heights and letter spacing.
- Improve readability of descriptions, labels, inputs and status indicators.
- Standardise typography across the landing page, dashboard, library, authentication and workspace.

Create reusable typography tokens rather than styling individual pages independently.

Do not remove the pixel typography that gives BriefReady its identity.

# 2. BUTTON & INTERACTION SYSTEM

Create a reusable button and interaction design system.

### Button hierarchy

Implement consistent styles for:

- Primary buttons.
- Secondary buttons.
- Tertiary buttons.
- Destructive buttons.
- Icon-only buttons.
- Compact action buttons.

### Visual behaviour

- Consistent heights, padding and corner radii.
- Ice-blue primary CTA styling.
- Frosted secondary buttons.
- Subtle hover illumination.
- Clear pressed and disabled states.
- Accessible focus indicators.
- Smooth transitions.

### Advanced interactions

Incorporate where appropriate:

1. Toggle squash.
2. Magnetic button movement.
3. Hold-to-confirm for destructive or consequential actions.
4. Tap-pill glide.
5. Button-to-progress transitions.
6. Pulse-to-confirm feedback.
7. Crossfade icons with subtle blur.
8. Expand-the-same-element interactions.
9. Skeleton handoff.
10. Reveal animations using masks.

Apply Fitts's Law, Hick's Law and the Doherty Threshold principles to improve usability.

Do not add animations simply for decoration.

Avoid excessive motion, distracting effects and unnecessary GPU usage.

Respect prefers-reduced-motion.

# 3. ABIRA — AI ASSISTANT

The AI assistant's official name is:

**ABIRA**

BriefReady remains the product name.

Abira is the AI assistant and its existing robot mascot.

### A. Identity

- Replace user-facing references to Briefly with Abira.
- Update chat headings, welcome messages, tooltips and accessibility labels.
- Give Abira a consistent personality: intelligent, friendly, concise and helpful.
- Use the introduction: "Hi, I'm Abira. Let's turn messy client requests into clear, actionable briefs."

### B. Mascot

- Preserve the existing mascot artwork.
- Refine the existing 3D appearance.
- Improve depth, lighting, materials and subtle character movement.
- Add natural idle animations and subtle expressions.
- Avoid making the mascot look like a flat image inside a circular frame.
- Maintain consistent rendering across desktop and mobile.

Do not replace the existing mascot with a different character.

### C. Chat interface

- Correct the excessive empty space in the current chat panel.
- Use content-aware responsive height.
- Keep the message input anchored at the bottom.
- Avoid unnecessary duplicate mascot appearances.
- Hide or smoothly transition the floating launcher when the chat is open.
- Add natural typing/thinking indicators.
- Improve message appearance and transitions.
- Refine spacing, alignment and proportions.

### D. Interactions

- Smooth launcher-to-chat transition.
- Subtle floating mascot animation.
- Smooth open and close transitions.
- Clear loading and error states.
- Keyboard accessibility.
- Proper mobile proportions.

### E. Functionality

Preserve all existing:

- Chat APIs.
- Authentication requirements.
- Demo account functionality.
- Conversation handling.
- Backend integration.

Do not introduce fake AI responses or mock functionality into production.

---

# IMPLEMENTATION RULES

1. Inspect the existing frontend architecture before editing.
2. Inspect the current redesign specification.
3. Reuse existing components and utilities wherever possible.
4. Identify shared components before creating replacements.
5. Avoid duplicating CSS or introducing conflicting design tokens.
6. Preserve all existing uncommitted work.
7. Do not modify backend logic or database models.
8. Do not remove working functionality.
9. Do not make unrelated landing-page or navigation changes.
10. Do not stop after implementing only the visual appearance; verify actual interactions.

# VERIFICATION

Run:

- Frontend lint.
- Production build.
- Relevant Playwright tests.
- Desktop and mobile responsive tests.
- Keyboard accessibility checks.
- Reduced-motion checks.

Test at:
320px, 390px, 768px, 1024px and desktop.

Inspect:

- Landing page.
- Dashboard.
- Brief Library.
- Project Workspace.
- Sign-in and registration.
- Abira chat.

Provide screenshots of the updated typography, buttons and Abira interface.

Report:

- Files modified.
- Components reused or created.
- Functionality preserved.
- Tests passed and failed.
- Any outstanding issues.

STOP after these three improvements. Do not proceed to other frontend redesign stages until visual review and approval.

# BRIEFREADY — FRONTEND PHASE 2

Implement the next three frontend improvements:

1. Landing Page refinement.
2. Dashboard and Brief Library refinement.
3. Project Workspace refinement.

Also simplify the global header and footer.

## NON-NEGOTIABLE DESIGN PRESERVATION

Preserve:

- Existing WebGL pixel-grid background.
- Dark visual identity.
- Existing colour palette and ice-blue accents.
- Prism and aurora effects.
- Logo and branding.
- Existing pixel display font.
- Newly implemented regular typography and button system.
- Abira mascot and artwork.

Do not replace the existing design template.

---

## 1. LANDING PAGE

Improve visual hierarchy and content organisation.

- Restore the original flying pixel-dot heading animation.
- Make the three core feature explanations immediately understandable.
- Improve feature illustrations and their visual storytelling.
- Reduce unnecessary vertical scrolling.
- Remove repetitive card layouts and excessive boxed sections.
- Improve CTA placement and visual prominence.
- Ensure the hero communicates BriefReady's value immediately.

Keep the existing background and overall composition.

## 2. DASHBOARD & BRIEF LIBRARY

Improve project discovery and organisation.

- Simplify project rows.
- Improve search and filter interactions.
- Make project statuses easier to understand.
- Improve progress indicators.
- Reduce unnecessary visual clutter.
- Improve empty and loading states.
- Make frequently used actions easier to access.
- Improve mobile project navigation.

Preserve all existing search, sorting, rename, delete, selection and resume functionality.

## 3. PROJECT WORKSPACE

Improve the organisation of the main workspace.

Make these features easy to discover and understand:

- Requirements and source evidence.
- Misunderstanding Simulator.
- Scope Time Machine.
- Definition of Done.
- Acceptance criteria.
- Deliverables and evidence.

Improve:

- Section hierarchy.
- Information density.
- Action placement.
- Comparison layouts.
- Status indicators.
- Review interactions.
- Empty and loading states.

Do not alter the underlying feature logic or API behaviour.

---

## 4. GLOBAL HEADER — SIMPLIFICATION

The current header is too large and contains too many options.

Make it compact and intentional.

Desktop:

- Logo on the left.
- Only essential navigation links in the centre.
- Account actions on the right.
- Consistent compact header height.
- No unnecessary navigation destinations.
- Avoid oversized spacing and excessive padding.

Prioritise:

- Workspace
- Brief Library

Move secondary destinations into an appropriate menu if necessary.

Logged-out users:

- Sign in
- Sign up

Logged-in users:

- Start a Brief
- Account menu

Keep the header visually identical across all routes.

Mobile:

- Compact logo.
- Simple menu button.
- Clear navigation hierarchy.
- No overflowing navigation links.

Do not remove any existing functionality or destinations.

## 5. GLOBAL FOOTER — SIMPLIFICATION

The footer is also unnecessarily large.

- Reduce its vertical height.
- Remove repetitive navigation links.
- Group essential links logically.
- Keep only useful product, legal and support destinations.
- Improve spacing and alignment.
- Preserve the existing visual identity.

Avoid turning the footer into another large content section.

---

## IMPLEMENTATION RULES

1. Inspect the current architecture and existing components first.
2. Preserve all uncommitted work.
3. Reuse existing shared components.
4. Avoid duplicated CSS.
5. Do not modify backend or database logic.
6. Do not change authentication behaviour.
7. Do not remove existing functionality.
8. Do not redesign the approved typography and button system.
9. Do not introduce unnecessary dependencies.

## VERIFICATION

Run lint and production build.

Run relevant Playwright tests where the environment permits.

Check desktop, tablet and mobile layouts at 320px, 390px, 768px, 1024px and desktop.

Report:

- Files modified.
- Functionality preserved.
- Tests passed and failed.
- Remaining visual issues.

Provide desktop and mobile screenshots.

STOP after these changes for visual review. Do not proceed to another phase.

# BRIEFREADY — FRONTEND PHASE 3

Implement the following improvements while preserving all existing frontend work.

## 1. LANDING PAGE COMPOSER REDESIGN

The main composer currently looks like a generic form.

Make it feel like a premium AI product interface.

- Refine the frosted-glass surface, depth, borders and shadows.
- Improve typography and visual hierarchy.
- Redesign Website, Mobile App, Dashboard and Internal Tool as an elegant segmented selector.
- Improve Load Example, Quick Scan and attachment controls.
- Make Analyse Request the visual focal point.
- Add subtle magnetic movement, press feedback, icon transitions and button-to-progress animation.
- Improve spacing and proportions.
- Remove unnecessary empty space.

Preserve every existing composer feature and API integration.

## 2. AUTHENTICATION REFINEMENT

Polish:

- Sign in.
- Sign up.
- Forgot password.
- Reset password.
- Loading and error states.
- Session and logout states.

Ensure forms use the unified typography, button and input system.

Preserve existing authentication logic. Do not pretend unsupported backend features work.

## 3. ADVANCED INTERACTIONS

Apply appropriate interactions across the application:

- Toggle squash.
- Hold to confirm for consequential actions.
- Magnetic buttons.
- Tap-pill glide.
- Skeleton handoff.
- Button-to-progress transitions.
- Origin-aware menus.
- Expandable search.
- Velocity-based tilt on suitable illustrations.
- Crossfade icons with blur.
- Reveal animations using masks.
- Expand-the-same-element interactions.

Apply Fitts's Law, Hick's Law and the Doherty Threshold.

Prioritise usability over decorative animation.

## 4. RESPONSIVE & ACCESSIBILITY POLISH

Audit all existing pages:

- Landing page.
- Dashboard.
- Brief Library.
- Project Workspace.
- Authentication.
- Abira chat.

Test 320px, 390px, 768px, 1024px and desktop.

Ensure:

- No horizontal overflow.
- Consistent spacing.
- Accessible touch targets.
- Keyboard navigation.
- Visible focus states.
- Reduced-motion support.

## NON-NEGOTIABLE RULES

- Preserve the existing pixel-grid WebGL background.
- Preserve the dark theme, palette and ice-blue accents.
- Preserve the pixel display font.
- Preserve the original purple Abira mascot.
- Preserve the existing logo and branding.
- Do not redesign the entire website.
- Do not modify backend logic or database models.
- Preserve all existing uncommitted work and working functionality.
- Reuse existing components and design tokens.

## VERIFICATION

Run lint, production build and relevant tests.

Provide desktop and mobile screenshots.

Report modified files, test results and outstanding issues.

STOP after Phase 3 for visual review. Do not deploy or begin another redesign phase.

##phase 4

# BRIEFREADY — CORE FEATURES REDESIGN (HIGH PRIORITY)

Our three core features are the main selling point of BriefReady and must receive the highest design priority.

Redesign their presentation and interactions inside the Project Workspace:

1. Misunderstanding Simulator
2. Scope Time Machine
3. Definition of Done

Use the supplied reference screenshot as visual inspiration.

### 1. VISUAL DIRECTION

Make the workspace feel like a premium project intelligence dashboard.

Introduce a refined semantic colour system:

- Navy/deep blue: primary surfaces.
- Ice blue: primary actions and selected states.
- Teal/green: confirmed and approved.
- Amber: unclear, pending and needs review.
- Coral/red: rejected, blocked or failed.

Preserve BriefReady's existing dark theme, pixel-grid background, branding and typography identity. These colours should enhance the existing design, not replace it.

### 2. MISUNDERSTANDING SIMULATOR

Make this feature visually demonstrate how ambiguous client messages become confirmed requirements.

Improve:

- Original client statement.
- Multiple possible interpretations.
- Side-by-side comparison.
- Selected interpretation.
- Client confirmation state.
- Evidence linking.

Use visual branching, connected nodes, icons and subtle animations to communicate the process.

Make it immediately understandable without reading lengthy explanations.

### 3. SCOPE TIME MACHINE

Make scope changes visually traceable.

Show:

- Original approved scope.
- Newly requested changes.
- Difference between old and new versions.
- Impact on requirements and deliverables.
- Approve/reject actions.
- Version history.

Use a clear timeline or version-comparison interface.

Approved, pending and rejected changes must have distinct visual states.

### 4. DEFINITION OF DONE

Make acceptance criteria and verification feel like a proper quality-control dashboard.

Show:

- Requirement.
- Measurable acceptance criteria.
- Expected result.
- Attached evidence.
- Verification status.
- Human approval.

Use progress indicators, completion states and evidence previews.

Make it obvious what is complete, incomplete or awaiting review.

### 5. WORKSPACE DASHBOARD

Reorganise the entire workspace around these three features.

- Improve the project title and summary area.
- Add a compact project progress overview.
- Use clear tabs or segmented navigation.
- Make all information readable without excessive scrolling.
- Improve content density and alignment.
- Use consistent cards, tables, badges and progress indicators.
- Make important actions immediately discoverable.

The three features should feel like parts of one connected workflow rather than three unrelated modules.

### 6. BUTTONS, TYPOGRAPHY AND ILLUSTRATIONS

- Upgrade all buttons with consistent premium styling.
- Improve typography hierarchy and readability.
- Use meaningful icons and custom SVG illustrations where useful.
- Add subtle hover, press and transition effects.
- Use expandable details instead of showing everything at once.
- Ensure mobile layouts remain readable and usable.

Avoid generic dashboard templates, excessive gradients and unnecessary decoration.

### 7. FUNCTIONALITY — ABSOLUTELY PRESERVE

Do not replace working functionality with mock interfaces.

Preserve:

- Existing APIs and backend logic.
- Database models and migrations.
- Requirement approval workflows.
- Scope version history.
- Acceptance criteria.
- Evidence attachments.
- Verification and sign-off.
- Existing authentication and permissions.

Inspect the existing implementation before changing anything.

### 8. VERIFICATION

Run lint, production build and relevant backend/API/frontend tests.

Check desktop, tablet and mobile layouts.

Capture screenshots of all three redesigned features.

Report modified files, test results and remaining issues.

STOP after these three feature redesigns for visual review. Do not redesign unrelated pages.

phase 7

## BriefReady — Guided Requirement Review Experience

Improve the requirement approval workflow in the Project Workspace.

### 1. Automatic Navigation

When the user clicks Accept / Approve:

- Save the approval using the existing backend.
- Update the status immediately.
- Automatically scroll to the next unreviewed requirement.
- Highlight the next requirement with a subtle ice-blue glow.
- Smoothly bring its content into view.
- Prevent duplicate submissions during transitions.

### 2. Live Review Progress

Add a compact progress indicator above the requirements list.

For example:

- Reviewing 1 of 4
- Reviewing 2 of 4
- Reviewing 3 of 4
- All requirements reviewed!

Update the progress immediately after every approval.

Include a small animated progress bar.

### 3. Better Review Feedback

After approval:

- Show a brief success indicator.
- Animate the accepted status badge.
- Transition naturally to the next requirement.
- Keep the original client evidence accessible.

### 4. Final Requirement

When all requirements have been reviewed:

- Show a polished completion message.
- Display the final review progress.
- Provide a clear next action to review outstanding questions or continue to Definition of Done.

Do not automatically switch pages.

### 5. Additional UX Improvements

- Add a subtle active-requirement indicator.
- Ensure the next requirement is not hidden underneath the sticky header.
- Preserve the user's scroll position when no next requirement exists.
- Support keyboard navigation where appropriate.
- Make the experience work on mobile and desktop.
- Respect prefers-reduced-motion.

### 6. Important

- Preserve all existing backend approval logic.
- Preserve rejection functionality.
- Do not fabricate approval states.
- Do not modify database models or APIs unnecessarily.
- Do not redesign unrelated workspace components.

### 7. Verification

Test:

- Approving the first requirement.
- Approving consecutive requirements.
- Reviewing requirements in different classifications.
- Final requirement completion.
- Page refresh and persisted approval states.
- Desktop and mobile behaviour.

Run lint, production build and relevant tests.

Stop for visual review after implementation.
