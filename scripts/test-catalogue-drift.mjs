#!/usr/bin/env node
/**
 * The satellite catalogue's drift guard.
 *
 * docs/SATELLITE-CATALOGUE.md states how many GIBS layers the vendored
 * capabilities catalogue holds. The catalogue refreshes independently of the
 * prose, so the number drifts — it read 1,332 against a 1,337-layer fixture.
 * This suite holds every layer-count claim in the document against the
 * fixture itself, and every layer the Worker measures against the fixture's
 * ids, so a refresh that renames or drops a measured layer fails here first.
 * Run: node --import ./scripts/lib/ts-resolver.mjs scripts/test-catalogue-drift.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/gibs-catalogue.json', import.meta.url), 'utf8'));
const layerIds = Object.keys(fixture.layers);
assert.equal(fixture.layerCount, layerIds.length, 'fixture layerCount must equal its own layer table');

const doc = readFileSync(new URL('../docs/SATELLITE-CATALOGUE.md', import.meta.url), 'utf8');
const claims = new Set();
for (const m of doc.matchAll(/([\d,]+)(?:-layer| layers?\b)/g)) {
  claims.add(Number(m[1].replace(/,/g, '')));
}
assert.ok(claims.size > 0, 'catalogue document must state a layer count');
for (const claim of claims) {
  assert.equal(claim, layerIds.length,
    `SATELLITE-CATALOGUE.md claims ${claim} layers but the vendored catalogue holds ${layerIds.length}`);
}

const { GIBS_CATALOGUE_LATEST } = await import('../src/gibs-catalogue.ts');
for (const id of Object.keys(GIBS_CATALOGUE_LATEST)) {
  assert.ok(layerIds.includes(id), `measured layer ${id} is absent from the vendored catalogue`);
}

console.log(`✓ Catalogue drift: document claims match the ${layerIds.length.toLocaleString('en')}-layer fixture; ${Object.keys(GIBS_CATALOGUE_LATEST).length} measured layers present.`);
