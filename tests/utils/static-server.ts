import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function contentType(filePath: string): string {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function isFile(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

/**
 * Resolve a request pathname to a file inside the export directory, using the
 * same "clean URL" conventions static hosts (S3/CloudFront, nginx, `serve`) use
 * for a Next.js `output: "export"` build:
 *   /                    -> index.html
 *   /frontend            -> frontend.html  | frontend/index.html
 *   /ai-models/claude    -> ai-models/claude.html
 *   /_next/static/x.css  -> _next/static/x.css
 */
function resolveFile(rootDir: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  // Normalize and refuse to escape the export root (path traversal guard).
  const relative = path.posix.normalize(decoded).replace(/^\/+/, '');
  const absolute = path.resolve(rootDir, relative);
  if (absolute !== rootDir && !absolute.startsWith(rootDir + path.sep)) return null;

  const candidates = relative === ''
    ? [path.join(rootDir, 'index.html')]
    : [absolute, `${absolute}.html`, path.join(absolute, 'index.html')];

  for (const candidate of candidates) {
    if (isFile(candidate)) return candidate;
  }
  return null;
}

/** Serves a Next.js static export directory over HTTP, like production hosting. */
export function createStaticServer(rootDir: string): http.Server {
  return http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    const filePath = resolveFile(rootDir, pathname);

    if (!filePath) {
      const notFoundPage = path.join(rootDir, '404.html');
      if (isFile(notFoundPage)) {
        res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
        res.end(fs.readFileSync(notFoundPage));
      } else {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
      }
      return;
    }

    const body = fs.readFileSync(filePath);
    res.writeHead(200, {
      'content-type': contentType(filePath),
      'content-length': body.length,
    });
    // HEAD requests must not include a body.
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  });
}
