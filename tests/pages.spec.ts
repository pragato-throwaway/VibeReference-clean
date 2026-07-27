import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createClient, TestClient } from './utils/client';
import {
  categoryPaths,
  fetchSitemapPaths,
  sample,
  topicPaths,
  visibleText,
} from './utils/helpers';

describe('Core pages (SSR/static HTML)', () => {
  let client: TestClient;
  let sitemap: string[] = [];

  beforeAll(async () => {
    client = await createClient();
    sitemap = await fetchSitemapPaths(client);
  }, 600_000);

  afterAll(async () => {
    await client.close();
  });

  it('GET / returns 200 with an HTML document', async () => {
    const res = await client.get('/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/i);
    expect(res.text).toMatch(/<!DOCTYPE html>/i);
    expect(res.text).toMatch(/<html[^>]*lang="en"/i);
    expect(res.text).toContain('</html>');
  });

  it('GET / renders the site shell: title, heading, and navigation', async () => {
    const res = await client.get('/');

    expect(res.status).toBe(200);
    // Title comes from the root layout metadata.
    expect(res.text).toMatch(/<title>[^<]*VibeReference[^<]*<\/title>/i);
    // Hero heading is server-rendered, not client-hydrated.
    expect(res.text).toMatch(/<h1[^>]*>/i);
    expect(visibleText(res.text)).toContain('Curated AI Development Resources');
    // Header/footer nav link to category routes.
    expect(res.text).toMatch(/<header[\s\S]*?<\/header>/i);
    expect(res.text).toMatch(/<footer[\s\S]*?<\/footer>/i);
    expect(res.text).toContain('href="/frontend"');
  });

  it('GET / links to every category listed in its own sitemap', async () => {
    const res = await client.get('/');
    expect(res.status).toBe(200);

    const categories = categoryPaths(sitemap);
    expect(categories.length).toBeGreaterThan(0);

    for (const categoryPath of categories) {
      expect(res.text).toContain(`href="${categoryPath}"`);
    }
  });

  it('GET /ai-models returns the curated model landing page', async () => {
    const res = await client.get('/ai-models');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/i);
    const text = visibleText(res.text);
    expect(res.text).toMatch(/<h1[^>]*>/i);
    expect(text).toContain('AI Models');
    // Curated tier sections are rendered server-side.
    expect(text).toContain('Daily Drivers');
    expect(text).toContain('Inference Platforms');
  });

  it('every category route in the sitemap returns 200 HTML', async () => {
    const categories = categoryPaths(sitemap);
    expect(categories.length).toBeGreaterThan(0);

    for (const categoryPath of categories) {
      const res = await client.get(categoryPath);
      expect(res.status, `expected 200 for ${categoryPath}`).toBe(200);
      expect(res.headers['content-type']).toMatch(/html/i);
      expect(res.text).toMatch(/<h1[^>]*>/i);
    }
  }, 120_000);

  it('category pages render a topic count and their intro section', async () => {
    const categories = categoryPaths(sitemap).filter((p) => p !== '/ai-models');
    expect(categories.length).toBeGreaterThan(0);

    for (const categoryPath of sample(categories, 3)) {
      const res = await client.get(categoryPath);

      expect(res.status).toBe(200);
      expect(visibleText(res.text)).toContain('What this section covers');
      // "12 topics" / "1 topic" summary line. Read the rendered text, since
      // React interleaves `<!-- -->` separators between adjacent text nodes.
      expect(visibleText(res.text)).toMatch(/\d+\s+topics?/i);
      // Category pages link to their own articles: /<category>/<topic>
      const escaped = categoryPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      expect(res.text).toMatch(new RegExp(`href="${escaped}/[a-z0-9-]+"`, 'i'));
    }
  }, 120_000);

  it('dynamic article routes (/:category/:topic) render article HTML', async () => {
    const topics = topicPaths(sitemap);
    expect(topics.length).toBeGreaterThan(0);

    for (const topicPath of sample(topics, 8)) {
      const res = await client.get(topicPath);

      expect(res.status, `expected 200 for ${topicPath}`).toBe(200);
      expect(res.headers['content-type']).toMatch(/html/i);
      expect(res.text).toMatch(/<h1[^>]*>/i);
      // Breadcrumb back to home and to the parent category.
      const category = `/${topicPath.split('/').filter(Boolean)[0]}`;
      expect(res.text).toContain(`href="${category}"`);
      // Markdown body was converted to HTML at build time.
      expect(res.text.length).toBeGreaterThan(2000);
    }
  }, 120_000);

  it('article pages expose Article JSON-LD structured data', async () => {
    const topics = topicPaths(sitemap);
    const topicPath = sample(topics, 1)[0];

    const res = await client.get(topicPath);
    expect(res.status).toBe(200);

    const match = res.text.match(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i,
    );
    expect(match, `no JSON-LD found on ${topicPath}`).not.toBeNull();

    const jsonLd = JSON.parse(match![1]);
    expect(jsonLd['@context']).toBe('https://schema.org');
    expect(jsonLd['@type']).toBe('Article');
    expect(typeof jsonLd.name).toBe('string');
    expect(jsonLd.name.length).toBeGreaterThan(0);
    expect(typeof jsonLd.url).toBe('string');
  });

  it('article pages set per-page SEO metadata', async () => {
    const topicPath = sample(topicPaths(sitemap), 1)[0];
    const res = await client.get(topicPath);

    expect(res.status).toBe(200);
    // Title template appends the site name.
    expect(res.text).toMatch(/<title>[^<]*VibeReference[^<]*<\/title>/i);
    expect(res.text).toMatch(/<meta name="description" content="[^"]+"/i);
    expect(res.text).toMatch(/<meta property="og:title" content="[^"]+"/i);
  });
});
