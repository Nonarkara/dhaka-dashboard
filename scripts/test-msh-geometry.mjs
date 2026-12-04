// MSH Geometry Gate — CI gate for rendered layout contracts.
// Spawns wrangler dev, runs msh-audit (normal + enlarged), verifies via check-ui-geometry.

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';

const PORT = 8796;
const INSPECTOR = 9246;
const TIMEOUT_MS = 300000; // 5 minutes for the full suite

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', ...opts });
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} exited ${code}`)));
    child.on('error', reject);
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
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const normalDir = `docs/evidence/msh-gate-${stamp}-normal`;
  const enlargedDir = `docs/evidence/msh-gate-${stamp}-enlarged`;

  mkdirSync(normalDir, { recursive: true });
  mkdirSync(enlargedDir, { recursive: true });

  // Start wrangler dev
  console.log(`[gate] Starting wrangler dev on port ${PORT}...`);
  const wrangler = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(INSPECTOR)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NODE_ENV: 'development' },
  });

  wrangler.stdout?.on('data', d => process.stdout.write(`[wrangler] ${d}`));
  wrangler.stderr?.on('data', d => process.stderr.write(`[wrangler] ${d}`));

  try {
    await waitForPort(PORT, 60000);
    console.log(`[gate] wrangler ready on ${PORT}`);

    // Normal audit (6 cases: 3 viewports × 2 languages)
    console.log('[gate] Running normal MSH audit...');
    await run('node', ['scripts/msh-audit.mjs', '--url', `http://localhost:${PORT}`, '--out', normalDir, '--no-screenshots']);

    // Enlarged audit (2 cases: 390x844 × 2 languages)
    console.log('[gate] Running enlarged MSH audit...');
    await run('node', ['scripts/msh-audit.mjs', '--url', `http://localhost:${PORT}`, '--out', enlargedDir, '--enlarged', '--no-screenshots']);

    // Verify both
    console.log('[gate] Verifying normal geometry...');
    await run('node', ['scripts/check-ui-geometry.mjs', `${normalDir}/geometry.json`, `${enlargedDir}/geometry.json`]);

    console.log('[gate] ✓ All MSH geometry contracts passed');
  } finally {
    wrangler.kill('SIGTERM');
    // Cleanup temp dirs if you want, or leave for inspection
  }
}

main().catch(err => {
  console.error('[gate] FAILED:', err.message);
  process.exitCode = 1;
});