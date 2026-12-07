# DESIGN-SLOP & SPATIAL-HALLUCINATION FIELD GUIDE
> id: design-slop-field-guide · version: 2026.12 · scope: agent-generated or agent-reviewed web UI
> purpose: detect, prove, score, and fix the two failure families of machine-made design:
> **(A) Spatial hallucinations** — geometry the model *imagined* but the renderer never agreed to.
> **(B) Design slop** — statistically-average styling that is technically valid and brand-dead.

---

## 0. OPERATING PROTOCOL (read first)

Agents MUST audit in this order. Never flag a pattern without evidence.

1. **RENDER** the page. Static review alone cannot catch spatial hallucinations — the model that wrote the code also can't see it.
2. **MEASURE** at 5 viewports minimum: `320×568, 390×844, 768×1024, 1280×800, 1920×1080`. Sweep-resize 320→1920 to catch breakpoint gaps.
3. **GREP** the source for fingerprints (§9–10).
4. **STRESS** content states (§10.4): long strings, empty data, 100× rows, missing images.
5. **SCREENSHOT** full-page at mobile + desktop; review visually (§10.5).
6. **SCORE** (§13) and emit findings as JSON (§13.2), each citing a pattern ID from this guide.

**Evidence rule:** every finding needs `selector` + `measurement` (runtime) OR `file:line` (static) OR `screenshot region` (visual). "Looks generic" is not a finding. "ST-01: 71% of painted colors match Tailwind default palette; gradient `#667eea→#764ba2` at `header.hero`" is.

**Detection lanes:** `S` = static code grep · `R` = runtime DOM measurement · `V` = visual/screenshot review.

---

## 1. DEFINITIONS & SEVERITY

| Term | Definition |
|---|---|
| **Spatial hallucination** | Layout that violates rendering physics: bleed, collision, void, drift, loop, phantom. The model asserted space it never computed. |
| **Design slop** | High-frequency training-distribution defaults: AI-purple gradients, glass cards, emoji icons, triadic template sections, buzzword copy. Valid CSS, zero identity. |
| **Non-unique style** | A page whose token fingerprint (palette, type, radii, shadows, layout skeleton) is indistinguishable from unmodified framework defaults. |
| **Template completionism** | Sections exist because the *template* has them, not because the *content* needs them. Primary driver of endless scrolling. |

| Severity | Meaning | Gate |
|---|---|---|
| **S0 BLOCKER** | Geometry broken, content unreachable, or deceptive | Cannot ship. Auto-fail regardless of score. |
| **S1 MAJOR** | Measurable imbalance, sameness at brand level, a11y failure | Ship only with explicit waiver |
| **S2 MINOR** | Cliché / tell; erodes distinctiveness | Fix in polish pass |
| **S3 NIT** | Taste-level | Optional |

**Auto-S0 triggers:** horizontal overflow > 2px at any tested viewport · interactive element occluded · scroll trap · near-duplicate section (>0.9 similarity, >200 words) · marketing page > 20 viewport-heights · 404 on hero/critical asset.

---

## 2. WHY MODELS EMIT THIS (failure-mode map)

Know the cause → know where to look.

| Model failure | Produces | Where to audit |
|---|---|---|
| **No render loop** — writes geometry blind, never sees output | SP-01…SP-20 | Every absolute position, every fixed size, every viewport unit |
| **Distribution collapse** — outputs the mean of Dribbble/Tailwind templates | ST-01…ST-18, TP-01…TP-08 | Palette, fonts, radii, section skeleton |
| **Completionism bias** — fills the template it memorized | SP-02, SP-03, CP-03 | Section count, page height, triads |
| **Symmetry prior** — everything centered, equal, 3-column | SP-06, TP-01 | Grid item counts, alignment, weight balance |
| **Safe-default prior** — reaches for framework defaults | ST-05, ST-09 | Token entropy (§10.3) |
| **Happy-path-only imagination** — assumes ideal content lengths | SP-11, SP-12, SP-20 | Stress tests (§10.4) |
| **Number guessing** — any px/rem/z-index it couldn't derive | SP-05, SP-18 | Arbitrary values, `z-[999]`, `mt-[13px]` |

**Heuristic:** audit hardest wherever the model had to *guess a number* or *complete a pattern*.

---

## 3. SPATIAL HALLUCINATION CATALOG (SP)

### SP-01 · Horizontal bleed — page scrolls sideways
**Tell:** horizontal scrollbar; content cut at right edge; body wider than viewport.
**Root cause:** `w-screen`/`100vw` inside padded parents (100vw includes scrollbar width); absolute decorations without a clipping ancestor; fixed-width children in fluid grids; unbreakable strings; negative margins without compensation.
**Detect (R):** `document.documentElement.scrollWidth > clientWidth` → walk offenders (§10.2). **(S):** `rg -n 'w-screen|100vw|-ml-|-mr-|translate-x-'`.
**Fix:** `width:100%` not `100vw`; `scrollbar-gutter:stable`; clip decorative absolutes at their section (`overflow:clip`); `minmax(0,1fr)` grids; `min-width:0` on flex children; `overflow-wrap:anywhere` on user content. `body{overflow-x:clip}` is a **guard, not a fix** — find the offender. (Never `overflow-x:hidden` on body — it breaks `position:sticky`.)
**Severity:** S0.

### SP-02 · Vertical runaway / endless scroll
**Tell:** marketing page 15–40 viewports tall; scrollbar thumb a sliver; every section `min-h-screen`; "one more section" syndrome.
**Root cause:** completionism + `min-h-screen` stacked per section + unbounded lists rendered in full.
**Detect (R):** `scrollHeight / innerHeight` ratio; count `section` elements; count `min-h-screen|h-screen` **(S)**.
**Thresholds:** landing 4–8 vh-units typical; >10 flag S1; >20 S0. Sections: 5–9 typical; >12 flag. Lists >50 rendered rows without pagination/virtualization: S1.
**Fix:** delete restating sections; one full-viewport moment max (the hero); height follows content; paginate/virtualize/window long lists; cap with "show more".
**Severity:** S1→S0.

### SP-03 · Section duplication / content loop
**Tell:** two features grids with reworded identical cards; testimonials repeated; generation loop artifacts; duplicate React keys in console.
**Root cause:** autoregressive repetition; copy-paste section scaffolds never re-filled.
**Detect (R):** bag-of-words similarity between sections >0.8 (§10.2); console capture for duplicate-key warnings and repeated identical `alt` texts.
**Fix:** dedupe; merge; every section must answer a question no other section answers.
**Severity:** S0 if >0.9 similar & substantial; else S1.

### SP-04 · Collision & occlusion
**Tell:** fixed header covers anchored headings (`#pricing` lands under the navbar); sticky elements stack on each other; chat widget/cookie banner sits on the primary CTA; hero text overlaps the hero image at mid-widths.
**Root cause:** fixed/sticky positioned without reserving space; anchor scrolling without offset; two independent sticky systems.
**Detect (R):** after `scrollIntoView` on each `[id]`, `elementFromPoint` at the heading's center must return the heading (or descendant). Sample overlapping bounding boxes of fixed elements vs. interactive elements.
**Fix:** `html{scroll-padding-top:var(--header-h)}` + `section{scroll-margin-top:var(--header-h)}`; reserve body padding for fixed bars; one sticky owner per edge; test anchor links at every viewport.
**Severity:** S0 when interactive content is occluded; else S1.

### SP-05 · Z-index inflation
**Tell:** `z-[9999]`, `z-50` on everything, modal renders *under* the navbar, tooltip wars.
**Root cause:** model guesses escalating numbers instead of a scale.
**Detect (S):** `rg -n 'z-\[|z-index:\s*\d{3,}'`; **(R)** collect distinct computed z-index values (>6 distinct = entropy flag).
**Fix:** token scale, e.g. `base:0 · raised:10 · sticky:100 · overlay:1000 · modal:1100 · toast:1200`. Portals for modals/tooltips. Nothing above the toast layer.
**Severity:** S1 (S0 if it causes occlusion).

### SP-06 · Void & imbalance
**Tell:** 5 items in a 3-col grid → orphan row of 2 stretched full-width; a >40%-viewport empty band; `justify-between` with two items flung to opposite edges; one giant card beside three tiny ones with no intent; centered 400px column in a 1920px desert.
**Root cause:** symmetry prior + item counts never checked against column counts.
**Detect (V):** orphan rows, empty bands, lopsided weight. **(R):** grid children count % column count; largest gap between consecutive content blocks.
**Fix:** choose counts divisible by columns, or design the orphan deliberately (span, feature card); asymmetric splits 60/40 with intent; voids only as deliberate breathing room adjacent to dense content — never accidental.
**Severity:** S1.

### SP-07 · Grid/flex blowout
**Tell:** one long word or wide table forces a track past the container; `grid-cols-12` children spanning >12; nested containers double-padding (2rem inside 2rem inside 2rem).
**Root cause:** `1fr` = `minmax(auto,1fr)` → min-content blowout; flex children default `min-width:auto`.
**Detect (R):** any element whose `scrollWidth > clientWidth` without an overflow strategy; **(S)** `rg -n 'grid-cols-12|col-span-1[3-9]'`.
**Fix:** `grid-template-columns:repeat(n,minmax(0,1fr))`; `min-width:0` on shrinking flex children; tables inside `overflow-x:auto` wrappers; one container owns padding — children never re-apply it.
**Severity:** S0 if it bleeds; else S1.

### SP-08 · Viewport-unit hallucination
**Tell:** hero bottom cut off on mobile (100vh ≠ visible height with browser chrome); `100vw` overflow when a classic scrollbar is present; full-screen modal taller than the visible area.
**Root cause:** model treats vh/vw as "the screen".
**Detect (S):** `rg -n 'h-screen|min-h-screen|100vh|100vw'` then verify each usage's intent.
**Fix:** `100svh`/`100dvh` (with `100vh` fallback line first) for full-height moments; `100%` for width; `dvh` for modals/sheets.
**Severity:** S1 (S0 if content unreachable).

### SP-09 · Container drift
**Tell:** section left edges zigzag down the page — hero at 1200px, features at 1024px, footer at 1400px; full-bleed section that was supposed to be contained (or vice versa).
**Root cause:** each section generated independently with its own guessed `max-w-*`.
**Detect (V):** draw a vertical line at the content left edge; **(R):** collect distinct `max-width` values of section-level containers (>2 = flag).
**Fix:** ONE container token (`--container`) + one gutter rule; full-bleed is an explicit, rare opt-in (≤1 per page).
**Severity:** S1.

### SP-10 · Responsive phantom
**Tell:** "responsive" classes exist but the layout was never rendered below 1280; mobile nav opens *under* content or doesn't close; hover-only menus unreachable by touch; 3-col grid stays 3-col at 320px.
**Root cause:** breakpoints asserted, not verified.
**Detect (R):** the 5-viewport sweep + continuous resize; open every menu/modal at 390px; check `(hover:none)` interaction paths.
**Fix:** mobile-first; every hover interaction needs a tap/focus equivalent; test nav open/close/escape at each viewport.
**Severity:** S0 if a flow is unreachable on mobile; else S1.

### SP-11 · Media distortion
**Tell:** stretched avatars (non-square forced square), 16:9 image squeezed into 1:1, layout jumps when images load (CLS), icons at 14/18/22/26px in the same row.
**Root cause:** dimensions guessed; no intrinsic size reserved.
**Detect (R):** `naturalWidth/naturalHeight` vs. rendered ratio (Δ>5% = distortion); CLS via PerformanceObserver; icon size histogram per row.
**Fix:** `aspect-ratio` + `object-fit:cover`; explicit `width`/`height` attrs on all media; one icon size per context (16/20/24 scale).
**Severity:** S1.

### SP-12 · Text overflow & truncation failure
**Tell:** long usernames/URLs/German compounds burst cards; `line-clamp` missing so one card is 3× taller; clipped descenders (`overflow:hidden` on tight line-height); headings colliding at mid-widths.
**Detect (R):** stress injection (§10.4) then re-measure SP-01; compare card heights within a row (Δ>25% = rhythm flag).
**Fix:** `overflow-wrap:break-word` globally on text; `line-clamp-2/3` + `title` attr for previews; `text-wrap:balance` on headings, `pretty` on paragraphs; never fixed heights on text containers.
**Severity:** S1 (S0 on bleed).

### SP-13 · Phantom interactives
**Tell:** invisible full-screen overlay eats all clicks (decorative absolute with no `pointer-events:none`); button looks enabled but does nothing; dead `href="#"` CTAs; zero-size element with padding creating a mystery gap.
**Detect (R):** `elementFromPoint` at the center of every button/link must return it or a descendant; enumerate `href="#"`/empty `onClick`.
**Fix:** `pointer-events:none` on decoration layers; wire or remove every CTA; audit at 3 viewports.
**Severity:** S0 for click-eating overlays or dead primary CTAs.

### SP-14 · Scroll traps & jacking
**Tell:** nested scroll area captures the wheel mid-page; horizontal carousel converts vertical scroll; `scroll-snap-type:mandatory` on the whole page fights the user; custom smooth-scroll hijack.
**Detect (R/V):** scroll the full page programmatically in 20 steps; verify monotonic progress; flag inner elements with `overflow:auto` whose height > 50vh.
**Fix:** no scroll-jacking on marketing pages; inner scrollers get max-height + visible affordance; snap only on deliberate galleries (`proximity`, not `mandatory`, unless full-screen slides).
**Severity:** S0 if page can't be scrolled past a point; else S1.

### SP-15 · Footer detachment / short-page geometry
**Tell:** footer floats mid-viewport on short pages (login, 404, empty state) with void beneath; or footer overlaps content.
**Fix:** `body{min-height:100dvh;display:flex;flex-direction:column} main{flex:1}`.
**Detect (V):** render a short route (404/login) at 1920×1080.
**Severity:** S2 (S1 if egregious void).

### SP-16 · Safe-area & notch violations
**Tell:** fixed bottom bar under the iOS home indicator; content under the notch in landscape; `viewport-fit=cover` set without `env()` compensation.
**Detect (S):** `viewport-fit=cover` present but zero `env(safe-area-inset-*)` usage.
**Fix:** `padding-bottom:calc(var(--bar-h) + env(safe-area-inset-bottom))` on fixed bottom elements.
**Severity:** S1.

### SP-17 · Hallucinated assets & dead references
**Tell:** 404 images; `source.unsplash.com` (dead endpoint); `via.placeholder.com`/`picsum.photos` shipped to prod; `i.pravatar.cc`/`ui-avatars.com` fake team photos; icon names that don't exist in the installed icon set (silent blank); font files referenced but never loaded.
**Detect (R):** capture HTTP ≥400 + console errors (§10.2); **(S)** `rg -ni 'source\.unsplash|via\.placeholder|picsum|pravatar|ui-avatars|lorem ipsum'`.
**Fix:** real or deliberately-designed placeholder assets; verify every icon import resolves; broken-image fallbacks.
**Severity:** S0 on critical-path assets; S1 otherwise.

### SP-18 · Spacing entropy
**Tell:** `mt-[13px]`, `gap-7`, `p-[2.3rem]` sprinkled among the scale; vertical rhythm different in every section; double margins from nested wrappers.
**Root cause:** guessed numbers (see §2).
**Detect (R):** histogram of distinct computed margin/padding/gap values. **Threshold:** ≤12 distinct spacing values on a coherent page; >20 = S1 entropy.
**Fix:** 4px-based scale (`4,8,12,16,24,32,48,64,96`); section padding one token; arbitrary values require a comment justifying them.
**Severity:** S1.

### SP-19 · Alignment drift
**Tell:** icon baselines off by 2–3px next to text; card contents start at different x within a row; mixed left/center alignment inside one component; optical misalignment of circular icons in square containers.
**Detect (V):** zoom 200% on component rows; **(R)** compare `left` of first-child text across sibling cards (Δ>2px flag).
**Fix:** flex `items-center` for icon+text; one alignment per component; consistent card padding token.
**Severity:** S2.

### SP-20 · State-space hallucination (happy-path-only design)
**Tell:** design assumes 3 cards, a 12-char name, and loaded data. Reality: 0 items (collapsed void), 47 items (endless), 200-char title (bleed), error state (blank white), loading (layout jump).
**Detect (R):** the full stress battery (§10.4) — empty, overflow, 100×, long-string, missing-media, error.
**Fix:** design all five states explicitly: empty (illustrated + action), loading (skeleton matching final geometry), error (recoverable), partial, overflow. Skeletons must reserve exact final dimensions.
**Severity:** S1 per missing state; S0 if a state breaks geometry.

---

## 4. STYLE SLOP CATALOG (ST)

The "non-unique style" family. Individually S2; **≥4 co-occurring = S1 composite ("template-grade page")**.

| ID | Pattern | Tell / fingerprint | Detect | Fix |
|---|---|---|---|---|
| ST-01 | **AI purple** | indigo→violet→purple→pink gradients; `#667eea→#764ba2` (the memorized CSS-gradient snippet); `#6366f1 #8b5cf6 #a855f7 #d946ef #ec4899` | S+R: §9.1 palette match | Brand-derived palette; ban default purple unless brand IS purple |
| ST-02 | **Gradient headline text** | `bg-clip-text text-transparent` on one hero word | S: `rg -n 'bg-clip-text|background-clip:\s*text'` | Solid ink; emphasis via weight/size/italic, not rainbow. Also a contrast risk (AX-01) |
| ST-03 | **Glass everywhere + aurora blobs** | `backdrop-blur` on >30% of surfaces; absolute `blur-3xl rounded-full opacity-30` orbs | S: count `backdrop-blur|blur-3xl` | Glass = one layered surface max (overlay/nav); blobs deleted or replaced with brand texture |
| ST-04 | **Uniform cardism** | every surface `rounded-2xl shadow-lg border` identical; radius histogram mode = 16px everywhere | R: radii/shadow histogram | 2–3 radii tokens by component class; shadow = elevation semantics, not decoration |
| ST-05 | **Default font starter pack** | Inter / Geist / Space Grotesk / Plus Jakarta Sans / Manrope / DM Sans / Outfit / Sora / Poppins as the *only* voice | R: computed font-family census | Pair a display face with a text face chosen for the brand's tone (§12) |
| ST-06 | **Italic serif accent word** | "Build something *beautiful*" — Instrument Serif italic on one word of a sans headline | V+S: `rg -n 'Instrument.?Serif|italic.*serif'` | Earn emphasis from content; this is the 2025 template tic |
| ST-07 | **Emoji-as-icon** | 🚀 ✨ 🎯 🔒 ⚡ in feature cards, nav, buttons | S: `rg -n --pcre2 '[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]'` | Real icon set, consistent stroke; emoji only if brand voice is explicitly playful |
| ST-08 | **Lucide-default iconism** | untouched lucide defaults; `Sparkles` icon = "AI feature" | S: import census | One set, tuned stroke/size; custom glyphs for signature features |
| ST-09 | **Untouched framework defaults** | shadcn zinc/slate + default radii + `muted-foreground` everywhere; the "v0 look" | R: default-token ratio >0.7 (§10.3) | Theme the primitives: tokens, borders, density, focus rings |
| ST-10 | **Reflex dark mode + neon** | `#0f172a/#111827/#18181b` bg + cyan/violet neon, no brand reason | R: bg census | Light/dark follows product context; accent from brand |
| ST-11 | **Bento compulsion** | bento grid for homogeneous content that wanted a simple grid | V | Bento only for genuinely heterogeneous tiles; else plain grid |
| ST-12 | **Hero pill badge** | "✨ Introducing…" / "New: AI-powered" rounded-full chip above h1 | V+S | Delete unless it carries real, dated news |
| ST-13 | **Fake social proof** | invented logo cloud; "10,000+ users · 99.9% uptime · 4.9★"; pravatar testimonials | S+V | Real proof or none. Fabricated metrics = truthfulness failure (§13) |
| ST-14 | **Abstract 3D blob art** | generic isometric/blob illustration unrelated to product | V | Product screenshots, real photography, or purposeful diagram |
| ST-15 | **Glow/gradient borders** | conic-gradient border cards, neon hover glow | S: `rg -n 'conic-gradient|border-image'` | One signature treatment max, brand-justified |
| ST-16 | **Grid-line background + noise** | the "Vercel grid" bg + film-grain overlay on everything | S: `rg -n 'noise|grain|bg-\[linear-gradient'` | Texture only if it's the brand's signature (§12.3) |
| ST-17 | **Rainbow icon squares** | each feature icon in a different pastel rounded square (blue/green/amber/violet) | V | One accent; differentiate features by content, not skittles |
| ST-18 | **Button hierarchy collapse** | every CTA is the primary gradient button; 5 competing "Get Started"s | V: count primary buttons per viewport (>1 = flag) | One primary per viewport; secondary/tertiary tiers real |

---

## 5. COPY SLOP CATALOG (CP)

| ID | Pattern | Fingerprint (grep-able) |
|---|---|---|
| CP-01 | Verb-your-noun headline | "Unlock/Unleash/Supercharge/Empower/Revolutionize/Elevate/Reimagine/Transform your …" |
| CP-02 | Buzzword density | seamless(ly), effortless(ly), cutting-edge, game-changing, blazing/lightning-fast, next level, "in today's fast-paced/digital world", "we handle X so you can focus on Y" |
| CP-03 | Triadic everything | exactly 3 features · 3 steps · 3 tiers · 3 testimonials · 3 stats — regardless of content |
| CP-04 | Antithesis tic | "It's not just X — it's Y", "Stop X. Start Y.", "Say goodbye to X, say hello to Y", em-dash-heavy punchlines |
| CP-05 | Placeholder brand names | Acme, Nexus, Nova, Lumina, Zenith, Aether, Flux, Orbit, Prism, Pulse, Vertex, Halo, Flow |
| CP-06 | Filler metrics | "10,000+ happy customers", "99.9% uptime", "4.9/5 rating", "10x faster" — unsourced |
| CP-07 | CTA clichés | "Get Started Free", "Start your journey", "Join the revolution", "Take it to the next level" |
| CP-08 | Restating headers | "Our Features", "Why Choose Us", "What We Offer" — headers that name the template slot, not the value |
| CP-09 | Debris | lorem ipsum, TODO, "Your Company", "Feature description goes here", © year hardcoded stale |

**Detect (S):** `rg -ni 'seamless|empower|unleash|supercharge|revolutioniz|next level|game.chang|cutting.edge|blazing|lightning.fast|elevate your|unlock the|lorem ipsum|your company'`
**Rule:** copy must contain ≥1 fact only this product could claim (number, name, mechanism). Zero such facts = S1 truthfulness failure. **Fix:** rewrite from real product specifics; headers state the benefit, not the slot.

---

## 6. TEMPLATE SLOP CATALOG (TP)

Structural sameness — the skeleton is the tell.

| ID | Skeleton | Canonical (memorized) shape |
|---|---|---|
| TP-01 | **Landing skeleton** | navbar → pill badge → h1 w/ gradient word → dual CTA → screenshot-in-browser-frame → logo cloud → 3/6 feature cards → bento → 1-2-3 steps → stats band → 3 testimonials → 3-tier pricing (middle "Most Popular", scaled up) → FAQ accordion → gradient mega-CTA → 4-col footer |
| TP-02 | **Dashboard skeleton** | "Welcome back, User 👋" → 4 KPI cards (all ↑12.5% green) → gradient-fill area chart → recent-activity table → lucide sidebar |
| TP-03 | **Pricing spotlight** | middle tier elevated/scaled/badged regardless of actual strategy |
| TP-04 | **How-it-works 1-2-3** | three numbered steps even when the product has one step |
| TP-05 | **FAQ padding** | accordion of questions nobody asked, added for length/SEO |
| TP-06 | **Mega-CTA band** | full-width gradient "Ready to get started?" restating the hero |
| TP-07 | **Heart footer** | 4 link columns + social icons + "Built with ❤️" / "© 2025 Acme" |
| TP-08 | **Split auth page** | form left, gradient panel right with a fake testimonial |

**Detect (V+R):** map the section sequence; ≥6 consecutive canonical slots = S1 "template-grade structure".
**Rule:** a skeleton is allowed; **sleepwalking through it is not**. Every slot must justify itself against content. Delete ≥1 expected section and reorder ≥1 (the "break the skeleton" test, §12).
**Note:** repeated *structure* (product cards) ≠ repeated *content* (SP-03). Don't confuse them.

---

## 7. MOTION SLOP CATALOG (MO)

| ID | Pattern | Tell | Fix |
|---|---|---|---|
| MO-01 | Fade-up-everywhere | every element `initial={{opacity:0,y:20}} whileInView` | One entrance pattern, one zone; content visible by default |
| MO-02 | Infinite logo marquee | auto-scrolling logos (often fake, ST-13) | Static row; motion only if it earns attention |
| MO-03 | Ambient orb drift | floating/parallax gradient blobs looping forever | Delete; ≤1 ambient animation per page |
| MO-04 | Hover-scale-everything | `hover:scale-105` on every card | Hover states communicate interactivity, not confetti |
| MO-05 | Animated counters | stats count up on scroll (often invented, CP-06) | Static real numbers |
| MO-06 | Typewriter hero | rotating typed words | One static, specific headline |
| MO-07 | **No reduced-motion** | zero `prefers-reduced-motion` handling | **S1 a11y failure.** Media query kills non-essential motion |
| MO-08 | Layout-animating properties | animating `height/top/left/margin` → jank + CLS | Animate `transform/opacity` only; ≤300ms UI, ≤600ms entrance |

**Detect (S):** `rg -n 'whileInView|animate-(pulse|bounce|spin)|initial=\{\{\s*opacity'` + `rg -n 'prefers-reduced-motion'` (absence = MO-07).

---

## 8. A11Y-ADJACENT SLOP (AX) — slop's usual casualties

| ID | Check | Threshold |
|---|---|---|
| AX-01 | Contrast on gradients/glass/gradient-text | 4.5:1 body, 3:1 large text (≥24px / ≥18.66px bold) & UI components. Gradient text measured at its *lightest* stop. |
| AX-02 | Touch targets | ≥24×24px WCAG 2.2 AA floor; **44×44 (iOS) / 48×48 (Material) recommended** |
| AX-03 | Focus | `outline-none` without a replacement ring = S1. Visible focus on every interactive. |
| AX-04 | Heading hierarchy | one h1; no skipped levels; headings aren't styled divs |
| AX-05 | Icon-only controls | accessible name required (`aria-label`) |
| AX-06 | Viewport meta | present; `user-scalable=no` / `maximum-scale=1` = S1 |

---

## 9. FINGERPRINT TABLES

### 9.1 Default-palette hexes (Tailwind-family; v4 emits oklch equivalents — match visually too)
| Hex | Token | Slop signal |
|---|---|---|
| `#667eea → #764ba2` | *the memorized gradient* | **Strongest single tell.** Auto-flag ST-01 |
| `#6366f1` | indigo-500 | AI purple anchor |
| `#8b5cf6` | violet-500 | AI purple |
| `#a855f7` | purple-500 | AI purple |
| `#d946ef` | fuchsia-500 | gradient terminus |
| `#ec4899` | pink-500 | gradient terminus |
| `#3b82f6` | blue-500 | default primary |
| `#10b981` | emerald-500 | default "success/↑12.5%" |
| `#22d3ee` | cyan-400 | dark-mode neon |
| `#0f172a / #111827 / #18181b` | slate/gray/zinc-900 | reflex dark bg |

### 9.2 Font starter pack
Inter · Geist · Space Grotesk · Plus Jakarta Sans · Manrope · DM Sans · Outfit · Sora · Poppins · Syne · Clash Display · Satoshi · Cabinet Grotesk · Instrument Serif (italic accent word).
*One of these as sole voice = ST-05. Display+text pairing with intent = fine.*

### 9.3 Radius/shadow defaults
`rounded-lg`=8px · `xl`=12px · `2xl`=16px · `3xl`=24px. Histogram mode 16px + single `shadow-lg` everywhere = ST-04.

### 9.4 Placeholder-asset hosts
`source.unsplash.com` (**dead**) · `via.placeholder.com` · `picsum.photos` · `i.pravatar.cc` · `ui-avatars.com` · `placehold.co` → SP-17/ST-13 in production.

---

## 10. DETECTION TOOLKIT

### 10.1 Static grep battery (ripgrep)
```bash
rg -n --pcre2 '(from|via|to)-(indigo|violet|purple|fuchsia|pink)-\d{2,3}' -g '*.{tsx,jsx,vue,svelte,html,css}'
rg -ni '667eea|764ba2|6366f1|8b5cf6|a855f7|d946ef|ec4899'
rg -n 'bg-clip-text|background-clip:\s*text|backdrop-blur|blur-3xl'
rg -n 'w-screen|100vw|min-h-screen|h-screen|100vh'
rg -n --pcre2 '[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]' -g '*.{tsx,jsx,html,md}'
rg -ni 'seamless|empower|unleash|supercharge|revolutioniz|next level|game.chang|cutting.edge|blazing|lightning.fast|lorem ipsum|your company|acme'
rg -ni 'source\.unsplash|via\.placeholder|picsum|pravatar|ui-avatars|placehold\.co'
rg -n 'z-\[|z-index:\s*\d{3,}|z-50'
rg -n 'key=\{(i|idx|index)\}|Math\.random\(\)'
rg -n 'whileInView|animate-(pulse|bounce)|initial=\{\{\s*opacity'
rg -n 'prefers-reduced-motion'   # ABSENCE = MO-07
rg -n 'user-scalable=no|maximum-scale=1'
```

### 10.2 Runtime audit (Playwright, `node audit.mjs <url>`)
```js
import { chromium } from 'playwright';
const URL = process.argv[2];
const VPS = [[320,568],[390,844],[768,1024],[1280,800],[1920,1080]];
const browser = await chromium.launch();
const report = { url: URL, viewports: [] };

for (const [width, height] of VPS) {
  const page = await browser.newPage({ viewport: { width, height } });
  const issues = [];
  page.on('console', m => { if (['error','warning'].includes(m.type())) issues.push(m.text().slice(0,200)); });
  page.on('response', r => { if (r.status() >= 400) issues.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});

  const r = await page.evaluate(() => {
    const doc = document.documentElement, vw = doc.clientWidth, vh = innerHeight;
    const overflowX = doc.scrollWidth - vw;
    const offenders = [];
    if (overflowX > 1) for (const el of document.querySelectorAll('body *')) {
      const b = el.getBoundingClientRect();
      if (b.width > 0 && (b.right > vw + 1 || b.left < -1)) {
        let p = el.parentElement, clipped = false;
        while (p) { const s = getComputedStyle(p);
          if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) { clipped = true; break; } p = p.parentElement; }
        if (!clipped) offenders.push({
          sel: el.tagName.toLowerCase() + (el.id ? '#'+el.id : '') +
            (typeof el.className === 'string' && el.className ? '.'+el.className.trim().split(/\s+/).slice(0,3).join('.') : ''),
          left: Math.round(b.left), right: Math.round(b.right) });
      }
    }
    const sections = [...document.querySelectorAll('section, main > div')];
    const texts = sections.map(s => (s.innerText||'').replace(/\s+/g,' ').trim().toLowerCase());
    const dupes = [];
    for (let i = 0; i < texts.length; i++) for (let j = i+1; j < texts.length; j++) {
      if (texts[i].length < 80) continue;
      const a = new Set(texts[i].split(' ').filter(w => w.length > 3));
      const b = texts[j].split(' ').filter(w => w.length > 3);
      const sim = b.filter(w => a.has(w)).length / Math.max(b.length, 1);
      if (sim > 0.8) dupes.push({ i, j, sim: +sim.toFixed(2) });
    }
    const small = [...document.querySelectorAll('a,button,[role="button"],input,select')]
      .map(el => ({ el, b: el.getBoundingClientRect() }))
      .filter(({ b }) => b.width > 0 && b.height > 0 && (b.width < 24 || b.height < 24))
      .map(({ el, b }) => ({ t: (el.innerText||el.getAttribute('aria-label')||'').slice(0,40),
        w: Math.round(b.width), h: Math.round(b.height) }));
    const colors = {}, fonts = {}, radii = {}, shadows = new Set();
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el);
      colors[s.color] = (colors[s.color]||0)+1;
      if (s.backgroundColor !== 'rgba(0, 0, 0, 0)') colors[s.backgroundColor] = (colors[s.backgroundColor]||0)+1;
      const f = s.fontFamily.split(',')[0].replace(/["']/g,''); fonts[f] = (fonts[f]||0)+1;
      if (s.borderRadius !== '0px') radii[s.borderRadius] = (radii[s.borderRadius]||0)+1;
      if (s.boxShadow !== 'none') shadows.add(s.boxShadow);
    }
    let reducedMotion = false;
    for (const ss of document.styleSheets) { try {
      reducedMotion ||= [...ss.cssRules].some(r => r.cssText?.includes('prefers-reduced-motion'));
    } catch {} }
    return {
      overflowX, offenders: offenders.slice(0,20),
      pageHeight: doc.scrollHeight, viewportHeights: +(doc.scrollHeight/vh).toFixed(1),
      sectionCount: sections.length, duplicateSections: dupes,
      smallTargetCount: small.length, smallTargets: small.slice(0,15),
      distinctColors: Object.keys(colors).length,
      topColors: Object.entries(colors).sort((a,b)=>b[1]-a[1]).slice(0,12),
      fonts: Object.keys(fonts), distinctRadii: Object.keys(radii).length, distinctShadows: shadows.size,
      hasViewportMeta: !!document.querySelector('meta[name="viewport"]'), reducedMotion,
    };
  });
  report.viewports.push({ width, height, ...r, issues: issues.slice(0,30) });
  await page.screenshot({ path: `audit-${width}.png`, fullPage: true }); // cap huge pages if needed
  await page.close();
}
console.log(JSON.stringify(report, null, 2));
await browser.close();
```
*Notes:* clipped decorative absolutes are excluded from offenders (false-positive guard). Bag-of-words similarity is a heuristic — confirm dupes visually. `networkidle` can hang on long-polling apps; fall back to `load` + settle delay.

### 10.3 Token-entropy & uniqueness metrics
| Metric | Healthy | Flag |
|---|---|---|
| Distinct spacing values | ≤12 | >20 → SP-18 |
| Distinct radii | 2–4 | >6 or single-value-everywhere → ST-04 |
| Distinct shadows | ≤3 | >5 → entropy; 1 everywhere → ST-04 |
| Font families | 1–2 (3 max) | >3 → entropy; starter-pack-only → ST-05 |
| Distinct z-index values | ≤6 | >6 or any ≥1000 outside scale → SP-05 |
| **Default-token ratio** (colors matching §9.1 / total painted colors) | <0.4 | **>0.6 → S1 non-unique** |
| Section-level max-widths | 1 (+1 deliberate wide) | >2 → SP-09 |
| Page height ÷ viewport (marketing) | 4–8 | >10 S1 · >20 S0 |
| Primary CTAs per viewport | 1 | >1 → ST-18 |
| Body measure | 45–75ch | >90ch → readability flag |
| CLS / LCP / INP | ≤0.1 / ≤2.5s / ≤200ms | above → perf finding |

### 10.4 Content-state stress battery (run, then re-measure SP-01/06/12)
```js
// 1) Long-string injection
document.querySelectorAll('h1,h2,h3,p,button,a,td,th,li,span').forEach(el => {
  if (!el.children.length && el.textContent.trim())
    el.textContent += ' Donaudampfschifffahrtsgesellschaftskapitän';
});
// 2) Empty state: remove all list/grid items → check for collapsed voids, missing empty-state UI
// 3) Scale: clone table rows / cards ×100 → check pagination, virtualization, page height
// 4) Missing media: set all img.src to a 404 → check fallbacks, reserved dimensions
// 5) Locale: set dir="rtl" on <html> → check mirrored layout assumptions
```
Also: open every modal/menu/drawer at 390px; tab through the page (AX-03); click every CTA (SP-13).

### 10.5 Visual heuristics (screenshot-reviewing agents)
- Vertical line at content left edge: do all sections align? (SP-09)
- Last grid row: orphan items stretched? (SP-06)
- Any empty band >40% of a viewport with no content? (SP-06)
- Text closer than ~16px to viewport edge? (gutter failure)
- Overlapping text/elements at any width? (SP-04)
- Purple gradient + glass cards + emoji icons + pill badge co-occurring? (composite ST)
- Scrollbar thumb a sliver on a marketing page? (SP-02)
- Footer mid-viewport on a short route? (SP-15)
- Would this screenshot be distinguishable from 10 competitor screenshots? If not → S1 non-unique.

---

## 11. THE GEOMETRY CONTRACT (drop-in baseline)

```css
:root {
  --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px;
  --space-6:24px; --space-8:32px; --space-12:48px; --space-16:64px; --space-24:96px;
  --container:72rem; --header-h:4rem;
  --z-raised:10; --z-sticky:100; --z-overlay:1000; --z-modal:1100; --z-toast:1200;
}
html { scroll-padding-top:var(--header-h); scrollbar-gutter:stable; }
body { min-height:100vh; min-height:100dvh; display:flex; flex-direction:column;
       overflow-x:clip; } /* guard only — offenders must still be fixed */
main { flex:1; }
.container { width:100%; max-width:var(--container); margin-inline:auto;
             padding-inline:clamp(1rem,4vw,2rem); }
img,video,canvas,svg { max-width:100%; height:auto; }
.grid > *, .flex > * { min-width:0; } /* remove where intentional overflow is designed */
h1,h2,h3,p,li,td { overflow-wrap:break-word; }
h1,h2,h3 { text-wrap:balance; } p { text-wrap:pretty; }
section { scroll-margin-top:var(--header-h); }
.hero { min-height:100vh; min-height:100svh; } /* fallback first */
.fixed-bottom { padding-bottom:calc(var(--space-4) + env(safe-area-inset-bottom)); }
@media (prefers-reduced-motion:reduce) {
  *,*::before,*::after { animation-duration:.01ms!important; transition-duration:.01ms!important; }
}
```
Grids: `repeat(n, minmax(0,1fr))` — never bare `1fr` where content can be wide. Media: `aspect-ratio` + `object-fit:cover` + intrinsic `width`/`height` attrs.

---

## 12. UNIQUENESS PLAYBOOK (the anti-slop moves)

1. **Palette from subject, not defaults.** Derive hue from brand/content; build in oklch; 1 accent + neutrals *tinted toward* the accent hue. Default indigo/violet banned unless the brand owns it.
2. **Type pairing with contrast.** One display face (tone) + one text face (readability); modular scale 1.2–1.333; body 1.5–1.7 line-height, 45–75ch measure.
3. **Pick exactly ONE signature motif:** ruled hairlines · offset asymmetric columns · oversized numerals · duotone photography · custom illustration system · paper/grain texture · brutalist borders · one bold flat color field. One — not five.
4. **Rhythm over symmetry.** Alternate dense/sparse sections; 60/40 splits; vary section heights; ≤1 full-bleed moment; orphan grid rows designed, never accidental.
5. **Content truthfulness.** Real names/numbers or clearly-labeled placeholders; kill fake logos, stats, testimonials. Every page ≥1 fact only this product could claim.
6. **Theme the primitives.** If using shadcn/Tailwind: retune tokens, radii, borders, density, focus rings until the default fingerprint (§9) drops below 0.4.
7. **Motion budget.** One entrance pattern, ≤300ms UI, ≤1 ambient loop, reduced-motion honored.
8. **Delete test.** Remove every section that restates another. Length follows content, never the template.
9. **Break the skeleton.** Delete ≥1 canonical slot (TP-01) and reorder ≥1. If nothing can be deleted, the content is padding.
10. **"One weird thing" rule.** Every page needs ≥1 decision no template would have made. If you can't name it, the page isn't done.
11. **Lineup test.** Screenshot beside 10 competitors. Indistinguishable → redo the signature, not the gradients.

---

## 13. SCORING & REPORTING

### 13.1 Rubric (100 pts; any S0 = FAIL regardless of score)
| Axis | Pts | Deductions |
|---|---|---|
| **Spatial integrity** | 40 | −25 per S0 · −10 per S1 (SP/AX geometry) · −3 per S2 |
| **Distinctiveness** | 25 | −15 if default-token ratio >0.6 · −10 template-grade structure (TP) · −3 per co-occurring ST (cap −15) |
| **Rhythm & hierarchy** | 20 | −5 per imbalance/orphan/void (SP-06/18/19) · −5 button-hierarchy collapse · −5 motion slop composite |
| **Truthfulness & content** | 15 | −10 fabricated proof (ST-13/CP-06) · −3 per CP pattern · −5 missing states (SP-20) |

**Gates:** ≥85 ship · 70–84 fix S1s then ship · <70 or any S0 → rebuild the failing layer.

### 13.2 Finding schema
```json
{
  "pattern": "SP-01",
  "severity": "S0",
  "viewport": 390,
  "selector": "section.features > div.grid",
  "evidence": { "scrollWidth": 412, "clientWidth": 390, "offenderRight": 412 },
  "lane": "R",
  "fix": "grid-cols-3 → repeat(3,minmax(0,1fr)); min-width:0 on children; long-word wrap",
  "screenshot": "audit-390.png#region"
}
```

---

## 14. CHECKLISTS

### 14.1 Sixty-second triage (10 checks)
- [ ] Horizontal overflow at 320 & 390? (`scrollWidth − clientWidth`)
- [ ] Page height ÷ viewport > 10?
- [ ] `#667eea/#764ba2` or indigo→purple gradient present?
- [ ] Emoji in feature cards/nav?
- [ ] Pill badge + gradient word + dual CTA hero?
- [ ] ≥4 ST patterns co-occurring?
- [ ] Any 404s / placeholder hosts in console/network?
- [ ] `prefers-reduced-motion` handled?
- [ ] Duplicate/near-duplicate sections?
- [ ] One primary CTA per viewport?

### 14.2 Full spatial audit (per viewport)
- [ ] Overflow offenders enumerated & clipped-ancestor-filtered
- [ ] Anchor links land below fixed header (`elementFromPoint`)
- [ ] Every button/link hit-testable at its center (SP-13)
- [ ] Menus/modals/drawers open/close/escape at 390px
- [ ] Continuous resize 320→1920: no collision/void windows
- [ ] Touch targets ≥24px floor (44/48 recommended)
- [ ] Media ratios undistorted; dimensions reserved (CLS ≤0.1)
- [ ] Stress battery run: long-string / empty / 100× / 404-media / RTL
- [ ] Short route (404/login): footer at bottom, no void
- [ ] Safe areas honored for fixed bottom elements
- [ ] Scroll sweep monotonic — no traps
- [ ] Token entropy within §10.3 thresholds

### 14.3 Pre-ship gate
- [ ] Zero S0 · zero unresolved S1 without waiver
- [ ] Default-token ratio < 0.4
- [ ] ≥1 signature motif · ≥1 "weird thing" · skeleton broken once
- [ ] ≥1 product-specific fact in copy; zero fabricated proof
- [ ] All five content states designed (SP-20)
- [ ] Score ≥ 85

---

## 15. CALIBRATION — WHEN NOT TO FLAG (false-positive guard)

- **Internal tools / admin / prototypes:** shadcn defaults are *appropriate*; distinctiveness axis weights drop. Geometry rules still apply fully.
- **Gradients/glass/dark mode on-brand:** ST-01/03/10 require *default* fingerprints, not mere existence. Brand purple ≠ AI purple.
- **Bento with genuinely heterogeneous tiles:** legitimate (ST-11 is about compulsion).
- **Long pages:** docs, long-form, catalogs are legitimately long — SP-02 thresholds apply to *marketing* pages; catalogs need pagination/virtualization, not deletion.
- **Repeated structure ≠ repeated content:** product grids repeat by design (SP-03 is content similarity, not card count).
- **Emoji:** fine in explicitly playful consumer voices; flag only when masquerading as an icon system.
- **One Inter:** Inter as *text* face in a real pairing is fine; ST-05 is sole-voice sameness.
- **Rule of evidence:** if you can't produce a selector + measurement, file:line, or screenshot region — it's a vibe, not a finding. Do not emit it.

---

*End of guide. Agents: cite pattern IDs in every finding, measure before judging, and remember — the page is not done when the template is full; it is done when the content is served and the geometry is true.*