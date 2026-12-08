#!/usr/bin/env node
/**
 * The runtime lane of the design law.
 *
 * `scripts/test-design-slop.mjs` proves what a scan can prove: a fingerprint
 * in the source. This measures the rest — the numbers that only exist once
 * the interface is rendered. It reads the same registry
 * (`scripts/lib/slop-patterns.mjs`) and reports one of three things for every
 * runtime measurement the registry names:
 *
 *   - a measured value;
 *   - `unavailable` with a reason code, when this instrument does not measure
 *     that thing yet. An unmeasured pattern is never reported as a zero.
 *
 * It drives the product's own controls and reads the real frames, at five
 * viewports and both languages, so a bilingual geometry finding cannot hide
 * behind an English-only run.
 *
 *   node scripts/slop-audit.mjs                                  # production
 *   node scripts/slop-audit.mjs --url http://127.0.0.1:8796
 *   node scripts/slop-audit.mjs --out docs/evidence/slop-runtime-2026-12-07
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { launch } from './lib/cdp.mjs';
import { PATTERNS } from './lib/slop-patterns.mjs';

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const BASE = argOf('--url', 'https://dhaka.nonarkara.org').replace(/\/$/, '');
const OUT = argOf('--out', '');
const SHOTS = !args.includes('--no-screenshots');
const GATE = args.includes('--gate');
const ALL_LENSES = !args.includes('--default-lens-only');

const ALL_VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
// Every lens is driven through the product's own select at one phone and one
// desktop width. The other widths measure the default lens only.
// ponytail: two widths × every lens; add widths when a lens-specific layout appears.
const LENS_WIDTHS = new Set([390, 1440]);
const ONLY = argOf('--widths', '').split(',').filter(Boolean).map(Number);
const VIEWPORTS = ONLY.length ? ALL_VIEWPORTS.filter((v) => ONLY.includes(v.width)) : ALL_VIEWPORTS;
const LANGUAGES = ['en', 'bn'];
if (GATE) {
  assert.ok(ALL_LENSES && !ONLY.length, 'release runtime audit requires all lens and width cases');
}
const lensSelect = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
  .match(/<select id="atlas-lens"[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? '';
const expectedLenses = [...lensSelect.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]);
if (GATE) assert.ok(expectedLenses.length && new Set(expectedLenses).size === expectedLenses.length,
  'release runtime audit requires a nonempty, unique source lens registry');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The measurements this instrument does not make yet, and why. */
const NOT_IMPLEMENTED = {
  duplicateSections: 'needs a section-identity model',
  orphanRows: 'needs the container grid model',
  viewportUnits: 'computed styles resolve to pixels, so the unit is gone',
  sectionMaxWidths: 'needs a section model',
  viewportSweep: 'needs a continuous width sweep, not five frames',
  mediaRatios: 'needs image and embed inventory',
  stressOverflow: 'needs the stress battery',
  scrollMonotonic: 'needs a scripted scroll',
  shortRouteVoid: 'needs a route model',
  safeArea: 'needs device insets',
  httpErrors: 'belongs to the smoke gate',
  cardLeftDrift: 'needs a card model',
  stressBattery: 'needs the stress battery',
  refusalGeometry: 'needs the refusal states driven',
  bilingualGeometry: 'needs the en/bn diff, which this run records but does not judge',
  defaultTokenRatio: 'needs a token inventory',
  primaryCtas: 'needs a CTA model',
};

/** Runs inside the page. Everything it returns is a plain value. */
const MEASURE = `(() => {
  const vw = innerWidth, vh = innerHeight;
  const de = document.documentElement;
  const all = [...document.querySelectorAll('body *')];

  // A closed <details> keeps its children laid out, so a size check alone
  // reports controls the reader cannot see. checkVisibility follows the whole
  // ancestor chain, including content-visibility.
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    if (typeof el.checkVisibility === 'function') {
      return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    }
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  };

  // The map library ships its own controls. They are part of the frame the
  // reader sees, so they are measured — but tagged, so a finding against
  // vendor chrome is never reported as a finding against this project.
  const vendor = (el) => !!el.closest('[class*="maplibregl-ctrl"], .maplibregl-popup');

  const describe = (el) => {
    const r = el.getBoundingClientRect();
    const id = el.id ? '#' + el.id : '';
    const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/)[0] : '';
    return { node: el.tagName.toLowerCase() + id + cls, box: Math.round(r.width) + 'x' + Math.round(r.height), vendor: vendor(el) };
  };
  const interactive = all.filter((el) =>
    el.matches('a[href],button,input,select,textarea,summary,[role="button"],[tabindex]:not([tabindex="-1"])') && shown(el));

  // SP-01 — the page must not scroll sideways.
  const overflowX = de.scrollWidth - vw;

  // SP-02 — how many screens the page costs.
  const viewportHeights = Number((de.scrollHeight / vh).toFixed(2));

  // SP-04 — an interactive whose centre is covered by something else.
  // The map canvas is judged by how much of it is visible (below), not by one point.
  const occluded = interactive.filter((el) => {
    if (el.matches('canvas.maplibregl-canvas')) return false;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left >= vw) return false;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top && !el.contains(top) && !top.contains(el);
  }).map((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { ...describe(el), by: describe(top) };
  });

  // SP-05 — the stacking values actually in force.
  const zValues = new Set();
  for (const el of all) {
    if (!shown(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.position === 'static') continue;
    const z = cs.zIndex;
    if (z && z !== 'auto') zValues.add(z);
  }

  // SP-07 — content wider than the box that holds it.
  const blowouts = all.filter((el) => {
    if (!shown(el)) return false;
    const cs = getComputedStyle(el);
    return el.scrollWidth > el.clientWidth + 1 && cs.overflowX === 'visible';
  }).slice(0, 12).map(describe);

  // SP-13 — a control the reader cannot reach. An off-screen control that
  // comes into view when focused is the skip-link pattern, not a defect, so
  // it is measured by focusing it rather than assumed.
  const unreachable = [];
  const focusRevealed = [];
  const previouslyFocused = document.activeElement;
  for (const el of interactive) {
    const r = el.getBoundingClientRect();
    const offScreen = r.right <= 0 || r.left >= vw || r.bottom <= 0 || r.top >= vh;
    const inert = getComputedStyle(el).pointerEvents === 'none';
    if (!offScreen && !inert) continue;
    if (offScreen) {
      try { el.focus({ preventScroll: true }); } catch { /* not focusable */ }
      const after = el.getBoundingClientRect();
      const nowVisible = after.width > 0 && after.height > 0 && after.bottom > 0 && after.top < vh;
      if (nowVisible) { focusRevealed.push(describe(el)); continue; }
    }
    unreachable.push(describe(el));
  }
  // Put focus back exactly: focusing <body> does not blur, so without this the
  // probe itself leaves a skip link on screen and reports it as an occluder.
  if (previouslyFocused && previouslyFocused !== document.body && typeof previouslyFocused.focus === 'function') {
    try { previouslyFocused.focus({ preventScroll: true }); } catch { /* ignore */ }
  } else if (document.activeElement && document.activeElement !== document.body) {
    document.activeElement.blur();
  }

  // SP-18 — how many distinct spacing values this project's own CSS uses.
  const spacing = new Set();
  for (const el of all) {
    if (!shown(el) || vendor(el)) continue;
    const cs = getComputedStyle(el);
    for (const prop of ['paddingTop', 'paddingLeft', 'marginTop', 'marginLeft', 'rowGap', 'columnGap']) {
      const v = cs[prop];
      if (v && v !== '0px' && v !== 'normal') spacing.add(prop + ':' + v);
    }
  }

  // ST-03 — glass on how many surfaces.
  const glass = all.filter((el) => shown(el) && !vendor(el) && getComputedStyle(el).backdropFilter !== 'none').length;

  // ST-04 — the radii actually in force. This project's law is zero.
  const radii = {};
  for (const el of all) {
    if (!shown(el) || vendor(el)) continue;
    const r = getComputedStyle(el).borderTopLeftRadius;
    if (r && r !== '0px') radii[r] = (radii[r] || 0) + 1;
  }

  // AX-02 — targets below the 24px floor.
  const small = interactive.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width < 24 || r.height < 24;
  }).map(describe);

  // AX-05 — a control with no accessible name.
  const unnamed = interactive.filter((el) => {
    const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim();
    return !name;
  }).map(describe);

  // AX-07 — line height per script, as a ratio of the font size.
  const scripts = {};
  for (const el of all) {
    if (!shown(el) || vendor(el) || !el.textContent.trim()) continue;
    const text = el.textContent;
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    if (!size) continue;
    const ratio = Number((parseFloat(cs.lineHeight) / size).toFixed(2));
    if (!Number.isFinite(ratio)) continue;
    const script = /[\\u0980-\\u09FF]/.test(text) ? 'bengali' : /[A-Za-z]/.test(text) ? 'latin' : null;
    if (!script) continue;
    scripts[script] = scripts[script] || {};
    scripts[script][ratio] = (scripts[script][ratio] || 0) + 1;
  }

  // ST-05 / three-size law — the families and sizes actually painted by this
  // project's own text, vendor chrome excluded.
  const families = {}, sizes = {};
  for (const el of all) {
    if (!shown(el) || vendor(el)) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el);
    const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    families[fam] = (families[fam] || 0) + 1;
    sizes[cs.fontSize] = (sizes[cs.fontSize] || 0) + 1;
  }

  // Map law — share of the first screen where the map itself is what the reader sees.
  // A 24×24 point grid over the viewport; a point counts when the map canvas is on top.
  const canvas = document.querySelector('canvas.maplibregl-canvas');
  let mapPoints = 0;
  for (let i = 0; i < 24; i += 1) for (let j = 0; j < 24; j += 1) {
    const hit = document.elementFromPoint((i + 0.5) * vw / 24, (j + 0.5) * vh / 24);
    if (canvas && hit === canvas) mapPoints += 1;
  }
  const mapShare = Number((mapPoints / 576).toFixed(3));

  return {
    viewport: { width: vw, height: vh },
    mapShare,
    fontCensus: { families, sizes },
    // Families painted that this page never loaded: a browser default leaking through.
    foreignFamilies: Object.keys(families).filter((f) =>
      ![...document.fonts].some((face) => face.family.replace(/["']/g, '') === f)),
    overflowX,
    viewportHeights,
    occludedInteractives: occluded,
    zIndexes: [...zValues].sort((a, b) => Number(a) - Number(b)),
    blowouts,
    unreachableControls: unreachable,
    focusRevealedControls: focusRevealed,
    distinctSpacing: spacing.size,
    glassShare: glass,
    radiiHistogram: radii,
    smallTargets: small,
    unnamedControls: unnamed,
    scriptLineHeight: scripts,
    interactiveCount: interactive.length,
  };
})()`;

const READY = `(() => {
  const splash = document.querySelector('.atlas-loading-screen');
  const splashGone = !splash || splash.classList.contains('loaded') || getComputedStyle(splash).display === 'none';
  const watch = document.querySelector('.atlas-watch');
  const watchFilled = !!watch && watch.textContent.trim().length > 0;
  const canvas = document.querySelector('canvas.maplibregl-canvas');
  return { ready: splashGone && watchFilled && !!canvas };
})()`;

const { session, close } = await launch();
const cases = [];
async function measureCase(viewport, lang, lens, ready) {
  const measured = await session.evaluate(MEASURE);
  const record = { viewport, lang, lens: lens || 'default', ready: ready?.ready === true, measurements: {} };
  for (const [key, value] of Object.entries(measured)) {
    if (key === 'viewport' || key === 'interactiveCount') continue;
    record.measurements[key] = { status: 'ok', value };
  }
  cases.push(record);
  const own = (list) => list.filter((x) => !x.vendor);
  const label = `${viewport.width}x${viewport.height} ${lang} ${record.lens}`;
  console.log(`  ${label}: overflowX ${measured.overflowX} · screens ${measured.viewportHeights} · ` +
    `small ${own(measured.smallTargets).length} · unnamed ${own(measured.unnamedControls).length} · ` +
    `occluded ${own(measured.occludedInteractives).length} · blowouts ${own(measured.blowouts).length} · ` +
    `unreachable ${own(measured.unreachableControls).length} · map ${Math.round(measured.mapShare * 100)}% · sizes ${Object.keys(measured.fontCensus.sizes).join(' ')}`);
  if (!ready?.ready) console.log(`    ! ${label} never became ready — treat its numbers as unverified`);
}

try {
  await session.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });

  for (const viewport of VIEWPORTS) {
    for (const lang of LANGUAGES) {
      await session.send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false,
      });
      const loaded = session.once('Page.loadEventFired', 45000);
      await session.send('Page.navigate', { url: `${BASE}/?lang=${lang}` });
      await loaded.catch(() => {});

      let ready = { ready: false };
      for (let attempt = 0; attempt < 60; attempt += 1) {
        ready = await session.evaluate(READY);
        if (ready?.ready) break;
        await sleep(500);
      }
      await session.evaluate('document.fonts ? document.fonts.ready.then(() => true) : true');
      await sleep(2500);

      const lenses = ALL_LENSES && LENS_WIDTHS.has(viewport.width)
        ? await session.evaluate(`[...document.querySelectorAll('#atlas-lens option')].map((o) => o.value)`)
        : [null];
      if (GATE && LENS_WIDTHS.has(viewport.width)) {
        assert.deepEqual(lenses, expectedLenses,
          `rendered lens list differs from the release at ${viewport.width}px (${lang})`);
      }
      for (const lens of lenses) {
        if (lens) {
          await session.evaluate(`(() => { const s = document.querySelector('#atlas-lens'); s.value = ${JSON.stringify(lens)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
          await sleep(3000);
        }
        await measureCase(viewport, lang, lens, ready);
      }
    }
  }
} finally {
  await close().catch(() => {});
}

// Every runtime measurement the registry names is accounted for, measured or
// explicitly unavailable. Silence would read as a pass.
const declared = [...new Set(PATTERNS.filter((p) => p.runtime).map((p) => p.runtime))];
const measuredKeys = new Set(Object.keys(cases[0]?.measurements || {}));
const unavailable = {};
for (const key of declared) {
  if (measuredKeys.has(key)) continue;
  unavailable[key] = { status: 'unavailable', reasonCode: NOT_IMPLEMENTED[key] || 'not-measured-by-this-instrument' };
}

const record = {
  instrument: 'scripts/slop-audit.mjs',
  base: BASE,
  capturedAt: new Date().toISOString(),
  viewports: VIEWPORTS,
  languages: LANGUAGES,
  cases,
  unavailable,
  coverage: { declared: declared.length, measured: declared.filter((k) => measuredKeys.has(k)).length, unavailable: Object.keys(unavailable).length },
};

if (OUT) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/slop-runtime.json`, `${JSON.stringify(record, null, 2)}\n`);
  if (SHOTS) console.log(`\n✓ Wrote ${OUT}/slop-runtime.json`);
} else {
  console.log(`\n${JSON.stringify({ coverage: record.coverage, unavailable: Object.keys(unavailable) }, null, 2)}`);
}
// Findings the owner has been shown and not yet ruled on. A recorded finding is
// printed on every run and does not block; anything not listed here does.
// Never add an entry to make a release pass — add it when the finding is
// reported to the owner, with the date and the trade-off it is waiting on.
const RECORDED = [
  { match: /^320 (en|bn) (default|city): map \d+% of first screen/, since: '2026-12-07',
    why: 'at 320×568 the expanded MapLibre credit (124 px, six lines) and the four-row watch strip (131 px) leave the map ~41%; meeting 60% needs the owner to choose between credits collapsed behind ⓘ on load and a two-column strip' },
];

// S0 auto-blockers the runtime lane can prove (field guide §12): sideways
// scroll, a project control covered or unreachable, a frame that never loaded.
const blockers = [];
for (const c of cases) {
  const m = c.measurements, at = `${c.viewport.width} ${c.lang} ${c.lens}`;
  const own = (k) => m[k].value.filter((x) => !x.vendor);
  if (!c.ready) blockers.push(`${at}: never ready`);
  if ((c.lens === 'default' || c.lens === 'city') && m.mapShare.value < 0.6) blockers.push(`${at}: map ${Math.round(m.mapShare.value * 100)}% of first screen, law is 60%`);
  if (m.overflowX.value > 2) blockers.push(`${at}: SP-01 overflowX ${m.overflowX.value}px`);
  for (const x of own('occludedInteractives')) blockers.push(`${at}: SP-04 occluded ${x.node} ${x.box} by ${x.by.node} ${x.by.box}`);
  for (const f of m.foreignFamilies.value) blockers.push(`${at}: ST-05 (S1, house law) text painted in ${f}, not a house face`);
  for (const x of own('unreachableControls')) blockers.push(`${at}: SP-13 unreachable ${x.node}`);
}
const recorded = blockers.filter((b) => RECORDED.some((r) => r.match.test(b)));
const unrecorded = blockers.filter((b) => !recorded.includes(b));
record.blockers = unrecorded;
record.recorded = recorded;
if (OUT) writeFileSync(`${OUT}/slop-runtime.json`, `${JSON.stringify(record, null, 2)}\n`);
for (const b of recorded) console.log(`  ~ recorded ${b}`);
for (const b of unrecorded) console.log(`  ✗ ${b}`);
console.log(`✓ Runtime lane: ${cases.length} cases · ${record.coverage.measured}/${declared.length} registry measurements implemented · ` +
  `${Object.keys(unavailable).length} reported unavailable with a reason code`);
if (GATE && unrecorded.length) { console.error(`✗ ${unrecorded.length} unrecorded blocker(s)`); process.exit(1); }
