import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {TASKS, TASK_VIEWPORTS} from './atlas-audit-states.mjs';
import {DEFAULT_PALETTE, PATTERNS, STARTER_FONTS} from './slop-patterns.mjs';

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
const signature = item => JSON.stringify([item.pattern, item.severity, item.selector]);

export const TASK_EVIDENCE = {
  'city-inspection': {images:['inspection'], controls:['#atlas-centre-inspection']},
  sun: {images:['manual'], controls:['#atlas-sun-scrubber','#atlas-sun-live']},
  walk: {images:['next'], controls:['#atlas-walk-next','#atlas-walk-prev']},
  people: {images:['cell'], controls:['#people-cell','#people-close']},
  economy: {images:['corridors'], controls:['#atlas-watch-traffic']},
  air: {images:['map','source'], controls:['#forecast-range','.forecast-sources a']},
  rivers: {images:['map','reach','source'], controls:['#forecast-range','.forecast-sources a','#forecast-inspection-close']},
};

/**
 * Which law each measurement is judged by. A measurement with no entry here is
 * a measurement nobody reads, and the audit refuses to record one.
 */
export const JUDGED = {
  overflowX: 'SP-01',
  viewportHeights: 'SP-02',
  occludedInteractives: 'SP-04',
  mapShare: 'SP-04 (map law)',
  zIndexes: 'SP-05',
  orphanRows: 'SP-06',
  blowouts: 'SP-07',
  mediaRatios: 'SP-11',
  sections: 'SP-03 / SP-09',
  unreachableControls: 'SP-13',
  distinctSpacing: 'SP-18',
  tokenInventory: 'ST-01 / ST-09',
  glassShare: 'ST-03',
  radiiHistogram: 'ST-04',
  fontCensus: 'ST-05 (three-size law, family count)',
  foreignFamilies: 'ST-05',
  smallTargets: 'AX-02',
  unnamedControls: 'AX-05',
  scriptLineHeight: 'AX-07',
  scrollRange: 'SP-14',
};

/**
 * Measurements that exist so another rule does not fire, not to be judged on
 * their own. Each names the rule it protects.
 */
export const EVIDENCE_ONLY = {
  focusRevealedControls: 'SP-13 — a control that focus brings into view is the skip-link pattern, not a phantom',
};

/** Faces the canon bans as a primary voice, beside the guide's starter pack. */
const BANNED_FACES = new Set([...STARTER_FONTS, 'Montserrat', 'Roboto', 'Open Sans', 'Lato', 'Nunito', 'system-ui']);
/** The house law: three sizes per page, at most two families. */
const MAX_SIZES = 3;
const MAX_FAMILIES = 2;
/** The guide's default-palette purples (ST-01), as opposed to the semantic half (ST-19). */
const DEFAULT_PURPLES = new Set(DEFAULT_PALETTE.slice(0, 7));
/** §13.1 deducts on a default-token ratio above 0.6. */
const DEFAULT_TOKEN_RATIO_MAX = 0.6;
/** SP-18: ≤12 coherent, >20 is entropy. */
const SPACING_ENTROPY_MAX = 20;
/** The canon's scale is 4/8 px; an off-scale value is a finding in its own right. */
const SPACING_SCALE_PX = 4;
/** AX-07: Bengali wraps below this ratio clip its conjuncts. */
const BENGALI_LINE_HEIGHT_FLOOR = 1.4;
/** SP-05: the ladder tops out at the toast layer. */
const Z_LADDER_TOP = 1200;
const Z_DISTINCT_MAX = 6;
/** SP-11: a painted ratio that drifts this far from its source is distortion. */
const MEDIA_DRIFT_MAX = 0.02;
/** SP-03: two sections this similar in wording are one section twice. */
const DUPLICATE_SIMILARITY = 0.9;

const words = section => new Set(section.words || []);
const jaccard = (a, b) => {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
};

/**
 * Every measurement the judge reads. A record that carries only some of them
 * is stale or partial evidence, and a missing key must never read as a pass —
 * so the judge refuses the case instead of skipping the rule.
 */
export const REQUIRED_MEASUREMENTS = [...Object.keys(JUDGED), ...Object.keys(EVIDENCE_ONLY)];

export function assertMeasurementsComplete(measurements, where) {
  const missing = REQUIRED_MEASUREMENTS.filter(key => measurements?.[key]?.value === undefined);
  if (missing.length) {
    throw new Error(`${where}: record is missing ${missing.join(', ')} — a rule cannot be skipped by omitting its measurement`);
  }
}

/** Every rule that reads one measured case. */
function caseFindings(c) {
  const findings = [];
  const {lang, lens, viewport} = c;
  const add = (pattern, severity, selector, evidence) =>
    findings.push({pattern, severity, selector, evidence, lang, lens, viewport, lane:'R'});
  if (c.ready === false) {
    add('SP-20','S0','#atlas-map',{reasonCode:c.reasonCode,detail:c.detail,screenshot:c.screenshot});
    return findings;
  }
  assertMeasurementsComplete(c.measurements, `${viewport.width}px ${lang} ${lens}`);
  const value = key => c.measurements[key].value;
  const own = rows => rows.filter(item => !item.vendor);

  // SP-01 — horizontal bleed.
  if (value('overflowX') > 2) add('SP-01','S0','html',{overflowX:value('overflowX')});

  // SP-02 — vertical runaway: >10 screens flags, >20 blocks outright.
  if (value('viewportHeights') > 20) add('SP-02','S0','html',{screens:value('viewportHeights'),maximum:20});
  else if (value('viewportHeights') > 10) add('SP-02','S1','html',{screens:value('viewportHeights'),maximum:10});

  // SP-04 — the map law and occlusion.
  if ((lens === 'city' || lens === 'default') && value('mapShare') < 0.6) {
    add('SP-04','S0','#atlas-map',{visibleShare:value('mapShare'),minimum:0.6});
  }
  for (const row of own(value('occludedInteractives'))) add('SP-04','S0',row.node,row);

  // SP-05 — z-index entropy, and nothing above the toast layer.
  const zValues = value('zIndexes');
  if (zValues.length > Z_DISTINCT_MAX) {
    add('SP-05','S1','html',{distinct:zValues.length,maximum:Z_DISTINCT_MAX,values:zValues});
  }
  for (const z of zValues.filter(entry => Number(entry) > Z_LADDER_TOP)) {
    add('SP-05','S1','html',{zIndex:z,ladderTop:Z_LADDER_TOP});
  }

  // SP-06 — a stranded last row.
  for (const row of value('orphanRows')) add('SP-06','S1',row.node,row);

  // SP-07 — content wider than the box that holds it.
  for (const row of own(value('blowouts'))) add('SP-07','S1',row.node,row);

  // SP-11 — media painted at a ratio its source does not have.
  for (const row of value('mediaRatios').filter(item => item.measured && item.drift > MEDIA_DRIFT_MAX)) {
    add('SP-11','S1',row.node,{source:row.source,rendered:row.rendered,drift:row.drift,maximum:MEDIA_DRIFT_MAX});
  }

  // SP-03 / SP-09 — section identity and container drift.
  const sections = value('sections');
  for (let i = 0; i < sections.length; i += 1) {
    for (let j = i + 1; j < sections.length; j += 1) {
      const a = sections[i], b = sections[j];
      if (a.wordCount < 5 || b.wordCount < 5) continue;
      const similarity = jaccard(words(a), words(b));
      if (similarity >= DUPLICATE_SIMILARITY) {
        add('SP-03','S1',a.node,{duplicateOf:b.node,similarity:Number(similarity.toFixed(2)),minimum:DUPLICATE_SIMILARITY});
      }
    }
  }
  const widths = [...new Set(sections.map(section => section.maxWidth).filter(width => width && width !== 'none'))];
  if (widths.length > 1) add('SP-09','S1','section',{maxWidths:widths,sections:sections.length});

  // SP-13 — a control the reader cannot reach.
  for (const row of own(value('unreachableControls'))) add('SP-13','S0',row.node,row);

  // SP-18 — spacing entropy, and values off the declared scale. A fractional
  // computed value is a relative unit resolved against the frame, not a number
  // somebody typed, so only whole pixels can be off the scale.
  const spacing = value('distinctSpacing');
  if (spacing.length > SPACING_ENTROPY_MAX) {
    add('SP-18','S1','html',{distinct:spacing.length,maximum:SPACING_ENTROPY_MAX,values:spacing});
  }
  const offScale = spacing.filter(entry => {
    if (!entry.endsWith('px')) return false;
    const px = parseFloat(entry);
    return Number.isInteger(px) && px % SPACING_SCALE_PX !== 0;
  });
  if (offScale.length) add('SP-18','S2','html',{offScale,scale:SPACING_SCALE_PX});

  // ST-01 / ST-09 — a framework default nobody chose.
  const tokens = value('tokenInventory');
  const purples = tokens.defaults.filter(entry => DEFAULT_PURPLES.has(entry.value));
  if (purples.length) add('ST-01','S2',':root',{defaultPalette:purples});
  const ratio = tokens.total ? tokens.defaults.length / tokens.total : 0;
  if (ratio > DEFAULT_TOKEN_RATIO_MAX) {
    add('ST-09','S1',':root',{defaultTokenRatio:Number(ratio.toFixed(3)),maximum:DEFAULT_TOKEN_RATIO_MAX,
      defaults:tokens.defaults,total:tokens.total});
  }

  // ST-03 — the canon permits no glass at all.
  if (value('glassShare') > 0) add('ST-03','S2','body',{glassSurfaces:value('glassShare'),maximum:0});

  // ST-04 — radius is zero except a true circle.
  const radii = Object.keys(value('radiiHistogram')).filter(radius => radius !== '50%');
  if (radii.length) add('ST-04','S2','body',{radii:value('radiiHistogram'),allowed:['0px','50%']});

  // ST-05 — the voice, the family count and the three-size law.
  const census = value('fontCensus');
  const families = Object.entries(census.families).sort((a, b) => b[1] - a[1]);
  if (families.length && BANNED_FACES.has(families[0][0])) {
    add('ST-05','S1','body',{primaryFace:families[0][0],banned:[...BANNED_FACES]});
  }
  if (families.length > MAX_FAMILIES) {
    add('ST-05','S2','body',{families:census.families,maximum:MAX_FAMILIES});
  }
  const sizes = Object.keys(census.sizes);
  if (sizes.length > MAX_SIZES) {
    add('ST-05','S2','body',{sizes:census.sizes,maximum:MAX_SIZES});
  }
  if (value('foreignFamilies').length) add('ST-05','S1','body',{families:value('foreignFamilies')});

  // AX-02 / AX-05 — a target below the floor, a control with no name.
  for (const row of own(value('smallTargets'))) add('AX-02','S1',row.node,row);
  for (const row of own(value('unnamedControls'))) add('AX-05','S1',row.node,row);

  // AX-07 — Bengali must not be set tighter than Latin, and never below the floor.
  const lineHeight = value('scriptLineHeight');
  const dominant = script => {
    const entries = Object.entries(lineHeight[script] || {}).sort((a, b) => b[1] - a[1]);
    return entries.length ? Number(entries[0][0]) : null;
  };
  const bengali = dominant('bengali'), latin = dominant('latin');
  if (bengali !== null && bengali < BENGALI_LINE_HEIGHT_FLOOR) {
    add('AX-07','S2','body',{bengali,minimum:BENGALI_LINE_HEIGHT_FLOOR,histogram:lineHeight.bengali});
  }
  if (bengali !== null && latin !== null && bengali < latin) {
    add('AX-07','S2','body',{bengali,latin,why:'Bengali is set tighter than Latin'});
  }

  return findings;
}

export function findDesignIssues(report) {
  const findings = [];
  const perCase = report.cases.map(c => ({c, findings: caseFindings(c)}));
  for (const entry of perCase) findings.push(...entry.findings);

  // SP-22 — a defect that exists only in one language is a bilingual geometry
  // failure, not a translation detail.
  const pairs = new Map();
  for (const {c, findings: caseLevel} of perCase) {
    if (c.ready === false) continue;
    const key = `${c.viewport.width}:${c.viewport.height}:${c.lens}`;
    if (!pairs.has(key)) pairs.set(key, {});
    pairs.get(key)[c.lang] = {c, findings: caseLevel};
  }
  for (const [, pair] of pairs) {
    if (!pair.en || !pair.bn) continue;
    const english = new Set(pair.en.findings.map(signature));
    for (const finding of pair.bn.findings) {
      if (english.has(signature(finding))) continue;
      findings.push({pattern:'SP-22', severity:'S1', selector:finding.selector, lane:'R',
        lang:'bn', lens:finding.lens, viewport:finding.viewport,
        evidence:{onlyIn:'bn', pattern:finding.pattern, severity:finding.severity, detail:finding.evidence}});
    }
    const drop = pair.en.c.measurements.mapShare.value - pair.bn.c.measurements.mapShare.value;
    if (drop > 0.1) {
      findings.push({pattern:'SP-22', severity:'S1', selector:'#atlas-map', lane:'R', lang:'bn',
        lens:pair.bn.c.lens, viewport:pair.bn.c.viewport,
        evidence:{mapShare:{en:pair.en.c.measurements.mapShare.value, bn:pair.bn.c.measurements.mapShare.value}, maximumDrop:0.1}});
    }
  }

  // SP-17 — a first-party request that failed or answered with an error. One
  // endpoint failing twenty times is one finding with a count, not twenty.
  const failed = new Map();
  for (const entry of report.http?.sameOrigin || []) {
    const key = `${entry.url}|${entry.status ?? entry.error}`;
    const seen = failed.get(key);
    if (seen) seen.occurrences += 1;
    else failed.set(key, {...entry, occurrences: 1});
  }
  for (const entry of failed.values()) {
    findings.push({pattern:'SP-17', severity:'S1', selector:'document', lane:'R',
      evidence:{url:entry.url, status:entry.status ?? null, error:entry.error ?? null,
        occurrences:entry.occurrences}});
  }

  // SP-10 — a width between the measured frames that breaks what they hold.
  for (const sweep of report.sweeps || []) {
    for (const offender of sweep.offenders) {
      if (offender.overflowX > 2) {
        findings.push({pattern:'SP-01', severity:'S0', selector:'html', lane:'R', lang:sweep.lang,
          viewport:{width:offender.width, height:offender.height},
          evidence:{overflowX:offender.overflowX, foundBy:'viewport-sweep'}});
      }
      for (const node of [...offender.occluded, ...offender.unreachable, ...offender.blowouts]) {
        findings.push({pattern:'SP-10', severity:'S1', selector:node, lane:'R', lang:sweep.lang,
          viewport:{width:offender.width, height:offender.height},
          evidence:{foundBy:'viewport-sweep', occluded:offender.occluded, unreachable:offender.unreachable,
            blowouts:offender.blowouts}});
      }
    }
  }

  // SP-12 / SP-20 — the stress battery.
  for (const state of report.stress || []) {
    if (state.status !== 'ok') continue;
    const base = {lang:state.lang, viewport:state.viewport, lane:'R'};
    if (state.overflowX > 2 || state.clipped.length) {
      findings.push({pattern:'SP-12', severity:'S1', selector:'html', ...base,
        evidence:{state:state.state, overflowX:state.overflowX, clipped:state.clipped}});
    }
    if (state.collapsed.length) {
      findings.push({pattern:'SP-20', severity:'S1', selector:state.collapsed[0], ...base,
        evidence:{state:state.state, collapsed:state.collapsed}});
    }
  }

  // SP-21 — a refusal that changes the shape of the row it belongs to.
  for (const refusal of report.refusals || []) {
    if (refusal.status !== 'ok') continue;
    const {available, refused} = refusal;
    const collapsed = !refused.panel?.visible ||
      (available?.panel?.height ? refused.panel.height < available.panel.height * 0.5 : false);
    if (collapsed || !refused.reasonVisible) {
      findings.push({pattern:'SP-21', severity:'S1', selector:'#forecast-player', lane:'R',
        lang:refusal.lang, viewport:refusal.viewport,
        evidence:{available, refused, collapsed, reasonVisible:refused.reasonVisible}});
    }
  }

  // SP-14 — a scroll that does not move, or does not move forward.
  for (const scroll of report.scroll || []) {
    if (scroll.status !== 'ok') continue;
    if (!scroll.monotonic || scroll.trapped) {
      findings.push({pattern:'SP-14', severity:'S1', selector:'html', lane:'R',
        lang:scroll.lang, viewport:scroll.viewport,
        evidence:{monotonic:scroll.monotonic, trapped:scroll.trapped, steps:scroll.steps}});
    }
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

/**
 * Which declared properties this record actually measured. A property is
 * measured when the instrument ran, not when it found something: an empty
 * inventory is a measurement, an unimplemented check is not.
 */
export function coverageOf(report) {
  const declared = [...new Set(PATTERNS.filter(p => p.runtime).map(p => p.runtime))];
  const keys = new Set(Object.keys(report.cases.find(item => item.ready)?.measurements || {}));
  const langs = new Set(report.cases.filter(item => item.ready).map(item => item.lang));
  const sources = {
    sections: () => keys.has('sections'),
    tokenInventory: () => keys.has('tokenInventory'),
    sweeps: () => (report.sweeps || []).length > 0,
    stress: () => (report.stress || []).some(state => state.status === 'ok'),
    refusals: () => (report.refusals || []).some(refusal => refusal.status === 'ok'),
    http: () => !!report.http,
    scroll: () => (report.scroll || []).length > 0,
    bilingual: () => langs.has('en') && langs.has('bn'),
  };
  const coveredBy = {
    duplicateSections:'sections', sectionMaxWidths:'sections', defaultTokenRatio:'tokenInventory',
    viewportSweep:'sweeps', stressOverflow:'stress', stressBattery:'stress', refusalGeometry:'refusals',
    httpErrors:'http', scrollMonotonic:'scroll', bilingualGeometry:'bilingual',
  };
  const measured = [], notApplicable = [], unavailable = [];
  for (const name of declared) {
    const source = coveredBy[name];
    if (source) {
      if (!sources[source]()) { unavailable.push(name); continue; }
      // A pass that ran and found the property does not apply to this frame is
      // recorded as such, never as a measurement that found nothing.
      if (name === 'scrollMonotonic' && (report.scroll || []).every(entry => entry.status === 'not-applicable')) {
        notApplicable.push(name);
        continue;
      }
      measured.push(name);
      continue;
    }
    if (!keys.has(name)) { unavailable.push(name); continue; }
    measured.push(name);
  }
  return {declared:declared.length, measured:measured.length, notApplicable:notApplicable.length,
    unavailable:unavailable.length, measuredNames:measured, notApplicableNames:notApplicable,
    unavailableNames:unavailable};
}

/**
 * The declared properties this instrument still does not measure, and why.
 * A name that leaves this list without gaining a measurement would silently
 * shrink the law, so `test-design-slop-runtime.mjs` holds the two in step.
 */
export const NOT_IMPLEMENTED = {
  viewportUnits: 'computed styles resolve to pixels, so the unit is gone at runtime; the static lane owns SP-08',
  safeArea: 'headless Chromium reports no device insets, so env(safe-area-inset-*) resolves to 0 and cannot be judged',
  shortRouteVoid: 'needs a route model (S2, outside the S1 scope of this instrument)',
  cardLeftDrift: 'needs a card model (S2, outside the S1 scope of this instrument)',
  primaryCtas: 'needs a CTA model (S2, outside the S1 scope of this instrument)',
};

/** Every width the sweep visits between the measured frames. */
export const SWEEP = {step: 16, min: 320, max: 1920};
/** The stress battery runs where the canon says to build first. */
export const STRESS_VIEWPORT = {width: 390, height: 844, scale: 100};

/** A measurement nobody judges is a measurement that cannot fail. */
export function assertEveryMeasurementIsJudged(measuredKeys) {
  for (const key of measuredKeys) {
    if (JUDGED[key] || EVIDENCE_ONLY[key]) continue;
    throw new Error(`measured but unjudged: ${key} — add a rule in JUDGED or a reason in EVIDENCE_ONLY`);
  }
}

// Section 13: a completed review scores four axes out of 100.
// spatial (40): SP/MO-family findings. distinctiveness (25): ST-family.
// rhythm (20): AX-family. truthfulness (15): CP-family.
export function scoreDesign(findings, coverage) {
  const unique = new Map(findings.map(item => [signature(item),item]));
  const points = {S0:25,S1:10,S2:3,S3:1};
  const blocked = findings.some(item => item.severity === 'S0' || item.severity === 'S1');

  const axisOf = item => {
    const family = item.pattern.slice(0,2);
    if (family === 'SP' || family === 'MO') return 'spatial';
    if (family === 'ST') return 'distinctiveness';
    if (family === 'AX') return 'rhythm';
    if (family === 'CP') return 'truthfulness';
    return 'spatial';
  };

  const axes = {};
  for (const [axis, max] of Object.entries(AXES)) {
    const axisFindings = [...unique.values()].filter(item => axisOf(item) === axis);
    const deductions = Math.min(max, axisFindings.reduce((n,item) => n+(points[item.severity] || 0),0));
    axes[axis] = {
      status: deductions >= max ? 'blocked' : 'ok',
      score: max - deductions,
      max,
      provenDeductions: deductions,
      reasonCode: deductions >= max ? 'axis-exhausted' : null,
    };
  }

  const total = Object.values(axes).reduce((n,a) => n+a.score,0);
  const coverageComplete = coverage && coverage.measured >= coverage.declared;
  const status = !coverageComplete ? 'incomplete' : (blocked ? 'blocked' : 'complete');
  return {
    rubric:'design-slop-field-guide-13.1',
    status,
    total: coverageComplete ? total : null,
    axes,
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
  const score = scoreDesign(findings, report.coverage);
  assert.deepEqual(report.findings, findings, 'design findings do not match the measurements');
  assert.deepEqual(report.score, score, 'unsupported design score');
  if (!allowBlocked) assert.notEqual(score.status,'blocked','S0 or unresolved S1 prevents acceptance');
  return {buildId, sourceCommit, status:score.status, lensCases:report.cases.length, taskCases:report.tasks.length,
    screenshots:files.size, score, findings, coverage:report.coverage, file:path, sha256:sha(bytes)};
}
