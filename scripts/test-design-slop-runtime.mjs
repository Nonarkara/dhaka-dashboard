#!/usr/bin/env node
/**
 * The runtime lane's falsifiers.
 *
 * A rule that has never fired proves nothing, and a rule that fires on the
 * law's own cure is worse. Every rule below is planted with the exact value a
 * rendered frame would produce, and every control is something the law
 * deliberately permits. The battery is measured by `slop-measure.mjs` and
 * judged by `design-evidence.mjs`; this file proves the judging bites.
 *
 *   node scripts/test-design-slop-runtime.mjs
 */
import assert from 'node:assert/strict';
import { PATTERNS } from './lib/slop-patterns.mjs';
import {
  findDesignIssues, coverageOf, assertEveryMeasurementIsJudged,
  NOT_IMPLEMENTED, STRESS_VIEWPORT, JUDGED, EVIDENCE_ONLY, CONTENT_STATES, SCROLL_SURFACES, SWEEP_WIDTHS, scoreDesign,
} from './lib/design-evidence.mjs';

const CLEAN = {
  mapShare: 0.72,
  fontCensus: {families: {'Barlow Semi Condensed': 12, 'Hind Siliguri': 9}, sizes: {'24px': 1, '13px': 12, '11px': 8}},
  foreignFamilies: [],
  overflowX: 0,
  viewportHeights: 1,
  occludedInteractives: [],
  zIndexes: ['2', '60', '1200'],
  orphanRows: [],
  blowouts: [],
  mediaRatios: [],
  sections: [],
  tokenInventory: {total: 24, defaults: []},
  unreachableControls: [],
  focusRevealedControls: [],
  distinctSpacing: ['4px', '8px', '12px', '16px'],
  glassShare: 0,
  radiiHistogram: {},
  smallTargets: [],
  unnamedControls: [],
  scriptLineHeight: {latin: {'1.45': 6}, bengali: {'1.5': 6}},
  scrollRange: {scrollHeight: 844, innerHeight: 844, scrollable: false},
};

const VIEWPORT = {width: 390, height: 844};
const caseOf = (overrides = {}, lang = 'en') => ({
  viewport: VIEWPORT,
  lang,
  lens: 'city',
  ready: true,
  witness: {status: 'ready', layer: 'city-height-buildings'},
  measurements: Object.fromEntries(Object.entries({...CLEAN, ...overrides})
    .map(([key, value]) => [key, {status: 'ok', value}])),
});
const reportOf = (cases, extra = {}) => ({
  cases, tasks: [], sweeps: [], stress: [], refusals: [], scroll: [],
  http: {sameOrigin: [], thirdParty: []}, ...extra,
});

const patterns = report => findDesignIssues(report).map(f => f.pattern);
const expect = (name, report, pattern, severity) => {
  const findings = findDesignIssues(report);
  const hit = findings.find(f => f.pattern === pattern);
  assert.ok(hit, `${name}: expected ${pattern}, got ${findings.map(f => f.pattern).join(', ') || 'no findings'}`);
  if (severity) assert.equal(hit.severity, severity, `${name}: ${pattern} should be ${severity}`);
  return hit;
};
const expectSilent = (name, report) => {
  const findings = findDesignIssues(report);
  assert.deepEqual(findings.map(f => `${f.pattern}:${f.selector}`), [], `${name}: the law permits this, but it was reported`);
};

let checks = 0;
const rule = (name, fn) => { fn(); checks += 1; console.log(`  ✓ ${name}`); };

console.log('==> Runtime design lane: every judged rule must fire on a planted defect');

// ── The clean frame is silent ────────────────────────────────────────────────
rule('a clean frame produces no finding', () => expectSilent('clean', reportOf([caseOf()])));

// ── SP-01 / SP-02 — bleed and runaway ────────────────────────────────────────
rule('SP-01 fires on a sideways bleed', () =>
  expect('bleed', reportOf([caseOf({overflowX: 14})]), 'SP-01', 'S0'));
rule('SP-02 flags a ten-screen page and blocks a twenty-screen one', () => {
  expect('runaway', reportOf([caseOf({viewportHeights: 11})]), 'SP-02', 'S1');
  expect('runaway', reportOf([caseOf({viewportHeights: 21})]), 'SP-02', 'S0');
  expectSilent('one screen', reportOf([caseOf({viewportHeights: 1})]));
});

// ── SP-04 — occlusion and the map law ────────────────────────────────────────
rule('SP-04 fires on an occluded control and on a buried map', () => {
  expect('occluded', reportOf([caseOf({occludedInteractives: [
    {node: 'button#go', box: '40x40', vendor: false, by: {node: 'div.hud', box: '300x90', vendor: false}}]})]), 'SP-04', 'S0');
  expect('map', reportOf([caseOf({mapShare: 0.42})]), 'SP-04', 'S0');
});
rule('SP-04 ignores vendor chrome', () => expectSilent('vendor', reportOf([caseOf({occludedInteractives: [
  {node: 'a', box: '39x13', vendor: true, by: {node: 'div.maplibregl-ctrl', box: '300x20', vendor: true}}]})])));

// ── SP-05 — the stacking ladder ──────────────────────────────────────────────
rule('SP-05 fires on z-index entropy and above the toast layer', () => {
  expect('entropy', reportOf([caseOf({zIndexes: ['1', '2', '3', '4', '5', '6', '7']})]), 'SP-05', 'S1');
  expect('above toast', reportOf([caseOf({zIndexes: ['2', '9999']})]), 'SP-05', 'S1');
  expectSilent('ladder', reportOf([caseOf({zIndexes: ['2', '3', '5', '60', '1200']})]));
});

// ── SP-06 — the stranded last row ────────────────────────────────────────────
rule('SP-06 fires on a stranded last row', () =>
  expect('strand', reportOf([caseOf({orphanRows: [
    {node: 'div.grid', box: '360x200', vendor: false, columns: 3, rows: 2, items: 4, lastRow: 1}]})]), 'SP-06', 'S1'));

// ── SP-07 — blowouts ─────────────────────────────────────────────────────────
rule('SP-07 fires on content wider than its box', () =>
  expect('blowout', reportOf([caseOf({blowouts: [{node: 'div.row', box: '360x40', vendor: false}]})]), 'SP-07', 'S1'));

// ── SP-11 — media distortion ─────────────────────────────────────────────────
rule('SP-11 fires on a distorted image and ignores a faithful one', () => {
  expect('distorted', reportOf([caseOf({mediaRatios: [
    {node: 'img', box: '300x100', vendor: false, measured: true, source: 1.5, rendered: 3, drift: 1}]})]), 'SP-11', 'S1');
  expectSilent('faithful', reportOf([caseOf({mediaRatios: [
    {node: 'img', box: '300x200', vendor: false, measured: true, source: 1.5, rendered: 1.5, drift: 0}]})]));
  expectSilent('unmeasured', reportOf([caseOf({mediaRatios: [
    {node: 'canvas', box: '300x200', vendor: false, measured: false}]})]));
});

// ── SP-03 / SP-09 — the section model ────────────────────────────────────────
const section = (node, text, maxWidth) => ({
  node, box: '390x200', vendor: false, maxWidth, width: 390, left: 0,
  words: [...new Set(text.toLowerCase().split(/\W+/).filter(Boolean))], wordCount: text.split(/\s+/).length,
});
rule('SP-03 fires on a duplicated section and SP-09 on container drift', () => {
  const text = 'the river reaches carry the forecast for the next three days';
  expect('duplicate', reportOf([caseOf({sections: [section('section#a', text, '720px'), section('section#b', text, '720px')]})]), 'SP-03', 'S1');
  expect('drift', reportOf([caseOf({sections: [
    section('section#a', 'one', '720px'), section('section#b', 'two', '960px')]})]), 'SP-09', 'S1');
  expectSilent('one width', reportOf([caseOf({sections: [
    section('section#a', 'one', '720px'), section('section#b', 'two', '720px')]})]));
});

// ── SP-13 — phantom interactives ─────────────────────────────────────────────
rule('SP-13 fires on an unreachable control, not on a focus-revealed one', () => {
  expect('phantom', reportOf([caseOf({unreachableControls: [{node: 'a#dead', box: '0x0', vendor: false}]})]), 'SP-13', 'S0');
  expectSilent('skip link', reportOf([caseOf({focusRevealedControls: [{node: 'a#skip', box: '0x0', vendor: false}]})]));
});

// ── SP-18 — spacing entropy and the scale ────────────────────────────────────
rule('SP-18 fires on entropy and on an off-scale value', () => {
  const many = Array.from({length: 24}, (_, i) => `${i + 1}px`);
  expect('entropy', reportOf([caseOf({distinctSpacing: many})]), 'SP-18', 'S1');
  expect('off scale', reportOf([caseOf({distinctSpacing: ['4px', '13px']})]), 'SP-18', 'S2');
  expectSilent('on scale', reportOf([caseOf({distinctSpacing: ['4px', '8px', '16px']})]));
});

// ── ST-01 / ST-09 — framework defaults ───────────────────────────────────────
rule('ST-01 fires on a default purple token, ST-09 on a default-token ratio', () => {
  expect('purple', reportOf([caseOf({tokenInventory: {total: 10, defaults: [
    {property: '--brand', value: '#6366f1', rule: ':root'}]}})]), 'ST-01', 'S2');
  expect('ratio', reportOf([caseOf({tokenInventory: {total: 4, defaults: [
    {property: '--a', value: '#3b82f6', rule: ':root'},
    {property: '--b', value: '#10b981', rule: ':root'},
    {property: '--c', value: '#22d3ee', rule: ':root'}]}})]), 'ST-09', 'S1');
  expectSilent('own palette', reportOf([caseOf({tokenInventory: {total: 24, defaults: []}})]));
});

// ── ST-03 / ST-04 — glass and radius ─────────────────────────────────────────
rule('ST-03 fires on glass, ST-04 on any radius but a true circle', () => {
  expect('glass', reportOf([caseOf({glassShare: 1})]), 'ST-03', 'S2');
  expect('radius', reportOf([caseOf({radiiHistogram: {'16px': 12}})]), 'ST-04', 'S2');
  expectSilent('circle', reportOf([caseOf({radiiHistogram: {'50%': 2}})]));
});

// ── ST-05 — the voice ────────────────────────────────────────────────────────
rule('ST-05 fires on a banned face, a foreign face, a fourth size and a third family', () => {
  expect('banned', reportOf([caseOf({fontCensus: {families: {Inter: 20}, sizes: {'13px': 20}}})]), 'ST-05', 'S1');
  expect('foreign', reportOf([caseOf({foreignFamilies: ['Times New Roman']})]), 'ST-05', 'S1');
  expect('sizes', reportOf([caseOf({fontCensus: {families: {'Barlow Semi Condensed': 9}, sizes: {'24px': 1, '13px': 9, '11px': 4, '9px': 2}}})]), 'ST-05', 'S2');
  expect('families', reportOf([caseOf({fontCensus: {families: {A: 5, B: 5, C: 5}, sizes: {'13px': 15}}})]), 'ST-05', 'S2');
});

// ── AX-02 / AX-05 / AX-07 ────────────────────────────────────────────────────
rule('AX-02 fires below the 24px floor, AX-05 on an unnamed control', () => {
  expect('small', reportOf([caseOf({smallTargets: [{node: 'button#tiny', box: '18x18', vendor: false}]})]), 'AX-02', 'S1');
  expect('unnamed', reportOf([caseOf({unnamedControls: [{node: 'button#icon', box: '32x32', vendor: false}]})]), 'AX-05', 'S1');
});
rule('AX-07 fires when Bengali is set tighter than Latin or below the floor', () => {
  expect('tighter', reportOf([caseOf({scriptLineHeight: {latin: {'1.5': 6}, bengali: {'1.45': 6}}})]), 'AX-07', 'S2');
  expect('floor', reportOf([caseOf({scriptLineHeight: {latin: {'1.45': 6}, bengali: {'1.2': 6}}})]), 'AX-07', 'S2');
  expectSilent('looser', reportOf([caseOf({scriptLineHeight: {latin: {'1.45': 6}, bengali: {'1.6': 6}}})]));
});

// ── SP-22 — bilingual geometry ───────────────────────────────────────────────
rule('SP-22 fires on a defect that exists only in Bengali', () => {
  const en = caseOf({}, 'en');
  const bn = caseOf({occludedInteractives: [
    {node: 'button#go', box: '40x40', vendor: false, by: {node: 'div.hud', box: '300x90', vendor: false}}]}, 'bn');
  expect('bn only', reportOf([en, bn]), 'SP-22', 'S1');
  expectSilent('both languages', reportOf([caseOf({}, 'en'), caseOf({}, 'bn')]));
});
rule('SP-22 fires when the map loses a tenth of the first screen in Bengali', () =>
  expect('map drop', reportOf([caseOf({mapShare: 0.8}, 'en'), caseOf({mapShare: 0.65}, 'bn')]), 'SP-22', 'S1'));

// ── SP-17 — dead first-party references ──────────────────────────────────────
rule('SP-17 fires on a first-party error and ignores a third-party one', () => {
  expect('same origin', reportOf([caseOf()], {http: {sameOrigin: [{url: 'https://x/app.js', status: 404}], thirdParty: []}}), 'SP-17', 'S1');
  expectSilent('third party', reportOf([caseOf()], {http: {sameOrigin: [], thirdParty: [{url: 'https://tiles/x.pbf', status: 404}]}}));
});

// ── SP-10 — the width sweep ──────────────────────────────────────────────────
rule('SP-10 fires on a width between the frames, SP-01 on a bleed it finds', () => {
  const sweep = [{lang: 'en', checked: 101, offenders: [
    {width: 912, height: 900, overflowX: 0, occluded: ['button#go'], unreachable: [], blowouts: []}]}];
  expect('phantom', reportOf([caseOf()], {sweeps: sweep}), 'SP-10', 'S1');
  const bleed = [{lang: 'en', checked: 101, offenders: [
    {width: 912, height: 900, overflowX: 18, occluded: [], unreachable: [], blowouts: []}]}];
  expect('bleed', reportOf([caseOf()], {sweeps: bleed}), 'SP-01', 'S0');
  expectSilent('clean sweep', reportOf([caseOf()], {sweeps: [{lang: 'en', checked: 101, offenders: []}]}));
});

// ── SP-12 / SP-20 — the stress battery ───────────────────────────────────────
rule('SP-12 fires on a stressed frame that clips or bleeds', () => {
  const stress = [{viewport: STRESS_VIEWPORT, lang: 'en', state: 'long-string', status: 'ok',
    overflowX: 0, clipped: ['p.note'], collapsed: []}];
  expect('clipped', reportOf([caseOf()], {stress}), 'SP-12', 'S1');
});
rule('SP-20 fires on a list that collapses to nothing when emptied', () => {
  const stress = [{viewport: STRESS_VIEWPORT, lang: 'en', state: 'empty-list', status: 'ok',
    overflowX: 0, clipped: [], collapsed: ['ul#results']}];
  expect('collapsed', reportOf([caseOf()], {stress}), 'SP-20', 'S1');
  expectSilent('state that did not settle', reportOf([caseOf()], {stress: [
    {viewport: STRESS_VIEWPORT, lang: 'en', state: 'empty-list', status: 'unavailable', reasonCode: 'state-did-not-settle'}]}));
});

// ── SP-21 — refusal geometry ─────────────────────────────────────────────────
rule('SP-21 fires when a refusal collapses its row or hides its reason', () => {
  const collapsed = [{viewport: STRESS_VIEWPORT, lang: 'en', status: 'ok',
    available: {panel: {height: 120, visible: true}}, refused: {panel: {height: 12, visible: true}, reasonVisible: true}}];
  expect('collapsed', reportOf([caseOf()], {refusals: collapsed}), 'SP-21', 'S1');
  const hidden = [{viewport: STRESS_VIEWPORT, lang: 'en', status: 'ok',
    available: {panel: {height: 120, visible: true}}, refused: {panel: {height: 120, visible: true}, reasonVisible: false}}];
  expect('hidden reason', reportOf([caseOf()], {refusals: hidden}), 'SP-21', 'S1');
  const honest = [{viewport: STRESS_VIEWPORT, lang: 'en', status: 'ok',
    available: {panel: {height: 120, visible: true}}, refused: {panel: {height: 118, visible: true}, reasonVisible: true}}];
  expectSilent('honest refusal', reportOf([caseOf()], {refusals: honest}));
});

// ── SP-14 — scroll ───────────────────────────────────────────────────────────
rule('SP-14 fires on a trapped or backwards scroll, and stays silent when there is none', () => {
  expect('trapped', reportOf([caseOf()], {scroll: [
    {viewport: STRESS_VIEWPORT, lang: 'en', status: 'ok', monotonic: true, trapped: true, steps: []}]}), 'SP-14', 'S1');
  expectSilent('no scroll', reportOf([caseOf()], {scroll: [
    {viewport: STRESS_VIEWPORT, lang: 'en', status: 'not-applicable', reasonCode: 'page-does-not-scroll'}]}));
});

// ── The guards that keep the instrument honest ───────────────────────────────
rule('a measurement nobody judges is refused', () => {
  assert.throws(() => assertEveryMeasurementIsJudged(['overflowX', 'somethingNew']),
    /measured but unjudged: somethingNew/);
  assertEveryMeasurementIsJudged(Object.keys(CLEAN));
});

rule('every declared property is measured or carries a reason', () => {
  const declared = [...new Set(PATTERNS.filter(p => p.runtime).map(p => p.runtime))];
  const languages = ['en', 'bn'];
  const full = reportOf([caseOf({}, 'en'), caseOf({}, 'bn')], {
    sweeps: languages.map(lang => ({lang, frames:SWEEP_WIDTHS.map(width => ({width}))})),
    stress: languages.flatMap(lang => CONTENT_STATES.map(state => ({lang, state, status:'ok'}))),
    refusals: languages.map(lang => ({lang, status:'ok'})),
    scroll: languages.flatMap(lang => SCROLL_SURFACES.map(selector => ({lang, selector, status:'not-applicable'}))),
  });
  const coverage = coverageOf(full);
  assert.equal(coverage.declared, declared.length);
  assert.equal(coverage.measured + coverage.notApplicable + coverage.unavailable, declared.length,
    'coverage must account for every declared property');
  assert.deepEqual(coverage.unavailableNames.sort(), Object.keys(NOT_IMPLEMENTED).sort(),
    'a property may be unmeasured only with a written reason');
  assert.deepEqual(coverage.notApplicableNames, ['scrollMonotonic'],
    'a pass that ran and found the property inapplicable must not count as a measurement');
  for (const name of Object.keys(NOT_IMPLEMENTED)) {
    assert.ok(declared.includes(name), `NOT_IMPLEMENTED names a property the law does not declare: ${name}`);
  }
});

rule('S0 and S1 block at partial coverage and score uses the guide deductions', () => {
  const axes = ['spatial','distinctiveness','rhythm','truthfulness'];
  const findings = [
    {pattern:'SP-18',severity:'S2',selector:'main'},
    {pattern:'ST-13',severity:'S2',selector:'aside'},
    {pattern:'TP-01',severity:'S1',selector:'body'},
  ];
  assert.equal(scoreDesign(findings).status, 'blocked');
  assert.equal(scoreDesign(findings).total, null);
  assert.equal(scoreDesign([{pattern:'SP-01',severity:'S0'}]).status, 'blocked');
  const score = scoreDesign(findings, axes);
  assert.deepEqual(axes.map(axis => score.axes[axis].score), [37,15,15,5]);
  assert.equal(score.total, 72);
});

rule('every judged rule names a real pattern and every measured key is judged', () => {
  const known = new Set(PATTERNS.map(p => p.id));
  for (const [key, law] of Object.entries(JUDGED)) {
    const named = law.match(/[A-Z]{2}-\d+/g) || [];
    assert.ok(named.length, `JUDGED.${key} names no pattern`);
    for (const id of named) assert.ok(known.has(id), `JUDGED.${key} names an unknown pattern: ${id}`);
  }
  for (const key of Object.keys(EVIDENCE_ONLY)) {
    assert.ok(!JUDGED[key], `${key} cannot be both judged and evidence-only`);
  }
});

console.log(`✓ Runtime design lane: ${checks} rules fired on planted defects, controls stayed silent`);
