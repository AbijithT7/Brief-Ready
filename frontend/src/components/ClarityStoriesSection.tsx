import React from "react"

export interface ClarityStoriesSectionProps {
  titleId: string
  heading?: React.ReactNode
  onPointerMove?: (e: React.PointerEvent<HTMLElement>) => void
  onPointerLeave?: (e: React.PointerEvent<HTMLElement>) => void
}

interface StorySpec {
  id: string
  tag: string
  title: string
  summary: string
  beats: string[]
  Illustration: () => React.JSX.Element
}

function MisunderstandingIllustration() {
  return (
    <svg
      className="mpt-story-svg"
      viewBox="0 0 460 156"
      role="img"
      aria-label="Illustration showing a vague client ask expanded into two clear options and one confirmed choice"
    >
      <defs>
        <linearGradient id="mpt-ice-card" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e8f6ff" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#5fb2f2" stopOpacity="0.08" />
        </linearGradient>
      </defs>

      {/* Client message card */}
      <g transform="translate(8 26)">
        <rect width="136" height="96" rx="10" fill="#13161d" stroke="#a9dcff" strokeOpacity="0.28" />
        <rect x="10" y="10" width="6" height="6" rx="1.5" fill="#a9dcff" />
        <text x="22" y="16" fill="#9fb2c8" fontSize="9.5" fontWeight="650" letterSpacing="0.6">
          CLIENT SAYS
        </text>
        <text x="10" y="42" fill="#f5f7fa" fontSize="12" fontWeight="600">
          &ldquo;We need{" "}
          <tspan x="10" dy="17" fill="#a9dcff" fontWeight="650">
            advanced search.&rdquo;
          </tspan>
        </text>
        <rect x="10" y="72" width="76" height="14" rx="4" fill="#ffffff" fillOpacity="0.07" />
        <text x="16" y="82" fill="#b7c0cc" fontSize="8.5" fontWeight="600">
          Needs clarity
        </text>
      </g>

      {/* Branch connectors */}
      <path
        d="M144 64 C168 64, 170 39, 194 39"
        fill="none"
        stroke="#5fb2f2"
        strokeWidth="1.75"
        strokeDasharray="4 4"
        className="mpt-svg-flow"
      />
      <path
        d="M144 82 C168 82, 170 112, 194 112"
        fill="none"
        stroke="#737d8c"
        strokeWidth="1.4"
        strokeOpacity="0.55"
      />

      {/* Selected interpretation */}
      <g transform="translate(194 10)" className="mpt-svg-pulse">
        <rect width="170" height="62" rx="10" fill="url(#mpt-ice-card)" stroke="#a9dcff" strokeWidth="1.3" />
        <rect x="11" y="11" width="12" height="12" rx="3" fill="#a9dcff" />
        <path d="M14 17.2 L16.2 19.4 L20.4 14.8" fill="none" stroke="#08131d" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <text x="30" y="20" fill="#ffffff" fontSize="11.5" fontWeight="650">
          Category &amp; price filters
        </text>
        <text x="11" y="39" fill="#c7d9ea" fontSize="9.5">
          Narrow results with attributes
        </text>
        <rect x="11" y="45" width="70" height="11" rx="3" fill="#5fb2f2" fillOpacity="0.24" />
        <text x="16" y="53" fill="#e8f6ff" fontSize="8" fontWeight="700">
          CONFIRMED MEANING
        </text>
      </g>

      {/* Rejected alternative */}
      <g transform="translate(194 84)">
        <rect width="170" height="56" rx="10" fill="#12141a" stroke="#ffffff" strokeOpacity="0.14" />
        <rect x="11" y="12" width="12" height="12" rx="3" fill="none" stroke="#6f7785" strokeWidth="1.3" />
        <text x="30" y="21" fill="#c2c7d1" fontSize="11" fontWeight="560">
          Live typo suggestions
        </text>
        <text x="11" y="40" fill="#8b929e" fontSize="9.5">
          Instant dropdown as you type
        </text>
      </g>

      {/* Outcome connector + badge */}
      <path d="M364 41 H384" fill="none" stroke="#a9dcff" strokeWidth="1.75" />
      <g transform="translate(384 20)">
        <rect width="68" height="42" rx="9" fill="#101a26" stroke="#a9dcff" strokeOpacity="0.7" />
        <text x="34" y="19" textAnchor="middle" fill="#e8f6ff" fontSize="9.5" fontWeight="700">
          Locked in
        </text>
        <text x="34" y="32" textAnchor="middle" fill="#9bc9ed" fontSize="8.5">
          Zero rework
        </text>
      </g>
    </svg>
  )
}

function ScopeTimeMachineIllustration() {
  return (
    <svg
      className="mpt-story-svg"
      viewBox="0 0 460 156"
      role="img"
      aria-label="Illustration showing an original brief agreement compared with a client change request, team approval, and saved history"
    >
      {/* Agreed baseline */}
      <g transform="translate(8 20)">
        <rect width="122" height="114" rx="10" fill="#12151b" stroke="#ffffff" strokeOpacity="0.18" />
        <text x="10" y="18" fill="#96a0ae" fontSize="8.5" fontWeight="700" letterSpacing="0.5">
          AGREED BRIEF
        </text>
        <text x="10" y="42" fill="#f3f5f8" fontSize="11.5" fontWeight="600">
          Show 6 projects
        </text>
        <text x="10" y="57" fill="#9ca5b3" fontSize="9.5">
          on the homepage
        </text>
        <rect x="10" y="82" width="100" height="20" rx="5" fill="#ffffff" fillOpacity="0.06" />
        <text x="17" y="95" fill="#cbd3de" fontSize="8.5" fontWeight="600">
          Saved in history
        </text>
      </g>

      <path d="M130 74 H146" fill="none" stroke="#5fb2f2" strokeWidth="1.75" strokeDasharray="4 4" className="mpt-svg-flow" />

      {/* Client change */}
      <g transform="translate(146 20)">
        <rect width="138" height="114" rx="10" fill="#131822" stroke="#5fb2f2" strokeOpacity="0.5" />
        <text x="10" y="18" fill="#8bc9f7" fontSize="8.5" fontWeight="700" letterSpacing="0.5">
          CLIENT CHANGE
        </text>
        <text x="10" y="41" fill="#ffffff" fontSize="11.5" fontWeight="600">
          &ldquo;Show 8 projects
        </text>
        <text x="10" y="56" fill="#ffffff" fontSize="11.5" fontWeight="600">
          instead?&rdquo;
        </text>
        <rect x="10" y="80" width="56" height="22" rx="6" fill="#a9dcff" />
        <text x="38" y="94" textAnchor="middle" fill="#07131e" fontSize="9" fontWeight="700">
          Approve
        </text>
        <rect x="72" y="80" width="54" height="22" rx="6" fill="#ffffff" fillOpacity="0.08" stroke="#ffffff" strokeOpacity="0.16" />
        <text x="99" y="94" textAnchor="middle" fill="#d0d6df" fontSize="9" fontWeight="600">
          Reject
        </text>
      </g>

      <path d="M284 74 H302" fill="none" stroke="#a9dcff" strokeWidth="1.75" strokeDasharray="4 4" className="mpt-svg-flow" />

      {/* Updated brief + preserved version */}
      <g transform="translate(302 14)" className="mpt-svg-pulse">
        <rect width="150" height="72" rx="10" fill="#101b28" stroke="#a9dcff" strokeWidth="1.3" />
        <text x="11" y="20" fill="#a9dcff" fontSize="8.5" fontWeight="700" letterSpacing="0.5">
          APPROVED UPDATE
        </text>
        <text x="11" y="40" fill="#ffffff" fontSize="11.5" fontWeight="650">
          Show 8 projects
        </text>
        <text x="11" y="56" fill="#c7d9ea" fontSize="9.5">
          Updated homepage scope
        </text>
      </g>

      <g transform="translate(302 96)">
        <rect width="150" height="42" rx="9" fill="#12141a" stroke="#ffffff" strokeOpacity="0.16" />
        <text x="11" y="17" fill="#9fb2c8" fontSize="8.5" fontWeight="650">
          EARLIER AGREEMENT
        </text>
        <text x="11" y="32" fill="#d5dce5" fontSize="9.5">
          6-project brief still accessible
        </text>
      </g>
    </svg>
  )
}

function DefinitionOfDoneIllustration() {
  return (
    <svg
      className="mpt-story-svg"
      viewBox="0 0 460 156"
      role="img"
      aria-label="Illustration showing a requirement paired with a measurable check, screenshot evidence, and verified human sign-off"
    >
      {/* Requirement -> Test */}
      <g transform="translate(8 16)">
        <rect width="136" height="122" rx="10" fill="#12151b" stroke="#ffffff" strokeOpacity="0.2" />
        <text x="10" y="18" fill="#96a0ae" fontSize="8.5" fontWeight="700" letterSpacing="0.5">
          REQUIREMENT
        </text>
        <text x="10" y="36" fill="#f3f5f8" fontSize="11" fontWeight="600">
          Show 8 projects
        </text>
        <line x1="10" y1="49" x2="126" y2="49" stroke="#ffffff" strokeOpacity="0.1" />
        <text x="10" y="67" fill="#8bc9f7" fontSize="8.5" fontWeight="700" letterSpacing="0.5">
          MEASURABLE TEST
        </text>
        <text x="10" y="85" fill="#e6edf5" fontSize="10">
          Open homepage and
        </text>
        <text x="10" y="100" fill="#e6edf5" fontSize="10">
          count 8 visible cards
        </text>
      </g>

      <path d="M144 77 H164" fill="none" stroke="#5fb2f2" strokeWidth="1.75" strokeDasharray="4 4" className="mpt-svg-flow" />

      {/* Evidence preview card */}
      <g transform="translate(164 16)">
        <rect width="142" height="122" rx="10" fill="#131822" stroke="#5fb2f2" strokeOpacity="0.48" />
        <text x="10" y="18" fill="#8bc9f7" fontSize="8.5" fontWeight="700" letterSpacing="0.5">
          ATTACHED EVIDENCE
        </text>
        {/* Mini 4x2 grid of visible cards */}
        <g transform="translate(10 28)">
          <rect width="122" height="60" rx="6" fill="#0b0e14" stroke="#a9dcff" strokeOpacity="0.22" />
          {[0, 1, 2, 3].map((col) =>
            [0, 1].map((row) => (
              <rect
                key={col + "-" + row}
                x={8 + col * 28}
                y={9 + row * 23}
                width="22"
                height="17"
                rx="3"
                fill="#a9dcff"
                fillOpacity={row === 0 ? "0.28" : "0.2"}
                stroke="#a9dcff"
                strokeOpacity="0.45"
              />
            )),
          )}
        </g>
        <text x="10" y="107" fill="#d3dbe6" fontSize="9.5" fontWeight="550">
          homepage-grid.png · 8 cards
        </text>
      </g>

      <path d="M306 77 H326" fill="none" stroke="#a9dcff" strokeWidth="1.75" strokeDasharray="4 4" className="mpt-svg-flow" />

      {/* Human review & verified completion */}
      <g transform="translate(326 24)" className="mpt-svg-pulse">
        <rect width="126" height="106" rx="10" fill="#101b28" stroke="#a9dcff" strokeWidth="1.35" />
        <rect x="46" y="14" width="34" height="34" rx="9" fill="#a9dcff" />
        <path d="M55 31.5 L60.5 37 L71.5 25.5" fill="none" stroke="#07131e" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        <text x="63" y="67" textAnchor="middle" fill="#ffffff" fontSize="11.5" fontWeight="700">
          Verified done
        </text>
        <text x="63" y="83" textAnchor="middle" fill="#9bc9ed" fontSize="9">
          Human review passed
        </text>
      </g>
    </svg>
  )
}

const STORIES: StorySpec[] = [
  {
    id: "misunderstanding-simulator",
    tag: "01 · Clarity before build",
    title: "Misunderstanding Simulator",
    summary: "Show the client what ambiguous wording could mean and lock in one interpretation before work starts.",
    beats: ["Original wording", "Plausible meanings", "Confirmed meaning"],
    Illustration: MisunderstandingIllustration,
  },
  {
    id: "scope-time-machine",
    tag: "02 · Safe scope changes",
    title: "Scope Time Machine",
    summary: "Compare new client asks against what was agreed, approve or reject changes explicitly, and keep earlier versions accessible.",
    beats: ["Original agreement", "Client change", "Team review", "Approved new version"],
    Illustration: ScopeTimeMachineIllustration,
  },
  {
    id: "definition-of-done",
    tag: "03 · Proof of completion",
    title: "Definition of Done",
    summary: "Turn each requirement into a measurable test backed by evidence and a human sign-off before marking it finished.",
    beats: ["Requirement", "Measurable test", "Evidence", "Verified completion"],
    Illustration: DefinitionOfDoneIllustration,
  },
]

export default function ClarityStoriesSection({
  titleId,
  heading,
  onPointerMove,
  onPointerLeave,
}: ClarityStoriesSectionProps) {
  return (
    <section className="mpt-section mpt-clarity" aria-labelledby={titleId}>
      <div className="mpt-inner">
        <div className="mpt-sec-head mpt-clarity-head">
          <span className="mpt-kicker">
            <i aria-hidden="true" /> Safeguards
          </span>
          <h2 id={titleId} className="mpt-h2">
            <span className="mpt-sr">From confusion to clarity</span>
            {heading ?? "From confusion to clarity"}
          </h2>
          <p className="mpt-lede">
            Three built-in checks that turn vague requests, mid-project changes, and handoff into clear proof.
          </p>
        </div>

        <ul className="mpt-clarity-grid">
          {STORIES.map(({ id, tag, title, summary, beats, Illustration }) => (
            <li
              className="mpt-story-card mpt-glass"
              key={id}
              onPointerMove={onPointerMove}
              onPointerLeave={onPointerLeave}
            >
              <div className="mpt-story-head">
                <span className="mpt-story-tag">{tag}</span>
                <h3>{title}</h3>
                <p className="mpt-story-summary">{summary}</p>
                <ol className="mpt-story-beats" aria-label={title + " steps"}>
                  {beats.map((beat, idx) => (
                    <li key={beat}>
                      <span className="mpt-story-pill">{beat}</span>
                      {idx < beats.length - 1 && (
                        <span className="mpt-story-arrow" aria-hidden="true">
                          &rarr;
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
              <div className="mpt-story-stage">
                <Illustration />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
