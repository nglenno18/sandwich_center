import type { WriteRequest } from '../domain/api-types';

export class WriteError extends Error {
  constructor(message: string, readonly code: 'auth' | 'input' | 'network' | 'server') {
    super(message);
  }
}

/**
 * POST to the Apps Script web app. text/plain avoids a CORS preflight, which Apps Script can't answer.
 * The ID token travels in the body; the server verifies it on every call (R29, R34).
 */
export async function postWrite<T = Record<string, unknown>>(req: WriteRequest, idToken: string, url: string, fetchFn: typeof fetch = fetch): Promise<T> {
  if (!url) throw new WriteError('VITE_API_URL is not set', 'server');
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ idToken, ...req }),
      redirect: 'follow',
    });
  } catch (e) {
    throw new WriteError(`Network error: ${(e as Error).message}`, 'network');
  }
  if (!res.ok) throw new WriteError(`HTTP ${res.status}`, 'server');
  const body = (await res.json()) as { ok: boolean; error?: string; code?: string } & T;
  if (!body.ok) throw new WriteError(body.error ?? 'Save failed', body.code === 'auth' ? 'auth' : body.code === 'input' ? 'input' : 'server');
  return body;
}
