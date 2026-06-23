import { parseUrl, UrlFetchError } from '../../../src/parsers/url-parser.js';

describe('parsers/url-parser', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('extracts text from HTML body', async () => {
    global.fetch = (async () =>
      new Response(
        `<!DOCTYPE html>
        <html><head><title>Test Page</title></head>
        <body><header>nav stuff</header>
        <p>Hello world.</p>
        <script>var x = 1;</script>
        <p>Another paragraph.</p>
        </body></html>`,
        { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
      )) as typeof fetch;

    const result = await parseUrl('https://example.com');
    expect(result.text).toContain('Hello world.');
    expect(result.text).toContain('Another paragraph.');
    expect(result.text).not.toContain('nav stuff');
    expect(result.text).not.toContain('var x');
    expect(result.metadata.title).toBe('Test Page');
  });

  it('prefers <main> over <body>', async () => {
    global.fetch = (async () =>
      new Response(
        `<html><body>
          <p>Outside main.</p>
          <main><p>Inside main.</p></main>
        </body></html>`,
        { status: 200, headers: { 'content-type': 'text/html' } },
      )) as typeof fetch;

    const result = await parseUrl('https://example.com');
    expect(result.text).toContain('Inside main.');
    expect(result.text).not.toContain('Outside main.');
  });

  it('throws on non-200 response', async () => {
    global.fetch = (async () =>
      new Response('Not Found', {
        status: 404,
        headers: { 'content-type': 'text/html' },
      })) as typeof fetch;

    await expect(parseUrl('https://example.com')).rejects.toBeInstanceOf(UrlFetchError);
  });

  it('throws on non-HTML content-type', async () => {
    global.fetch = (async () =>
      new Response('{}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    await expect(parseUrl('https://example.com')).rejects.toThrow(/Expected HTML/);
  });

  it('extracts og:description meta', async () => {
    global.fetch = (async () =>
      new Response(
        `<html><head>
          <meta property="og:description" content="An OG description">
        </head><body><p>body</p></body></html>`,
        { status: 200, headers: { 'content-type': 'text/html' } },
      )) as typeof fetch;

    const result = await parseUrl('https://example.com');
    expect(result.metadata.description).toBe('An OG description');
  });
});
