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
import { setTimeout as delay } from 'node:timers/promises';
import { join } from 'node:path';
import { TASKS, TASK_VIEWPORTS, waitFor, lensWitness, performTask, inPage, setLens, falsifyLensWitness } from './lib/atlas-audit-states.mjs';
import {VIEWPORTS as ALL_VIEWPORTS, LENS_WIDTHS, LANGUAGES as ALL_LANGUAGES, sourceLensIds, findDesignIssues, scoreDesign, coverageOf, assertEveryMeasurementIsJudged, NOT_IMPLEMENTED, SWEEP, STRESS_VIEWPORT} from './lib/design-evidence.mjs';
import assert from 'node:assert/strict';
import { launch } from './lib/cdp.mjs';
import { measureExpression, READY, SWEEP_MEASURE, STRESS_STATES, STRESS_APPLY, STRESS_MEASURE, REFUSAL_MEASURE, SCROLL_READ, attachHttpRecorder } from './lib/slop-measure.mjs';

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

const MEASURE = measureExpression();

const { session, close } = await launch();
const cases = [], tasks = [];
const sweeps = [], stress = [], refusals = [], scroll = [];
const buildIds = new Set();
const falsifiers = {};
const startedAt = new Date().toISOString();
const sourceCommit = execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim();
if (OUT) mkdirSync(OUT, {recursive:true});

// SP-17 — a dead first-party reference is a measurement, not a server log line.
const httpErrors = attachHttpRecorder(session, new URL(BASE).origin);
await session.send('Network.enable');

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

// The outlook endpoint answers three ways: the local fixture, the real
// product, or a forced refusal that exists so SP-21 can be measured.
const fixtures = new Map(LOCAL ? ['air', 'flood'].map(kind => {
  const url = BASE + '/api/atlas/outlook?kind=' + kind;
  return [url, readFileSync(new URL('./fixtures/outlook-audit-' + kind + '.json', import.meta.url)).toString('base64')];
}) : []);
let outlookMode = LOCAL ? 'fixtures' : 'pass';
session.on('Fetch.requestPaused', event => {
  const requestId = event.requestId;
  const body = fixtures.get(event.request.url);
  const request = outlookMode === 'refuse'
    ? session.send('Fetch.fulfillRequest', {requestId, responseCode: 503, responseHeaders: [
      {name: 'Content-Type', value: 'application/json'},
    ], body: Buffer.from(JSON.stringify({status: 'unavailable', reasonCode: 'audit-forced-refusal'})).toString('base64')})
    : body
      ? session.send('Fetch.fulfillRequest', {requestId, responseCode: 200, responseHeaders: [
        {name: 'Content-Type', value: 'application/json'},
      ], body})
      : session.send('Fetch.continueRequest', {requestId});
  request.catch(error => console.error('Outlook interception: ' + error.message));
});
const OUTLOOK_PATTERN = [{urlPattern: BASE + '/api/atlas/outlook?kind=*', requestStage: 'Request'}];

try {
  if (LOCAL) {
    await session.send('Network.setBlockedURLs', {
      urls:['https://tiles.openfreemap.org/*', 'https://services.arcgisonline.com/*'],
    });
    await session.send('Fetch.enable', {patterns: OUTLOOK_PATTERN});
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

  // ── The passes that need a frame of their own ────────────────────────────
  // These run locally to produce complete evidence. In gate mode they are
  // skipped — coverage is then incomplete (status: 'incomplete'), never
  // blocking, and the full local audit is the source of truth.

  if (!GATE) {
  // SP-10 — every width between the measured frames, on one settled page.
  // A layout that holds at seven widths and breaks at eight is a phantom.
  for (const lang of LANGUAGES) {
    await navigate({width: 1440, height: 900, scale: 100}, lang);
    await observe('city', lang);
    const offenders = [];
    let checked = 0;
    for (let width = SWEEP.min; width <= SWEEP.max; width += SWEEP.step) {
      await session.send('Emulation.setDeviceMetricsOverride', {
        width, height: 900, deviceScaleFactor: 1, mobile: false,
      });
      await delay(90);
      const measured = await session.evaluate(SWEEP_MEASURE);
      checked += 1;
      if (measured.overflowX > 2 || measured.occluded.length || measured.unreachable.length || measured.blowouts.length) {
        offenders.push({width, height: 900, overflowX: measured.overflowX,
          occluded: measured.occluded, unreachable: measured.unreachable, blowouts: measured.blowouts});
      }
    }
    sweeps.push({lang, checked, step: SWEEP.step, range: [SWEEP.min, SWEEP.max], offenders});
    console.log(`sweep ${lang}: ${checked} widths · ${offenders.length} offenders`);
  }

  // SP-12 / SP-20 — the stress battery, one state per frame.
  for (const lang of LANGUAGES) {
    for (const state of STRESS_STATES) {
      try {
        await navigate(STRESS_VIEWPORT, lang);
        await observe('city', lang);
        await session.evaluate(STRESS_APPLY[state]);
        await delay(250);
        const measured = await session.evaluate(STRESS_MEASURE);
        stress.push({viewport: STRESS_VIEWPORT, lang, state, status: 'ok', ...measured});
        console.log(`stress ${lang} ${state}: overflow ${measured.overflowX}px · ${measured.clipped.length} clipped · ${measured.collapsed.length} collapsed`);
      } catch (error) {
        stress.push({viewport: STRESS_VIEWPORT, lang, state, status: 'unavailable',
          reasonCode: 'state-did-not-settle', detail: error.message});
        console.error(`stress ${lang} ${state}: ${error.message}`);
      }
    }
  }

  // SP-21 — the same row, available and refused. A refusal that changes the
  // shape of the row is the reader being told nothing happened.
  for (const lang of LANGUAGES) {
    const viewport = STRESS_VIEWPORT;
    try {
      await navigate(viewport, lang);
      await observe('air', lang);
      const available = await session.evaluate(REFUSAL_MEASURE);
      outlookMode = 'refuse';
      httpErrors.suppress = true;
      await session.send('Fetch.enable', {patterns: OUTLOOK_PATTERN});
      await navigate(viewport, lang);
      await session.evaluate(inPage(setLens, 'air'));
      const witness = await waitFor(session, inPage(lensWitness, 'air', lang), 'forced refusal · ' + lang, 32000);
      const refused = await session.evaluate(REFUSAL_MEASURE);
      refusals.push({viewport, lang, status: 'ok', witness, available, refused});
      console.log(`refusal ${lang}: panel ${available.panel?.height}px → ${refused.panel?.height}px · reason ${refused.reasonVisible}`);
    } catch (error) {
      refusals.push({viewport, lang, status: 'unavailable', reasonCode: 'refusal-did-not-settle', detail: error.message});
      console.error(`refusal ${lang}: ${error.message}`);
    } finally {
      outlookMode = LOCAL ? 'fixtures' : 'pass';
      httpErrors.suppress = false;
      if (!LOCAL) await session.send('Fetch.disable').catch(() => {});
    }
  }

  // SP-14 — a scripted scroll, where there is anything to scroll at all.
  for (const lang of LANGUAGES) {
    const viewport = STRESS_VIEWPORT;
    await navigate(viewport, lang);
    await observe('city', lang);
    const range = await session.evaluate(SCROLL_READ);
    if (range.height - range.inner <= 1) {
      scroll.push({viewport, lang, status: 'not-applicable', reasonCode: 'page-does-not-scroll', range});
      console.log(`scroll ${lang}: not applicable — the frame does not scroll`);
      continue;
    }
    const steps = [];
    let trapped = false;
    for (let index = 0; index < 12; index += 1) {
      const before = await session.evaluate(SCROLL_READ);
      await session.send('Input.dispatchMouseEvent', {
        type: 'mouseWheel', x: Math.round(viewport.width / 2), y: Math.round(viewport.height / 2),
        deltaX: 0, deltaY: 400,
      });
      await delay(120);
      const after = await session.evaluate(SCROLL_READ);
      steps.push({from: before.top, to: after.top});
      if (after.top === before.top && after.top < after.height - after.inner - 1) { trapped = true; break; }
    }
    const monotonic = steps.every((step, index) => index === 0 || step.to >= steps[index - 1].to);
    scroll.push({viewport, lang, status: 'ok', monotonic, trapped, steps});
    console.log(`scroll ${lang}: ${steps.length} steps · monotonic ${monotonic} · trapped ${trapped}`);
  }
  }
} finally {
  await close().catch(() => {});
}

// Every runtime measurement the registry names is accounted for, measured or
// explicitly unavailable. Silence would read as a pass — and a measurement
// nobody judges is a measurement that cannot fail.
const measuredKeys = new Set(Object.keys(cases.find(item => item.ready)?.measurements || {}));
assertEveryMeasurementIsJudged(measuredKeys);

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
  sweeps,
  stress,
  refusals,
  scroll,
  http: httpErrors,
  unavailable: {},
  coverage: null,
};

const coverage = coverageOf(record);
const unavailable = {};
for (const key of coverage.unavailableNames) {
  unavailable[key] = { status: 'unavailable', reasonCode: NOT_IMPLEMENTED[key] || 'not-measured-by-this-instrument' };
}
record.unavailable = unavailable;
record.coverage = coverage;
const declared = coverage.declared;

record.findings = findDesignIssues(record);
record.score = scoreDesign(record.findings, record.coverage);
if (OUT) {
  const path = join(OUT, 'slop-runtime.json');
  writeFileSync(path, JSON.stringify(record, null, 2) + '\n');
  console.log('Rendered evidence: ' + path);
}

for (const finding of record.findings) console.error(JSON.stringify(finding));
const failed = tasks.filter(task => task.status === 'failed');
console.log(`Runtime design: ${cases.length} lens cases · ${tasks.length} task cases · ${record.coverage.measured}/${declared} measurements · rubric ${record.score.status}`);
if ((GATE || TASKS_ONLY) && (record.score.status === 'blocked' || failed.length)) {
  console.error(`${record.findings.length} blocking findings · ${failed.length} failed tasks`);
  process.exitCode = 1;
}
