import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createClient, TestClient } from './utils/client';
import { fetchSitemapPaths, sample, topicPaths, visibleText } from './utils/helpers';

describe('Markdown content rendering', () => {
  let client: TestClient;
  let topics: string[] = [];

  beforeAll(async () => {
    client = await createClient();
    topics = topicPaths(await fetchSitemapPaths(client));
  }, 600_000);

  afterAll(async () => {
    await client.close();
  });

  it('renders markdown as HTML elements rather than raw markdown', async () => {
    for (const topicPath of sample(topics, 5)) {
      const res = await client.get(topicPath);
      expect(res.status).toBe(200);

      // Body prose is converted to real tags (headings and/or paragraphs).
      expect(res.text).toMatch(/<(?:h2|h3|p)[^>]*>/i);
      // Raw markdown heading/emphasis syntax must not leak into the text.
      const text = visibleText(res.text);
      expect(text, `raw markdown heading in ${topicPath}`).not.toMatch(/(?:^|\s)#{2,6}\s\w/);
      expect(text.length).toBeGreaterThan(500);
    }
  }, 120_000);

  it('rewrites internal .md links to clean URLs', async () => {
    for (const topicPath of sample(topics, 10)) {
      const res = await client.get(topicPath);
      expect(res.status).toBe(200);
      // getTopicContent() strips .md from relative hrefs at build time.
      expect(res.text, `${topicPath} leaked a .md href`).not.toMatch(/href="[^"]*\.md"/i);
    }
  }, 120_000);

  it('wraps markdown tables in a scrollable container when present', async () => {
    const checked: string[] = [];

    for (const topicPath of sample(topics, 12)) {
      const res = await client.get(topicPath);
      expect(res.status).toBe(200);
      if (!res.text.includes('<table>')) continue;

      checked.push(topicPath);
      // Every table must be preceded by its scroll wrapper.
      const tables = (res.text.match(/<table>/g) || []).length;
      const wrapped = (res.text.match(/<div class="table-scroll-wrapper"><table>/g) || []).length;
      expect(wrapped, `unwrapped table in ${topicPath}`).toBe(tables);
    }

    // Sanity check that the sampling actually exercised the table path.
    expect(checked.length, 'no sampled article contained a table').toBeGreaterThan(0);
  }, 120_000);

  it('article pages link back to sibling topics in the same category', async () => {
    for (const topicPath of sample(topics, 4)) {
      const res = await client.get(topicPath);
      expect(res.status).toBe(200);

      const category = topicPath.split('/').filter(Boolean)[0];
      const escaped = category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const links = res.text.match(new RegExp(`href="/${escaped}/[a-z0-9-]+"`, 'gi')) || [];
      const unique = new Set(links.map((l) => l.toLowerCase()));
      // The page links to at least one related article besides itself.
      expect(unique.size, `no sibling links on ${topicPath}`).toBeGreaterThan(1);
    }
  }, 120_000);

  it('every category advertised on the homepage has at least one article', async () => {
    const paths = await fetchSitemapPaths(client);
    const categories = paths.filter(
      (p) => p !== '/' && p.split('/').filter(Boolean).length === 1,
    );

    for (const categoryPath of categories) {
      const prefix = `${categoryPath}/`;
      const count = topicPaths(paths).filter((p) => p.startsWith(prefix)).length;
      expect(count, `category ${categoryPath} has no articles`).toBeGreaterThan(0);
    }
  });

  it('serves a consistent response when the same page is requested twice', async () => {
    const topicPath = sample(topics, 1)[0];

    const [first, second] = await Promise.all([
      client.get(topicPath),
      client.get(topicPath),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    // Static content: identical bytes on repeat requests.
    expect(second.text).toBe(first.text);
  });
});
