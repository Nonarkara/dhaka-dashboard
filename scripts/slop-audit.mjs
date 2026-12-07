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
import { mkdirSync, writeFileSync } from 'node:fs';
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

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
];
const LANGUAGES = ['en', 'bn'];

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
  fontCensus: 'needs a font inventory',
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
  const vendor = (el) => !!el.closest('.maplibregl-ctrl, .maplibregl-popup, .maplibregl-ctrl-attrib');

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
  const occluded = interactive.filter((el) => {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left >= vw) return false;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top && !el.contains(top) && !top.contains(el);
  }).map(describe);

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
  if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
    try { previouslyFocused.focus({ preventScroll: true }); } catch { /* ignore */ }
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

  return {
    viewport: { width: vw, height: vh },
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

      const measured = await session.evaluate(MEASURE);
      const record = {
        viewport, lang, ready: ready?.ready === true,
        measurements: {},
      };
      for (const [key, value] of Object.entries(measured)) {
        if (key === 'viewport' || key === 'interactiveCount') continue;
        record.measurements[key] = { status: 'ok', value };
      }
      cases.push(record);

      const label = `${viewport.width}x${viewport.height} ${lang}`;
      console.log(`  ${label}: overflowX ${measured.overflowX} · screens ${measured.viewportHeights} · ` +
        `small targets ${measured.smallTargets.length} · unnamed ${measured.unnamedControls.length} · ` +
        `occluded ${measured.occludedInteractives.length} · blowouts ${measured.blowouts.length} · ` +
        `unreachable ${measured.unreachableControls.length} · focus-revealed ${measured.focusRevealedControls.length} · ` +
        `z ${measured.zIndexes.length} · radii ${Object.keys(measured.radiiHistogram).length} · spacing ${measured.distinctSpacing}`);
      if (!ready?.ready) console.log(`    ! ${label} never became ready — treat its numbers as unverified`);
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
  coverage: { declared: declared.length, measured: measuredKeys.size, unavailable: Object.keys(unavailable).length },
};

if (OUT) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/slop-runtime.json`, `${JSON.stringify(record, null, 2)}\n`);
  if (SHOTS) console.log(`\n✓ Wrote ${OUT}/slop-runtime.json`);
} else {
  console.log(`\n${JSON.stringify({ coverage: record.coverage, unavailable: Object.keys(unavailable) }, null, 2)}`);
}
console.log(`✓ Runtime lane: ${cases.length} cases · ${measuredKeys.size}/${declared.length} registry measurements implemented · ` +
  `${Object.keys(unavailable).length} reported unavailable with a reason code`);
