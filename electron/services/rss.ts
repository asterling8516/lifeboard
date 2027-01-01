export interface RssFeedSourceConfig {
  id: string;
  name: string;
  url: string;
  color: string;
  enabled: boolean;
}

export interface RssArticleItem {
  id: string;
  feedId: string;
  feedName: string;
  feedColor: string;
  title: string;
  link: string;
  snippet: string;
  publishedAt: string;
  author?: string;
}

export interface RssFetchResponse {
  fetchedAt: string;
  items: RssArticleItem[];
  errors: Array<{ feedId: string; feedName: string; message: string }>;
}

function decodeHtml(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = re.exec(block);
  return m ? m[1].trim() : '';
}

function parseFeedXml(xml: string, source: RssFeedSourceConfig): RssArticleItem[] {
  const items: RssArticleItem[] = [];

  // RSS 2.0 / RDF <item>
  const rssItems = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  if (rssItems.length > 0) {
    for (const block of rssItems.slice(0, 20)) {
      const title = decodeHtml(extractTag(block, 'title')) || '(Untitled)';
      const link = decodeHtml(extractTag(block, 'link'));
      const desc =
        decodeHtml(extractTag(block, 'description')) ||
        decodeHtml(extractTag(block, 'content:encoded'));
      const pubDate =
        decodeHtml(extractTag(block, 'pubDate')) ||
        decodeHtml(extractTag(block, 'dc:date')) ||
        decodeHtml(extractTag(block, 'updated'));
      const author =
        decodeHtml(extractTag(block, 'dc:creator')) ||
        decodeHtml(extractTag(block, 'author')) ||
        undefined;
      const guid = decodeHtml(extractTag(block, 'guid')) || link || `${source.id}-${items.length}`;
      const d = pubDate ? new Date(pubDate) : new Date();

      items.push({
        id: `${source.id}:${guid}`,
        feedId: source.id,
        feedName: source.name,
        feedColor: source.color,
        title,
        link,
        snippet: desc.slice(0, 220),
        publishedAt: Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString(),
        author,
      });
    }
    return items;
  }

  // Atom <entry>
  const atomEntries = xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  for (const block of atomEntries.slice(0, 20)) {
    const title = decodeHtml(extractTag(block, 'title')) || '(Untitled)';
    const altLink =
      /<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["'][^>]*>/i.exec(block) ||
      /<link[^>]+href=["']([^"']+)["'][^>]*>/i.exec(block);
    const link = altLink ? altLink[1] : '';
    const summary =
      decodeHtml(extractTag(block, 'summary')) || decodeHtml(extractTag(block, 'content'));
    const updated =
      decodeHtml(extractTag(block, 'published')) || decodeHtml(extractTag(block, 'updated'));
    const author = decodeHtml(extractTag(extractTag(block, 'author'), 'name')) || undefined;
    const id = decodeHtml(extractTag(block, 'id')) || link || `${source.id}-${items.length}`;
    const d = updated ? new Date(updated) : new Date();

    items.push({
      id: `${source.id}:${id}`,
      feedId: source.id,
      feedName: source.name,
      feedColor: source.color,
      title,
      link,
      snippet: summary.slice(0, 220),
      publishedAt: Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString(),
      author,
    });
  }

  return items;
}

export async function fetchRssFeeds(params: {
  sources: RssFeedSourceConfig[];
  maxItems?: number;
}): Promise<RssFetchResponse> {
  const maxItems = Math.max(5, Math.min(60, params.maxItems ?? 25));
  const activeSources = params.sources.filter((s) => s.enabled && s.url.trim());
  const allItems: RssArticleItem[] = [];
  const errors: Array<{ feedId: string; feedName: string; message: string }> = [];

  await Promise.all(
    activeSources.map(async (source) => {
      try {
        const res = await fetch(source.url.trim(), {
          headers: {
            'User-Agent': 'Lifeboard/0.1 (+https://lifeboard.local)',
            Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9',
          },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        allItems.push(...parseFeedXml(xml, source));
      } catch (err) {
        errors.push({
          feedId: source.id,
          feedName: source.name,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    })
  );

  allItems.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  return {
    fetchedAt: new Date().toISOString(),
    items: allItems.slice(0, maxItems),
    errors,
  };
}
