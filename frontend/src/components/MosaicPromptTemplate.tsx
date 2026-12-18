"use client"

import * as React from "react"
import { Link } from "react-router-dom"
import { gsap } from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import BrandLogo from "./BrandLogo"
import ClarityStoriesSection from "./ClarityStoriesSection"

/*
 * Mosaic Prompt Template: a landing page for an app builder you talk to.
 * One sticky WebGL sky sits behind the whole page and changes with it: a
 * mosaic of soft light tiles behind the composer, a diagonal prism on slate
 * behind the features, and spectral silk waves on plum behind the pricing.
 * Between sections the sky does not fade, it re-tiles, cell by cell, from
 * the bottom up.
 *
 * The hero uses the existing pixel face, drawn with SVG squares. The composer
 * keeps the project details in place and hands the submitted values to the
 * caller. While the caller is working, the composer shows cancellable progress.
 */

export type MosaicIcon = "spark" | "eye" | "code" | "chat" | "phone" | "rocket" | "window" | "bars" | "game" | "bolt"

export type MosaicFeature = {
  icon: MosaicIcon
  title: string
  body: string
}

export type MosaicPlan = {
  name: string
  /** Monthly price in whole currency units. Yearly shows this less `yearlyDiscount`. */
  price: number
  blurb: string
  features: string[]
  cta: string
  featured?: boolean
  badge?: string
}

export type MosaicPlatform = {
  label: string
  icon: MosaicIcon
}

export type MosaicAccent = "ice" | "ember" | "lime"

export type MosaicSubmit = {
  prompt: string
  projectName: string
  platform: string
  model: string
  files: string[]
}

export interface MosaicPromptTemplateProps {
  /** Wordmark next to the F mark, and the big pixel word in the footer. */
  brand?: string
  /** The hero headline, one entry per line, drawn in the pixel face. */
  headline?: string[]
  /** The first example prompt appears as the placeholder. */
  prompts?: string[]
  platforms?: MosaicPlatform[]
  models?: string[]
  features?: MosaicFeature[]
  featuresTitle?: string
  featuresLede?: string
  plans?: MosaicPlan[]
  pricingTitle?: string
  pricingLede?: string
  currency?: string
  /** Fraction taken off the monthly price when billed yearly. */
  yearlyDiscount?: number
  footerNote?: string
  /** `ice` (the reference), `ember` or `lime`: the send button, highlights and a touch of the sky. */
  accent?: MosaicAccent
  /** Height of one screen of the page. Must be a definite length. */
  height?: string
  /** The project name input value prefilled by the example action. */
  example?: { projectName: string; source: string }
  /** A link to an authored example brief. */
  exampleHref?: string
  /** Label for the send button, based on the current client message. */
  submitLabel?: (prompt: string) => string
  /** Keeps the composer in its analysing state while the request is in flight. */
  pending?: boolean
  /** A service error shown below the composer. */
  error?: string
  /** Called whenever the client message changes. */
  onPromptChange?: (prompt: string) => void
  /** Header and footer link to the saved brief library. */
  onOpenLibrary?: () => void
  /** Header and footer link to saved workspaces. */
  onOpenWorkspace?: () => void
  /** Whether the visitor has an authenticated session. */
  signedIn?: boolean
  startLabel?: string
  /** Account menu slot shown at the top-right when authenticated. */
  accountSlot?: React.ReactNode
  /** Called when the in-progress analysis is stopped. */
  onStop?: () => void
  /** Called with the prompt when the composer is sent. The build log that follows is a demo. */
  onSubmit?: (submission: MosaicSubmit) => void | false
  /** Get Started and the logo. Defaults to scrolling home and focusing the composer. */
  onGetStarted?: (draft: MosaicSubmit) => void
  /** A pricing button. Defaults to scrolling home and focusing the composer. */
  onPlanSelect?: (plan: MosaicPlan, yearly: boolean) => void
  className?: string
}

/* ------------------------------------------------------------------ */
/* Defaults                                                            */
/* ------------------------------------------------------------------ */

const DEFAULT_PROMPTS = [
  "We need a booking site for our yoga studio, with class passes and a waitlist...",
  "Can you rebuild our bakery site with online ordering and weekend pickup...",
  "We want a dashboard for daily sales, refunds and our best sellers...",
  "Our client needs a portal where customers can upload documents and track progress...",
]

const DEFAULT_PLATFORMS: MosaicPlatform[] = [
  { label: "Website", icon: "window" },
  { label: "Mobile app", icon: "phone" },
  { label: "Dashboard", icon: "bars" },
  { label: "Internal tool", icon: "code" },
]

const DEFAULT_MODELS = ["Quick scan", "Standard", "Thorough"]

const DEFAULT_FEATURES: MosaicFeature[] = [
  { icon: "check", title: "Confirmed requirements", body: "Every explicit ask the client made, quoted in their own words and ready to approve." },
  { icon: "eye", title: "Unclear requirements", body: "Ambiguous language, assumptions and soft asks that need a closer look before work starts." },
  { icon: "window", title: "Missing information", body: "The decisions, details and dependencies the message never mentions, surfaced before kickoff." },
  { icon: "chat", title: "Smart client questions", body: "Prioritised follow-ups written for the client, grouped by what blocks the project first." },
  { icon: "clip", title: "Traceable evidence", body: "Each finding stays connected to the exact passage in the client message that supports it." },
  { icon: "bolt", title: "Share-ready brief", body: "Review, refine and export a Markdown brief with decisions, questions and deliverables in one place." },
]

const DEFAULT_PLANS: MosaicPlan[] = [
  { name: "Paste the message", price: 0, blurb: "Drop in the client's email, thread or project notes. BriefReady keeps their exact wording as the source of truth.", features: ["Email, chat or call notes", "Project name in one field", "Nothing reformatted by hand"], cta: "Start with a message" },
  { name: "Review the analysis", price: 0, blurb: "Separate what is confirmed from what is unclear and what was never mentioned.", features: ["Confirmed and unclear asks", "Missing details called out", "Evidence linked to every item"], cta: "See an example brief", featured: true, badge: "Core flow" },
  { name: "Send the brief", price: 0, blurb: "Approve the questions, check the deliverables and export a clear brief your team can act on.", features: ["Smart client questions", "Editable deliverables", "Markdown export"], cta: "Open the workspace" },
]

const ACCENTS = {
  ice: { a1: "#e8f6ff", a2: "#a9dcff", a3: "#5fb2f2", glow: "rgba(95,178,242,.42)", ink: "#06233a", gl: [0.55, 0.78, 1.0] },
  ember: { a1: "#fcc8a6", a2: "#f49d70", a3: "#e07a45", glow: "rgba(224,122,69,.42)", ink: "#3a1606", gl: [1.0, 0.62, 0.4] },
  lime: { a1: "#efffc4", a2: "#c4f26a", a3: "#8fcf2e", glow: "rgba(143,207,46,.38)", ink: "#1c2a05", gl: [0.72, 0.95, 0.38] },
}

/* ------------------------------------------------------------------ */
/* Pixel face                                                          */
/* ------------------------------------------------------------------ */

// #region pixel-font
/** Rows top to bottom, `#` lit. Capitals are 7 rows; lowercase descends into row 8. */
const GLYPHS: { [ch: string]: string } = {
  A: ".###./#...#/#...#/#####/#...#/#...#/#...#",
  B: "####./#...#/#...#/####./#...#/#...#/####.",
  C: ".###./#...#/#..../#..../#..../#...#/.###.",
  D: "####./#...#/#...#/#...#/#...#/#...#/####.",
  E: "#####/#..../#..../####./#..../#..../#####",
  F: "#####/#..../#..../####./#..../#..../#....",
  G: ".###./#...#/#..../#.###/#...#/#...#/.####",
  H: "#...#/#...#/#...#/#####/#...#/#...#/#...#",
  I: "###/.#./.#./.#./.#./.#./###",
  J: "..###/...#./...#./...#./...#./#..#./.##..",
  K: "#...#/#..#./#.#../##.../#.#../#..#./#...#",
  L: "#..../#..../#..../#..../#..../#..../#####",
  M: "#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#",
  N: "#...#/##..#/#.#.#/#..##/#...#/#...#/#...#",
  O: ".###./#...#/#...#/#...#/#...#/#...#/.###.",
  P: "####./#...#/#...#/####./#..../#..../#....",
  Q: ".###./#...#/#...#/#...#/#.#.#/#..#./.##.#",
  R: "####./#...#/#...#/####./#.#../#..#./#...#",
  S: ".####/#..../#..../.###./....#/....#/####.",
  T: "#####/..#../..#../..#../..#../..#../..#..",
  U: "#...#/#...#/#...#/#...#/#...#/#...#/.###.",
  V: "#...#/#...#/#...#/#...#/#...#/.#.#./..#..",
  W: "#...#/#...#/#...#/#.#.#/#.#.#/#.#.#/.#.#.",
  X: "#...#/#...#/.#.#./..#../.#.#./#...#/#...#",
  Y: "#...#/#...#/.#.#./..#../..#../..#../..#..",
  Z: "#####/....#/...#./..#../.#.../#..../#####",
  a: "...../...../.###./....#/.####/#...#/.####",
  b: "#..../#..../####./#...#/#...#/#...#/####.",
  c: "..../..../.###/#.../#.../#.../.###",
  d: "....#/....#/.####/#...#/#...#/#...#/.####",
  e: "...../...../.###./#...#/#####/#..../.###.",
  f: ".##/#../###/#../#../#../#..",
  g: "...../...../.####/#...#/#...#/.####/....#/.###.",
  h: "#..../#..../####./#...#/#...#/#...#/#...#",
  i: "#/./#/#/#/#/#",
  j: "..#/.../..#/..#/..#/..#/..#/##.",
  k: "#.../#.../#..#/#.#./##../#.#./#..#",
  l: "#./#./#./#./#./#./.#",
  m: "...../...../##.#./#.#.#/#.#.#/#...#/#...#",
  n: "...../...../####./#...#/#...#/#...#/#...#",
  o: "...../...../.###./#...#/#...#/#...#/.###.",
  p: "...../...../####./#...#/#...#/####./#..../#....",
  q: "...../...../.####/#...#/#...#/.####/....#/....#",
  r: "..../..../#.##/##../#.../#.../#...",
  s: "...../...../.####/#..../.###./....#/####.",
  t: ".#../.#../####/.#../.#../.#../..##",
  u: "...../...../#...#/#...#/#...#/#...#/.####",
  v: "...../...../#...#/#...#/#...#/.#.#./..#..",
  w: "...../...../#...#/#...#/#.#.#/#.#.#/.#.#.",
  x: "...../...../#...#/.#.#./..#../.#.#./#...#",
  y: "...../...../#...#/#...#/#...#/.####/....#/.###.",
  z: "...../...../#####/...#./..#../.#.../#####",
  "0": ".###./#...#/#..##/#.#.#/##..#/#...#/.###.",
  "1": "..#../.##../..#../..#../..#../..#../.###.",
  "2": ".###./#...#/....#/...#./..#../.#.../#####",
  "3": "####./....#/....#/.###./....#/....#/####.",
  "4": "...#./..##./.#.#./#..#./#####/...#./...#.",
  "5": "#####/#..../####./....#/....#/#...#/.###.",
  "6": ".###./#..../#..../####./#...#/#...#/.###.",
  "7": "#####/....#/...#./..#../.#.../.#.../.#...",
  "8": ".###./#...#/#...#/.###./#...#/#...#/.###.",
  "9": ".###./#...#/#...#/.####/....#/....#/.###.",
  ".": "././././././#",
  ",": "././././././#/#",
  "'": "#/#/././././.",
  "!": "#/#/#/#/#/./#",
  "?": ".###./#...#/....#/...#./..#../...../..#..",
  "-": ".../.../.../###/.../.../...",
  ":": "././#/././././#",
  "/": "....#/...#./...#./..#../.#.../.#.../#....",
  "&": ".##../#..#./#.#../.#.../#.#.#/#..#./.##.#",
  "$": "..#../.####/#.#../.###./..#.#/####./..#..",
  "+": "...../..#../..#../#####/..#../..#../.....",
  "%": "##..#/##.#./...#./..#../.#.../.#.##/#..##",
}

export type PixelGlyph = { x: number; w: number; cells: number[][] }

/** Lays a line of text out on the pixel grid: one cell per lit pixel, one blank column between glyphs, 3 columns for a space. Characters without a glyph fall back to their capital, then to a space. */
export function layoutPixels(text: string) {
  const glyphs: PixelGlyph[] = []
  let x = 0
  for (const ch of text) {
    const g = GLYPHS[ch] || GLYPHS[ch.toUpperCase()]
    if (!g) {
      x += 3
      continue
    }
    const rows = g.split("/")
    const w = Math.max(...rows.map((r) => r.length))
    const cells: number[][] = []
    rows.forEach((r, y) => {
      for (let i = 0; i < r.length; i++) if (r[i] === "#") cells.push([x + i, y])
    })
    glyphs.push({ x, w, cells })
    x += w + 1
  }
  return { width: Math.max(1, x - 1), height: 8, glyphs }
}
// #endregion pixel-font

const ICONS: { [k: string]: string } = {
  spark: "...#.../...#.../..###../#######/..###../...#.../...#...",
  eye: "......./..###../.#...#./#..#..#/.#...#./..###../.......",
  code: ".##.##./.#...#./#.....#/#.....#/#.....#/.#...#./.##.##.",
  chat: "#######/#.....#/#.#.#.#/#.....#/#######/.##..../.#.....",
  phone: ".#####./.#...#./.#...#./.#...#./.#####./.##.##./.#####.",
  rocket: "...#.../..###../..#.#../..###../.#####./#.###.#/..#.#..",
  window: "#######/#.#.#.#/#######/#.....#/#.....#/#.....#/#######",
  bars: "......#/....#.#/....#.#/..#.#.#/..#.#.#/#.#.#.#/#######",
  game: "...#.../...#.../..###../.#####./#######/#.#.#.#/#######",
  bolt: "....##./...##../..##.../.######/...##../..##.../.##....",
  check: "......./......#/.....#./#...#../.#.#.../..#..../.......",
  arrow: "...#.../..###../.#.#.#./#..#..#/...#.../...#.../...#...",
  down: "...#.../...#.../...#.../#..#..#/.#.#.#./..###../...#...",
  clip: "..###../.#...#./.#.#.#./.#.#.#./.#.#.#./.#...#./..###..",
}

// #region app-name
const FILLER = new Set(["a", "an", "the", "app", "application", "for", "that", "with", "build", "make", "me", "my", "i", "want", "need", "please", "to", "of", "and", "simple", "small", "new", "create", "which", "where", "who", "lets", "let"])

/** Names the "built" app from its prompt: the first two meaningful words, capitalised. */
export function appNameFrom(prompt: string) {
  const words = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))
  if (!words.length) return "Untitled"
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}
// #endregion app-name

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const useIsoLayoutEffect = typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect

function useReducedMotion() {
  const [reduced, setReduced] = React.useState(false)
  useIsoLayoutEffect(() => {
    if (typeof matchMedia !== "function") return
    const mq = matchMedia("(prefers-reduced-motion: reduce)")
    const on = () => setReduced(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return reduced
}

function findScroller(el: HTMLElement): HTMLElement | Window {
  let p = el.parentElement
  while (p && p !== document.body && p !== document.documentElement) {
    const s = getComputedStyle(p)
    if (/(auto|scroll|overlay)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return p
    p = p.parentElement
  }
  return window
}

function scrollToEl(scroller: HTMLElement | Window, el: HTMLElement, smooth: boolean) {
  const behavior = smooth ? "smooth" : "auto"
  const offset = parseFloat(getComputedStyle(el).scrollMarginTop) || 0
  if (scroller === window) {
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior })
  } else {
    const s = scroller as HTMLElement
    s.scrollTo({ top: el.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop - offset, behavior })
  }
}

function money(n: number, currency: string) {
  return currency + Math.round(n).toLocaleString("en-US")
}

/* ------------------------------------------------------------------ */
/* Shader                                                              */
/* ------------------------------------------------------------------ */

const VERT = "attribute vec2 aPos;void main(){gl_Position=vec4(aPos,0.0,1.0);}"

const FRAG = `precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uMix;
uniform vec2 uPtr;
uniform float uPtrOn;
uniform vec3 uAccent;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++){ v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return v; }
vec3 spectrum(float x){ return 0.5 + 0.5 * cos(6.28318 * (x + vec3(0.0, 0.33, 0.67))); }

/* Home: a mosaic of soft light, quantised into rounded tiles. */
vec3 mosaic(vec2 frag){
  float cell = max(uRes.y / 30.0, 9.0);
  vec2 id = floor(frag / cell);
  vec2 f = fract(frag / cell);
  vec2 p = (id + 0.5) * cell / uRes.y;
  float ax = uRes.x / uRes.y;
  float t = uTime * 0.07;
  vec2 l1 = vec2(ax * 0.5 + 0.38 * sin(t * 2.1), 0.56 + 0.14 * cos(t * 1.7));
  vec2 l2 = vec2(ax * 0.5 - 0.55 * cos(t * 1.3), 0.2 + 0.1 * sin(t * 2.3));
  vec2 l3 = vec2(ax * 0.5 + 0.62 * cos(t * 0.9 + 2.0), 0.86 + 0.08 * sin(t * 1.1));
  float L = 0.62 * exp(-2.6 * dot(p - l1, p - l1)) + 0.42 * exp(-3.8 * dot(p - l2, p - l2)) + 0.3 * exp(-5.0 * dot(p - l3, p - l3));
  L += uPtrOn * 0.5 * exp(-14.0 * dot(p - uPtr, p - uPtr));
  float n = fbm(p * 3.0 + vec2(t * 1.6, -t * 1.1));
  L *= 0.45 + n;
  float h = hash(id);
  L *= 0.8 + 0.28 * sin(uTime * (0.5 + h * 1.4) + h * 40.0);
  L = clamp(L, 0.0, 1.0);
  L = floor(L * 8.0 + h * 0.6) / 8.0;
  vec2 q = abs(f - 0.5);
  float tile = smoothstep(0.47, 0.41, max(q.x, q.y));
  vec3 cool = vec3(0.60, 0.70, 0.86);
  vec3 warm = vec3(0.96, 0.88, 0.78);
  vec3 col = mix(cool, warm, smoothstep(0.25, 0.75, n)) * L * 0.6;
  col = mix(col, uAccent * L * 0.75, 0.2 * L);
  col *= tile * (0.82 + 0.36 * f.y);
  return col + vec3(0.010, 0.010, 0.014);
}

/* Features: diagonal prismatic facets on slate blue. */
vec3 prism(vec2 frag){
  vec2 p = frag / uRes.y;
  float t = uTime * 0.05;
  vec3 col = mix(vec3(0.06, 0.08, 0.13), vec3(0.17, 0.22, 0.31), smoothstep(-0.2, 1.3, p.y + p.x * 0.15));
  float d = dot(p, normalize(vec2(1.0, -0.58)));
  float warp = fbm(vec2(d * 1.2 - t, p.y * 0.8 + t)) * 0.7;
  float bands = d * 2.6 + warp - t * 1.6;
  float s = fract(bands);
  float facet = smoothstep(0.0, 0.03, s) * (1.0 - smoothstep(0.03, 0.6, s));
  vec3 spec = spectrum(bands * 0.31 + p.y * 0.25 + t * 0.5);
  float beam = exp(-pow((d - (0.55 + 0.35 * sin(t * 2.0))) * 2.4, 2.0));
  col += spec * facet * (0.09 + 0.3 * beam);
  col += spec * beam * 0.06;
  float glint = pow(max(0.0, 1.0 - abs(s - 0.02) * 30.0), 3.0) * beam;
  col += vec3(0.9, 0.95, 1.0) * glint * 0.22;
  col += uAccent * 0.03;
  return col;
}

/* Pricing: flowing spectral silk on muted plum. */
vec3 waves(vec2 frag){
  vec2 p = frag / uRes.y;
  float t = uTime * 0.11;
  vec3 col = mix(vec3(0.07, 0.04, 0.08), vec3(0.20, 0.11, 0.19), smoothstep(0.0, 1.1, p.y));
  for (int i = 0; i < 5; i++){
    float fi = float(i);
    float y = 0.52 + (fi - 2.0) * 0.055
      + 0.16 * sin(p.x * (1.5 + fi * 0.3) + t * (1.0 + fi * 0.22) + fi * 1.7)
      + 0.05 * sin(p.x * 3.7 - t * 1.4 + fi * 2.3);
    float dist = abs(p.y - y);
    vec3 c = spectrum(fi * 0.16 + p.x * 0.12 - t * 0.25);
    col += c * (exp(-dist * 42.0) * 0.28 + exp(-dist * 7.0) * 0.05);
  }
  col *= 0.88 + 0.24 * fbm(p * 2.2 + t);
  return col;
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  float m = clamp(uMix, 0.0, 2.0);
  vec3 a; vec3 b = vec3(0.0); float k;
  if (m < 1.0) { k = m; a = mosaic(frag); if (k > 0.001) b = prism(frag); }
  else { k = m - 1.0; a = prism(frag); if (k > 0.001) b = waves(frag); }
  float cell = max(uRes.y / 30.0, 9.0);
  float thr = hash(floor(frag / cell) + 7.0) * 0.65 + (frag.y / uRes.y) * 0.35;
  float w = smoothstep(thr - 0.06, thr + 0.06, k * 1.12 - 0.06);
  vec3 col = mix(a, b, w);
  vec2 uv = frag / uRes;
  float vig = smoothstep(1.25, 0.25, length((uv - 0.5) * vec2(1.0, 1.15)));
  col *= 0.55 + 0.45 * vig;
  col += (hash(frag + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function PixelText({ text, className, maxWidth }: { text: string; className?: string; maxWidth?: number }) {
  const lay = React.useMemo(() => layoutPixels(text), [text])
  const vw = lay.width + 1
  const vh = lay.height + 1
  return (
    <svg
      className={"mpt-ptext" + (className ? " " + className : "")}
      viewBox={"-0.5 -0.5 " + vw + " " + vh}
      aria-hidden="true"
      focusable="false"
      style={{ ["--w" as string]: vw, ["--wmax" as string]: maxWidth || vw, aspectRatio: vw + " / " + vh } as React.CSSProperties}
    >
      {lay.glyphs.map((g, gi) => (
        <g key={gi} className="mpt-glyph">
          {g.cells.map(([x, y], i) => (
            <rect key={i} className="mpt-px" x={x + 0.06} y={y + 0.06} width={0.88} height={0.88} rx={0.16} data-x={x + 0.06} data-y={y + 0.06} />
          ))}
        </g>
      ))}
    </svg>
  )
}

function PixelIcon({ name, className }: { name: string; className?: string }) {
  const rows = (ICONS[name] || ICONS.spark).split("/")
  const cells: number[][] = []
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) if (r[x] === "#") cells.push([x, y])
  })
  return (
    <svg className={"mpt-picon" + (className ? " " + className : "")} viewBox="0 0 7 7" aria-hidden="true" focusable="false">
      {cells.map(([x, y], i) => (
        <rect key={i} x={x + 0.08} y={y + 0.08} width={0.84} height={0.84} rx={0.12} />
      ))}
    </svg>
  )
}


/* ------------------------------------------------------------------ */
/* Template                                                            */
/* ------------------------------------------------------------------ */

export default function MosaicPromptTemplate({
  brand = "BriefReady",
  headline = ["From client message", "to project brief."],
  prompts = DEFAULT_PROMPTS,
  platforms = DEFAULT_PLATFORMS,
  models = DEFAULT_MODELS,
  features = DEFAULT_FEATURES,
  featuresTitle = "What your brief captures",
  featuresLede = "Confirmed asks, ambiguous wording, missing details and the questions to send your client, all traced back to their message.",
  plans = DEFAULT_PLANS,
  pricingTitle = "Message to brief",
  pricingLede = "One client message becomes a reviewable brief with clear outputs and a share-ready export.",
  currency = "$",
  yearlyDiscount = 0.2,
  footerNote = "Client messages in. Clear briefs out.",
  accent = "ice",
  height = "100svh",
  example,
  exampleHref,
  submitLabel,
  pending = false,
  error,
  onPromptChange,
  onOpenLibrary,
  onOpenWorkspace,
  signedIn = false,
  startLabel = "Start a brief",
  accountSlot,
  onStop,
  onSubmit,
  onGetStarted,
  onPlanSelect,
  className,
}: MosaicPromptTemplateProps) {
  const reduced = useReducedMotion()
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const tone = ACCENTS[accent] || ACCENTS.ice

  const rootRef = React.useRef(null as HTMLDivElement | null)
  const skyRef = React.useRef(null as HTMLDivElement | null)
  const headerRef = React.useRef(null as HTMLElement | null)
  const heroRef = React.useRef(null as HTMLElement | null)
  const featuresRef = React.useRef(null as HTMLElement | null)
  const pricingRef = React.useRef(null as HTMLElement | null)
  const cardRef = React.useRef(null as HTMLFormElement | null)
  const inputRef = React.useRef(null as HTMLTextAreaElement | null)
  const projectNameRef = React.useRef(null as HTMLInputElement | null)
  const fileRef = React.useRef(null as HTMLInputElement | null)
  const modelBtnRef = React.useRef(null as HTMLButtonElement | null)
  const menuRef = React.useRef(null as HTMLDivElement | null)
  const linksRef = React.useRef(null as HTMLDivElement | null)
  const pillRef = React.useRef(null as HTMLSpanElement | null)
  const priceRefs = React.useRef([] as (HTMLSpanElement | null)[])
  const scrollerRef = React.useRef(null as HTMLElement | Window | null)
  const sheetRef = React.useRef(null as HTMLDivElement | null)
  const burgerRef = React.useRef<HTMLButtonElement>(null)
  const mixRef = React.useRef({ a: 0, b: 0, ptr: [0.5, 0.5], ptrOn: 0, dirty: true })
  const prevHeight = React.useRef(0)

  const [projectName, setProjectName] = React.useState("")
  const [prompt, setPrompt] = React.useState("")
  const [localError, setLocalError] = React.useState("")
  const [platform, setPlatform] = React.useState(0)
  const [model, setModel] = React.useState(0)
  const [menuOpen, setMenuOpen] = React.useState(false)
  const [files, setFiles] = React.useState([] as string[])
  const [phase, setPhase] = React.useState("idle" as "idle" | "building" | "done")
  const [built, setBuilt] = React.useState({ name: "", platform: "", prompt: "" })
  const [nudge, setNudge] = React.useState(false)
  const yearly = false
  const [active, setActive] = React.useState("home" as "home" | "features" | "pricing")
  const [sheet, setSheet] = React.useState(false)

  const headWidth = React.useMemo(() => Math.max(...headline.map((l) => layoutPixels(l).width + 1)), [headline])
  const yearlyPrice = (p: number) => Math.round(p * (1 - yearlyDiscount))

  /* ---------- navigation ---------- */

  const go = React.useCallback(
    (where: "home" | "features" | "pricing", focus?: boolean) => {
      setSheet(false)
      const el = where === "home" ? rootRef.current : where === "features" ? featuresRef.current : pricingRef.current
      if (!el) return
      setActive(where)
      scrollToEl(scrollerRef.current || window, el, !reduced)
      if (focus) window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), reduced ? 0 : 650)
    },
    [reduced],
  )

  const getStarted = () => {
    setSheet(false)
    if (onGetStarted) return onGetStarted({
      prompt, projectName, platform: platforms[platform]?.label || "", model: models[model] || "", files,
    })
    go("home", true)
  }

  const loadExample = () => {
    if (!example) return
    setProjectName(example.projectName)
    setPrompt(example.source)
    onPromptChange?.(example.source)
    setLocalError("")
    window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 30)
  }

  const changeProjectName = (value: string) => {
    setProjectName(value)
    setLocalError("")
    onPromptChange?.(prompt)
  }

  const changePrompt = (value: string) => {
    setPrompt(value)
    setLocalError("")
    onPromptChange?.(value)
  }

  /* ---------- composer ---------- */

  const submit = (e?: { preventDefault: () => void }) => {
    if (e) e.preventDefault()
    const text = prompt.trim()
    const name = projectName.trim()
    if (!name) {
      setLocalError("Add a project name so this brief is easy to find.")
      setNudge(true)
      window.setTimeout(() => setNudge(false), 500)
      projectNameRef.current?.focus()
      return
    }
    if (!text) {
      setLocalError("Paste your client message to continue.")
      setNudge(true)
      window.setTimeout(() => setNudge(false), 500)
      inputRef.current?.focus()
      return
    }
    setLocalError("")
    if (onSubmit?.({ prompt, projectName: name, platform: platforms[platform]?.label || "", model: models[model] || "", files }) === false) return
    if (cardRef.current) prevHeight.current = cardRef.current.offsetHeight
    setBuilt({ name, platform: platforms[platform]?.label || "Project", prompt: text })
    setPhase("building")
  }

  const reset = (keep: boolean) => {

    if (cardRef.current) prevHeight.current = cardRef.current.offsetHeight
    if (!keep) {
      setProjectName("")
      setPrompt("")
      setFiles([])
    }
    setLocalError("")
    setPhase("idle")
    window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 30)
  }

  // Leave the real request in its pending state until it resolves or is stopped.
  React.useEffect(() => {
    if (phase !== "building" || pending) return
    const id = window.setTimeout(() => {
      if (cardRef.current) prevHeight.current = cardRef.current.offsetHeight
      setPhase("done")
    }, reduced ? 0 : 250)
    return () => window.clearTimeout(id)
  }, [phase, reduced, pending])

  React.useEffect(() => {
    if (!error) return

    setPhase("idle")
  }, [error])

  // the card morphs between its three bodies instead of jumping
  useIsoLayoutEffect(() => {
    const card = cardRef.current
    if (!card || !prevHeight.current) return
    const from = prevHeight.current
    prevHeight.current = 0
    if (reduced) return
    const kids = card.querySelectorAll(".mpt-enter")
    const tw = gsap.fromTo(card, { height: from }, { height: card.offsetHeight, duration: 0.6, ease: "expo.out", clearProps: "height" })
    const tk = gsap.fromTo(kids, { opacity: 0, y: 12, filter: "blur(6px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.55, stagger: 0.05, ease: "power3.out", clearProps: "filter,transform" })
    return () => {
      tw.kill()
      tk.kill()
    }
  }, [phase, reduced])



  // model menu closes on outside press and Escape
  React.useEffect(() => {
    if (!menuOpen) return
    const first = menuRef.current?.querySelector("[role=menuitemradio]") as HTMLElement | null
    first?.focus()
    const down = (e: PointerEvent) => {
      if (menuRef.current?.contains(e.target as Node) || modelBtnRef.current?.contains(e.target as Node)) return
      setMenuOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false)
        modelBtnRef.current?.focus()
      }
    }
    document.addEventListener("pointerdown", down)
    document.addEventListener("keydown", key)
    return () => {
      document.removeEventListener("pointerdown", down)
      document.removeEventListener("keydown", key)
    }
  }, [menuOpen])

  const menuKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
    e.preventDefault()
    const items = Array.from(menuRef.current?.querySelectorAll("[role=menuitemradio]") || []) as HTMLElement[]
    const at = items.indexOf(document.activeElement as HTMLElement)
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus()
  }

  // the glass sheen follows the pointer
  const sheen = (e: React.PointerEvent<HTMLElement>) => {
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    el.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%")
    el.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%")
  }

  const tilt = (e: React.PointerEvent<HTMLElement>) => {
    sheen(e)
    if (reduced || e.pointerType !== "mouse") return
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    gsap.to(el, { rotateY: x * 5, rotateX: -y * 5, transformPerspective: 900, duration: 0.5, ease: "power3.out", overwrite: "auto" })
  }
  const untilt = (e: React.PointerEvent<HTMLElement>) => {
    gsap.to(e.currentTarget, { rotateY: 0, rotateX: 0, duration: 0.7, ease: "elastic.out(1,0.6)", overwrite: "auto" })
  }

  // the closed menu sheet is out of the tab order
  React.useEffect(() => {
    const el = sheetRef.current
    if (!el) return
    el.inert = !sheet
    if (!sheet) return
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (!el.contains(target) && !burgerRef.current?.contains(target)) setSheet(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSheet(false)
        burgerRef.current?.focus()
      }
    }
    document.addEventListener("pointerdown", onPointer)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", onPointer)
      document.removeEventListener("keydown", onKey)
    }
  }, [sheet])

  /* ---------- the sky ---------- */

  React.useEffect(() => {
    const sky = skyRef.current
    const root = rootRef.current
    if (!sky || !root) return
    // a fresh canvas per mount: a context lost on unmount is never handed back
    const canvas = document.createElement("canvas")
    canvas.className = "mpt-canvas"
    sky.prepend(canvas)
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false, powerPreference: "low-power" })
    if (!gl) {
      root.dataset.sky = "fallback"
      canvas.remove()
      return
    }
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)
      if (!sh) return null
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh)
        return null
      }
      return sh
    }
    const vs = compile(gl.VERTEX_SHADER, VERT)
    const fs = compile(gl.FRAGMENT_SHADER, FRAG)
    const prog = gl.createProgram()
    if (!vs || !fs || !prog) {
      root.dataset.sky = "fallback"
      canvas.remove()
      return
    }
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      root.dataset.sky = "fallback"
      canvas.remove()
      return
    }
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, "aPos")
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const U = {
      res: gl.getUniformLocation(prog, "uRes"),
      time: gl.getUniformLocation(prog, "uTime"),
      mix: gl.getUniformLocation(prog, "uMix"),
      ptr: gl.getUniformLocation(prog, "uPtr"),
      ptrOn: gl.getUniformLocation(prog, "uPtrOn"),
      accent: gl.getUniformLocation(prog, "uAccent"),
    }
    gl.uniform3f(U.accent, tone.gl[0], tone.gl[1], tone.gl[2])
    root.dataset.sky = "webgl"

    const state = mixRef.current
    let w = 0
    let h = 0
    const size = () => {
      const r = sky.getBoundingClientRect()
      const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.75
      w = Math.max(1, Math.round(r.width * scale))
      h = Math.max(1, Math.round(r.height * scale))
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
      state.dirty = true
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(sky)

    let visible = true
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
    })
    io.observe(root)

    const t0 = performance.now()
    let raf = 0
    let ptrOn = 0
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (!visible) return
      if (reduced && !state.dirty) return
      state.dirty = false
      ptrOn += (state.ptrOn - ptrOn) * 0.08
      gl.uniform2f(U.res, w, h)
      gl.uniform1f(U.time, reduced ? 12.0 : (now - t0) / 1000)
      gl.uniform1f(U.mix, state.a + state.b)
      gl.uniform2f(U.ptr, state.ptr[0], state.ptr[1])
      gl.uniform1f(U.ptrOn, reduced ? 0 : ptrOn)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    raf = requestAnimationFrame(frame)

    const move = (e: PointerEvent) => {
      const r = sky.getBoundingClientRect()
      state.ptr = [(e.clientX - r.left) / r.height, (r.bottom - e.clientY) / r.height]
      state.ptrOn = 1
    }
    const leave = () => {
      state.ptrOn = 0
    }
    root.addEventListener("pointermove", move)
    root.addEventListener("pointerleave", leave)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      root.removeEventListener("pointermove", move)
      root.removeEventListener("pointerleave", leave)
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas.remove()
    }
  }, [reduced, tone])

  /* ---------- choreography ---------- */

  useIsoLayoutEffect(() => {
    const root = rootRef.current
    const hero = heroRef.current
    const featuresEl = featuresRef.current
    const pricingEl = pricingRef.current
    if (!root || !hero || !featuresEl || !pricingEl) return
    gsap.registerPlugin(ScrollTrigger)
    const scroller = findScroller(root)
    scrollerRef.current = scroller
    const R = reduced
    const state = mixRef.current

    const ctx = gsap.context(() => {
      const q = gsap.utils.selector(root)

      // the sky re-tiles into the next section's shader as it arrives
      ScrollTrigger.create({
        trigger: featuresEl,
        scroller,
        start: "top 85%",
        end: "top 20%",
        scrub: R ? false : 0.6,
        onUpdate: (st) => {
          state.a = st.progress
          state.dirty = true
        },
      })
      ScrollTrigger.create({
        trigger: pricingEl,
        scroller,
        start: "top 85%",
        end: "top 20%",
        scrub: R ? false : 0.6,
        onUpdate: (st) => {
          state.b = st.progress
          state.dirty = true
        },
      })

      // the header gains its glass once the page moves
      ScrollTrigger.create({
        trigger: root,
        scroller,
        start: "top+=12 top",
        end: "bottom top",
        toggleClass: { targets: headerRef.current as Element, className: "is-scrolled" },
      })

      // the nav knows where you are
      const mark = (name: "home" | "features" | "pricing", el: Element) =>
        ScrollTrigger.create({
          trigger: el,
          scroller,
          start: "top 55%",
          end: "bottom 55%",
          onToggle: (st) => {
            if (st.isActive) setActive(name)
          },
        })
      mark("home", hero)
      mark("features", featuresEl)
      mark("pricing", pricingEl)

      if (!R) {
        const heroPx = q(".mpt-hero .mpt-px") as Element[]
        // Keep the page readable from its first paint, then settle the pixel headline.
        gsap.fromTo(q(".mpt-h1 .mpt-glyph"), { y: 5, opacity: 0.82 }, {
          y: 0, opacity: 1, duration: 0.28, stagger: { amount: 0.12 },
          ease: "power2.out", clearProps: "transform,opacity",
        })
        const reveal = (targets: Element[], trigger: Element) => {
          if (!targets.length) return
          gsap.fromTo(targets, { y: 8, opacity: 0.82 }, {
            y: 0, opacity: 1, duration: 0.3, stagger: 0.045, ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger, scroller, start: "top 90%", once: true },
          })
        }
        reveal(q(".mpt-feature") as Element[], featuresEl)
        for (const example of q(".mpt-story-card")) {
          reveal(Array.from(example.children), example)
        }
        reveal(q(".mpt-plan") as Element[], pricingEl)

        // Subtle ice shimmer across random headline pixels.
        const shimmer = () => {
          if (!heroPx.length) return
          const lit = gsap.utils.shuffle(heroPx.slice()).slice(0, 6)
          lit.forEach((el, i) => {
            gsap.delayedCall(i * 0.09, () => el.classList.add("is-lit"))
            gsap.delayedCall(0.9 + i * 0.09, () => el.classList.remove("is-lit"))
          })
          gsap.delayedCall(gsap.utils.random(2.0, 3.4), shimmer)
        }
        gsap.delayedCall(1.6, shimmer)
      }
    }, root)

    // late layout (fonts, images in an installer's page) re-measures the triggers
    let t = 0
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t)
      t = window.setTimeout(() => ScrollTrigger.refresh(), 120)
    })
    ro.observe(root)

    return () => {
      window.clearTimeout(t)
      ro.disconnect()
      ctx.revert()
    }
  }, [reduced, features.length, plans.length, headline.join("|")])

  // the nav pill slides to the active link
  useIsoLayoutEffect(() => {
    const links = linksRef.current
    const pill = pillRef.current
    if (!links || !pill) return
    const place = () => {
      const a = links.querySelector('[data-nav="' + active + '"]') as HTMLElement | null
      if (!a) {
        pill.style.opacity = "0"
        return
      }
      pill.style.opacity = "1"
      pill.style.width = a.offsetWidth + "px"
      pill.style.transform = "translateX(" + a.offsetLeft + "px)"
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(links)
    return () => ro.disconnect()
  }, [active])

  // prices count to their new value when the billing cycle changes
  const firstCycle = React.useRef(true)
  React.useEffect(() => {
    if (firstCycle.current) {
      firstCycle.current = false
      return
    }
    const tweens = plans.map((p, i) => {
      const el = priceRefs.current[i]
      if (!el) return null
      const to = yearly ? yearlyPrice(p.price) : p.price
      const from = yearly ? p.price : yearlyPrice(p.price)
      if (reduced) {
        el.textContent = money(to, currency)
        return null
      }
      const o = { v: from }
      return gsap.to(o, {
        v: to,
        duration: 0.7,
        ease: "power3.out",
        onUpdate: () => {
          el.textContent = money(o.v, currency)
        },
      })
    })
    return () => tweens.forEach((t) => t?.kill())
  }, [yearly])

  /* ---------- render ---------- */

  const rootStyle = {
    "--mpt-h": height,
    "--mpt-a1": tone.a1,
    "--mpt-a2": tone.a2,
    "--mpt-a3": tone.a3,
    "--mpt-glow": tone.glow,
    "--mpt-ink": tone.ink,
  } as React.CSSProperties

  const navLinks = (
    <>
      <button type="button" className="mpt-link" data-nav="features" aria-current={active === "features" ? "true" : undefined} onClick={() => go("features")}>
        Outputs
      </button>
      <button type="button" className="mpt-link" data-nav="pricing" aria-current={active === "pricing" ? "true" : undefined} onClick={() => go("pricing")}>
        How it works
      </button>
      {onOpenLibrary && (
        <button type="button" className="mpt-link" onClick={() => { setSheet(false); onOpenLibrary() }}>
          Brief Library
        </button>
      )}
      {onOpenWorkspace && (
        <button type="button" className="mpt-link" onClick={() => { setSheet(false); onOpenWorkspace() }}>
          Workspace
        </button>
      )}
      {!signedIn && (
        <Link className="mpt-link" to="/login" onClick={() => setSheet(false)}>Sign in</Link>
      )}
    </>
  )

  const ids = { h1: uid + "-h1", input: uid + "-input", project: uid + "-project", intake: uid + "-intake", menu: uid + "-menu", feat: uid + "-feat", clarity: uid + "-clarity", price: uid + "-price", sheet: uid + "-sheet" }

  return (
    <div ref={rootRef} className={"mpt-root" + (className ? " " + className : "")} style={rootStyle} data-motion={reduced ? "reduced" : "full"}>
      <a className="skip-link" href="#landing-content">Skip to content</a>
      <style>{MPT_CSS}</style>

      <div ref={skyRef} className="mpt-sky" aria-hidden="true">
        <div className="mpt-grain" />
      </div>

      <header ref={headerRef} className="mpt-header">
        <div className="mpt-bar">
          <button type="button" className="mpt-brand" onClick={() => { setSheet(false); go("home") }} aria-label={brand + ", home"}>
            <BrandLogo className="mpt-brand-logo" />
          </button>
          <nav className="mpt-links" ref={linksRef} aria-label="Sections">
            <span ref={pillRef} className="mpt-pill" aria-hidden="true" />
            {navLinks}
          </nav>
          <div className="mpt-bar-actions" data-signed-in={signedIn}>
            <button type="button" className="mpt-cta" onClick={getStarted}>
              <span>{startLabel}</span>
            </button>
            {accountSlot}
            <button
              ref={burgerRef}
              type="button"
              className="mpt-burger"
              aria-expanded={sheet}
              aria-controls={ids.sheet}
              aria-label={sheet ? "Close menu" : "Open menu"}
              onClick={() => setSheet((s) => !s)}
            >
              <span />
              <span />
            </button>
          </div>
        </div>
        <div ref={sheetRef} id={ids.sheet} className="mpt-sheet" data-open={sheet ? "true" : "false"}>
          <div className="mpt-sheet-inner">
            <div className="mpt-sheet-panel">
              {navLinks}
              <button type="button" className="mpt-cta mpt-cta-wide" onClick={getStarted}>
                <span>{startLabel}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main id="landing-content" tabIndex={-1}>
        <section ref={heroRef} className="mpt-hero" aria-labelledby={ids.h1}>
          <h1 id={ids.h1} className="mpt-h1">
            <span className="mpt-sr">{headline.join(". ")}</span>
            {headline.map((line, i) => (
              <PixelText key={i} text={line} maxWidth={headWidth} />
            ))}
          </h1>

          <p className="mpt-hero-description">Turn client messages into requirements, questions, and a brief your team can review.</p>
          <div className="mpt-composer-wrap">
            <h2 id={ids.intake} className="mpt-kicker mpt-intake-kicker">
              <i aria-hidden="true" /> New analysis
            </h2>
            <form
              ref={cardRef}
              className="mpt-composer"
              data-phase={phase}
              data-nudge={nudge ? "true" : "false"}
              onSubmit={submit}
              onPointerMove={sheen}
              aria-label="Analyse a client message"
            >
              <span className="mpt-sheen" aria-hidden="true" />
              {phase === "idle" && (
                <>
                  <div className="mpt-project mpt-enter">
                    <label htmlFor={ids.project} className="mpt-project-label">Project name</label>
                    <input
                      ref={projectNameRef}
                      id={ids.project}
                      className="mpt-project-input"
                      placeholder="e.g. Studio website redesign"
                      maxLength={200}
                      value={projectName}
                      onChange={(e) => changeProjectName(e.target.value)}
                      disabled={phase !== "idle"}
                    />
                  </div>
                  <div className="mpt-field mpt-enter">
                    <label htmlFor={ids.input} className="mpt-sr">
                      Client request
                    </label>
                    <textarea
                      ref={inputRef}
                      id={ids.input}
                      className="mpt-input"
                      rows={3}
                      placeholder={prompts[0] || "Paste your client message, email, or project notes..."}
                      value={prompt}
                      onChange={(e) => changePrompt(e.target.value)}


                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e)
                      }}
                    />

                  </div>
                  {files.length > 0 && (
                    <ul className="mpt-files mpt-enter" aria-label="Attached files">
                      {files.map((f, i) => (
                        <li key={f + i} className="mpt-file">
                          <PixelIcon name="clip" />
                          <span>{f}</span>
                          <button type="button" aria-label={"Remove " + f} onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}>
                            x
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mpt-tools mpt-enter">
                    <div className="mpt-chips" role="radiogroup" aria-label="Project type">
                      {platforms.map((p, i) => (
                        <button
                          key={p.label}
                          type="button"
                          role="radio"
                          aria-checked={platform === i}
                          className="mpt-chip"
                          onClick={() => setPlatform(i)}
                        >
                          <PixelIcon name={p.icon} />
                          <span>{p.label}</span>
                        </button>
                      ))}
                    </div>
                    <div className="mpt-right">
                      <div className="mpt-toolbar-options">
                      {example && (
                        <button type="button" className="mpt-load" onClick={loadExample} disabled={phase !== "idle"}>
                          Load example
                        </button>
                      )}
                      <div className="mpt-model-wrap">
                        <button
                          ref={modelBtnRef}
                          type="button"
                          className="mpt-model"
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          aria-controls={ids.menu}
                          onClick={() => setMenuOpen((o) => !o)}
                        >
                          <PixelIcon name="bolt" />
                          <span>{models[model]}</span>
                          <svg className="mpt-chev" viewBox="0 0 10 6" aria-hidden="true">
                            <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </button>
                        {menuOpen && (
                          <div ref={menuRef} id={ids.menu} className="mpt-menu" role="menu" aria-label="Analysis depth" onKeyDown={menuKeys}>
                            {models.map((m, i) => (
                              <button
                                key={m}
                                type="button"
                                role="menuitemradio"
                                aria-checked={model === i}
                                className="mpt-menu-item"
                                onClick={() => {
                                  setModel(i)
                                  setMenuOpen(false)
                                  modelBtnRef.current?.focus()
                                }}
                              >
                                <span>{m}</span>
                                <small>{i === 0 ? "Quick pass" : i === models.length - 1 ? "Deep review" : "Balanced"}</small>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      </div>
                      <div className="mpt-toolbar-submit">
                      <button type="button" className="mpt-attach" aria-label="Attach a reference file" onClick={() => fileRef.current?.click()}>
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          <path
                            d="M13.5 6.5l-5.8 5.8a1.6 1.6 0 002.3 2.3l6-6a3.2 3.2 0 00-4.5-4.5l-6.2 6.2a4.8 4.8 0 006.8 6.8l5.3-5.3"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                      <input
                        ref={fileRef}
                        type="file"
                        multiple
                        accept="image/*,.pdf,.fig,.sketch"
                        className="mpt-sr"
                        tabIndex={-1}
                        onChange={(e) => {
                          const list = Array.from(e.target.files || []).map((f) => f.name)
                          if (list.length) setFiles((fs) => fs.concat(list).slice(0, 4))
                          e.target.value = ""
                        }}
                      />
                      <button
                        type="submit"
                        className="mpt-send"
                        aria-label={phase === "building" ? "Opening brief…" : submitLabel ? submitLabel(prompt) : "Analyse request"}
                        disabled={phase === "building"}
                      >
                        <span>{submitLabel ? submitLabel(prompt) : "Analyse request"}</span>
                        <PixelIcon name="arrow" />
                      </button>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {phase === "building" && (
                <div className="mpt-build" role="status" aria-live="polite">
                  <div className="mpt-build-head mpt-enter">
                    <span className="mpt-build-title">Analysing {built.name}</span>
                  </div>
                  <progress className="mpt-progress mpt-enter" aria-label="Analysing client message" />
                  <p className="mpt-lede">We&rsquo;ll open the brief when the analysis is ready.</p>
                  <div className="mpt-build-foot mpt-enter">
                    <button type="button" className="mpt-ghost" onClick={() => { onStop?.(); reset(true) }}>
                      Stop
                    </button>
                  </div>
                </div>
              )}

              {phase === "done" && (
                <div className="mpt-done">
                  <div className="mpt-done-copy">
                    <span className="mpt-done-kicker mpt-enter">
                      <PixelIcon name="check" /> Brief ready
                    </span>
                    <p className="mpt-done-title mpt-enter">{built.name}</p>
                    <p className="mpt-done-prompt mpt-enter">{built.prompt}</p>
                    <div className="mpt-done-actions mpt-enter">
                      <button type="button" className="mpt-ghost" onClick={() => reset(true)}>
                        Revise message
                      </button>
                      <button type="button" className="mpt-solid" onClick={() => reset(false)}>
                        New brief
                      </button>
                    </div>
                  </div>
                  <div className="mpt-device mpt-enter" data-kind={/mobile|phone/i.test(built.platform) ? "phone" : "screen"} aria-hidden="true">
                    <div className="mpt-device-top">
                      <i />
                      <span>{built.name}</span>
                    </div>
                    <div className="mpt-device-hero" />
                    <div className="mpt-device-row">
                      <i />
                      <span />
                    </div>
                    <div className="mpt-device-row">
                      <i />
                      <span />
                    </div>
                    <div className="mpt-device-row">
                      <i />
                      <span />
                    </div>
                    <div className="mpt-device-tabs">
                      <i />
                      <i />
                      <i />
                    </div>
                  </div>
                </div>
              )}
            </form>
            <p className="mpt-hint">
              <kbd>Enter</kbd> to analyse <span aria-hidden="true">/</span> <kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line
            </p>
            {(error || localError) && <p className="mpt-error" role="alert">{error || localError}</p>}
          </div>

          <button type="button" className="mpt-cue" onClick={() => go("features")} aria-label="Scroll to outputs">
            <PixelIcon name="down" />
          </button>
        </section>

        <section ref={featuresRef} className="mpt-section mpt-features" aria-labelledby={ids.feat}>
          <div className="mpt-inner">
            <div className="mpt-sec-head">
              <span className="mpt-kicker">
                <i aria-hidden="true" /> Outputs
              </span>
              <h2 id={ids.feat} className="mpt-h2">
                <span className="mpt-sr">{featuresTitle}</span>
                <PixelText text={featuresTitle} className="mpt-sec-title" />
              </h2>
              <p className="mpt-lede">{featuresLede}</p>
            </div>
            <ul className="mpt-features-grid">
              {features.map((f, i) => (
                <li key={f.title} className="mpt-feature mpt-glass" onPointerMove={tilt} onPointerLeave={untilt}>
                  <span className="mpt-feature-num" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="mpt-feature-icon">
                    <PixelIcon name={f.icon} />
                  </span>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <ClarityStoriesSection
          titleId={ids.clarity}
          heading={<PixelText text="From confusion to clarity" className="mpt-sec-title" />}
          onPointerMove={tilt}
          onPointerLeave={untilt}
        />

        <section ref={pricingRef} className="mpt-section mpt-pricing" aria-labelledby={ids.price}>
          <div className="mpt-inner">
            <div className="mpt-sec-head">
              <span className="mpt-kicker">
                <i aria-hidden="true" /> Workflow
              </span>
              <h2 id={ids.price} className="mpt-h2">
                <span className="mpt-sr">{pricingTitle}</span>
                <PixelText text={pricingTitle} className="mpt-sec-title" />
              </h2>
              <p className="mpt-lede">{pricingLede}</p>
            </div>
            <ol className="mpt-plans">
              {plans.map((p, i) => (
                <li
                  key={p.name}
                  className="mpt-plan mpt-glass"
                  data-featured={p.featured ? "true" : undefined}
                  onPointerMove={tilt}
                  onPointerLeave={untilt}
                >
                  <div className="mpt-plan-head">
                    <h3>{p.name}</h3>
                    {p.badge && <span className="mpt-badge">{p.badge}</span>}
                  </div>
                  <p className="mpt-plan-blurb">{p.blurb}</p>
                  <p className="mpt-step-num" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                    <small>STEP</small>
                  </p>
                  <button type="button" className={p.featured ? "mpt-solid mpt-plan-cta" : "mpt-ghost mpt-plan-cta"} onClick={() => (onPlanSelect ? onPlanSelect(p, yearly) : go("home", true))}>
                    {p.cta}
                  </button>
                  <ul className="mpt-plan-list">
                    {p.features.map((f) => (
                      <li key={f}>
                        <PixelIcon name="check" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="mpt-foot">
        <div className="mpt-inner">
          <div className="mpt-foot-row">
            <span className="mpt-foot-brand">
              <BrandLogo className="mpt-foot-logo" />
              {footerNote}
            </span>
            <nav className="mpt-foot-links" aria-label="Footer navigation">
              <button type="button" onClick={() => go("features")}>
                Outputs
              </button>
              <button type="button" onClick={() => go("pricing")}>
                How it works
              </button>
              {onOpenLibrary && (
                <button type="button" onClick={onOpenLibrary}>
                  Brief Library
                </button>
              )}
              {!signedIn && (
                <Link to="/login" className="mpt-foot-link">Sign in</Link>
              )}
              {onOpenWorkspace && (
                <button type="button" onClick={onOpenWorkspace}>
                  Workspace
                </button>
              )}
              {exampleHref && (
                <Link to={exampleHref} className="mpt-foot-link">
                  Explore an example brief
                </Link>
              )}
              <button type="button" onClick={() => go("home", true)}>
                Back to top
              </button>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const MPT_CSS = `
.mpt-root{--mpt-bg:#050506;--mpt-fg:#f5f5f6;--mpt-mute:#a3a3ab;--mpt-dim:#77777f;--mpt-line:rgba(214,228,255,.13);--mpt-glass:rgba(32,32,36,.62);--mpt-pxs:clamp(3.4px,min(.62vw + 1.6px,1.05svh + .9px),8.2px);position:relative;isolation:isolate;min-height:var(--mpt-h);background:var(--mpt-bg);color:var(--mpt-fg);overflow-x:clip;font-family:var(--font-sans);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-align:left;line-height:1.5}
.mpt-root :where(svg,canvas,img){display:block;max-width:none}
.mpt-root :where(button){font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
.mpt-root :where(h1,h2,h3,p,ul,ol,li,figure){margin:0;padding:0}
.mpt-root :where(ul,ol){list-style:none}
.mpt-root :where(button,textarea,a):focus-visible{outline:2px solid var(--mpt-a2);outline-offset:3px;border-radius:8px}
.mpt-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}

.mpt-sky{position:sticky;top:0;height:var(--mpt-h);margin-bottom:calc(var(--mpt-h) * -1);z-index:0;overflow:hidden;background:radial-gradient(60% 50% at 50% 55%,#2a2b33,transparent 70%),radial-gradient(80% 60% at 80% 120%,#2b1b2b,transparent 70%),#050506}
.mpt-canvas{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity 1.2s ease}
.mpt-root[data-sky="webgl"] .mpt-canvas{opacity:1}
.mpt-grain{position:absolute;inset:0;width:100%;height:100%;background:linear-gradient(180deg,rgba(5,5,6,.55),transparent 18%,transparent 70%,rgba(5,5,6,.6));pointer-events:none}

.mpt-header{position:sticky;top:0;z-index:30;height:0}
.mpt-bar{position:relative;display:flex;align-items:center;justify-content:space-between;gap:16px;height:72px;padding:0 clamp(18px,4.6vw,64px);transition:background-color .4s ease,box-shadow .4s ease,backdrop-filter .4s ease}
.mpt-header.is-scrolled .mpt-bar{background:rgba(8,8,10,.56);backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%);box-shadow:0 1px 0 var(--mpt-line)}
.mpt-brand{display:inline-flex;align-items:center;gap:11px;font-size:18px;font-weight:600;letter-spacing:-.015em}
.mpt-brand-logo{flex:none;width:clamp(164px,16vw,202px)}
.mpt-brand-logo .brand-logo-image{width:100%}
.mpt-foot-logo{width:146px;flex:none}
.mpt-foot-logo .brand-logo-image{width:100%}
.mpt-mark{width:32px;height:32px;transition:transform .5s cubic-bezier(.16,1,.3,1)}
.mpt-brand:hover .mpt-mark{transform:rotate(-8deg) scale(1.06)}
.mpt-links{position:relative;margin-inline:auto;display:flex;gap:4px;padding:4px;border-radius:14px;flex:none}
.mpt-bar-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex:none}
.mpt-pill{position:absolute;left:0;top:4px;height:calc(100% - 8px);border-radius:10px;background:rgba(255,255,255,.1);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1);transition:transform .55s cubic-bezier(.16,1,.3,1),width .55s cubic-bezier(.16,1,.3,1),opacity .3s ease;pointer-events:none}
.mpt-link{position:relative;padding:8px 13px;font-size:15px;white-space:nowrap;color:rgba(245,245,246,.86);border-radius:10px;transition:color .2s}
.mpt-link:hover,.mpt-link[aria-current="true"]{color:#fff}
.mpt-cta{display:grid;place-items:center;height:40px;padding:0 18px;border-radius:12px;font-size:14.5px;font-weight:560;letter-spacing:-.01em;background:linear-gradient(180deg,#3d3d41,#1c1c20);box-shadow:inset 0 1px 0 rgba(255,255,255,.12),inset 0 0 0 1px rgba(255,255,255,.08),0 6px 18px rgba(0,0,0,.35);transition:filter .2s,transform .2s}
.mpt-cta:hover{filter:brightness(1.18)}
.mpt-cta:active{transform:translateY(1px)}
.mpt-burger{display:none;width:40px;height:40px;border-radius:12px;background:rgba(255,255,255,.08);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);place-items:center;align-content:center;gap:5px}
.mpt-burger span{display:block;width:16px;height:1.6px;border-radius:2px;background:#fff;transition:transform .35s cubic-bezier(.16,1,.3,1)}
.mpt-burger[aria-expanded="true"] span:first-child{transform:translateY(3.3px) rotate(45deg)}
.mpt-burger[aria-expanded="true"] span:last-child{transform:translateY(-3.3px) rotate(-45deg)}
.mpt-sheet{display:none}

.mpt-hero{position:relative;z-index:1;container-type:inline-size;min-height:max(var(--mpt-h),640px);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:clamp(20px,3.6svh,34px);padding:88px clamp(16px,4vw,40px) 48px}
.mpt-h1{display:flex;flex-direction:column;align-items:center;gap:calc(var(--mpt-pxs) * 2);color:#fff;filter:drop-shadow(0 4px 22px rgba(0,0,0,.55));cursor:default}
.mpt-ptext{height:auto;overflow:visible;fill:currentColor}
.mpt-h1 .mpt-ptext{width:min(calc(var(--mpt-pxs) * var(--w)),calc(min(100cqi - 32px,1060px) * var(--w) / var(--wmax)))}
.mpt-px{transition:fill .7s ease}
.mpt-px.is-lit{fill:var(--mpt-a2);transition:fill .25s ease}

.mpt-hero-description{width:min(54ch,100%);color:#d9dde6;font-size:16px;line-height:1.55;text-shadow:0 1px 12px rgba(0,0,0,.6)}
.mpt-composer-wrap{width:min(740px,100%);display:flex;flex-direction:column;align-items:center;gap:12px}
.mpt-composer{--mx:50%;--my:0%;position:relative;width:100%;text-align:left;border-radius:24px;padding:20px 20px 16px 22px;background:var(--mpt-glass);backdrop-filter:blur(26px) saturate(150%);-webkit-backdrop-filter:blur(26px) saturate(150%);box-shadow:inset 0 0 0 1px var(--mpt-line),inset 0 1px 0 rgba(255,255,255,.08),0 24px 70px rgba(0,0,0,.5);transition:box-shadow .35s ease}
.mpt-composer:focus-within{box-shadow:inset 0 0 0 1px rgba(169,220,255,.35),inset 0 1px 0 rgba(255,255,255,.1),0 0 0 5px rgba(169,220,255,.06),0 24px 70px rgba(0,0,0,.55)}
.mpt-composer :is(input,textarea):focus-visible{outline:2px solid var(--mpt-a2);outline-offset:2px}
.mpt-composer[data-nudge="true"]{animation:mpt-nudge .45s cubic-bezier(.36,.07,.19,.97)}
@keyframes mpt-nudge{20%{transform:translateX(-7px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(2px)}}
.mpt-sheen{position:absolute;inset:0;width:100%;height:100%;border-radius:inherit;pointer-events:none;background:radial-gradient(420px circle at var(--mx) var(--my),rgba(255,255,255,.075),transparent 55%);opacity:.9}
.mpt-field{position:relative}
.mpt-input{display:block;width:100%;min-height:54px;max-height:180px;resize:none;border:0;outline:0;background:transparent;color:var(--mpt-fg);font:inherit;font-size:15.5px;line-height:1.55;letter-spacing:.005em;padding:0;field-sizing:content}
.mpt-root .mpt-input:focus-visible{outline:none}
@keyframes mpt-blink{50%{opacity:0}}
.mpt-files{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.mpt-file{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 6px 0 9px;border-radius:9px;font-size:12px;color:#c9c9ce;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);max-width:220px}
.mpt-file span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mpt-file .mpt-picon{width:11px;height:11px;fill:var(--mpt-a2)}
.mpt-file button{width:18px;height:18px;border-radius:6px;font-size:11px;color:#9a9aa2;display:grid;place-items:center}
.mpt-file button:hover{background:rgba(255,255,255,.1);color:#fff}
.mpt-tools{display:flex;flex-wrap:wrap;align-items:center;gap:12px 14px;margin-top:18px;min-width:0}
.mpt-chips{display:flex;flex-wrap:wrap;gap:6px;flex:1 0 auto;max-width:100%;min-width:0}
.mpt-chip{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 11px 0 9px;border-radius:10px;font-size:12.5px;font-weight:500;color:#b2b4bc;background:linear-gradient(180deg,rgba(255,255,255,.085),rgba(255,255,255,.04));box-shadow:inset 0 0 0 1px rgba(255,255,255,.07);transition:color .2s,background .2s,box-shadow .2s,transform .2s}
.mpt-chip .mpt-picon{width:12px;height:12px;fill:currentColor}
.mpt-chip:hover{color:#e6e8ee;background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.07))}
.mpt-chip[aria-checked="true"]{color:#fff;background:linear-gradient(180deg,rgba(169,220,255,.18),rgba(95,178,242,.09));box-shadow:inset 0 0 0 1px rgba(169,220,255,.32)}
.mpt-chip[aria-checked="true"] .mpt-picon{fill:var(--mpt-a2)}
.mpt-chip:active{transform:scale(.96)}
.mpt-right{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;flex:1 1 auto;min-width:0}
.mpt-toolbar-options,.mpt-toolbar-submit{display:flex;align-items:center;gap:6px;flex:none;max-width:100%}
.mpt-toolbar-submit{margin-left:auto}
.mpt-toolbar-submit > button{flex:none}
.mpt-hint{text-align:center}
.mpt-model-wrap{position:relative}
.mpt-model{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 10px;border-radius:10px;font-size:12.5px;color:#b2b4bc;transition:background .2s,color .2s}
.mpt-model:hover,.mpt-model[aria-expanded="true"]{background:rgba(255,255,255,.07);color:#fff}
.mpt-model .mpt-picon{width:11px;height:11px;fill:var(--mpt-a2)}
.mpt-chev{width:9px;height:6px;transition:transform .3s}
.mpt-model[aria-expanded="true"] .mpt-chev{transform:rotate(180deg)}
.mpt-menu{position:absolute;right:0;bottom:calc(100% + 10px);z-index:5;min-width:200px;padding:6px;border-radius:14px;background:rgba(22,22,26,.94);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 18px 50px rgba(0,0,0,.55);transform-origin:90% 100%;animation:mpt-pop .28s cubic-bezier(.16,1,.3,1)}
@keyframes mpt-pop{from{opacity:0;transform:translateY(6px) scale(.96)}}
.mpt-menu-item{display:flex;width:100%;align-items:baseline;justify-content:space-between;gap:16px;padding:9px 10px;border-radius:9px;font-size:13.5px;text-align:left}
.mpt-menu-item small{font-size:11.5px;color:#8e9098}
.mpt-menu-item:hover,.mpt-menu-item:focus-visible{background:rgba(255,255,255,.08)}
.mpt-menu-item[aria-checked="true"] span{color:var(--mpt-a2)}
.mpt-send{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 15px;border-radius:999px;color:var(--mpt-ink);background:linear-gradient(160deg,var(--mpt-a1),var(--mpt-a2) 52%,var(--mpt-a3));box-shadow:inset 0 1px 0 rgba(255,255,255,.55),0 4px 16px var(--mpt-glow);font-size:13.5px;font-weight:650;white-space:nowrap;transition:transform .2s,filter .2s}
.mpt-send:hover{filter:brightness(1.07)}
.mpt-send:active{transform:scale(.97)}
.mpt-send .mpt-picon{width:12px;height:12px;fill:currentColor}
.mpt-attach{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;color:#b2b4bc;transition:background .2s,color .2s}
.mpt-attach svg{width:19px;height:19px}
.mpt-attach:hover{color:#fff;background:rgba(255,255,255,.07)}
.mpt-hint{font-size:12px;color:var(--mpt-mute);letter-spacing:.01em;text-shadow:0 1px 8px rgba(0,0,0,.75)}
.mpt-hint kbd{font:inherit;font-size:11px;padding:1px 6px;border-radius:5px;background:rgba(20,20,24,.7);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);color:#e2e2e7}
.mpt-intake-kicker{height:26px;padding:0 12px;font-size:11px;letter-spacing:.11em;margin-bottom:-2px}
.mpt-project{display:grid;gap:4px;margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid rgba(255,255,255,.08)}
.mpt-project-label{font-size:11px;font-weight:650;letter-spacing:.1em;text-transform:uppercase;color:#a3b1c2}
.mpt-project-input{width:100%;border:0;padding:0;background:transparent;color:#fff;font-size:16px;font-weight:600;letter-spacing:-.012em;outline:none}
.mpt-project-input::placeholder,.mpt-input::placeholder{color:#8f95a1;opacity:1}
.mpt-project-input:focus-visible{outline:none;border-radius:0}
.mpt-load{height:32px;padding:0 10px;border-radius:10px;font-size:12px;font-weight:540;color:#d2d4dc;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1);transition:background .2s,color .2s;white-space:nowrap}
.mpt-load:hover:not(:disabled){background:rgba(255,255,255,.13);color:#fff}
.mpt-load:disabled{opacity:.45}
.mpt-error{max-width:62ch;font-size:12.5px;line-height:1.45;color:#ffb8ac;text-align:center;text-shadow:0 1px 8px rgba(0,0,0,.8)}
.mpt-step-num{display:flex;align-items:baseline;gap:9px;font-size:clamp(34px,3.6vw,44px);font-weight:650;letter-spacing:-.04em;line-height:1;font-variant-numeric:tabular-nums;margin:2px 0}
.mpt-step-num small{font-size:10.5px;font-weight:650;letter-spacing:.16em;color:var(--mpt-dim)}
.mpt-foot-links a{color:var(--mpt-mute);transition:color .2s}
.mpt-foot-links a:hover{color:#fff}

.mpt-build{display:flex;flex-direction:column;gap:14px;padding:2px 6px 0 0}
.mpt-build-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.mpt-build-title{font-size:16px;font-weight:600;letter-spacing:-.01em}
.mpt-progress{width:100%;height:6px;accent-color:var(--mpt-a2)}
@keyframes mpt-spin{to{transform:rotate(360deg)}}
.mpt-build-foot{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.mpt-ghost,.mpt-solid{display:inline-grid;place-items:center;height:40px;padding:0 16px;border-radius:11px;font-size:14px;font-weight:560;letter-spacing:-.005em;transition:background .2s,filter .2s,transform .2s}
.mpt-ghost{background:rgba(255,255,255,.08);box-shadow:inset 0 0 0 1px rgba(255,255,255,.11)}
.mpt-ghost:hover{background:rgba(255,255,255,.14)}
.mpt-solid{color:var(--mpt-ink);background:linear-gradient(160deg,var(--mpt-a1),var(--mpt-a2) 55%,var(--mpt-a3));box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 6px 20px var(--mpt-glow)}
.mpt-solid:hover{filter:brightness(1.06)}
.mpt-ghost:active,.mpt-solid:active{transform:translateY(1px)}

.mpt-done{display:grid;grid-template-columns:1fr auto;gap:22px;align-items:center}
.mpt-done-copy{display:flex;flex-direction:column;gap:8px;min-width:0}
.mpt-done-kicker{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--mpt-a2)}
.mpt-done-kicker .mpt-picon{width:12px;height:12px;fill:currentColor}
.mpt-done-title{font-size:26px;font-weight:650;letter-spacing:-.025em;line-height:1.1}
.mpt-done-prompt{font-size:13.5px;color:var(--mpt-mute);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mpt-done-actions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
.mpt-device{width:150px;padding:10px;border-radius:20px;background:linear-gradient(180deg,#17171b,#0f0f12);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 16px 40px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:7px;transform:rotate(3deg)}
.mpt-device[data-kind="screen"]{width:210px;border-radius:14px;transform:rotate(-2deg)}
.mpt-device-top{display:flex;align-items:center;gap:6px;font-size:10px;font-weight:600;color:#ececef;white-space:nowrap;overflow:hidden}
.mpt-device-top i{width:12px;height:12px;border-radius:4px;flex:none;background:linear-gradient(160deg,var(--mpt-a1),var(--mpt-a3))}
.mpt-device-hero{height:46px;border-radius:9px;background:linear-gradient(120deg,var(--mpt-a3),var(--mpt-a1) 60%,rgba(255,255,255,.8));opacity:.85}
.mpt-device-row{display:flex;align-items:center;gap:6px}
.mpt-device-row i{width:16px;height:16px;border-radius:5px;background:rgba(255,255,255,.12);flex:none}
.mpt-device-row span{height:6px;flex:1;border-radius:3px;background:linear-gradient(90deg,rgba(255,255,255,.08),rgba(255,255,255,.2),rgba(255,255,255,.08));background-size:200% 100%;animation:mpt-shim 1.8s linear infinite}
.mpt-device-row:nth-child(4) span{width:70%;flex:none}
@keyframes mpt-shim{to{background-position:-200% 0}}
.mpt-device-tabs{display:flex;justify-content:space-around;padding-top:6px;border-top:1px solid rgba(255,255,255,.08)}
.mpt-device-tabs i{width:10px;height:10px;border-radius:3px;background:rgba(255,255,255,.18)}
.mpt-device-tabs i:first-child{background:var(--mpt-a2)}

.mpt-cue{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;color:rgba(255,255,255,.72);transition:color .2s,background .2s}
.mpt-cue .mpt-picon{width:14px;height:14px;fill:currentColor;animation:mpt-bob 2s cubic-bezier(.45,0,.55,1) infinite}
.mpt-cue:hover{color:#fff;background:rgba(255,255,255,.06)}
@keyframes mpt-bob{50%{transform:translateY(5px)}}

.mpt-section{position:relative;z-index:1;padding:clamp(36px,4.8svh,56px) clamp(16px,4vw,40px);scroll-margin-top:68px}
.mpt-inner{width:min(1160px,100%);margin:0 auto;container-type:inline-size}
.mpt-sec-head{display:flex;flex-direction:column;align-items:center;text-align:center;gap:12px;margin-bottom:clamp(22px,3.2svh,32px)}
.mpt-kicker{display:inline-flex;align-items:center;gap:8px;height:28px;padding:0 12px;border-radius:999px;font-size:11.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#d8dce4;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.11);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.mpt-kicker i{width:6px;height:6px;border-radius:1.5px;background:var(--mpt-a2);box-shadow:0 0 10px var(--mpt-a2)}
.mpt-h2{color:#fff;filter:drop-shadow(0 4px 20px rgba(0,0,0,.45))}
.mpt-sec-title{width:min(calc(var(--mpt-pxs) * .72 * var(--w)),100cqi)}
.mpt-lede{max-width:56ch;font-size:clamp(14.5px,1.2vw,16.5px);color:#ced3de;text-shadow:0 1px 12px rgba(0,0,0,.55)}

.mpt-glass{--mx:50%;--my:50%;position:relative;border-radius:20px;background:radial-gradient(360px circle at var(--mx) var(--my),rgba(255,255,255,.08),transparent 60%),linear-gradient(180deg,rgba(255,255,255,.075),rgba(255,255,255,.03)),rgba(12,13,18,.48);backdrop-filter:blur(20px) saturate(140%);-webkit-backdrop-filter:blur(20px) saturate(140%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),inset 0 1px 0 rgba(255,255,255,.12),0 18px 46px rgba(0,0,0,.28);transform-style:preserve-3d;will-change:transform}

.mpt-features-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.mpt-feature{padding:20px 20px 22px;display:flex;flex-direction:column;gap:8px;min-height:156px}
.mpt-feature h3{font-size:17.5px;font-weight:600;letter-spacing:-.015em;margin-top:4px;color:#fff}
.mpt-feature p{font-size:14px;line-height:1.55;color:#cbd0da}
.mpt-feature-num{position:absolute;top:18px;right:20px;font-size:12px;font-variant-numeric:tabular-nums;color:rgba(255,255,255,.35);letter-spacing:.06em}
.mpt-feature-icon{width:40px;height:40px;border-radius:11px;display:grid;place-items:center;background:linear-gradient(160deg,rgba(255,255,255,.16),rgba(255,255,255,.04));box-shadow:inset 0 0 0 1px rgba(255,255,255,.14),inset 0 1px 0 rgba(255,255,255,.2)}
.mpt-feature-icon .mpt-picon{width:18px;height:18px;fill:#fff;transition:fill .3s,transform .5s cubic-bezier(.16,1,.3,1)}
.mpt-feature:hover .mpt-feature-icon .mpt-picon{fill:var(--mpt-a2);transform:scale(1.12)}

.mpt-clarity-head{margin-bottom:clamp(22px,3.2svh,32px)}
.mpt-clarity-grid{display:grid;gap:14px}
.mpt-story-card{padding:18px 20px;display:grid;grid-template-columns:minmax(270px,0.92fr) minmax(0,1.38fr);align-items:center;gap:22px}
.mpt-story-head{display:flex;flex-direction:column;gap:7px}
.mpt-story-tag{font-size:11px;font-weight:650;letter-spacing:.1em;text-transform:uppercase;color:var(--mpt-a2);font-variant-numeric:tabular-nums}
.mpt-story-head h3{font-size:18.5px;font-weight:650;letter-spacing:-.015em;color:#fff}
.mpt-story-summary{font-size:14px;line-height:1.5;color:#cbd0da}
.mpt-story-beats{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:4px;font-size:11.5px;font-weight:580;line-height:1.35;color:var(--mpt-a1)}
.mpt-story-beats li{display:inline-flex;align-items:center;gap:5px}
.mpt-story-pill{padding:3px 8px;border-radius:999px;background:rgba(169,220,255,.08);box-shadow:inset 0 0 0 1px rgba(169,220,255,.18)}
.mpt-story-arrow{color:var(--mpt-a2);font-weight:700}
.mpt-story-stage{border-radius:14px;padding:8px;background:rgba(7,9,14,.74);box-shadow:inset 0 0 0 1px rgba(169,220,255,.18);overflow:hidden}
.mpt-story-svg{width:100%;height:auto}
.mpt-svg-flow{animation:mpt-svg-flow 2.8s linear infinite}
.mpt-svg-pulse{animation:mpt-svg-pulse 3s ease-in-out infinite}
@keyframes mpt-svg-flow{to{stroke-dashoffset:-48}}
@keyframes mpt-svg-pulse{0%,100%{opacity:.92}50%{opacity:1;filter:drop-shadow(0 0 6px rgba(95,178,242,.36))}}

.mpt-plans{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:stretch}
.mpt-plan{padding:22px 22px 24px;display:flex;flex-direction:column;gap:12px}
.mpt-plan[data-featured]{background:radial-gradient(360px circle at var(--mx) var(--my),rgba(255,255,255,.12),transparent 60%),linear-gradient(180deg,rgba(255,255,255,.11),rgba(255,255,255,.045));box-shadow:inset 0 0 0 1px rgba(255,255,255,.2),inset 0 1px 0 rgba(255,255,255,.22),0 0 0 1px var(--mpt-glow),0 24px 60px rgba(0,0,0,.35)}
.mpt-plan-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.mpt-plan h3{font-size:18.5px;font-weight:600;letter-spacing:-.015em;color:#fff}
.mpt-badge{font-size:11px;font-weight:650;letter-spacing:.04em;padding:4px 9px;border-radius:999px;color:var(--mpt-ink);background:linear-gradient(160deg,var(--mpt-a1),var(--mpt-a2))}
.mpt-plan-blurb{font-size:14px;line-height:1.5;color:#bcc1cc;min-height:2.8em}
.mpt-plan-cta{width:100%;height:42px}
.mpt-plan-list{display:grid;gap:8px;margin-top:6px;padding-top:14px;border-top:1px solid rgba(255,255,255,.08)}
.mpt-plan-list li{display:flex;align-items:center;gap:9px;font-size:13.5px;color:#cfd3dc}
.mpt-plan-list .mpt-picon{width:12px;height:12px;fill:var(--mpt-a2);flex:none}

.mpt-foot{position:relative;z-index:1;padding:32px clamp(16px,4vw,40px) 28px;background:linear-gradient(180deg,transparent,rgba(5,5,6,.8) 45%)}
.mpt-foot-row,.mpt-foot-links{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px}
.mpt-foot-row{justify-content:space-between;padding-top:20px;border-top:1px solid rgba(255,255,255,.09)}
.mpt-foot-brand{display:flex;align-items:center;gap:12px;flex-wrap:wrap;color:var(--mpt-mute);font-size:13px}
.mpt-foot-links :is(a,button){display:inline-flex;align-items:center;min-height:34px;color:var(--mpt-mute);font-size:13.5px}
.mpt-foot-links :is(a,button):hover{color:#fff;text-decoration:underline;text-underline-offset:3px}

@media (max-width:1120px){
.mpt-bar{padding:0 18px}
.mpt-brand-logo{width:clamp(146px,15vw,176px)}
.mpt-link{padding:7px 10px;font-size:14px}
}
@media (max-width:980px){
.mpt-features-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.mpt-story-card{grid-template-columns:minmax(0,1fr);gap:16px;padding:20px}
.mpt-plans{grid-template-columns:minmax(0,1fr);max-width:540px;margin:0 auto}
.mpt-links{display:none}
.mpt-burger{display:grid}
.mpt-bar{height:64px;gap:8px;padding:0 16px}
.mpt-brand-logo{width:min(48vw,170px)}
.mpt-bar-actions{gap:7px}
.mpt-sheet{display:grid;position:absolute;top:70px;left:14px;right:14px;grid-template-rows:0fr;transition:grid-template-rows .4s cubic-bezier(.16,1,.3,1);pointer-events:none}
.mpt-sheet[data-open="true"]{grid-template-rows:1fr;pointer-events:auto}
.mpt-sheet-inner{overflow:hidden;min-height:0}
.mpt-sheet-panel{display:grid;gap:4px;padding:12px;border-radius:18px;background:rgba(20,20,24,.92);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 20px 50px rgba(0,0,0,.5)}
.mpt-sheet .mpt-link{text-align:left;padding:12px;font-size:16px}
.mpt-cta-wide{width:100%;margin-top:6px}
}
@media (max-width:760px){
.mpt-hero{min-height:var(--mpt-h);padding:84px 16px 40px;gap:18px;--mpt-pxs:5.5px}
.mpt-composer{padding:18px 14px 14px;border-radius:20px}
.mpt-tools{display:grid;gap:12px;margin-top:16px}
.mpt-right{justify-content:space-between}
.mpt-bar-actions .mpt-cta{height:38px;padding-inline:12px;white-space:nowrap;font-size:13px}
.mpt-features-grid{grid-template-columns:minmax(0,1fr);gap:14px}
.mpt-feature{min-height:0}
.mpt-section{padding-block:36px}
.mpt-story-card{padding:16px}
.mpt-story-stage{padding:6px}
.mpt-burger{width:var(--control-size);height:var(--control-size)}
.mpt-done{grid-template-columns:1fr}
.mpt-device{justify-self:center}
.mpt-hint{line-height:1.8}
}
@media (max-width:420px){
.mpt-chip{height:30px;padding:0 9px 0 8px;font-size:12px}
.mpt-input{font-size:15px}
.mpt-brand-logo{width:min(43vw,148px)}
.mpt-bar-actions[data-signed-in="true"] .mpt-cta{display:none}
.mpt-load{padding:0 8px}
}

.mpt-root[data-motion="reduced"] *{animation:none;transition-duration:.01ms}
@media (prefers-reduced-motion:reduce){
.mpt-root *{animation:none;transition-duration:.01ms}
}
`
