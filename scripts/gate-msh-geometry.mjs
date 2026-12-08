// Required rendered layout gate for local and CI releases.

import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { createConnection } from 'node:net';

const PORT = 8796;
const INSPECTOR = 9246;
const WRANGLER_START_MS = 60000;
const AUDIT_TIMEOUT_MS = 360000;
const RELEASE_VIEWPORTS = '390x844,1024x768,1440x900';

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
  const occupied = await new Promise(resolve => {
    const socket = createConnection(PORT, 'localhost');
    socket.once('connect', () => { socket.end(); resolve(true); });
    socket.once('error', error => resolve(error.code !== 'ECONNREFUSED'));
  });
  if (occupied) throw new Error(`Port ${PORT} is already occupied`);
  mkdirSync('.wrangler', { recursive: true });
  const root = mkdtempSync(join(process.env.DHAKA_RELEASE_DIR ?? '.wrangler', 'msh-geometry-'));
  const normalDir = join(root, 'normal');
  const enlargedDir = join(root, 'enlarged');
  console.log(`[gate] Rendered evidence: ${root}`);

  // Start wrangler dev
  console.log(`[gate] Starting wrangler dev on port ${PORT}...`);
  const wrangler = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(INSPECTOR)], {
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
    await Promise.race([waitForPort(PORT, WRANGLER_START_MS), stopped]);
    console.log(`[gate] wrangler ready on ${PORT}`);

    const audit = ['--url', `http://localhost:${PORT}`, '--no-screenshots',
      '--viewports', RELEASE_VIEWPORTS, '--lens', 'city'];
    await run('scripts/msh-audit.mjs', [...audit, '--out', normalDir]);
    await run('scripts/msh-audit.mjs', [...audit, '--out', enlargedDir, '--enlarged']);
    await run('scripts/check-ui-geometry.mjs', [
      join(normalDir, 'geometry.json'), join(enlargedDir, 'geometry.json'),
    ]);

    console.log('[gate] ✓ All MSH geometry contracts passed');
  } finally {
    wrangler.kill('SIGTERM');
  }
}

main().catch(err => {
  console.error('[gate] FAILED:', err.message);
  process.exitCode = 1;
});
