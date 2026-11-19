import { afterEach, expect, it, vi } from 'vitest';
import { sendVerificationEmail } from './email';

afterEach(() => vi.unstubAllGlobals());

it('sends a base64url MIME message with separate CRLF headers and verification body', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'test-token' }))
    .mockResolvedValueOnce(Response.json({ id: 'test-message' }));
  vi.stubGlobal('fetch', fetchMock);

  await sendVerificationEmail({
    GMAIL_CLIENT_ID: 'test-client', GMAIL_CLIENT_SECRET: 'test-secret',
    GMAIL_REFRESH_TOKEN: 'test-refresh', GMAIL_SENDER: 'daviecrobar@gmail.com',
  }, 'student@example.com', '654321');

  const [url, request] = fetchMock.mock.calls[1] as [string, RequestInit];
  expect(url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  const { raw } = JSON.parse(request.body as string) as { raw: string };
  expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
  const message = Buffer.from(raw, 'base64url').toString('utf8');
  const boundary = message.indexOf('\r\n\r\n');
  expect(boundary).toBeGreaterThan(0);
  const headers = message.slice(0, boundary);
  const body = message.slice(boundary + 4);
  expect(headers.split('\r\n')).toEqual([
    'From: Monotap <daviecrobar@gmail.com>',
    'To: student@example.com',
    'Subject: Your Monotap verification code',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
  ]);
  expect(body).toContain('Your Monotap verification code is:\r\n654321\r\n');
  expect(body).toContain('This code expires in 10 minutes.');
  expect(message).not.toContain('\\r\\n');
});
