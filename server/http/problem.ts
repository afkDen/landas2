import { m } from '../../src/i18n/paraglide/messages.js';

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
  | 'passkey_needed';

const DETAIL: Record<ProblemCode, () => string> = {
  too_many_tries: m.app_error_too_many_tries,
  sign_in_needed: m.app_error_sign_in_needed,
  not_allowed: m.app_error_not_allowed,
  confirm_needed: m.app_error_confirm_needed,
  bad_request: m.app_error_bad_request,
  not_found: m.app_error_not_found_api,
  other_site: m.app_error_other_site,
  server: m.app_error_server,
  passkey_failed: m.settings_signin_error_failed,
  recovery_failed: m.settings_recovery_error_wrong,
  passkey_needed: m.settings_account_recovery_banner,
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
