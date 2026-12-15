#!/usr/bin/env node
/**
 * The named-constants guard.
 *
 * src/constants.ts is the single source for cache lifetimes, the HSTS year,
 * staleness windows and the Bangladesh time offsets. This suite fails if a
 * literal copy of one of those values re-enters the consuming files — the
 * drift that made "31536000" appear in five places with no owner. Scope is
 * the extracted set; one-off per-call timeouts stay at their call sites.
 * Run: node --import ./scripts/lib/ts-resolver.mjs scripts/test-constants.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const C = await import('../src/constants.ts');
assert.equal(C.IMMUTABLE_CACHE_SECONDS, 31536000);
assert.equal(C.HSTS_MAX_AGE_SECONDS, 31536000);
assert.equal(C.API_CACHE_TTL_SECONDS, 60);
assert.equal(C.API_S_MAXAGE_SECONDS, 300);
assert.equal(C.API_STALE_WHILE_REVALIDATE_SECONDS, 600);
assert.equal(C.INCOMPLETE_CACHE_TTL_MS, 60000);
assert.equal(C.ONE_HOUR_MS, 3600000);
assert.equal(C.SIX_HOURS_MS, 6 * 3600000);
assert.equal(C.DAY_MS, 86400000);
assert.equal(C.BDT_OFFSET_SECONDS, 21600);
assert.equal(C.BDT_OFFSET_MS, 21600000);
assert.equal(C.MAX_CURRENT_AGE_MS, 3 * 3600000);
assert.equal(C.MAX_CURRENT_FUTURE_MS, 15 * 60000);
assert.deepEqual({ ...C.RATE_LIMIT_CONFIG }, { limit: 600, windowSeconds: 60, scope: 'dhaka-api' });

const word = n => new RegExp(`\\b${n}\\b`);
const srcFiles = [];
const walk = dir => {
  for (const entry of readdirSync(new URL(`../src/${dir}`, import.meta.url), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(rel);
    else if (entry.name.endsWith('.ts') && rel !== 'constants.ts') srcFiles.push(rel);
  }
};
walk('');
for (const file of srcFiles) {
  const text = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  for (const literal of [31536000, 86400000, 3600000]) {
    assert.ok(!word(literal).test(text), `${file} reintroduces the literal ${literal} — import it from constants.ts`);
  }
}
for (const file of ['index.ts', 'instruments.ts']) {
  const text = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  assert.ok(!word(60000).test(text), `${file} reintroduces the incomplete-cache TTL literal`);
}
{
  const text = readFileSync(new URL('../src/current-model.ts', import.meta.url), 'utf8');
  assert.ok(!word(21600).test(text), 'current-model.ts reintroduces the BDT offset literal');
  assert.ok(text.includes('BDT_OFFSET_SECONDS') && text.includes('MAX_CURRENT_AGE_MS'),
    'current-model.ts must validate through the named constants');
}
{
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('BST_OFFSET_MS') && app.includes('BST_OFFSET_HOURS'), 'app.js must name the BST offset');
  assert.ok(!app.includes('+ 6 * 3600000') && !app.includes('hh - 6,'), 'app.js sun math must use the named BST offset');
}

console.log('✓ Constants: named values single-sourced in src/constants.ts; no extracted literal remains in consuming files.');
