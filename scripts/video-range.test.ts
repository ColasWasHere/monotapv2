import { describe, expect, it, vi } from 'vitest';
import { onRequest, serveTutorial } from '../hosting/pages/functions/videos/[[path]]';

const url = 'https://monotapv2.pages.dev/videos/monotap-walkthrough.mp4';
const bytes = Uint8Array.from({ length: 100 }, (_, index) => index);
const modified = 'Thu, 19 Nov 2026 00:00:00 GMT';

function assetFixture(extraHeaders: Record<string, string> = {}) {
  const fetch = vi.fn(async (request: Request) => new Response(request.method === 'HEAD' ? null : bytes, {
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(bytes.length), ETag: '"tutorial-v1"', 'Last-Modified': modified, 'Cache-Control': 'public, max-age=0, must-revalidate', ...extraHeaders },
  }));
  return { fetch };
}

describe('website tutorial HTTP byte ranges', () => {
  it('streams the full GET representation with byte-range support and its original headers', async () => {
    const asset = assetFixture({ 'Content-Security-Policy': "default-src 'none'" });
    const response = await serveTutorial(new Request(url), asset);
    expect(response.status).toBe(200);
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(response.headers.get('Content-Length')).toBe('100');
    expect(response.headers.get('Content-Range')).toBeNull();
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(response.headers.get('Content-Security-Policy')).toBe("default-src 'none'");
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  for (const [range, start, end] of [
    ['bytes=10-19', 10, 19], ['bytes=90-', 90, 99], ['bytes=-10', 90, 99],
    ['bytes=0-99', 0, 99], ['bytes=0-', 0, 99], ['bytes=-1000', 0, 99],
    ['bytes=98-999999999999999999999', 98, 99],
  ] as const) it(`returns the actual requested bytes for ${range}`, async () => {
    const asset = assetFixture();
    const response = await serveTutorial(new Request(url, { headers: { Range: range, 'If-Range': '"tutorial-v1"', 'Accept-Encoding': 'gzip' } }), asset);
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Type')).toBe('video/mp4');
    expect(response.headers.get('Content-Range')).toBe(`bytes ${start}-${end}/100`);
    expect(response.headers.get('Content-Length')).toBe(String(end - start + 1));
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes.slice(start, end + 1));
    const fetched = asset.fetch.mock.calls[0][0];
    expect(fetched.headers.get('Range')).toBeNull();
    expect(fetched.headers.get('If-Range')).toBeNull();
    expect(fetched.headers.get('Accept-Encoding')).toBe('identity');
  });

  for (const range of ['bytes=100-', 'bytes=20-10', 'bytes=-0', 'bytes=-', 'bytes=x-3', 'items=0-5', 'bytes=0-1,4-5', 'bytes=999999999999999999999-']) {
    it(`rejects invalid or unsatisfiable ${range}`, async () => {
      const response = await serveTutorial(new Request(url, { headers: { Range: range } }), assetFixture());
      expect(response.status).toBe(416);
      expect(response.headers.get('Content-Range')).toBe('bytes */100');
      expect(response.headers.get('Content-Length')).toBe('0');
      expect(response.headers.get('Accept-Ranges')).toBe('bytes');
      expect(await response.arrayBuffer()).toHaveProperty('byteLength', 0);
    });
  }

  it('serves full HEAD metadata without a body and ignores its Range header', async () => {
    const asset = assetFixture();
    const response = await serveTutorial(new Request(url, { method: 'HEAD', headers: { Range: 'bytes=10-19' } }), asset);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Length')).toBe('100');
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(response.headers.get('Content-Range')).toBeNull();
    expect(response.body).toBeNull();
    expect(asset.fetch.mock.calls[0][0].method).toBe('HEAD');
  });

  for (const validator of ['"old-tutorial"', 'W/"tutorial-v1"', 'Wed, 18 Nov 2026 00:00:00 GMT', 'Fri, 20 Nov 2026 00:00:00 GMT', 'invalid']) {
    it(`sends the full representation when If-Range does not strongly match: ${validator}`, async () => {
      const response = await serveTutorial(new Request(url, { headers: { Range: 'bytes=10-19', 'If-Range': validator } }), assetFixture());
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Range')).toBeNull();
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    });
  }

  it('honors an exact Last-Modified If-Range date', async () => {
    const response = await serveTutorial(new Request(url, { headers: { Range: 'bytes=10-19', 'If-Range': modified } }), assetFixture());
    expect(response.status).toBe(206);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes.slice(10, 20));
  });

  it('does not treat weak asset validators as a strong If-Range match', async () => {
    const response = await serveTutorial(new Request(url, { headers: { Range: 'bytes=10-19', 'If-Range': '"tutorial-v1"' } }), assetFixture({ ETag: 'W/"tutorial-v1"' }));
    expect(response.status).toBe(200);
  });

  it('preserves a conditional 304 response instead of reading or slicing a missing body', async () => {
    const asset = { fetch: vi.fn(async (request: Request) => {
      expect(request.headers.get('If-None-Match')).toBe('"tutorial-v1"');
      return new Response(null, { status: 304, headers: { ETag: '"tutorial-v1"' } });
    }) };
    const response = await serveTutorial(new Request(url, { headers: { Range: 'bytes=10-19', 'If-None-Match': '"tutorial-v1"' } }), asset);
    expect(response.status).toBe(304);
    expect(response.body).toBeNull();
    expect(response.headers.get('Content-Range')).toBeNull();
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
  });

  it('rejects a range against an empty representation', async () => {
    const response = await serveTutorial(new Request(url, { headers: { Range: 'bytes=0-' } }), { fetch: async () => new Response(new Uint8Array()) });
    expect(response.status).toBe(416);
    expect(response.headers.get('Content-Range')).toBe('bytes */0');
  });

  for (const [pathname, method] of [['/videos/walkthrough-poster.jpg', 'GET'], ['/videos/monotap-walkthrough.vtt', 'GET'], ['/videos/monotap-walkthrough.mp4', 'POST']]) {
    it(`leaves ${method} ${pathname} on the existing static route`, async () => {
      const asset = assetFixture();
      const next = vi.fn(async () => new Response('static'));
      const response = await onRequest({ request: new Request(new URL(pathname, url), { method }), env: { ASSETS: asset }, next } as unknown as Parameters<typeof onRequest>[0]);
      expect(await response.text()).toBe('static');
      expect(next).toHaveBeenCalledOnce();
      expect(asset.fetch).not.toHaveBeenCalled();
    });
  }
});
