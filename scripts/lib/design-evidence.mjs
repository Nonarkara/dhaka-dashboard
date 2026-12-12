import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {TASKS, TASK_VIEWPORTS, verifyWalkGeometry} from './atlas-audit-states.mjs';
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
  spacingDetails: 'SP-18 — selector and CSS property behind each measured off-scale value',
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
export const REQUIRED_MEASUREMENTS = [...Object.keys(JUDGED), 'focusRevealedControls'];

export function assertMeasurementsComplete(measurements, where) {
  const missing = REQUIRED_MEASUREMENTS.filter(key =>
    measurements?.[key]?.status !== 'ok' || measurements[key].value == null);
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
  if (offScale.length) add('SP-18','S2','html',{offScale,scale:SPACING_SCALE_PX,
    selectors:c.measurements.spacingDetails?.value || []});

  // ST-01 / ST-09 — a framework default nobody chose.
  const inventory = value('tokenInventory');
  const tokens = inventory.painted || inventory;
  const purples = tokens.defaults.filter(entry => DEFAULT_PURPLES.has(entry.value));
  if (purples.length) add('ST-01','S2',':root',{defaultPalette:purples});
  const ratio = tokens.total ? tokens.defaults.length / tokens.total : 0;
  if (ratio > DEFAULT_TOKEN_RATIO_MAX) {
    add('ST-09','S1',':root',{defaultTokenRatio:ratio,maximum:DEFAULT_TOKEN_RATIO_MAX,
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
  if (report.landmarkLabels?.status === 'failed') {
    findings.push({pattern:'SP-17',severity:'S1',selector:'#atlas-map',lane:'R',
      evidence:{reasonCode:report.landmarkLabels.reasonCode,detail:report.landmarkLabels.detail}});
  }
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
      if (english.has(signature(finding)) || finding.severity === 'S2' || finding.severity === 'S3') continue;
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
        findings.push({pattern:'SP-12', severity:state.overflowX > 2 ? 'S0' : 'S1', selector:'html', ...base,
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
      findings.push({pattern:'SP-14', severity:'S1', selector:scroll.selector || 'html', lane:'R',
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
  const frames = report.cases.filter(item => item.ready);
  const keys = new Set(Object.keys(frames[0]?.measurements || {}).filter(key =>
    frames.every(frame => frame.measurements?.[key]?.status === 'ok' && frame.measurements[key].value != null)));
  const bilingual = new Map();
  for (const {viewport, lang, lens} of frames) {
    const key = lensKey({viewport, lang:'', lens});
    if (!bilingual.has(key)) bilingual.set(key, new Set());
    bilingual.get(key).add(lang);
  }
  const sources = {
    sections: () => keys.has('sections'),
    tokenInventory: () => keys.has('tokenInventory'),
    sweeps: () => LANGUAGES.every(lang => report.sweeps?.some(row => row.lang === lang && row.frames?.length === SWEEP_WIDTHS.length)),
    stress: () => LANGUAGES.every(lang => CONTENT_STATES.every(state =>
      report.stress?.some(row => row.lang === lang && row.state === state && row.status === 'ok'))),
    refusals: () => LANGUAGES.every(lang => report.refusals?.some(row => row.lang === lang && row.status === 'ok')),
    http: () => Array.isArray(report.http?.sameOrigin) && Array.isArray(report.http?.thirdParty),
    scroll: () => LANGUAGES.every(lang => SCROLL_SURFACES.every(selector =>
      report.scroll?.some(row => row.lang === lang && row.selector === selector && ['ok','not-applicable'].includes(row.status)))),
    bilingual: () => bilingual.size > 0 && [...bilingual.values()].every(pair => LANGUAGES.every(lang => pair.has(lang))),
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
export const SWEEP_WIDTHS = Array.from({length:(SWEEP.max - SWEEP.min) / SWEEP.step + 1}, (_, index) =>
  SWEEP.min + index * SWEEP.step);
/** The stress battery runs where the canon says to build first. */
export const STRESS_VIEWPORT = {width: 390, height: 844, scale: 100};
export const CONTENT_STATES = ['long-string','enlarged-text','missing-media','empty-list','large-list'];
export const SCROLL_SURFACES = ['html','#collage-dialog .modal-body'];

/** A measurement nobody judges is a measurement that cannot fail. */
export function assertEveryMeasurementIsJudged(measuredKeys) {
  for (const key of measuredKeys) {
    if (JUDGED[key] || EVIDENCE_ONLY[key]) continue;
    throw new Error(`measured but unjudged: ${key} — add a rule in JUDGED or a reason in EVIDENCE_ONLY`);
  }
}

// §13 scores a defect once when it recurs at several sizes or in both languages.
export function scoreDesign(findings, assessedAxes = []) {
  const unique = [...new Map([...findings].sort((a, b) => b.severity.localeCompare(a.severity)).map(item => [
    JSON.stringify([item.pattern, item.selector || item.file]),item
  ])).values()];
  const count = filter => unique.filter(filter).length;
  const has = filter => unique.some(filter);
  const geometry = item => /^(SP|AX)-/.test(item.pattern);
  const styles = new Set(unique.filter(item => /^ST-/.test(item.pattern)).map(item => item.pattern));
  const motion = new Set(unique.filter(item => /^MO-/.test(item.pattern)).map(item => item.pattern));
  const deductions = {
    spatial: 25 * count(item => item.severity === 'S0') +
      10 * count(item => item.severity === 'S1' && geometry(item)) +
      3 * count(item => item.severity === 'S2' && geometry(item)),
    distinctiveness: 15 * Number(has(item => item.evidence?.defaultTokenRatio > 0.6)) +
      10 * Number(has(item => /^TP-/.test(item.pattern) && item.severity === 'S1')) +
      (styles.size > 1 ? Math.min(15, 3 * styles.size) : 0),
    rhythm: 5 * count(item => ['SP-06','SP-18','SP-19'].includes(item.pattern)) +
      5 * Number(styles.has('ST-18')) + 5 * Number(motion.size > 1),
    truthfulness: 10 * Number(has(item => ['ST-13','CP-06'].includes(item.pattern))) +
      3 * new Set(unique.filter(item => /^CP-/.test(item.pattern) && item.pattern !== 'CP-06')
        .map(item => item.pattern)).size + 5 * count(item => item.pattern === 'SP-20'),
  };
  const axes = Object.fromEntries(Object.entries(AXES).map(([axis, max]) => {
    const provenDeductions = Math.min(max, deductions[axis]);
    const assessed = assessedAxes.includes(axis);
    return [axis, {status:assessed ? 'ok' : 'incomplete', score:assessed ? max - provenDeductions : null,
      max, provenDeductions, reasonCode:assessed ? null : 'requires-combined-runtime-and-independent-review'}];
  }));
  const total = Object.values(axes).every(axis => axis.score !== null)
    ? Object.values(axes).reduce((sum, axis) => sum + axis.score, 0) : null;
  const blocked = findings.some(item => item.severity === 'S0' || item.severity === 'S1') || (total !== null && total < 85);
  return {rubric:'design-slop-field-guide-13.1', status:blocked ? 'blocked' : total === null ? 'incomplete' : 'complete',
    total, axes};
}

export const DESIGN_REVIEW_PATH = 'design/release-review.json';
export const DESIGN_REVIEW_CHECKS = [
  'viewportUnits','safeArea','shortRouteVoid','cardLeftDrift','primaryCtas',
  'spacingAndAlignment','paletteAndTypography','signatureAndTemplate','motionAndHierarchy',
  'sourceTruthAndContent','loadingEmptyErrorPartialOverflow','civicJourneys','bilingualLandmarksAndWalk',
];

export function designReviewTrees(sourceCommit) {
  return Object.fromEntries(['public','src'].map(path => [path,
    execFileSync('git',['rev-parse',sourceCommit + ':' + path],{encoding:'utf8'}).trim()]));
}

export function readDesignReview(sourceCommit) {
  const review = JSON.parse(execFileSync('git',['show',sourceCommit + ':' + DESIGN_REVIEW_PATH],{encoding:'utf8'}));
  assert.deepEqual(review.trees, designReviewTrees(sourceCommit), 'design review names a different product tree');
  assert.ok(review.reviewer && Number.isFinite(Date.parse(review.reviewedAt)), 'missing independent reviewer or date');
  assert.deepEqual(Object.keys(review.checks).sort(), [...DESIGN_REVIEW_CHECKS].sort(),
    'independent design review criteria are incomplete');
  const evidencePath = /^docs\/evidence\/[\w\-/]+\.(md|png|json)$/;
  for (const [name, check] of Object.entries(review.checks)) {
    assert.ok(['reviewed','not-applicable'].includes(check.status) && check.observation?.trim() &&
      check.evidence?.length && check.evidence.every(path => evidencePath.test(path)),
    name + ': missing independent review evidence or disposition');
  }
  for (const path of new Set(Object.values(review.checks).flatMap(check => check.evidence))) {
    execFileSync('git',['cat-file','-e',sourceCommit + ':' + path]);
  }
  assert.ok(Array.isArray(review.findings) && review.findings.every(item =>
    PATTERNS.some(pattern => pattern.id === item.pattern) && /^S[0-3]$/.test(item.severity) &&
    item.selector && item.evidence), 'independent findings require a documented pattern and evidence');
  return review;
}

export function scoreReviewedDesign(stages, review) {
  const findings = [...stages.flatMap(stage => stage.findings), ...review.findings];
  const covered = new Set(stages.flatMap(stage => [...stage.coverage.measuredNames, ...stage.coverage.notApplicableNames]));
  const unavailable = [...new Set(stages.flatMap(stage => stage.coverage.unavailableNames))]
    .filter(name => !covered.has(name));
  const independentlyReviewed = unavailable.filter(name => review.checks[name]?.status === 'reviewed');
  const notApplicable = unavailable.filter(name => review.checks[name]?.status === 'not-applicable');
  const missing = unavailable.filter(name => !review.checks[name]);
  return {...scoreDesign(findings, missing.length ? [] : Object.keys(AXES)), independentlyReviewed, notApplicable, missing};
}

function assertWitness(value) {
  if (value?.status === 'ready') assert.ok(value.layer || value.detail, 'missing rendered state witness');
  else assert.ok(value?.status === 'unavailable' && value.reasonCode && Number.isFinite(Date.parse(value.checkedAt)),
    'missing rendered state or dated refusal');
}

export function sweepOffenders(frames) {
  return frames.filter(frame => frame.overflowX > 2 ||
    frame.occluded.length || frame.unreachable.length || frame.blowouts.length);
}

function assertPreflightMatrix(report) {
  assert.deepEqual(report.sweeps.map(row => row.lang).sort(), [...LANGUAGES].sort(), 'incomplete sweep languages');
  for (const sweep of report.sweeps) {
    assert.deepEqual(sweep.frames.map(frame => frame.width), SWEEP_WIDTHS, 'incomplete or unordered sweep widths');
    for (const frame of sweep.frames) {
      assert.equal(frame.height, 900);
      assert.ok(Number.isFinite(frame.overflowX));
      for (const name of ['occluded','unreachable','blowouts']) assert.ok(Array.isArray(frame[name]));
    }
    assert.deepEqual(sweep.offenders, sweepOffenders(sweep.frames), 'sweep findings omit measured offenders');
  }
  const matrix = (rows, domain, keyOf, label) => {
    const expected = LANGUAGES.flatMap(lang => domain.map(value => lang + ':' + value)).sort();
    assert.deepEqual(rows.map(row => row.lang + ':' + keyOf(row)).sort(), expected, 'incomplete ' + label);
    for (const row of rows) assert.deepEqual(row.viewport, STRESS_VIEWPORT, 'wrong ' + label + ' viewport');
  };
  matrix(report.stress, CONTENT_STATES, row => row.state, 'stress matrix');
  for (const row of report.stress) {
    assert.equal(row.status, 'ok', 'required stress measurement unavailable');
    assert.ok(row.selector && Number.isInteger(row.applied) && row.applied >= 1 &&
      Number.isFinite(row.overflowX) && Array.isArray(row.clipped) && Array.isArray(row.collapsed),
    'stress state missing rendered evidence');
    if (row.state === 'large-list') assert.ok(row.applied >= 100, 'large list was not exercised');
  }
  matrix(report.refusals, ['forecast'], () => 'forecast', 'refusal matrix');
  for (const row of report.refusals) {
    assert.equal(row.status, 'ok', 'required refusal or recovery unavailable');
    assert.equal(row.witness?.status, 'unavailable', 'refusal returned ready');
    assertWitness(row.witness);
    assert.equal(row.recoveryWitness?.status, 'ready', 'retry failed to recover');
    assertWitness(row.recoveryWitness);
    for (const state of [row.available,row.refused,row.recovered]) {
      assert.ok(state?.panel?.visible && Number.isFinite(state.panel.height) && state.panel.height > 0,
        'missing refusal or recovery panel geometry');
    }
  }
  matrix(report.scroll, SCROLL_SURFACES, row => row.selector, 'scroll matrix');
  for (const row of report.scroll) {
    const {top,height,inner} = row.range;
    assert.ok([top,height,inner].every(Number.isFinite) && inner > 0, 'invalid scroll range');
    if (row.selector === 'html' && row.status === 'not-applicable') {
      assert.ok(height - inner <= 1 && row.reasonCode === 'page-does-not-scroll', 'scroll range is applicable');
      continue;
    }
    assert.equal(row.status, 'ok', 'required scroll measurement unavailable');
    assert.ok(height > inner && row.steps?.length && typeof row.trapped === 'boolean' &&
      typeof row.monotonic === 'boolean' && row.steps.every(step => [step.from,step.to].every(Number.isFinite)),
    'missing scroll travel evidence');
    assert.equal(row.monotonic, row.steps.every((step, index) => step.to >= step.from &&
      (!index || step.to >= row.steps[index - 1].to)), 'scroll monotonicity disagrees with steps');
    assert.ok(row.trapped || row.steps.some(step => step.to > step.from), 'scroll did not move');
  }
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

function assertLandmarks(result, local, checkImage) {
  if (result?.status === 'failed') {
    assert.ok(result.detail && result.reasonCode, 'missing landmark failure evidence');
    if (result.image) checkImage(result.image, STRESS_VIEWPORT);
    return;
  }
  assert.ok(result, 'missing Bengali landmark label evidence');
  assert.deepEqual(result.viewport, STRESS_VIEWPORT, 'wrong landmark viewport');
  assert.deepEqual(result.camera, {lng:90.3882,lat:23.7196,zoom:15,pitch:0,bearing:0}, 'wrong landmark camera');
  assert.equal(result.oldStackRejected, local ? true : null, 'missing old glyph stack falsifier');
  const expected = ['city','heritage'].flatMap(lens => ['en','bn','en'].map(lang => ({lens,lang})));
  assert.equal(result.cases.length, expected.length, 'incomplete landmark locale transitions');
  for (const [index, row] of result.cases.entries()) {
    const {lens,lang} = expected[index];
    assert.deepEqual([row.lens,row.lang,row.id,row.label,row.imageId], [lens,lang,'lalbagh-fort',
      lang === 'bn' ? 'লালবাগ কেল্লা' : 'Lalbagh Fort', 'atlas-landmark-' + lang + '-lalbagh-fort']);
    assert.ok(row.inkPixels > 0, 'missing landmark lettering pixels');
    const {x,y,width,height} = row.labelBox;
    assert.ok([x,y,width,height].every(Number.isFinite) && x >= 0 && y >= 0 && width > 0 && height > 0 &&
      x + width <= STRESS_VIEWPORT.width && y + height <= STRESS_VIEWPORT.height, 'landmark lettering leaves frame');
    assert.equal(row.image.file, `landmark-${lens}-${lang}-${index}.png`);
    checkImage(row.image, STRESS_VIEWPORT);
  }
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
  assert.equal(new URL(report.base).hostname, local ? 'localhost' : 'dhaka.nonarkara.org', 'wrong audit origin');
  assert.ok(Array.isArray(report.http?.sameOrigin) && Array.isArray(report.http?.thirdParty), 'missing HTTP observations');
  if (local) assertPreflightMatrix(report);

  const lensKeys = VIEWPORTS.flatMap(viewport => LANGUAGES.flatMap(lang =>
    (!local && LENS_WIDTHS.has(viewport.width) ? lenses : ['default']).map(lens => lensKey({viewport,lang,lens}))));
  assert.deepEqual(report.cases.map(lensKey).sort(), lensKeys.sort(), 'incomplete or duplicate lens matrix');
  for (const entry of report.cases) {
    assert.equal(typeof entry.ready,'boolean','missing lens execution status');
    if (!entry.ready) continue;
    assertWitness(entry.witness);
    assert.ok(Number.isFinite(entry.measurements?.overflowX?.value), 'missing numeric frame width');
    const colors = entry.measurements?.tokenInventory?.value?.painted;
    assert.ok(Number.isInteger(colors?.total) && colors.total > 0 && Array.isArray(colors.defaults) &&
      colors.defaults.length <= colors.total && colors.defaults.every(color => DEFAULT_PALETTE.includes(color.value)) &&
      new Set(colors.defaults.map(color => color.value)).size === colors.defaults.length, 'missing painted palette census');
  }

  const taskKeys = TASK_VIEWPORTS.flatMap(viewport => LANGUAGES.flatMap(lang =>
    TASKS.map(task => taskKey({viewport, lang, task}))));
  assert.deepEqual(report.tasks.map(taskKey).sort(), taskKeys.sort(), 'incomplete or duplicate task matrix');
  const files = new Set();
  const checkImage = (image, viewport) => {
    assert.match(image.file, /^[\w-]+\.png$/);
    assert.ok(!files.has(image.file), 'duplicate review image');
    files.add(image.file);
    assert.match(image.sha256, HASH);
    const data = readFileSync(join(dirname(path), image.file));
    verifyPng(data,viewport.width,viewport.height);
    assert.equal(sha(data), image.sha256, 'review image changed');
  };
  if (local) {
    for (const row of report.stress) {
      assert.equal(row.image?.file, `stress-${row.lang}-${row.state}.png`);
      checkImage(row.image,row.viewport);
    }
    for (const row of report.refusals) {
      assert.deepEqual(row.images?.map(image => image.file),
        [`refusal-${row.lang}-before-retry.png`,`refusal-${row.lang}-recovered.png`]);
      for (const image of row.images) checkImage(image,row.viewport);
    }
  }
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
    if (task.task === 'walk' && task.status === 'ready') {
      verifyWalkGeometry(task.next?.geometry, task.viewport);
      verifyWalkGeometry(task.restored?.geometry, task.viewport);
      if (local && task.lang === 'bn' && task.viewport.width === 320 && task.viewport.scale === 200) {
        assert.equal(task.falsifiedClippedStop,true,'clipped stop falsifier missing');
      }
    }
    for (const image of task.images) checkImage(image,task.viewport);
  }
  assertLandmarks(report.landmarkLabels, local, checkImage);
  const findings = findDesignIssues(report);
  const coverage = coverageOf(report);
  assert.deepEqual(report.coverage, coverage, 'unsupported design coverage');
  const score = scoreDesign(findings);
  assert.deepEqual(report.findings, findings, 'design findings do not match the measurements');
  assert.deepEqual(report.score, score, 'unsupported design score');
  if (local && score.status !== 'blocked') {
    assert.equal(report.falsifiers.blockedLensTransition,true,'blocked transition falsifier missing');
    assert.equal(report.falsifiers.expandedForecast,true,'expanded forecast falsifier missing');
  }
  if (!allowBlocked) assert.notEqual(score.status,'blocked','S0 or unresolved S1 prevents acceptance');
  return {buildId, sourceCommit, status:score.status, lensCases:report.cases.length, taskCases:report.tasks.length,
    screenshots:files.size, score, findings, coverage, file:path, sha256:sha(bytes)};
}
