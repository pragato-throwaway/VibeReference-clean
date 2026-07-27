import { TestClient } from './client';

/** Pull the <loc> pathnames out of the app's own sitemap.xml. */
export async function fetchSitemapPaths(client: TestClient): Promise<string[]> {
  const res = await client.get('/sitemap.xml');
  if (res.status !== 200) return [];
  const xml: string = typeof res.text === 'string' ? res.text : String(res.body || '');
  const locs = xml.match(/<loc>([^<]+)<\/loc>/g) || [];
  return locs
    .map((loc) => loc.replace(/<\/?loc>/g, '').trim())
    .map((url) => {
      try {
        return new URL(url).pathname;
      } catch {
        return url.startsWith('/') ? url : null;
      }
    })
    .filter((p): p is string => !!p)
    .map((p) => (p.length > 1 ? p.replace(/\/+$/, '') : p));
}

/** Sitemap paths with exactly one segment, e.g. "/frontend" (category pages). */
export function categoryPaths(paths: string[]): string[] {
  return paths.filter((p) => p !== '/' && p.split('/').filter(Boolean).length === 1);
}

/** Sitemap paths with two segments, e.g. "/frontend/react" (topic/article pages). */
export function topicPaths(paths: string[]): string[] {
  return paths.filter((p) => p.split('/').filter(Boolean).length === 2);
}

/** Deterministically sample up to `count` items, spread across the list. */
export function sample<T>(items: T[], count: number): T[] {
  if (items.length <= count) return [...items];
  const step = items.length / count;
  return Array.from({ length: count }, (_, i) => items[Math.floor(i * step)]);
}

/** Extract href/src values pointing at build assets (e.g. /_next/static/...). */
export function extractAssetPaths(html: string): string[] {
  const matches = html.match(/(?:href|src)="(\/[^"]+\.(?:css|js|svg|png|woff2?))"/g) || [];
  const paths = matches
    .map((m) => m.replace(/^(?:href|src)="/, '').replace(/"$/, ''))
    .filter((p) => !p.startsWith('//'));
  return Array.from(new Set(paths));
}

/**
 * Approximate the rendered text of an HTML document: drop script/style blocks
 * and HTML comments (React emits `<!-- -->` separators between text nodes),
 * strip tags, decode the few entities we assert on, and collapse whitespace.
 */
export function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when a status code indicates the resource is missing (host-dependent). */
export function isMissingStatus(status: number): boolean {
  return status === 404 || status === 403 || status === 410;
}
