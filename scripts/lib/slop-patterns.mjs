/**
 * The design-slop and spatial-hallucination registry.
 *
 * This is the machine-readable form of `docs/law/DESIGN-SLOP-FIELD-GUIDE.md`.
 * The guide is prose for a reader; this is the same law as data, so a gate can
 * hold a project to it without re-deriving the rules each time.
 *
 * Three things live here that the guide cannot carry:
 *
 *  - **lanes** — which patterns a static scan can prove, which need a rendered
 *    measurement, and which need a pair of eyes;
 *  - **calibration** — where this repository's own law deliberately permits
 *    something the guide would otherwise flag (the monochrome glyph set, the
 *    Wada Sanzo palette, the absence of Tailwind);
 *  - **extensions** — patterns the guide does not name, added because this
 *    system is bilingual, refuses to print a number it cannot source, and
 *    shows live readings that can be unavailable.
 *
 * Severity follows the guide: S0 blocks a release, S1 needs a written waiver,
 * S2 is a polish finding, S3 is taste.
 */

/** Files a static scan may read. Vendor code and the law's own examples are not the product. */
export const SCOPE = {
  include: ['public/**/*.css', 'public/**/*.js', 'public/**/*.html', 'src/**/*.ts'],
  exclude: ['public/vendor/**', 'docs/**', 'node_modules/**'],
};

/**
 * Monochrome text glyphs this interface uses as controls. The guide's emoji
 * range would flag them; §15 says emoji is only a finding when it masquerades
 * as an icon system, and these are typographic marks that take tier colour.
 */
export const ALLOWED_GLYPHS = '✕↑↗→←↓≋◍৳▸▾';

/** The guide's default-palette fingerprints (§9.1), which a brand palette must not borrow from. */
export const DEFAULT_PALETTE = [
  '#667eea', '#764ba2', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899',
  '#3b82f6', '#10b981', '#22d3ee', '#0f172a', '#111827', '#18181b',
];

/** The guide's font starter pack (§9.2). One of these as the only voice is ST-05. */
export const STARTER_FONTS = [
  'Inter', 'Geist', 'Space Grotesk', 'Plus Jakarta Sans', 'Manrope', 'DM Sans',
  'Outfit', 'Sora', 'Poppins', 'Syne', 'Clash Display', 'Satoshi', 'Cabinet Grotesk',
  'Instrument Serif',
];

/** Placeholder-asset hosts that must never ship (§9.4). */
export const PLACEHOLDER_HOSTS = [
  'source.unsplash.com', 'via.placeholder.com', 'picsum.photos', 'i.pravatar.cc',
  'ui-avatars.com', 'placehold.co',
];

/**
 * A static signature: a regular expression over a scoped file set.
 * `why` says what the match proves; `fix` says what to do instead.
 *
 * `mitigatedBy` exists because a blunt signature punishes the law's own cure.
 * A `100vh` line that is immediately followed by `100dvh` is the fallback the
 * guide prescribes, not the defect; an `outline:none` under a `:focus-visible`
 * rule that restores a ring is a reset, not a removal; a headcount that names
 * its source on the same line is sourced. Each mitigation names its own scope
 * so the excuse can never be wider than the reason:
 *
 *   - `line`      — the same line must carry the evidence;
 *   - `following` — the next `within` lines must carry it (a fallback pair);
 *   - `file`      — the file must carry it (a compensating rule).
 *
 * The lane prints every excused match, so an excuse is visible, never silent.
 */
const sig = (re, why, fix, files = ['css', 'js', 'html', 'ts'], mitigatedBy = null) => ({
  re, why, fix, files, ...(mitigatedBy ? { mitigatedBy } : {}),
});

/**
 * The registry.
 *
 * `static` entries are proven by a scan; `runtime` names the measurement the
 * rendered audit must make; `visual` marks what only a screenshot review can
 * judge. A pattern with no `static` entry is never claimed by the static lane.
 */
export const PATTERNS = [
  // ── Spatial hallucination (SP) ──────────────────────────────────────────
  {
    id: 'SP-01', family: 'spatial', severity: 'S0', lane: 'R',
    title: 'Horizontal bleed — the page scrolls sideways',
    // Only a `width`/`min-width` can bleed. A `max-width: calc(100vw - 16px)`
    // is an upper bound: it cannot push a box past its container, so flagging
    // it would report a defect that does not exist. The negative lookbehind
    // keeps `max-` and `border-` out; the `[^;{}]*` keeps the match inside one
    // declaration, so `width: calc(100vw - 16px)` is still caught.
    static: [sig(/(?<![-\w])(?:min-)?width\s*:\s*[^;{}]*\b100vw\b/, 'a width measured in viewport units includes the scrollbar and overflows its padded parent', 'width:100%, or 100% of the container')],
    runtime: 'overflowX',
  },
  {
    id: 'SP-02', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Vertical runaway — endless scroll',
    runtime: 'viewportHeights',
  },
  {
    id: 'SP-03', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Section duplication / content loop',
    runtime: 'duplicateSections',
  },
  {
    id: 'SP-04', family: 'spatial', severity: 'S0', lane: 'R',
    title: 'Collision and occlusion',
    runtime: 'occludedInteractives',
  },
  {
    id: 'SP-05', family: 'spatial', severity: 'S1', lane: 'S',
    title: 'Z-index inflation',
    static: [
      sig(/z-index:\s*\d{4,}/, 'a guessed escalating layer number', 'a z-index token scale: raised 10, sticky 100, overlay 1000, modal 1100, toast 1200'),
      // The cure for inflation is a named ladder, so the ladder is enforced
      // too: a layer may not write a number inline. `auto` and `inherit` are
      // not numbers and stay legal.
      sig(/z-index\s*:\s*\d/, 'a layer number written inline instead of named on the stacking ladder', 'a tier token, e.g. var(--z-menu)'),
    ],
    runtime: 'zIndexes',
  },
  {
    id: 'SP-06', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Void and imbalance',
    runtime: 'orphanRows',
  },
  {
    id: 'SP-07', family: 'spatial', severity: 'S1', lane: 'S',
    title: 'Grid/flex blowout',
    static: [sig(/repeat\(\s*\d+\s*,\s*1fr\s*\)/, 'a bare 1fr track is minmax(auto,1fr) and blows out on wide content', 'repeat(n, minmax(0,1fr))')],
    runtime: 'blowouts',
  },
  {
    id: 'SP-08', family: 'spatial', severity: 'S1', lane: 'S',
    title: 'Viewport-unit hallucination',
    // Height only: a width in viewport units is SP-01's fingerprint, and one
    // line must not be reported twice under two ids. The mitigation is the
    // guide's own prescribed cure — `100vh` kept as the fallback line directly
    // above `100dvh`/`100svh` — so the gate cannot punish the fix it demands.
    static: [sig(
      /(?<![-\w])(?:min-)?height\s*:\s*[^;{}]*\b100vh\b/,
      '100vh is not the visible height once browser chrome is present',
      '100svh or 100dvh, with 100vh as the fallback line above',
      ['css', 'js', 'html', 'ts'],
      { scope: 'following', within: 2, re: /height\s*:\s*100(?:sv|d)vh/, why: 'the 100vh line is the fallback above a dynamic-unit line' },
    )],
    runtime: 'viewportUnits',
  },
  {
    id: 'SP-09', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Container drift',
    runtime: 'sectionMaxWidths',
  },
  {
    id: 'SP-10', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Responsive phantom',
    runtime: 'viewportSweep',
  },
  {
    id: 'SP-11', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Media distortion',
    runtime: 'mediaRatios',
  },
  {
    id: 'SP-12', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Text overflow and truncation failure',
    runtime: 'stressOverflow',
  },
  {
    id: 'SP-13', family: 'spatial', severity: 'S0', lane: 'R',
    title: 'Phantom interactives',
    static: [sig(/href="#"/, 'a dead link that looks like a control', 'wire it or remove it', ['html', 'js'])],
    runtime: 'unreachableControls',
  },
  {
    id: 'SP-14', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Scroll traps and jacking',
    runtime: 'scrollMonotonic',
  },
  {
    id: 'SP-15', family: 'spatial', severity: 'S2', lane: 'R',
    title: 'Footer detachment on a short page',
    runtime: 'shortRouteVoid',
  },
  {
    id: 'SP-16', family: 'spatial', severity: 'S1', lane: 'S',
    title: 'Safe-area and notch violations',
    static: [sig(/viewport-fit=cover/, 'viewport-fit=cover without env(safe-area-inset-*) compensation', 'pad fixed elements with env(safe-area-inset-bottom)', ['html'])],
    runtime: 'safeArea',
  },
  {
    id: 'SP-17', family: 'spatial', severity: 'S1', lane: 'S',
    title: 'Hallucinated assets and dead references',
    static: [sig(new RegExp(PLACEHOLDER_HOSTS.join('|').replace(/\./g, '\\.')), 'a placeholder-asset host in shipped code', 'a real or deliberately designed asset')],
    runtime: 'httpErrors',
  },
  {
    id: 'SP-18', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Spacing entropy',
    runtime: 'distinctSpacing',
  },
  {
    id: 'SP-19', family: 'spatial', severity: 'S2', lane: 'R',
    title: 'Alignment drift',
    runtime: 'cardLeftDrift',
  },
  {
    id: 'SP-20', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'State-space hallucination — happy-path-only design',
    runtime: 'stressBattery',
  },

  // ── Extensions this system needed ───────────────────────────────────────
  {
    id: 'SP-21', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Refusal geometry — an unavailable reading changes the layout',
    why: 'This system answers `unavailable` with a reason code instead of a zero. A refusal that collapses, wraps or hides the row it belongs to is a spatial hallucination: the reader cannot tell that anything was refused.',
    runtime: 'refusalGeometry',
  },
  {
    id: 'SP-22', family: 'spatial', severity: 'S1', lane: 'R',
    title: 'Bilingual geometry — Bengali is not English-length',
    why: 'A layout that fits English and clips, wraps or orphans Bengali is a spatial hallucination in a bilingual-first interface. The guide has no script axis; this system has two scripts.',
    runtime: 'bilingualGeometry',
  },

  // ── Style slop (ST) ────────────────────────────────────────────────────
  {
    id: 'ST-01', family: 'style', severity: 'S2', lane: 'S',
    title: 'AI purple — the memorized default palette',
    static: [sig(new RegExp(DEFAULT_PALETTE.slice(0, 7).join('|').replace(/#/g, '#'), 'i'), 'a default-palette purple that no brand chose', 'derive the palette from the subject')],
    runtime: 'defaultTokenRatio',
  },
  {
    id: 'ST-02', family: 'style', severity: 'S2', lane: 'S',
    title: 'Gradient headline text',
    static: [sig(/background-clip:\s*text|bg-clip-text/, 'a gradient used as type colour', 'solid ink; emphasis by weight or size')],
  },
  {
    id: 'ST-03', family: 'style', severity: 'S2', lane: 'S',
    title: 'Glass everywhere and aurora blobs',
    static: [sig(/backdrop-filter/, 'a blurred surface that is not the one layered surface the design allows', 'glass on at most one layered surface')],
    runtime: 'glassShare',
  },
  {
    id: 'ST-04', family: 'style', severity: 'S2', lane: 'R',
    title: 'Uniform cardism',
    runtime: 'radiiHistogram',
  },
  {
    id: 'ST-05', family: 'style', severity: 'S2', lane: 'S',
    title: 'Default font starter pack as the only voice',
    static: [sig(new RegExp(`font-family:[^;]*\\b(${STARTER_FONTS.join('|')})\\b`, 'i'), 'a starter-pack face as the design voice', 'pair a display face with a text face chosen for the subject')],
    runtime: 'fontCensus',
  },
  {
    id: 'ST-06', family: 'style', severity: 'S2', lane: 'S',
    title: 'Italic serif accent word',
    static: [sig(/Instrument.?Serif/, 'the 2025 template tic of one italic serif word', 'earn emphasis from content')],
  },
  {
    id: 'ST-07', family: 'style', severity: 'S2', lane: 'S',
    title: 'Emoji as an icon system',
    static: [sig(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, 'an emoji standing in for an icon', 'a real icon set with one stroke weight; see ALLOWED_GLYPHS for the monochrome marks this interface uses')],
    calibration: `The monochrome control glyphs ${ALLOWED_GLYPHS} are typographic marks, not an icon system, and are permitted.`,
  },
  {
    id: 'ST-09', family: 'style', severity: 'S1', lane: 'R',
    title: 'Untouched framework defaults',
    runtime: 'defaultTokenRatio',
  },
  {
    id: 'ST-10', family: 'style', severity: 'S2', lane: 'S',
    title: 'Reflex dark mode and neon',
    static: [sig(/#0f172a|#111827|#18181b/i, 'a reflex dark background with no brand reason', 'light and dark follow the product context')],
  },
  {
    id: 'ST-12', family: 'style', severity: 'S2', lane: 'V',
    title: 'Hero pill badge',
    visual: 'a rounded-full chip above the h1 announcing nothing dated',
  },
  {
    id: 'ST-13', family: 'style', severity: 'S1', lane: 'S',
    title: 'Fabricated social proof',
    static: [sig(/\b(10,000\+|99\.9% uptime|4\.9\s*\/\s*5|10x faster)\b/i, 'an unsourced proof number', 'real proof, or none')],
  },
  {
    id: 'ST-15', family: 'style', severity: 'S2', lane: 'S',
    title: 'Glow and gradient borders',
    static: [sig(/conic-gradient|border-image/, 'a decorative border treatment', 'one signature treatment at most')],
  },
  {
    id: 'ST-16', family: 'style', severity: 'S2', lane: 'S',
    title: 'Grid-line background and noise',
    static: [sig(/film-grain|noise-overlay/, 'texture applied without being the brand signature', 'texture only as a signature')],
  },
  {
    id: 'ST-18', family: 'style', severity: 'S2', lane: 'R',
    title: 'Button hierarchy collapse',
    runtime: 'primaryCtas',
  },
  {
    id: 'ST-19', family: 'style', severity: 'S1', lane: 'S',
    title: 'Default-palette semantics — a framework colour used as a data colour',
    why: 'ST-01 catches the gradient; this catches the quieter version, where a brand palette is correct and one semantic colour is borrowed from the framework defaults anyway. A data colour carries meaning, so its origin matters more than a decorative one.',
    static: [sig(new RegExp(`(${DEFAULT_PALETTE.slice(7, 10).join('|')})`, 'i'), 'a default-palette hex used as a semantic colour inside a brand palette', 'derive the semantic colour from the brand palette')],
  },

  // ── Copy slop (CP) ─────────────────────────────────────────────────────
  {
    id: 'CP-01', family: 'copy', severity: 'S2', lane: 'S',
    title: 'Verb-your-noun headline',
    static: [sig(/\b(unlock|unleash|supercharge|empower|revolutionize|elevate|reimagine|transform)\s+(your|the)\b/i, 'a headline that promises a feeling', 'state what the thing does')],
  },
  {
    id: 'CP-02', family: 'copy', severity: 'S2', lane: 'S',
    title: 'Buzzword density',
    static: [sig(/\b(seamless(ly)?|effortless(ly)?|cutting-edge|game-changing|blazing|lightning-fast|next level)\b/i, 'a word that would survive being swapped into any other product', 'a specific claim')],
  },
  {
    id: 'CP-05', family: 'copy', severity: 'S2', lane: 'S',
    title: 'Placeholder brand names',
    static: [sig(/\b(Acme|Nexus|Lumina|Zenith|Aether|Prism)\b/, 'a placeholder brand name', 'the real name')],
  },
  {
    id: 'CP-06', family: 'copy', severity: 'S1', lane: 'S',
    title: 'Filler metrics',
    static: [sig(/\b\d[\d,]*\+\s*(happy\s+)?(customers|users)\b/i, 'an unsourced user count', 'a measured number with its source')],
  },
  {
    id: 'CP-09', family: 'copy', severity: 'S1', lane: 'S',
    title: 'Debris',
    static: [sig(/lorem ipsum|your company|feature description goes here|\bTODO\b/i, 'unfinished copy in a shipped surface', 'write it or remove it')],
  },
  {
    id: 'CP-10', family: 'copy', severity: 'S1', lane: 'S',
    title: 'An unsourced number in prose',
    why: 'CP-06 is about invented social proof. This system holds a stricter law: no number may appear in prose without a source the reader can check. A number is a claim about the world, and an unsourced one is a lie with a decimal point.',
    static: [sig(
      /\b\d[\d,.]*\s*(million|billion|thousand|percent|%)\s+(people|users|customers|dollars)\b/i,
      'a headcount or money figure in prose with no source beside it',
      'name the source and the date, or measure it',
      ['css', 'js', 'html', 'ts'],
      // The signature proves a number, not the absence of a citation — so the
      // citation has to be visible on the same line for the match to be excused.
      { scope: 'line', re: /(?:\(\s*(?:19|20)\d{2}\s*\)|https?:\/\/|\bWorldPop\b|\bWorld Bank\b|\bBBS\b|\bUNDP\b|\bBangladesh Bureau of Statistics\b)/i, why: 'the line names the publisher or the year of the figure' },
    )],
  },

  // ── Motion slop (MO) ───────────────────────────────────────────────────
  {
    id: 'MO-07', family: 'motion', severity: 'S1', lane: 'S',
    title: 'No reduced-motion handling',
    static: [sig(/prefers-reduced-motion/, 'the presence check: its absence is the finding', 'a reduced-motion media query that kills non-essential motion')],
    invert: true,
  },
  {
    id: 'MO-08', family: 'motion', severity: 'S2', lane: 'S',
    title: 'Animating layout properties',
    static: [sig(/transition[^;{]*\b(height|width|top|left|margin|padding)\b/, 'a transition on a property that reflows the page', 'animate transform and opacity only')],
  },

  // ── Accessibility-adjacent slop (AX) ────────────────────────────────────
  {
    id: 'AX-02', family: 'a11y', severity: 'S1', lane: 'R',
    title: 'Touch targets below the floor',
    runtime: 'smallTargets',
  },
  {
    id: 'AX-03', family: 'a11y', severity: 'S1', lane: 'S',
    title: 'Focus removed without a replacement',
    // `outline:none` on a base rule is a reset, not a removal, when the same
    // file restores a visible ring on `:focus-visible`. The excuse is
    // file-scoped because that is where a compensating rule lives; it is
    // deliberately narrow — the restore must set an outline that is not
    // `none`/`0`, so deleting the ring re-blocks the finding.
    static: [sig(
      /outline:\s*(none|0)\b/,
      'a focus ring removed',
      'replace it with a visible ring',
      ['css', 'js', 'html', 'ts'],
      { scope: 'file', re: /:focus-visible[^{}]*\{[^}]*outline\s*:\s*(?!\s*(?:none\b|0(?:px|em|rem|%)?\b))[^;}]*/, why: 'the file restores a visible ring on :focus-visible' },
    )],
  },
  {
    id: 'AX-05', family: 'a11y', severity: 'S1', lane: 'R',
    title: 'Icon-only control without an accessible name',
    runtime: 'unnamedControls',
  },
  {
    id: 'AX-06', family: 'a11y', severity: 'S1', lane: 'S',
    title: 'Zoom disabled',
    static: [sig(/user-scalable=no|maximum-scale=1/, 'the reader is forbidden from zooming', 'remove it', ['html'])],
  },
  {
    id: 'AX-07', family: 'a11y', severity: 'S2', lane: 'R',
    title: 'Mixed-script line-height',
    why: 'Bengali and Latin set at the same line-height clip or crowd one of them. The guide has no script axis; this interface sets two.',
    runtime: 'scriptLineHeight',
  },
];

/** Every pattern that carries a static signature, flattened for the scan. */
export const STATIC_SIGNATURES = PATTERNS.flatMap((p) =>
  (p.static || []).map((s) => ({ ...s, id: p.id, family: p.family, severity: p.severity, title: p.title, invert: p.invert === true })));

/** The severity that blocks a release outright, and the one that needs a waiver. */
export const BLOCKING = 'S0';
export const WAIVER_REQUIRED = 'S1';
