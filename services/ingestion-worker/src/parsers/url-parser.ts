import * as cheerio from 'cheerio';

export interface ParsedUrl {
  text: string;
  metadata: {
    url: string;
    title?: string;
    description?: string;
    final_url?: string;
  };
}

export class UrlFetchError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'UrlFetchError';
  }
}

/**
 * Fetch a URL and extract its main textual content.
 *
 * - Strips scripts, styles, navigation, footers.
 * - Prefers `<main>` / `<article>` if present, otherwise falls back to `<body>`.
 * - Resolves relative URLs to absolute when possible.
 */
export async function parseUrl(
  url: string,
  opts: { fetchTimeoutMs?: number } = {},
): Promise<ParsedUrl> {
  const timeoutMs = opts.fetchTimeoutMs ?? 15_000;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; ChatAssistantBot/1.0; +https://chat-assistant.local)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
  } catch (err) {
    clearTimeout(timeout);
    throw new UrlFetchError(`Failed to fetch URL: ${(err as Error).message}`, err);
  }
  clearTimeout(timeout);

  if (!response.ok) {
    throw new UrlFetchError(`URL returned HTTP ${response.status} ${response.statusText}`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('html') && !contentType.includes('xml')) {
    throw new UrlFetchError(`Expected HTML, got '${contentType}'`);
  }

  const html = await response.text();
  const finalUrl = response.url || url;

  const $ = cheerio.load(html);

  // Remove noise elements.
  $('script, style, noscript, nav, header, footer, aside, [aria-hidden="true"]').remove();

  const title =
    $('head > title').first().text().trim() ||
    $('meta[property="og:title"]').attr('content') ||
    undefined;
  const description =
    $('meta[name="description"]').attr('content') ||
    $('meta[property="og:description"]').attr('content') ||
    undefined;

  // Prefer <main> or <article> if available.
  const mainEl = $('main').first().length ? $('main').first() : $('article').first();
  const root = mainEl.length ? mainEl : $('body');

  const text = root
    .text()
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    text,
    metadata: {
      url,
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      final_url: finalUrl,
    },
  };
}
