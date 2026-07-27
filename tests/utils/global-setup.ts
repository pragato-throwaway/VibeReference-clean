import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const EXPORT_DIR = path.join(PROJECT_ROOT, 'out');
const NEXT_BIN = path.join(PROJECT_ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');

/**
 * Local mode only: build the static export once for the whole run so that
 * individual spec files just boot a server over the existing ./out directory.
 * In deployed mode (APP_URL set) this is a no-op.
 */
export async function setup() {
  if (process.env.APP_URL) {
    console.log(`[test] APP_URL set — skipping local build (${process.env.APP_URL})`);
    return;
  }

  const alreadyBuilt = fs.existsSync(path.join(EXPORT_DIR, 'index.html'));
  if (alreadyBuilt && !process.env.TEST_FORCE_BUILD) {
    console.log('[test] Reusing existing static export in ./out');
    return;
  }

  console.log('[test] Building static export for local mode (next build)...');
  execFileSync(process.execPath, [NEXT_BIN, 'build'], {
    cwd: PROJECT_ROOT,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' },
  });

  if (!fs.existsSync(path.join(EXPORT_DIR, 'index.html'))) {
    throw new Error(`Build finished but no export found at ${EXPORT_DIR}/index.html`);
  }
}
