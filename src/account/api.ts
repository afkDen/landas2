import { m } from '../i18n/paraglide/messages.js';

/** A failed API call, carrying the server's plain sentence (problem+json `detail`) or our own. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: string,
  ) {
    super(code);
  }
}

/** JSON call to the LANDAS API. Same-origin cookie; never caches; maps every failure to a plain sentence. */
export async function api<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new ApiError(0, 'offline', m.app_error_offline());
  }
  if (res.ok) return (await res.json()) as T;
  let problem: { code?: string; detail?: string } = {};
  try {
    problem = (await res.json()) as typeof problem;
  } catch {
    // Not JSON (for example a proxy error page): fall through to the plain catch-all.
  }
  throw new ApiError(res.status, problem.code ?? 'server', problem.detail ?? m.app_error_server());
}

export type Me = {
  handle: string;
  needsPasskey: boolean;
  recoveryCodesLeft: number;
  passkeys: number;
  roles: { role: string; psgcCode: string | null }[];
};

/** The signed-in account, or null when signed out. */
export async function getMe(): Promise<Me | null> {
  try {
    return await api<Me>('GET', '/api/me');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

/** Only same-site paths are allowed as a place to return to after signing in. */
export function safeNext(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : '/account';
}
