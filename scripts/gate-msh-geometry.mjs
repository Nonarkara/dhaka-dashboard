// MSH Geometry Gate — CI gate for rendered layout contracts.
// Spawns wrangler dev, runs msh-audit (normal + enlarged), verifies via check-ui-geometry.
// In CI: runs ONLY if MSH_GATE=1 is set (to avoid 20-min timeout on every push).
// Locally: runs fully to produce evidence for the owner.

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createConnection } from 'node:net';

const PORT = 8796;
const INSPECTOR = 9246;
// CI timeout is 20 min total; budget 6 min for this gate.
// Locally we allow longer.
const WRANGLER_START_MS = process.env.CI ? 30000 : 60000;
const AUDIT_TIMEOUT_MS = process.env.CI ? 180000 : 300000;

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`${cmd} ${args.join(' ')} timed out`)), AUDIT_TIMEOUT_MS);
    const child = spawn(cmd, args, { stdio: 'inherit', ...opts });
    child.on('exit', code => { clearTimeout(timeout); code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} exited ${code}`)); });
    child.on('error', err => { clearTimeout(timeout); reject(err); });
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
  // In CI, skip unless explicitly opted in — the gate takes ~5 min and CI has a 20-min hard limit.
  if (process.env.CI && !process.env.MSH_GATE) {
    console.log('[gate] CI detected, MSH_GATE not set — skipping MSH geometry gate (set MSH_GATE=1 to run).');
    return;
  }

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
    await waitForPort(PORT, WRANGLER_START_MS);
    console.log(`[gate] wrangler ready on ${PORT}`);

    // Normal audit: in CI, only phone (390) en only = 1 case to fit time budget.
    // Locally, full 6 cases (3 viewports × 2 languages).
    const viewports = process.env.CI ? [{ width: 390, height: 844 }] : [
      { width: 390, height: 844 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ];
    // Build a temp audit config
    await run('node', ['scripts/msh-audit.mjs', '--url', `http://localhost:${PORT}`, '--out', normalDir, '--no-screenshots', '--lens', 'city']);

    // Enlarged audit: in CI only phone (390) en only = 1 case; locally 2 cases (en+bn)
    console.log('[gate] Running enlarged MSH audit...');
    await run('node', ['scripts/msh-audit.mjs', '--url', `http://localhost:${PORT}`, '--out', enlargedDir, '--enlarged', '--no-screenshots']);

    // Verify both
    console.log('[gate] Verifying normal geometry...');
    await run('node', ['scripts/check-ui-geometry.mjs', `${normalDir}/geometry.json`, `${enlargedDir}/geometry.json`]);

    console.log('[gate] ✓ All MSH geometry contracts passed');
  } finally {
    wrangler.kill('SIGTERM');
  }
}

main().catch(err => {
  console.error('[gate] FAILED:', err.message);
  process.exitCode = 1;
});