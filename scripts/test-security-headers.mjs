import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import ts from 'typescript';
import {createRequire} from 'node:module';

const nativeRequire = createRequire(import.meta.url);
const realFetch = globalThis.fetch;

// Same worker-loading pattern as test-data-behavior: transpile src/ on the
// fly and invoke fetch() directly, so the headers under test are the headers
// production serves.
function loadWorker(fetcher) {
  globalThis.fetch = fetcher;
  const modules = new Map();
  const resolveRel = (dir, spec) => {
    const parts = (dir ? dir.split('/') : []).concat(spec.split('/'));
    const out = [];
    for (const p of parts) {
      if (p === '.' || p === '') continue;
      if (p === '..') out.pop(); else out.push(p);
    }
    return out.join('/').replace(/\.js$/, '');
  };
  function load(name) {
    if (modules.has(name)) return modules.get(name);
    const source = readFileSync(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
    const js = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
    const module = {exports: {}};
    modules.set(name, module.exports);
    const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '';
    new Function('require', 'module', 'exports', js)(
      path => path.startsWith('.') ? load(resolveRel(dir, path)) : nativeRequire(path),
      module, module.exports,
    );
    return module.exports;
  }
  return load('index').default;
}

const ORIGIN = 'https://dhaka.nonarkara.org';
const assetEnv = (fetchImpl) => ({
  ASSETS: {fetch: fetchImpl ?? ((input) => {
    const path = String(input instanceof Request ? input.url : input);
    // The real ASSETS store has no /api/ files: an unknown API path falls
    // through to the asset store and comes back 404 there.
    if (new URL(path).pathname.startsWith('/api/')) return new Response('not found', {status: 404});
    return new Response('<!doctype html><title>x</title>', {headers: {'content-type': 'text/html'}});
  })},
});

const expect = async (response, path) => {
  const h = response.headers;
  const csp = h.get('content-security-policy') || '';
  assert.equal(h.get('x-frame-options'), 'DENY', `${path}: x-frame-options`);
  assert.equal(h.get('x-content-type-options'), 'nosniff', `${path}: nosniff`);
  assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin', `${path}: referrer-policy`);
  assert.ok((h.get('permissions-policy') || '').includes('geolocation=()'), `${path}: permissions-policy`);
  assert.ok(csp.length > 0, `${path}: content-security-policy`);
  assert.ok(csp.includes("frame-ancestors 'none'"), `${path}: frame-ancestors`);
  assert.ok(csp.includes("base-uri 'self'"), `${path}: base-uri`);
  assert.ok(csp.includes("object-src 'none'"), `${path}: object-src`);
  assert.ok(csp.includes("script-src 'self'"), `${path}: script-src keeps 'self'`);
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), `${path}: script-src must not allow unsafe-inline`);
  assert.ok(!/script-src[^;]*unsafe-eval/.test(csp), `${path}: script-src must not allow unsafe-eval`);
  assert.equal(h.get('strict-transport-security'), 'max-age=31536000', `${path}: HSTS`);
  assert.ok((h.get('vary') || '').toLowerCase().includes('origin'), `${path}: Vary: Origin`);
  return csp;
};

try {
  // ── 1. API responses: exact-origin CORS, never a wildcard ────────────────
  let worker = loadWorker(async () => { throw new Error('offline'); });
  const api = await worker.fetch(new Request(`${ORIGIN}/api/atlas/buildings`), assetEnv());
  assert.equal(api.status, 503, 'buildings route answers reason-coded 503 without a tile store');
  const apiCsp = await expect(api, '/api/atlas/buildings');
  assert.equal(api.headers.get('access-control-allow-origin'), ORIGIN, 'API ACAO is the exact origin');
  assert.notEqual(api.headers.get('access-control-allow-origin'), '*', 'API never grants the wildcard');

  const badQuery = await worker.fetch(new Request(`${ORIGIN}/api/atlas/history?place=UPPER%20CASE!`), assetEnv());
  assert.equal(badQuery.status, 400, 'invalid query answers 400');
  await expect(badQuery, '/api/atlas/history (400)');

  // ── 2. Static documents: the CSP a browser enforces on the page ──────────
  const doc = await worker.fetch(new Request(`${ORIGIN}/index.html`), assetEnv());
  assert.equal(doc.status, 200, 'asset fallback passes the status through');
  const docCsp = await expect(doc, '/index.html');
  assert.equal(doc.headers.get('access-control-allow-origin'), ORIGIN, 'document ACAO is the exact origin');

  // The one inline script in the project is research.html's language swap.
  // The test recomputes its hash from the file, so editing that script
  // without updating the CSP fails here instead of failing in a browser.
  const research = readFileSync(new URL('../public/research.html', import.meta.url), 'utf8');
  const inline = [...research.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(inline.length, 1, 'research.html carries exactly one inline script');
  const hash = 'sha256-' + createHash('sha256').update(inline[0][1]).digest('base64');
  assert.ok(docCsp.includes(hash), `document CSP must carry ${hash} for research.html's inline script`);
  assert.ok(apiCsp.includes(hash), 'API CSP and document CSP are the same policy');

  // The other two pages must stay free of inline scripts, or they would be
  // blocked by this same policy with no hash of their own.
  for (const page of ['index.html', 'parliament-reference.html']) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), 'utf8');
    const bare = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)];
    assert.equal(bare.length, 0, `${page} must not gain an inline script without a CSP hash`);
  }

  // ── 3. Preflight: exact origin, no wildcard ──────────────────────────────
  const preflight = await worker.fetch(new Request(`${ORIGIN}/api/atlas/watch`, {method: 'OPTIONS'}), assetEnv());
  assert.equal(preflight.status, 204, 'preflight answers 204');
  assert.equal(preflight.headers.get('access-control-allow-origin'), ORIGIN, 'preflight ACAO is the exact origin');
  assert.notEqual(preflight.headers.get('access-control-allow-origin'), '*', 'preflight never grants the wildcard');
  await expect(preflight, 'OPTIONS');

  // ── 4. The error path carries the same headers ──────────────────────────
  const boom = loadWorker(async () => { throw new Error('offline'); });
  const failed = await boom.fetch(new Request(`${ORIGIN}/no-such-route`), assetEnv(() => { throw new Error('asset store down'); }));
  assert.equal(failed.status, 500, 'an asset-store throw becomes a reason-coded 500');
  assert.equal((await failed.json()).reasonCode, 'handler-failed', 'the 500 is machine-readable');
  await expect(failed, 'handler-failed (500)');

  // ── 5. Tile Range passthrough keeps its deliberate wildcard ──────────────
  // The tile CORS grant is a recorded decision: the archives are public and
  // Range requests need it. Baseline hardening must still land on top.
  const bucket = {
    head: async () => ({size: 1024, httpEtag: '"etag"'}),
    get: async () => null,
  };
  const tileWorker = loadWorker(async () => { throw new Error('offline'); });
  const tile = await tileWorker.fetch(
    new Request(`${ORIGIN}/dhaka-buildings.pmtiles`, {method: 'HEAD'}),
    {...assetEnv(), OBSERVATION_ARCHIVE: bucket},
  );
  assert.equal(tile.status, 200, 'tile HEAD answers from the store');
  assert.equal(tile.headers.get('access-control-allow-origin'), '*', 'tile CORS wildcard is the recorded decision');
  assert.equal(tile.headers.get('x-content-type-options'), 'nosniff', 'tile responses still gain nosniff');
  assert.equal(tile.headers.get('strict-transport-security'), 'max-age=31536000', 'tile responses still gain HSTS');

  // ── 6. No response path escapes the policy ──────────────────────────────
  const missing = await worker.fetch(new Request(`${ORIGIN}/api/atlas/does-not-exist`), assetEnv());
  assert.ok(missing.status >= 400, 'an unknown API route is a 4xx, not a page');
  await expect(missing, 'unknown API route');

  console.log('✓ test-security-headers.mjs passed: every response path carries the security headers.');
} finally {
  globalThis.fetch = realFetch;
}
