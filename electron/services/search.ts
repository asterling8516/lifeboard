import { getSecret } from './storage';

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
  displayUrl?: string;
}

export interface WebSearchResponse {
  query: string;
  engine: 'google-cse' | 'duckduckgo';
  fetchedAt: string;
  results: WebSearchResultItem[];
  googleUrl: string;
}

function decodeHtml(input: string): string {
  return input
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapDdgRedirect(href: string): string {
  try {
    const full = href.startsWith('//') ? `https:${href}` : href;
    const parsed = new URL(full);
    const uddg = parsed.searchParams.get('uddg');
    if (uddg) return decodeURIComponent(uddg);
    return full;
  } catch {
    return href;
  }
}

async function searchGoogleCse(
  query: string,
  apiKey: string,
  cx: string,
  limit: number
): Promise<WebSearchResultItem[]> {
  const url = new URL('https://www.googleapis.com/customsearch/v1');
  url.searchParams.set('key', apiKey);
  url.searchParams.set('cx', cx);
  url.searchParams.set('q', query);
  url.searchParams.set('num', String(Math.min(10, Math.max(1, limit))));

  const res = await fetch(url.toString(), {
    headers: { 'User-Agent': 'Lifeboard/0.1' },
  });
  if (!res.ok) {
    throw new Error(`Google Search API returned HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    items?: Array<{
      title?: string;
      link?: string;
      snippet?: string;
      displayLink?: string;
    }>;
  };
  return (json.items ?? [])
    .filter((it) => it.title && it.link)
    .map((it) => ({
      title: it.title!,
      url: it.link!,
      snippet: it.snippet ?? '',
      displayUrl: it.displayLink,
    }));
}

async function searchDuckDuckGoHtml(query: string, limit: number): Promise<WebSearchResultItem[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) {
    throw new Error(`Web search failed (${res.status})`);
  }
  const html = await res.text();
  const results: WebSearchResultItem[] = [];

  // Parse each result block from DDG HTML endpoint
  const blocks = html.split(/class="result\s+results_links/i);
  for (let i = 1; i < blocks.length && results.length < limit; i++) {
    const block = blocks[i];
    const linkMatch =
      /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!linkMatch) continue;

    const rawHref = linkMatch[1];
    const title = decodeHtml(linkMatch[2]);
    const cleanUrl = unwrapDdgRedirect(rawHref);
    if (!title || !cleanUrl.startsWith('http')) continue;

    const snippetMatch =
      /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/div>/i.exec(
        block
      );
    const snippet = decodeHtml(snippetMatch?.[1] || snippetMatch?.[2] || '');

    let displayUrl: string | undefined;
    try {
      displayUrl = new URL(cleanUrl).hostname.replace(/^www\./, '');
    } catch {
      // ignore
    }

    results.push({ title, url: cleanUrl, snippet, displayUrl });
  }

  return results;
}

export async function performWebSearch(params: {
  query: string;
  limit?: number;
}): Promise<WebSearchResponse> {
  const query = params.query.trim();
  const limit = Math.max(1, Math.min(10, params.limit ?? 6));
  const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;

  if (!query) {
    return {
      query: '',
      engine: 'duckduckgo',
      fetchedAt: new Date().toISOString(),
      results: [],
      googleUrl: 'https://www.google.com',
    };
  }

  const googleKey = getSecret('googleSearchApiKey');
  const googleCx = getSecret('googleSearchCx');

  if (googleKey && googleCx) {
    try {
      const results = await searchGoogleCse(query, googleKey, googleCx, limit);
      return {
        query,
        engine: 'google-cse',
        fetchedAt: new Date().toISOString(),
        results,
        googleUrl,
      };
    } catch {
      // Fall back smoothly to zero-key search if CSE quota/config fails
    }
  }

  const results = await searchDuckDuckGoHtml(query, limit);
  return {
    query,
    engine: 'duckduckgo',
    fetchedAt: new Date().toISOString(),
    results,
    googleUrl,
  };
}
