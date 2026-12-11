import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const rows=JSON.parse(readFileSync(process.argv[2]||'docs/evidence/reconciliation-2026-11-04/geometry.json','utf8'));
const phones = ['390x844:en', '390x844:bn'];
if (process.argv.includes('--include-narrow')) phones.unshift('320x568:en', '320x568:bn');
const normalCases = [...phones, '1024x768:en', '1024x768:bn', '1440x900:en', '1440x900:bn'];
function verifyMatrix(cases, expected) {
  assert.deepEqual(cases.map(g => `${g.width}x${g.height}:${g.lang}`).sort(),
    [...expected].sort(), 'rendered viewport/language matrix must be complete and unique');
}
verifyMatrix(rows, normalCases);
function verify(g) {
  assert.equal(g.overflow,false,'no horizontal page overflow');
  assert.ok(g.header.height<=48,'compact normal-text header');
  assert.ok(g.watch.bottom<=g.credit.y-4,'watch must leave the source attribution unobscured');
  const unobscured=g.map.width*g.map.height-g.watch.width*g.watch.height-g.key.width*g.key.height-g.credit.width*g.credit.height;
  assert.ok(unobscured/(g.width*g.height)>=.6,'map remains at least60% of initial viewport after edge instruments');
  assert.ok(g.readings.every(r=>!r.clipped&&r.label.includes(r.text.split('\n').at(-1))),'complete visible and accessible readings');
}
for(const row of rows)verify(row);
if (process.argv.includes('--include-narrow')) {
  const original = structuredClone(rows.find(g => g.width === 320));
  original.credit.height = 104;
  original.watch.height = 131;
  assert.throws(() => verify(original), /at least60%/, 'the original narrow credits and watch must fail the map budget');
}
const regression=structuredClone(rows[0]);regression.watch.bottom=regression.credit.y+1;
assert.throws(()=>verify(regression),/attribution/,'restoring the original attribution overlap must fail');
console.log(`✓ Rendered geometry:${normalCases.length} viewport/language cases, map≥60%, header≤48px, complete readings and attribution; original overlap falsified.`);

if(process.argv[3]) {
  const enlarged=JSON.parse(readFileSync(process.argv[3],'utf8'));
  verifyMatrix(enlarged, phones);
  function verifyEnlarged(g) {
    assert.equal(g.overflow,false,'doubled text must not overflow the page');
    assert.ok(g.header.height<=112,'doubled phone header earns at most two complete rows');
    // 248, set 7 Dec 2026 from the measured candidate (BN 241): the readings now paint in
    // Hind Siliguri instead of a system fallback (230). The stretched-row falsifier below stays at 320.
    // The 320 px Bengali AQI band needs three lines at doubled text.
    // At 390 px the existing 248 px budget still applies.
    const watchBudget = g.width === 320 ? 280 : 248;
    assert.ok(g.watch.height<=watchBudget,'doubled readings remain content-sized, without stretched empty row mates');
    assert.ok(g.credit.height<=110,'attribution keeps its separately reachable row');
    assert.ok(g.watch.bottom<=g.credit.y-4,'doubled readings cannot cover attribution');
    assert.ok(g.readings.every(r=>!r.clipped),'doubled readings cannot clip');
    assert.ok(g.readings.some(r=>/AQI/.test(r.text)),'loaded AQI is required, not only short unavailable labels');
  }
  for(const g of enlarged) verifyEnlarged(g);
  const stretched=structuredClone(enlarged[0]);stretched.watch.height=346;
  assert.throws(()=>verifyEnlarged(stretched),/content-sized/,'restoring stretched watch rows must fail');
  const narrowColumn=structuredClone(enlarged.find(g=>g.width===390&&g.lang==="bn"));
  narrowColumn.watch.height=280;
  assert.throws(()=>verifyEnlarged(narrowColumn),/content-sized/,'restoring the narrow Bengali AQI continuation must fail');
  const threeRows=structuredClone(enlarged[0]);threeRows.header.height=154;
  assert.throws(()=>verifyEnlarged(threeRows),/two complete rows/,'restoring the three-row English header must fail');
  console.log(`✓ Doubled text: ${phones.length} enlarged case(s), two-row header, content-sized readings, separate attribution and original stretched-row/three-row falsifiers.`);
}
