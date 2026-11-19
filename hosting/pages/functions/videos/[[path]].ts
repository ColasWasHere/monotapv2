const tutorialPath = '/videos/monotap-walkthrough.mp4';

// Pages _headers do not apply to Function responses. Keep the site's defaults here.
const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=31536000',
};

function responseHeaders(asset: Response): Headers {
  const headers = new Headers(asset.headers);
  for (const [name, value] of Object.entries(securityHeaders)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'no-cache');
  headers.set('Accept-Ranges', 'bytes');
  return headers;
}

function matchesIfRange(value: string | null, asset: Response): boolean {
  if (value === null) return true;
  const validator = value.trim();
  if (validator.startsWith('"')) {
    const etag = asset.headers.get('ETag');
    return etag !== null && !etag.startsWith('W/') && validator === etag;
  }
  if (validator.startsWith('W/')) return false;
  const modified = asset.headers.get('Last-Modified');
  const requestedDate = Date.parse(validator);
  return modified !== null && Number.isFinite(requestedDate) && Date.parse(modified) === requestedDate;
}

function byteRange(value: string, length: number): [number, number] | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match || (!match[1] && !match[2]) || length === 0) return null;
  const size = BigInt(length);
  if (!match[1]) {
    const suffix = BigInt(match[2]);
    if (suffix === 0n) return null;
    return [Number(suffix >= size ? 0n : size - suffix), length - 1];
  }
  const start = BigInt(match[1]);
  const end = match[2] ? BigInt(match[2]) : size - 1n;
  if (start >= size || end < start) return null;
  return [Number(start), Number(end >= size ? size - 1n : end)];
}

export async function serveTutorial(request: Request, assets: { fetch(request: Request): Promise<Response> }): Promise<Response> {
  const assetHeaders = new Headers(request.headers);
  assetHeaders.delete('Range');
  assetHeaders.delete('If-Range');
  assetHeaders.set('Accept-Encoding', 'identity');
  const asset = await assets.fetch(new Request(request, { headers: assetHeaders }));
  const headers = responseHeaders(asset);
  const range = request.headers.get('Range');
  // HTTP Range applies only to GET. HEAD keeps the full representation's metadata.
  if (asset.status !== 200 || request.method === 'HEAD' || range === null || !matchesIfRange(request.headers.get('If-Range'), asset)) {
    return new Response(request.method === 'HEAD' ? null : asset.body, { status: asset.status, statusText: asset.statusText, headers });
  }
  // The published tutorial is below 3 MB; Pages currently returns it whole even for Range requests.
  const bytes = await asset.arrayBuffer();
  const selected = byteRange(range, bytes.byteLength);
  if (!selected) {
    headers.set('Content-Range', `bytes */${bytes.byteLength}`);
    headers.set('Content-Length', '0');
    return new Response(null, { status: 416, headers });
  }
  const [start, end] = selected;
  headers.set('Content-Range', `bytes ${start}-${end}/${bytes.byteLength}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}

export const onRequest: PagesFunction = context => {
  if (new URL(context.request.url).pathname !== tutorialPath || !['GET', 'HEAD'].includes(context.request.method)) return context.next();
  return serveTutorial(context.request, context.env.ASSETS);
};
