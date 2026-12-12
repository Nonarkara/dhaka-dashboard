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
import { TASKS, TASK_VIEWPORTS, LANDMARK_VIEWPORT, waitFor, lensWitness, performTask, inPage, setLens, falsifyLensWitness, verifyLandmarkLabels } from './lib/atlas-audit-states.mjs';
import {VIEWPORTS as ALL_VIEWPORTS, LENS_WIDTHS, LANGUAGES as ALL_LANGUAGES, sourceLensIds, findDesignIssues, scoreDesign, validateDesignEvidence, coverageOf, assertEveryMeasurementIsJudged, NOT_IMPLEMENTED, SWEEP, SWEEP_WIDTHS, sweepOffenders, STRESS_VIEWPORT, CONTENT_STATES, SCROLL_SURFACES} from './lib/design-evidence.mjs';
import assert from 'node:assert/strict';
import { launch } from './lib/cdp.mjs';
import { measureExpression, READY, SWEEP_MEASURE, STRESS_APPLY, STRESS_MEASURE, REFUSAL_MEASURE, SCROLL_READ, attachHttpRecorder } from './lib/slop-measure.mjs';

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
  assert.equal(LOCAL, TASKS_ONLY, 'only the local release preflight uses the task-only lens matrix');
}
const expectedLenses = sourceLensIds(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'));

const MEASURE = measureExpression();

const { session, close } = await launch();
const cases = [], tasks = [];
let landmarkLabels = null;
const sweeps = [], stress = [], refusals = [], scroll = [];
const buildIds = new Set();
const falsifiers = {};
const startedAt = new Date().toISOString();
const sourceCommit = execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim();
let navigationId = 0;
if (OUT) mkdirSync(OUT, {recursive:true});

// SP-17 — a dead first-party reference is a measurement, not a server log line.
const httpErrors = attachHttpRecorder(session, new URL(BASE).origin);
await session.send('Network.enable');

async function navigate(viewport, lang) {
  const url = new URL(BASE);
  url.searchParams.set('lang', lang);
  if (LOCAL) url.searchParams.set('basemap', 'fabric');
  const navigation = String(++navigationId);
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

// Replay dated public responses only inside the local browser. The production
// audit and Worker smoke still read the live endpoints.
const fixturePaths = {
  '/api/atlas/outlook?kind=air': 'outlook-audit-air.json',
  '/api/atlas/outlook?kind=flood': 'outlook-audit-flood.json',
  '/api/dhaka/rivers': 'river-watch-audit.json',
};
const fixtures = new Map(LOCAL ? Object.entries(fixturePaths).map(([path,file]) =>
  [BASE + path, readFileSync(new URL('./fixtures/' + file, import.meta.url)).toString('base64')]) : []);
const OUTLOOK_URL = BASE + '/api/atlas/outlook?kind=air';
const LANDMARK_URL = BASE + '/dhaka-landmarks.geojson';
const SEARCH_QUERY = 'Dhaka audit fixture';
const SEARCH_URL = BASE + '/api/atlas/search?q=' + encodeURIComponent(SEARCH_QUERY);
let responseOverride;
session.on('Fetch.requestPaused', event => {
  const requestId = event.requestId;
  const {url} = event.request;
  const override = responseOverride?.url === url ? responseOverride : null;
  const body = override ? Buffer.from(JSON.stringify(override.data)).toString('base64') : fixtures.get(url);
  const request = body
    ? session.send('Fetch.fulfillRequest', {requestId, responseCode: override?.status ?? 200, responseHeaders: [
      {name: 'Content-Type', value: 'application/json'}, {name: 'Cache-Control', value: 'no-store'},
    ], body})
    : session.send('Fetch.continueRequest', {requestId});
  request.catch(error => console.error('Audit interception: ' + error.message));
});
const INTERCEPT_PATTERNS = [OUTLOOK_URL, LANDMARK_URL, SEARCH_URL, ...fixtures.keys()]
  .map(urlPattern => ({urlPattern, requestStage: 'Request'}));

function setOverride(url, status, data) {
  httpErrors.suppress = status >= 400 ? url : false;
  responseOverride = {url, status, data};
}

function clearOverride() {
  responseOverride = null;
  httpErrors.suppress = false;
}

async function openCollage() {
  await session.evaluate(`(() => {
    document.querySelector('#atlas-menu > summary').click();
    document.querySelector('[data-open="collage-dialog"]').click();
  })()`);
  await waitFor(session, '!!document.querySelector("#collage-dialog[open] .collage-card")', 'published collage desk', 12000);
}

async function searchStress(state, lang) {
  const count = state === 'empty-list' ? 0 : state === 'large-list' ? 100 : 1;
  const token = lang === 'bn' ? 'কর্তৃপক্ষ'.repeat(30) : 'Neighbourhood'.repeat(20);
  const name = lang === 'bn' ? 'লালবাগ, ঢাকা' : 'Lalbagh, Dhaka';
  const results = Array.from({length: count}, (_, index) => ({
    display_name: state === 'long-string' ? token : name + ' ' + (index + 1),
    lat: '23.7196', lon: '90.3882',
  }));
  setOverride(SEARCH_URL, 200, {results});
  const loading = await session.evaluate(inPage(query => {
    document.querySelector('#atlas-menu > summary').click();
    document.querySelector('#atlas-search-input').value = query;
    document.querySelector('#atlas-search-form').requestSubmit();
    const status = document.querySelector('#atlas-search-status');
    const {width,height} = status.getBoundingClientRect();
    return {visible:status.checkVisibility(), text:status.textContent, width, height};
  }, SEARCH_QUERY));
  assert.ok(loading.visible && loading.width > 0 && loading.height > 0 && loading.text,
    'search loading state is invisible');
  const expectedCount = Math.min(count, 5);
  const emptyText = lang === 'bn' ? 'কোনো মিল পাওয়া যায়নি' : 'No matching place';
  await waitFor(session, inPage((expected, emptyText) => {
    const status = document.querySelector('#atlas-search-status');
    const list = document.querySelector('#atlas-search-results');
    return expected ? !list.hidden && list.children.length === expected :
      list.hidden && !status.hidden && status.textContent.includes(emptyText);
  }, expectedCount, emptyText), 'search ' + state, 8000);
  const scopeClipped = await session.evaluate(inPage(expectedCount => {
    const selector = expectedCount ? '#atlas-search-results button' : '#atlas-search-status';
    const nodes = [...document.querySelectorAll(selector)];
    return nodes.flatMap((el, index) => {
      const clipped = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      if (!clipped) return [];
      return [expectedCount ? `#atlas-search-results li:nth-child(${index + 1}) button` : selector];
    });
  }, expectedCount));
  return {
    selector:expectedCount ? '#atlas-search-results' : '#atlas-search-status',
    applied:count || 1, requested:count, rendered:expectedCount, loading, scopeClipped,
  };
}

async function stressCase(state, lang) {
  if (state === 'missing-media') {
    setOverride(LANDMARK_URL, 404, {status:'unavailable', reasonCode:'audit-landmark-reference-missing'});
  }
  await navigate(STRESS_VIEWPORT, lang);
  await observe('city', lang);
  if (state === 'missing-media') {
    const selector = '#atlas-reference-status';
    await session.evaluate(`document.querySelector('.atlas-lens-story > summary').click()`);
    await waitFor(session, inPage(selector => {
      const status = document.querySelector(selector);
      const retry = status.querySelector('button');
      const box = retry?.getBoundingClientRect();
      return status.checkVisibility() && status.textContent.includes('reference-landmarks-unavailable') &&
        box && retry.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) &&
        !window.AtlasMap.instance.getLayer('landmarks-points');
    }, selector), 'missing landmark reference', 8000);
    return {selector, applied:1};
  }
  if (state === 'enlarged-text') {
    await session.evaluate(STRESS_APPLY[state]);
    await waitFor(session,
      'getComputedStyle(document.documentElement).getPropertyValue("--text-body").trim()==="26px"',
      'doubled text');
    return {selector:'html', applied:1};
  }
  return searchStress(state, lang);
}

async function scrollCase(lang, selector) {
  const read = selector === 'html' ? SCROLL_READ : inPage(selector => {
    const surface = document.querySelector(selector);
    const rect = surface.getBoundingClientRect();
    return {top:Math.round(surface.scrollTop), height:surface.scrollHeight, inner:surface.clientHeight,
      x:Math.round(rect.left + rect.width / 2), y:Math.round(rect.top + rect.height / 2)};
  }, selector);
  const range = await session.evaluate(read);
  const record = {viewport:STRESS_VIEWPORT, lang, selector, range};
  if (range.height - range.inner <= 1) {
    return {...record, status:'not-applicable', reasonCode:'page-does-not-scroll'};
  }
  const steps = [];
  let trapped = false;
  for (let index = 0; index < 12; index += 1) {
    const before = await session.evaluate(read);
    await session.send('Input.dispatchMouseEvent', {
      type:'mouseWheel', x:range.x ?? STRESS_VIEWPORT.width / 2, y:range.y ?? STRESS_VIEWPORT.height / 2,
      deltaX:0, deltaY:400,
    });
    // Chrome can queue wheel input behind a still-rendering WebGL frame. A
    // fixed sleep can mistake that delay for an actual trapped scroll surface.
    let after;
    const progress = `(() => {
      const next = ${read};
      return next.top !== ${before.top} && next;
    })()`;
    try {
      after = await waitFor(session, progress, 'wheel scroll progress', 1800);
    } catch (error) {
      if (error.message !== 'wheel scroll progress did not settle') throw error;
      after = await session.evaluate(read);
    }
    steps.push({from:before.top, to:after.top});
    if (after.top >= after.height - after.inner - 1) break;
    if (after.top === before.top || index === 11) { trapped = true; break; }
  }
  const monotonic = steps.every((step, index) => step.from <= step.to && (index === 0 || step.to >= steps[index - 1].to));
  return {...record, status:'ok', monotonic, trapped, steps};
}

try {
  if (LOCAL) {
    await session.send('Network.setBlockedURLs', {
      urls:['https://tiles.openfreemap.org/*', 'https://services.arcgisonline.com/*'],
    });
  }
  if (LOCAL || !GATE) await session.send('Fetch.enable', {patterns:INTERCEPT_PATTERNS});
  if (GATE) {
    try {
      await navigate(LANDMARK_VIEWPORT, 'en');
      landmarkLabels = await verifyLandmarkLabels(session, capture, LOCAL);
      console.log('Lalbagh Fort rendered at the same camera in City and Heritage, EN → BN → EN');
    } catch (error) {
      landmarkLabels = {status:'failed', reasonCode:'landmark-label-render-failed', detail:error.message,
        image:await capture('landmark-failed')};
      console.error(error.message);
    }
  }
  if (!TASKS_ONLY || GATE) for (const viewport of VIEWPORTS) {
    for (const lang of LANGUAGES) {
      await navigate(viewport, lang);
      const allLensesHere = !TASKS_ONLY && ALL_LENSES && LENS_WIDTHS.has(viewport.width);
      const lenses = allLensesHere
        ? await session.evaluate(`[...document.querySelectorAll('#atlas-lens option')].map(o => o.value)`)
        : [null];
      if (GATE && allLensesHere) {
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
          const falsifyWalk = LOCAL && viewport.width === 320 && viewport.scale === 200 && lang === 'bn' && task === 'walk';
          const result = await performTask(session, task, witness, shot, viewport, falsifyWalk || (falsify && task === 'air'));
          if (result.falsifiedClippedStop) falsifiers.clippedWalkStop = true;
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

  // Run the stress/refusal matrix before promotion in the isolated Worker.
  // Production repeats the non-injected lens and task journeys.
  if (LOCAL || !GATE) for (const lang of LANGUAGES) {
    await navigate({width:1440, height:900, scale:100}, lang);
    await observe('city', lang);
    const frames = [];
    for (const width of SWEEP_WIDTHS) {
      await session.send('Emulation.setDeviceMetricsOverride', {
        width, height:900, deviceScaleFactor:1, mobile:false,
      });
      const measured = await waitFor(session,
        `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() =>
          resolve(innerWidth === ${width} && ${SWEEP_MEASURE}))))`,
        'sweep width ' + width, 5000);
      frames.push({height:900, ...measured});
    }
    const offenders = sweepOffenders(frames);
    sweeps.push({lang, checked:frames.length, step:SWEEP.step, range:[SWEEP.min, SWEEP.max], frames, offenders});
    console.log(`sweep ${lang}: ${frames.length} widths · ${offenders.length} offenders`);

    for (const state of CONTENT_STATES) {
      try {
        const {scopeClipped = [], ...witness} = await stressCase(state, lang);
        const measured = await session.evaluate(STRESS_MEASURE);
        measured.clipped = [...new Set([...measured.clipped, ...scopeClipped])];
        const image = await capture(`stress-${lang}-${state}`);
        stress.push({viewport:STRESS_VIEWPORT, lang, state, status:'ok', ...witness, ...measured, image});
        console.log(`stress ${lang} ${state}: overflow ${measured.overflowX}px · ${measured.clipped.length} clipped · ${measured.collapsed.length} collapsed`);
      } catch (error) {
        stress.push({viewport:STRESS_VIEWPORT, lang, state, status:'unavailable',
          reasonCode:'state-did-not-settle', detail:error.message});
        console.error(`stress ${lang} ${state}: ${error.message}`);
      } finally {
        clearOverride();
      }
    }

    const viewport = STRESS_VIEWPORT;
    try {
      await navigate(viewport, lang);
      const baselineWitness = await observe('air', lang);
      assert.equal(baselineWitness.status, 'ready', 'forecast missing before refusal');
      const available = await session.evaluate(REFUSAL_MEASURE);
      setOverride(OUTLOOK_URL, 503, {status:'unavailable', reasonCode:'audit-forced-refusal'});
      await navigate(viewport, lang);
      const witness = await observe('air', lang);
      assert.equal(witness.status, 'unavailable', 'forecast did not enter refusal');
      const refused = await session.evaluate(REFUSAL_MEASURE);
      assert.ok(refused.retryReachable, 'forecast Retry is occluded');
      const before = await capture(`refusal-${lang}-before-retry`);
      clearOverride();
      const pointer = {...refused.retryPoint, button:'left', clickCount:1};
      await session.send('Input.dispatchMouseEvent', {...pointer, type:'mousePressed'});
      await session.send('Input.dispatchMouseEvent', {...pointer, type:'mouseReleased'});
      const recoveryWitness = await waitFor(session,
        `(${inPage(lensWitness, 'air', lang)})?.status === "ready" && ${inPage(lensWitness, 'air', lang)}`,
        'forecast recovery · ' + lang, 32000);
      const recovered = await session.evaluate(REFUSAL_MEASURE);
      const after = await capture(`refusal-${lang}-recovered`);
      refusals.push({viewport, lang, status:'ok', witness, available, refused, recovered, recoveryWitness,
        images:[before, after].filter(Boolean)});
      console.log(`refusal ${lang}: panel ${available.panel?.height}px → ${refused.panel?.height}px → ${recovered.panel?.height}px`);
    } catch (error) {
      refusals.push({viewport, lang, status:'unavailable', reasonCode:'refusal-did-not-settle', detail:error.message});
      console.error(`refusal ${lang}: ${error.message}`);
    } finally {
      clearOverride();
    }

    await navigate(viewport, lang);
    await observe('city', lang);
    for (const selector of SCROLL_SURFACES) {
      if (selector !== 'html') await openCollage();
      const result = await scrollCase(lang, selector);
      scroll.push(result);
      console.log(`scroll ${lang} ${selector}: ${result.steps?.length ?? 0} wheel steps`);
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
  landmarkLabels,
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
record.score = scoreDesign(record.findings);
if (OUT) {
  const path = join(OUT, 'slop-runtime.json');
  writeFileSync(path, JSON.stringify(record, null, 2) + '\n');
  console.log('Rendered evidence: ' + path);
}

for (const finding of record.findings) console.error(JSON.stringify(finding));
const failed = tasks.filter(task => task.status === 'failed');
console.log(`Runtime design: ${cases.length} lens cases · ${tasks.length} task cases · ${record.coverage.measured}/${declared} measurements · rubric ${record.score.status}`);
if (GATE) {
  validateDesignEvidence(join(OUT, 'slop-runtime.json'), {
    buildId:record.buildId, sourceCommit, startedAt, finishedAt:new Date().toISOString(),
    lenses:expectedLenses, local:LOCAL,
  });
} else if (TASKS_ONLY && (record.score.status === 'blocked' || failed.length)) {
  console.error(`${record.findings.length} blocking findings · ${failed.length} failed tasks`);
  process.exitCode = 1;
}
