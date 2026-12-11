import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const data=read('public/data/city-height-buildings.geojson'),register=read('public/data/skyline-coverage.json');
const lookup = read('public/data/building-matches-v1.json');
assert.equal(lookup.archiveEtag,'1f843ad7746473665e9c290e746137ac');
const ids = Object.values(lookup.matches);
assert.equal(new Set(ids).size, ids.length, 'archive feature IDs have one reviewed owner');
assert.deepEqual([...Object.keys(lookup.matches), ...Object.keys(lookup.excluded)].sort(),
  data.features.map(f=>f.id).sort(), 'every captured feature has an audited disposition');
assert.equal(lookup.matches['relation/12770867'],109644553);

assert.equal(register.sourceHeightFootprints,data.features.length);
assert.equal(register.captureAreas.length,data.metadata.inputs.length);
assert.equal(register.capturedAt,data.metadata.retrieved_at);
assert.equal(register.methods.osmHeightTag+register.methods.publishedProjectHeight,data.features.length);
assert.equal(register.heightConflicts[0].osmHeightM,120);
assert.equal(register.review.candidates.length,10);
assert.equal(register.review.newGeometryImported,0);
for(const c of register.review.candidates){
 assert.ok(['usable','conflicting','insufficient-evidence'].includes(c.classification));
 assert.ok(/^https:\/\//.test(c.sourceUrl)&&c.finding.length>30);
 assert.ok(!('coordinates' in c)&&!('geometry' in c),'source review cannot create guessed pins');
 if(c.classification==='insufficient-evidence')assert.equal(c.heightM,null);
 if(c.existingFeatureId)assert.ok(data.features.some(f=>f.id===c.existingFeatureId&&f.properties.height_m===c.heightM));
}
console.log('✓ Skyline register: source counts/methods/conflicts preserved; ten bounded findings, no guessed geometry or height.');
