import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {TASKS, TASK_VIEWPORTS} from './atlas-audit-states.mjs';

export const LANGUAGES = ['en', 'bn'];
export const VIEWPORTS = [
  {width:320, height:568}, {width:390, height:844}, {width:768, height:1024},
  {width:1024, height:768}, {width:1280, height:800}, {width:1440, height:900},
  {width:1920, height:1080},
];
export const LENS_WIDTHS = new Set([390, 1440]);
export function sourceLensIds(html) {
  const select = html.match(/<select id="atlas-lens"[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? '';
  const ids = [...select.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]);
  assert.ok(ids.length && new Set(ids).size === ids.length, 'missing or ambiguous lens registry');
  return ids;
}

const AXES = {spatial:40, distinctiveness:25, rhythm:20, truthfulness:15};
const HASH = /^[a-f\d]{64}$/;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const taskKey = ({viewport:{width,height,scale}, lang, task}) => `${width}:${height}:${scale}:${lang}:${task}`;
const lensKey = ({viewport:{width,height}, lang, lens}) => `${width}:${height}:${lang}:${lens}`;

export const TASK_EVIDENCE = {
  'city-inspection': {images:['inspection'], controls:['#atlas-centre-inspection']},
  sun: {images:['manual'], controls:['#atlas-sun-scrubber','#atlas-sun-live']},
  walk: {images:['next'], controls:['#atlas-walk-next','#atlas-walk-prev']},
  people: {images:['cell'], controls:['#people-cell','#people-close']},
  economy: {images:['corridors'], controls:['#atlas-watch-traffic']},
  air: {images:['map','source'], controls:['#forecast-range','.forecast-sources a']},
  rivers: {images:['map','reach','source'], controls:['#forecast-range','.forecast-sources a','#forecast-inspection-close']},
};

export function findDesignIssues(report) {
  const findings = [];
  for (const c of report.cases) {
    const {lang,lens,viewport} = c;
    const add = (pattern,severity,selector,evidence) =>
      findings.push({pattern,severity,selector,evidence,lang,lens,viewport,lane:'R'});
    if (c.ready === false) {
      add('SP-20','S0','#atlas-map',{reasonCode:c.reasonCode,detail:c.detail,screenshot:c.screenshot});
      continue;
    }
    const value = key => c.measurements[key].value;
    if (value('overflowX') > 2) add('SP-01','S0','html',{overflowX:value('overflowX')});
    if ((lens === 'city' || lens === 'default') && value('mapShare') < 0.6) {
      add('SP-04','S0','#atlas-map',{visibleShare:value('mapShare'),minimum:0.6});
    }
    for (const row of value('occludedInteractives').filter(item => !item.vendor)) add('SP-04','S0',row.node,row);
    for (const row of value('unreachableControls').filter(item => !item.vendor)) add('SP-13','S0',row.node,row);
    if (value('foreignFamilies').length) add('ST-05','S1','body',{families:value('foreignFamilies')});
  }
  for (const task of report.tasks.filter(task => task.status === 'failed')) {
    findings.push({
      pattern:'SP-20', severity:'S0', lane:'R', selector:TASK_EVIDENCE[task.task].controls[0],
      viewport:task.viewport, lang:task.lang, task:task.task,
      evidence:{detail:task.detail, images:task.images},
    });
  }
  return findings;
}

// Section 13 distinguishes deductions already proved from a completed review.
// A runtime lane alone cannot attest to template cues, visual hierarchy,
// source truth or the spatial checks that are still unavailable.
export function scoreDesign(findings) {
  const unique = new Map(findings.map(item => [JSON.stringify([item.pattern,item.severity,item.selector]),item]));
  const geometry = [...unique.values()].filter(item => /^(SP|AX)-/.test(item.pattern));
  const points = {S0:25,S1:10,S2:3};
  const deductions = Math.min(40, geometry.reduce((n,item) => n+(points[item.severity] || 0),0));
  const blocked = findings.some(item => item.severity === 'S0' || item.severity === 'S1');
  return {
    rubric:'design-slop-field-guide-13.1',
    status:blocked ? 'blocked' : 'incomplete',
    total:null,
    axes:Object.fromEntries(Object.entries(AXES).map(([axis,max]) => [axis,{
      status:'unavailable', score:null, max,
      provenDeductions:axis === 'spatial' ? deductions : null,
      reasonCode:'full-rubric-evidence-unavailable',
    }])),
  };
}

function assertWitness(value) {
  if (value?.status === 'ready') assert.ok(value.layer || value.detail, 'missing rendered state witness');
  else assert.ok(value?.status === 'unavailable' && value.reasonCode && Number.isFinite(Date.parse(value.checkedAt)),
    'missing rendered state or dated refusal');
}

function verifyPng(bytes, width, height) {
  assert.ok(bytes.length >= 57 && bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a',
    'review image must be PNG');
  assert.equal(bytes.toString('ascii',12,16), 'IHDR');
  assert.equal(bytes.readUInt32BE(8),13);
  assert.equal(bytes.readUInt32BE(16),width,'wrong review image width');
  assert.equal(bytes.readUInt32BE(20),height,'wrong review image height');
  let hasImageData = false;
  for (let offset=33; offset+12<=bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii',offset+4,offset+8);
    offset += length + 12;
    assert.ok(offset <= bytes.length, 'truncated review image');
    if (type === 'IDAT' && length > 0) hasImageData = true;
    if (type === 'IEND' && !length && offset === bytes.length && hasImageData) return;
  }
  throw Error('incomplete review image');
}

export function validateDesignEvidence(path, {buildId, sourceCommit, startedAt, finishedAt, lenses, local = false, allowBlocked = false}) {
  const bytes = readFileSync(path);
  const report = JSON.parse(bytes);
  assert.equal(report.buildId, buildId, 'wrong audit build');
  assert.ok(buildId, 'missing build');
  assert.equal(report.sourceCommit,sourceCommit,'wrong candidate commit');
  assert.match(sourceCommit,/^[a-f\d]{40}$/);
  assert.ok(Date.parse(report.startedAt) >= Date.parse(startedAt) &&
    Date.parse(report.capturedAt) >= Date.parse(report.startedAt) &&
    Date.parse(report.capturedAt) <= Date.parse(finishedAt), 'stale or future design evidence');
  assert.equal(report.basis,local ? 'localhost-with-replayed-outlook' : 'production');
  if (local && report.score.status !== 'blocked') {
    assert.equal(report.falsifiers.blockedLensTransition,true,'blocked transition falsifier missing');
    assert.equal(report.falsifiers.expandedForecast,true,'expanded forecast falsifier missing');
  }
  assert.equal(new URL(report.base).hostname, local ? 'localhost' : 'dhaka.nonarkara.org', 'wrong audit origin');

  const lensKeys = local ? [] : VIEWPORTS.flatMap(viewport => LANGUAGES.flatMap(lang =>
    (LENS_WIDTHS.has(viewport.width) ? lenses : ['default']).map(lens => lensKey({viewport,lang,lens}))));
  assert.deepEqual(report.cases.map(lensKey).sort(), lensKeys.sort(), 'incomplete or duplicate lens matrix');
  for (const entry of report.cases) if (entry.ready !== false) assertWitness(entry.witness);

  const taskKeys = TASK_VIEWPORTS.flatMap(viewport => LANGUAGES.flatMap(lang =>
    TASKS.map(task => taskKey({viewport, lang, task}))));
  assert.deepEqual(report.tasks.map(taskKey).sort(), taskKeys.sort(), 'incomplete or duplicate task matrix');
  const files = new Set();
  for (const task of report.tasks) {
    if (task.status !== 'failed') {
      assertWitness(task.witness);
      assert.equal(task.status, task.witness.status, taskKey(task) + ': task failed');
    }
    const proof = TASK_EVIDENCE[task.task];
    const states = task.status === 'ready' ? proof.images : task.status === 'failed' ? ['failure'] : ['refusal'];
    const base = taskKey(task).replaceAll(':','-');
    const fileNames = task.images.map(image => image.file);
    const expected = states.map(state => base + '-' + state + '.png').sort();
    if (task.status === 'failed') assert.ok(fileNames.includes(expected[0]), taskKey(task) + ': missing failure image');
    else assert.deepEqual(fileNames.sort(),expected,taskKey(task) + ': missing review image');
    const controls = task.status === 'ready' ? proof.controls : [];
    assert.ok(controls.every(selector => task.boxes?.some(box => box.selector === selector)),
      taskKey(task) + ': missing action evidence');
    assert.ok((task.boxes || []).every(box => box.reachable && box.width > 0 && box.height > 0),
      taskKey(task) + ': occluded task control');
    for (const image of task.images) {
      assert.match(image.file, /^[\w-]+\.png$/);
      assert.ok(!files.has(image.file), 'duplicate review image');
      files.add(image.file);
      assert.match(image.sha256, HASH);
      const bytes = readFileSync(join(dirname(path), image.file));
      verifyPng(bytes,task.viewport.width,task.viewport.height);
      assert.equal(sha(bytes), image.sha256, 'review image changed');
    }
  }
  const findings = findDesignIssues(report);
  const score = scoreDesign(findings);
  assert.deepEqual(report.findings, findings, 'design findings do not match the measurements');
  assert.deepEqual(report.score, score, 'unsupported design score');
  if (!allowBlocked) assert.notEqual(score.status,'blocked','S0 or unresolved S1 prevents acceptance');
  return {buildId, sourceCommit, status:score.status, lensCases:report.cases.length, taskCases:report.tasks.length,
    screenshots:files.size, score, findings, coverage:report.coverage, file:path, sha256:sha(bytes)};
}
