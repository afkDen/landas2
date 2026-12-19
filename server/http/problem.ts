import en from '../../messages/en.json' with { type: 'json' };

// The server reads plain strings straight from the message file. It does not import the compiled Paraglide
// module: the Vite build replaces that module with virtual stubs that only the browser bundle can resolve.
type Key = keyof typeof en;
const text = (key: Key) => () => en[key] as string;

/**
 * RFC 9457 problem+json. `detail` is always a plain, walker-safe sentence from messages/en.json;
 * stack traces and internal reasons stay in server logs only (THREAT_MODEL A6).
 * `code` is a stable machine-readable reason the client maps to its own message.
 */
export type ProblemCode =
  | 'too_many_tries'
  | 'sign_in_needed'
  | 'not_allowed'
  | 'confirm_needed'
  | 'bad_request'
  | 'not_found'
  | 'other_site'
  | 'server'
  | 'passkey_failed'
  | 'recovery_failed'
  | 'passkey_needed'
  | 'photos_unavailable'
  | 'photo_exists'
  | 'backup_off'
  | 'other_account'
  | 'consent_changed'
  | 'too_many';

const DETAIL: Record<ProblemCode, () => string> = {
  too_many_tries: text('app_error_too_many_tries'),
  sign_in_needed: text('app_error_sign_in_needed'),
  not_allowed: text('app_error_not_allowed'),
  confirm_needed: text('app_error_confirm_needed'),
  bad_request: text('app_error_bad_request'),
  not_found: text('app_error_not_found_api'),
  other_site: text('app_error_other_site'),
  server: text('app_error_server'),
  passkey_failed: text('settings_signin_error_failed'),
  recovery_failed: text('settings_recovery_error_wrong'),
  passkey_needed: text('settings_account_recovery_banner'),
  photos_unavailable: text('app_error_photos_unavailable'),
  photo_exists: text('app_error_photo_exists'),
  backup_off: text('app_error_backup_off'),
  other_account: text('app_error_backup_other_account'),
  consent_changed: text('app_error_backup_consent_changed'),
  too_many: text('app_error_backup_too_many'),
};

export function problem(status: number, code: ProblemCode, headers: Record<string, string> = {}): Response {
  const detail = DETAIL[code]();
  return new Response(JSON.stringify({ type: 'about:blank', title: detail, status, detail, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json', 'Cache-Control': 'no-store', ...headers },
  });
}

export function json(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...init.headers },
  });
}

/** Thrown inside handlers to stop with a problem response. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ProblemCode,
    readonly headers: Record<string, string> = {},
  ) {
    super(code);
  }
}
