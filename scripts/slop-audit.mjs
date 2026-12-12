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
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { TASKS, TASK_VIEWPORTS, waitFor, lensWitness, performTask, inPage, setLens, falsifyLensWitness } from './lib/atlas-audit-states.mjs';
import {VIEWPORTS as ALL_VIEWPORTS, LENS_WIDTHS, LANGUAGES as ALL_LANGUAGES, sourceLensIds, findDesignIssues, scoreDesign} from './lib/design-evidence.mjs';
import assert from 'node:assert/strict';
import { launch } from './lib/cdp.mjs';
import { PATTERNS } from './lib/slop-patterns.mjs';

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const BASE = argOf('--url', 'https://dhaka.nonarkara.org').replace(/\/$/, '');
const GATE = args.includes('--gate');
let OUT = argOf('--out', '');
if (GATE && !OUT) {
  mkdirSync('.wrangler', {recursive:true});
  OUT = mkdtempSync('.wrangler/design-audit-');
}
const SHOTS = !args.includes('--no-screenshots');
const TASKS_ONLY = args.includes('--tasks-only');
const TASK_FILTER = argOf('--tasks', '').split(',').filter(Boolean);
const ONLY_LANG = argOf('--lang', '');
const LOCAL = args.includes('--local-archives');
if (LOCAL && new URL(BASE).hostname !== 'localhost') throw Error('Local fixture mode requires localhost');
const ALL_LENSES = !args.includes('--default-lens-only');

const ONLY = argOf('--widths', '').split(',').filter(Boolean).map(Number);
const VIEWPORTS = ONLY.length ? ALL_VIEWPORTS.filter((v) => ONLY.includes(v.width)) : ALL_VIEWPORTS;
const LANGUAGES = ONLY_LANG ? [ONLY_LANG] : ALL_LANGUAGES;
if (GATE) {
  assert.ok(OUT && SHOTS && ALL_LENSES && !ONLY_LANG && !TASK_FILTER.length && !ONLY.length, 'release runtime audit requires all lens and width cases');
}
const expectedLenses = sourceLensIds(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'));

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
const cases = [], tasks = [];
const buildIds = new Set();
const falsifiers = {};
const startedAt = new Date().toISOString();
const sourceCommit = execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim();
if (OUT) mkdirSync(OUT, {recursive:true});

async function navigate(viewport, lang) {
  const url = new URL(BASE);
  url.searchParams.set('lang', lang);
  if (LOCAL) url.searchParams.set('basemap', 'fabric');
  const navigation = cases.length + '-' + tasks.length;
  url.searchParams.set('design-audit', navigation);
  await session.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false,
  });
  await session.send('Emulation.setEmulatedMedia', {features:[
    {name:'prefers-reduced-motion', value:viewport.scale === 200 ? 'reduce' : 'no-preference'},
  ]});
  await session.send('Page.navigate', {url:url.href});
  await waitFor(session, '(' + READY + ').ready && new URL(location.href).searchParams.get("design-audit") === ' +
    JSON.stringify(navigation), 'Atlas shell');
  await session.evaluate('document.fonts.ready.then(() => true)');
  const build = await session.evaluate(`new URL(document.querySelector('script[src^="/app.js"]').src).searchParams.get("v")`);
  buildIds.add(build);
  if (viewport.scale === 200) {
    await session.evaluate(`(() => {
      const style = document.createElement('style');
      style.textContent = ':root {--text-display:48px !important;--text-body:26px !important;--text-micro:22px !important;}';
      document.documentElement.appendChild(style);
    })()`);
  }
}

async function observe(lens, lang) {
  await session.evaluate(inPage(setLens, lens));
  const timeout = ['cloud','aerosol','night','water'].includes(lens) ? 45000 : 32000;
  return waitFor(session, inPage(lensWitness, lens, lang), lens + ' · ' + lang, timeout);
}

async function measureCase(viewport, lang, lens) {
  const witness = await observe(lens || 'city', lang);
  const measured = await session.evaluate(MEASURE);
  const measurements = Object.fromEntries(Object.entries(measured)
    .filter(([key]) => key !== 'viewport' && key !== 'interactiveCount')
    .map(([key, value]) => [key, {status:'ok', value}]));
  cases.push({viewport, lang, lens:lens || 'default', ready:true, witness, measurements});
}

async function capture(name) {
  if (!OUT || !SHOTS) return null;
  const result = await session.send('Page.captureScreenshot', {format:'png', captureBeyondViewport:false});
  const bytes = Buffer.from(result.data, 'base64');
  const file = name + '.png';
  writeFileSync(join(OUT, file), bytes);
  return {file, sha256:createHash('sha256').update(bytes).digest('hex')};
}

try {
  if (LOCAL) {
    await session.send('Network.setBlockedURLs', {
      urls:['https://tiles.openfreemap.org/*', 'https://services.arcgisonline.com/*'],
    });
    const fixtures = new Map(['air', 'flood'].map(kind => {
      const url = BASE + '/api/atlas/outlook?kind=' + kind;
      return [url, readFileSync(new URL('./fixtures/outlook-audit-' + kind + '.json', import.meta.url)).toString('base64')];
    }));
    session.on('Fetch.requestPaused', event => {
      const body = fixtures.get(event.request.url);
      const requestId = event.requestId;
      const request = body
        ? session.send('Fetch.fulfillRequest', {requestId, responseCode:200, responseHeaders:[
          {name:'Content-Type', value:'application/json'},
        ], body})
        : session.send('Fetch.continueRequest', {requestId});
      request.catch(error => console.error('Local outlook fixture: ' + error.message));
    });
    await session.send('Fetch.enable', {patterns:[{urlPattern:BASE + '/api/atlas/outlook?kind=*', requestStage:'Request'}]});
  }
  if (!TASKS_ONLY) for (const viewport of VIEWPORTS) {
    for (const lang of LANGUAGES) {
      await navigate(viewport, lang);
      const lenses = ALL_LENSES && LENS_WIDTHS.has(viewport.width)
        ? await session.evaluate(`[...document.querySelectorAll('#atlas-lens option')].map(o => o.value)`)
        : [null];
      if (GATE && LENS_WIDTHS.has(viewport.width)) {
        assert.deepEqual(lenses, expectedLenses, `rendered lens registry at ${viewport.width}px (${lang})`);
      }
      for (const lens of lenses) {
        try {
          await measureCase(viewport, lang, lens);
          console.log(`${viewport.width} ${lang} ${lens || 'default'} settled`);
        } catch (error) {
          const screenshot = await capture(`lens-${viewport.width}-${lang}-${lens || 'default'}-failed`);
          cases.push({viewport,lang,lens:lens || 'default',ready:false,
            reasonCode:'lens-did-not-settle', detail:error.message, screenshot});
          console.error(error.message);
        }
      }
    }
  }
  for (const viewport of TASK_VIEWPORTS) {
    if (ONLY.length && !ONLY.includes(viewport.width)) continue;
    for (const lang of LANGUAGES) {
      await navigate(viewport, lang);
      for (const task of TASK_FILTER.length ? TASK_FILTER : TASKS) {
        const lens = ['city-inspection', 'sun'].includes(task) ? 'city' : task;
        const key = `${viewport.width}-${viewport.height}-${viewport.scale}-${lang}-${task}`;
        const images = [];
        const shot = async state => {
          const image = await capture(key + '-' + state);
          if (image) images.push(image);
        };
        try {
          const witness = await observe(lens, lang);
          // Independent task start. A prior disclosure or feature HUD can occlude this task.
          if (task === 'sun') await session.evaluate(`document.querySelector('.atlas-lens-story').open = false`);
          const falsify = LOCAL && viewport.width === 390 && viewport.scale === 100 && lang === 'bn';
          if (falsify && task === 'city-inspection') {
            await falsifyLensWitness(session, lang);
            falsifiers.blockedLensTransition = true;
          }
          const result = await performTask(session, task, witness, shot, viewport, falsify && task === 'air');
          const overflow = await session.evaluate('document.documentElement.scrollWidth - innerWidth');
          if (overflow > 2) throw Error('SP-01 html overflow: ' + overflow + ' px');
          if (result.falsifiedExpanded) falsifiers.expandedForecast = true;
          tasks.push({viewport, lang, task, witness, images, ...result});
          console.log(`${key}: ${result.status}`);
        } catch (error) {
          await shot('failure');
          tasks.push({viewport, lang, task, images, status:'failed', reasonCode:'task-witness-failed', detail:error.message});
          console.error(`${key}: ${error.message}`);
        } finally {
          await session.evaluate(`(() => {
            document.querySelector('.atlas-lens-story').open = false;
            document.querySelector('#atlas-observation-hud').hidden = true;
            for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
          })()`);
        }
      }
    }
  }
} finally {
  await close().catch(() => {});
}

// Every runtime measurement the registry names is accounted for, measured or
// explicitly unavailable. Silence would read as a pass.
const declared = [...new Set(PATTERNS.filter((p) => p.runtime).map((p) => p.runtime))];
const measuredKeys = new Set(Object.keys(cases.find(item => item.ready)?.measurements || {}));
const unavailable = {};
for (const key of declared) {
  if (measuredKeys.has(key)) continue;
  unavailable[key] = { status: 'unavailable', reasonCode: NOT_IMPLEMENTED[key] || 'not-measured-by-this-instrument' };
}

const record = {
  instrument: 'scripts/slop-audit.mjs',
  base: BASE,
  basis: LOCAL ? 'localhost-with-replayed-outlook' : 'production',
  buildId: buildIds.size === 1 ? [...buildIds][0] : null,
  startedAt,
  sourceCommit,
  tasks,
  falsifiers,
  capturedAt: new Date().toISOString(),
  viewports: VIEWPORTS,
  languages: LANGUAGES,
  cases,
  unavailable,
  coverage: { declared: declared.length, measured: declared.filter((k) => measuredKeys.has(k)).length, unavailable: Object.keys(unavailable).length },
};

record.findings = findDesignIssues(record);
record.score = scoreDesign(record.findings);
if (OUT) {
  const path = join(OUT, 'slop-runtime.json');
  writeFileSync(path, JSON.stringify(record, null, 2) + '\n');
  console.log('Rendered evidence: ' + path);
}

for (const finding of record.findings) console.error(JSON.stringify(finding));
const failed = tasks.filter(task => task.status === 'failed');
console.log(`Runtime design: ${cases.length} lens cases · ${tasks.length} task cases · ${record.coverage.measured}/${declared.length} measurements · rubric ${record.score.status}`);
if ((GATE || TASKS_ONLY) && (record.score.status === 'blocked' || failed.length)) {
  console.error(`${record.findings.length} blocking findings · ${failed.length} failed tasks`);
  process.exitCode = 1;
}
