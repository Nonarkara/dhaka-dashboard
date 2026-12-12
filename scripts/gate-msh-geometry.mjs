// Required rendered layout gate for local and CI releases.

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createConnection, createServer } from 'node:net';
import './lib/ts-resolver.mjs';
const [
  {makePublicationFixture},
  {recordPublicationMethods, PUBLICATION_CONTRACT_VERSION},
  {SNAPSHOT_SCHEMA, validateCollage},
] = await Promise.all([
  import('./fixtures/publication-snapshot.mjs'),
  import('../src/publication-contract.ts'),
  import('../src/snapshots.ts'),
]);

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const {port} = server.address();
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}
const WRANGLER_START_MS = 60000;
const AUDIT_TIMEOUT_MS = 480000;
const RELEASE_VIEWPORTS = '320x568,390x844,1024x768,1440x900';
const archives = [
  ['dhaka-buildings', '1f843ad7746473665e9c290e746137ac'],
  ['dhaka-waterways', '74219cbf4b6d8ea7770bb3bb0da94dfe'],
];

function seedArchives(root, storage) {
  for (const [name, md5] of archives) {
    const local = join('out', name + '.pmtiles');
    const file = existsSync(local) ? local : join(root, name + '.pmtiles');
    if (file !== local) {
      const download = spawnSync('curl', ['--fail', '--silent', '--show-error',
        '--max-time', '90', '--retry', '1', '-o', file, 'https://dhaka.nonarkara.org/' + name + '.pmtiles'], {stdio: 'inherit'});
      if (download.status !== 0) throw Error('Could not fetch the pinned archive ' + name);
    }
    const bytes = readFileSync(file);
    if (bytes.subarray(0, 7).toString() !== 'PMTiles' || createHash('md5').update(bytes).digest('hex') !== md5) {
      throw Error('Pinned archive fingerprint mismatch: ' + name);
    }
    const seed = spawnSync('npx', ['wrangler', 'r2', 'object', 'put', 'dhaka-observations/tiles/' + name + '-v1.pmtiles',
      '--local', '--persist-to', storage, '--file', file], {stdio: 'inherit', timeout: 60000});
    if (seed.status !== 0) throw Error('Could not seed local R2: ' + name);
  }
}

function seedCollage(root, storage) {
  // This checkout has no collector. Seed only the disposable local bindings
  // so the browser gets the normal Worker storage/read path and typed snapshot.
  const collectedAt = new Date().toISOString();
  const data = makePublicationFixture({timestamp: collectedAt});
  const places = JSON.parse(readFileSync('public/dhaka-areas.json', 'utf8'));
  for (const district of data.districts) {
    const place = places.find(({id}) => id === district.id);
    if (!place) throw Error('Missing authored browser fixture district: ' + district.id);
    const {name, name_bn, lat, lng} = place;
    Object.assign(district, {name, name_bn, lat, lng});
  }
  validateCollage(data);
  recordPublicationMethods(data);
  const id = 'browser-design-fixture';
  const key = `snapshots/v${SNAPSHOT_SCHEMA}/${id}.json`;
  const file = join(root, 'collage-snapshot.json');
  writeFileSync(file, JSON.stringify({
    id, collectedAt, data, schemaVersion: SNAPSHOT_SCHEMA,
    publicationContractVersion: PUBLICATION_CONTRACT_VERSION,
  }));
  const commands = [
    ['d1', 'migrations', 'apply', 'dhaka-observations'],
    ['r2', 'object', 'put', 'dhaka-observations/' + key, '--file', file],
    ['d1', 'execute', 'dhaka-observations', '--command',
      `INSERT INTO snapshots (id, collected_at, object_key, schema_version, measured, total)
      VALUES ('${id}', '${collectedAt}', '${key}', ${SNAPSHOT_SCHEMA}, ${data.measured}, ${data.total});
      UPDATE collector_state SET published_id='${id}', published_at='${collectedAt}'
      WHERE name='collage';`],
  ];
  for (const command of commands) {
    const result = spawnSync('npx', ['wrangler', ...command, '--local', '--persist-to', storage], {
      stdio: 'inherit', timeout: 60000,
    });
    if (result.status !== 0) throw Error('Could not seed local collage: ' + command.slice(0, 3).join(' '));
  }
}

async function verifyRanges(port) {
  for (const [name, md5] of archives) {
    const url = 'http://localhost:' + port + '/' + name + '.pmtiles';
    const impossible = await fetch(url, {headers: {Range: 'bytes=1000000000-'}, signal: AbortSignal.timeout(10000)});
    if (impossible.status !== 416) throw Error('Out-of-range request was accepted: ' + name);
    await impossible.body?.cancel();
    const response = await fetch(url, {headers: {Range: 'bytes=0-126'}, signal: AbortSignal.timeout(10000)});
    const bytes = Buffer.from(await response.arrayBuffer());
    if (response.status !== 206 || response.headers.get('etag') !== '"' + md5 + '"' ||
        !/^bytes 0-126\/\d+$/.test(response.headers.get('content-range') || '') ||
        bytes.length !== 127 || bytes.subarray(0, 7).toString() !== 'PMTiles') {
      throw Error('Local archive range failed: ' + name + ', HTTP ' + response.status);
    }
  }
}

async function verifyCollage(port) {
  const endpoint = 'http://localhost:' + port + '/api/atlas/collage';
  const response = await fetch(endpoint, {signal: AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('Local collage fixture refused: HTTP ' + response.status);
  const data = await response.json();
  validateCollage(data);
  if (data.delivery?.snapshotId !== 'browser-design-fixture') throw Error('Wrong local collage snapshot');
}

function run(script, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: 'inherit' });
    const timeout = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`${script} timed out`));
    }, AUDIT_TIMEOUT_MS);
    child.once('exit', (code, signal) => {
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new Error(`${script} exited ${code ?? signal}`));
    });
    child.once('error', err => { clearTimeout(timeout); reject(err); });
  });
}

function waitForPort(port, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeout;
    const check = () => {
      const sock = createConnection(port, 'localhost');
      sock.on('connect', () => { sock.end(); resolve(); });
      sock.on('error', () => {
        if (Date.now() > deadline) reject(new Error(`Port ${port} not ready after ${timeout}ms`));
        else setTimeout(check, 500);
      });
    };
    check();
  });
}

async function main() {
  const [port, inspector] = await Promise.all([freePort(), freePort()]);
  mkdirSync('.wrangler', { recursive: true });
  const root = mkdtempSync(join(process.env.DHAKA_RELEASE_DIR ?? '.wrangler', 'msh-geometry-'));
  const normalDir = join(root, 'normal');
  const enlargedDir = join(root, 'enlarged');
  console.log(`[gate] Rendered evidence: ${root}`);

  const storage = join(root, 'state');
  seedArchives(root, storage);
  seedCollage(root, storage);

  // Start wrangler dev
  console.log(`[gate] Starting wrangler dev on port ${port}...`);
  const wrangler = spawn('npx', ['wrangler', 'dev', '--port', String(port), '--inspector-port', String(inspector), '--persist-to', storage], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NODE_ENV: 'development' },
  });

  wrangler.stdout?.on('data', d => process.stdout.write(`[wrangler] ${d}`));
  wrangler.stderr?.on('data', d => process.stderr.write(`[wrangler] ${d}`));

  try {
    const stopped = new Promise((_, reject) => {
      wrangler.once('error', reject);
      wrangler.once('exit', (code, signal) => reject(new Error(`Wrangler exited ${code ?? signal}`)));
    });
    await Promise.race([waitForPort(port, WRANGLER_START_MS), stopped]);
    await verifyRanges(port);
    await verifyCollage(port);
    console.log(`[gate] wrangler ready on ${port}`);

    const audit = ['--url', `http://localhost:${port}`,
      '--viewports', RELEASE_VIEWPORTS, '--lens', 'city', '--require-pinnacle', '--local-archives'];
    await run('scripts/msh-audit.mjs', [...audit, '--out', normalDir]);
    await run('scripts/msh-audit.mjs', [...audit, '--out', enlargedDir, '--enlarged']);
    await run('scripts/check-ui-geometry.mjs', [
      join(normalDir, 'geometry.json'), join(enlargedDir, 'geometry.json'), '--include-narrow',
    ]);

    const out = join(process.env.DHAKA_RELEASE_DIR ?? root, 'design-preflight');
    await run('scripts/slop-audit.mjs', ['--url', `http://localhost:${port}`,
      '--tasks-only', '--local-archives', '--gate', '--out', out]);
    console.log('[gate] ✓ All MSH geometry and task contracts passed');
  } finally {
    wrangler.kill('SIGTERM');
  }
}

main().catch(err => {
  console.error('[gate] FAILED:', err.message);
  process.exitCode = 1;
});
