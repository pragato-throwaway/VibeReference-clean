import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import * as request from 'supertest';
import { createStaticServer } from './static-server';

export interface TestClient {
  post(path: string): request.Test;
  get(path: string): request.Test;
  patch(path: string): request.Test;
  put(path: string): request.Test;
  delete(path: string): request.Test;
  close(): Promise<void>;
}

/**
 * `supertest` is CommonJS: under Vitest's ESM interop the namespace import is a
 * module object whose callable lives on `.default`, while under plain CJS the
 * namespace itself is callable. Normalize both into one callable factory.
 */
type SuperTestFn = (app: unknown) => request.SuperTest<request.Test>;
const agent: SuperTestFn = (
  typeof request === 'function' ? request : (request as unknown as { default: SuperTestFn }).default
) as SuperTestFn;

// Deployed mode: hit a real URL over HTTP
class RemoteClient implements TestClient {
  constructor(private baseUrl: string) {}
  post(path: string) { return agent(this.baseUrl).post(path); }
  get(path: string) { return agent(this.baseUrl).get(path); }
  patch(path: string) { return agent(this.baseUrl).patch(path); }
  put(path: string) { return agent(this.baseUrl).put(path); }
  delete(path: string) { return agent(this.baseUrl).delete(path); }
  async close() {}
}

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const EXPORT_DIR = path.join(PROJECT_ROOT, 'out');

/**
 * Local mode: produce the app's real production output (`next build` with
 * `output: "export"`) and serve it over HTTP on an ephemeral port — the same
 * way it is served in production. There is no database or external service to
 * mock: all content is read from `content/*.md` at build time.
 */
class LocalClient implements TestClient {
  private server: http.Server | null = null;

  async init() {
    this.build();
    this.server = createStaticServer(EXPORT_DIR);
    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject);
      // Port 0 => OS assigns a free port; supertest reads it off the server.
      this.server!.listen(0, '127.0.0.1', () => resolve());
    });
  }

  /** Build the static export unless a usable one already exists. */
  private build() {
    if (fs.existsSync(path.join(EXPORT_DIR, 'index.html')) && !process.env.TEST_FORCE_BUILD) {
      console.log('[test] Reusing existing static export in ./out');
      return;
    }
    console.log('[test] Building static export (next build)...');
    execFileSync(process.execPath, [path.join(PROJECT_ROOT, 'node_modules', 'next', 'dist', 'bin', 'next'), 'build'], {
      cwd: PROJECT_ROOT,
      stdio: 'inherit',
      env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' },
    });
    if (!fs.existsSync(path.join(EXPORT_DIR, 'index.html'))) {
      throw new Error(`Build finished but no export found at ${EXPORT_DIR}/index.html`);
    }
  }

  private target() {
    if (!this.server) throw new Error('LocalClient not initialized — call init() first');
    return this.server;
  }

  post(path: string) { return agent(this.target()).post(path); }
  get(path: string) { return agent(this.target()).get(path); }
  patch(path: string) { return agent(this.target()).patch(path); }
  put(path: string) { return agent(this.target()).put(path); }
  delete(path: string) { return agent(this.target()).delete(path); }

  async close() {
    if (!this.server) return;
    const server = this.server;
    this.server = null;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

export async function createClient(): Promise<TestClient> {
  const appUrl = process.env.APP_URL;
  if (appUrl) {
    console.log(`[test] Running against deployed app: ${appUrl}`);
    return new RemoteClient(appUrl.replace(/\/+$/, ''));
  }
  console.log('[test] Running locally with in-memory mocks');
  const client = new LocalClient();
  await client.init();
  return client;
}
