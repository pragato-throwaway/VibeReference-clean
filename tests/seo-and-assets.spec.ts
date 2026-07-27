import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createClient, TestClient } from './utils/client';
import {
  categoryPaths,
  extractAssetPaths,
  fetchSitemapPaths,
  isMissingStatus,
  sample,
  topicPaths,
} from './utils/helpers';

describe('SEO endpoints, static assets and error handling', () => {
  let client: TestClient;

  beforeAll(async () => {
    client = await createClient();
  }, 600_000);

  afterAll(async () => {
    await client.close();
  });

  it('GET /sitemap.xml returns a valid urlset with home, categories and articles', async () => {
    const res = await client.get('/sitemap.xml');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/xml/i);
    expect(res.text).toContain('<urlset');
    expect(res.text).toContain('</urlset>');

    const paths = await fetchSitemapPaths(client);
    expect(paths).toContain('/');
    expect(categoryPaths(paths).length).toBeGreaterThan(0);
    expect(topicPaths(paths).length).toBeGreaterThan(0);
  });

  it('GET /robots.txt allows crawling and advertises the sitemap', async () => {
    const res = await client.get('/robots.txt');

    expect(res.status).toBe(200);
    expect(res.text).toMatch(/User-?Agent:\s*\*/i);
    expect(res.text).toMatch(/Allow:\s*\//i);
    expect(res.text).toMatch(/Sitemap:\s*https?:\/\/\S+/i);
  });

  it('GET /llms.txt serves the agent-readable site summary', async () => {
    const res = await client.get('/llms.txt');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text/i);
    expect(res.text).toContain('VibeReference');
  });

  it('serves the CSS and JS bundles referenced by the homepage', async () => {
    const home = await client.get('/');
    expect(home.status).toBe(200);

    const assets = extractAssetPaths(home.text);
    expect(assets.length, 'homepage referenced no build assets').toBeGreaterThan(0);

    const css = assets.filter((a) => a.endsWith('.css'));
    const js = assets.filter((a) => a.endsWith('.js'));
    expect(css.length, 'no stylesheet referenced').toBeGreaterThan(0);
    expect(js.length, 'no script referenced').toBeGreaterThan(0);

    for (const asset of [...sample(css, 2), ...sample(js, 3)]) {
      const res = await client.get(asset);
      expect(res.status, `expected 200 for asset ${asset}`).toBe(200);
    }
  }, 60_000);

  it('serves the stylesheet with a CSS content type', async () => {
    const home = await client.get('/');
    const css = extractAssetPaths(home.text).filter((a) => a.endsWith('.css'));
    expect(css.length).toBeGreaterThan(0);

    const res = await client.get(css[0]);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/css/i);
    expect((res.text || '').length).toBeGreaterThan(0);
  });

  it('serves the favicon/icon referenced in the document head', async () => {
    const res = await client.get('/icon.svg');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/svg|xml/i);
  });

  it('returns a 404-style response for unknown routes', async () => {
    // Unique suffix so this never collides with a real article slug.
    const missing = `/frontend/definitely-not-a-real-topic-${Date.now()}`;
    const res = await client.get(missing);

    expect(isMissingStatus(res.status), `unexpected status ${res.status}`).toBe(true);
  });

  it('returns a 404-style response for an unknown top-level category', async () => {
    const res = await client.get(`/no-such-category-${Date.now()}`);

    expect(isMissingStatus(res.status), `unexpected status ${res.status}`).toBe(true);
  });

  it('article slugs are namespaced to their category', async () => {
    const paths = await fetchSitemapPaths(client);
    const topics = topicPaths(paths);
    const [category, slug] = sample(topics, 1)[0].split('/').filter(Boolean);

    // The real pairing resolves...
    const ok = await client.get(`/${category}/${slug}`);
    expect(ok.status).toBe(200);

    // ...but the same slug under a category that does not own it must not.
    const otherCategory = categoryPaths(paths)
      .map((p) => p.slice(1))
      .find((c) => c !== category && !topics.includes(`/${c}/${slug}`));
    expect(otherCategory).toBeDefined();

    const mismatched = await client.get(`/${otherCategory}/${slug}`);
    expect(isMissingStatus(mismatched.status), `unexpected status ${mismatched.status}`).toBe(true);
  });
});
