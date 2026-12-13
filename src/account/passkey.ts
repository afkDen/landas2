import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { m } from '../i18n/paraglide/messages.js';
import { ApiError, api } from './api';

/**
 * Passkey ceremonies. The words "WebAuthn", "credential" and "authenticator" stay in code: walkers only ever
 * see "passkey" and "screen lock".
 */
export class PasskeyError extends Error {
  constructor(readonly detail: string) {
    super(detail);
  }
}

type Ceremony<T> = { challengeId: string; options: T };

function explain(err: unknown, kind: 'create' | 'use'): PasskeyError {
  if (err instanceof ApiError) return new PasskeyError(err.detail);
  const name = err instanceof Error ? err.name : '';
  if (name === 'InvalidStateError') return new PasskeyError(m.settings_signin_error_exists());
  if (name === 'NotAllowedError' || name === 'AbortError') return new PasskeyError(m.settings_signin_error_cancelled());
  if (name === 'NotSupportedError' || name === 'SecurityError') return new PasskeyError(m.settings_signin_error_unsupported());
  return new PasskeyError(kind === 'create' ? m.settings_signin_error_create_failed() : m.settings_signin_error_failed());
}

export function passkeysSupported(): boolean {
  return browserSupportsWebAuthn();
}

async function enrol(path: string): Promise<{ challengeId: string; response: unknown }> {
  const { challengeId, options } = await api<Ceremony<PublicKeyCredentialCreationOptionsJSON>>('POST', `${path}/options`);
  return { challengeId, response: await startRegistration({ optionsJSON: options }) };
}

async function assert(path: string): Promise<{ challengeId: string; response: unknown }> {
  const { challengeId, options } = await api<Ceremony<PublicKeyCredentialRequestOptionsJSON>>('POST', `${path}/options`);
  return { challengeId, response: await startAuthentication({ optionsJSON: options }) };
}

/** Makes a new account with a passkey on this device. Returns the recovery codes to show once. */
export async function makeAccount(): Promise<{ handle: string; codes: string[] }> {
  try {
    const body = await enrol('/api/auth/register');
    return await api('POST', '/api/auth/register/verify', body);
  } catch (err) {
    throw explain(err, 'create');
  }
}

export async function signInWithPasskey(): Promise<{ handle: string }> {
  try {
    const body = await assert('/api/auth/login');
    return await api('POST', '/api/auth/login/verify', body);
  } catch (err) {
    throw explain(err, 'use');
  }
}

/** "Confirm it's you": a fresh screen-lock check before export, deletion or new recovery codes. */
export async function confirmItsYou(): Promise<void> {
  try {
    const body = await assert('/api/auth/reauth');
    await api('POST', '/api/auth/reauth/verify', body);
  } catch (err) {
    throw explain(err, 'use');
  }
}

export async function addPasskey(): Promise<void> {
  try {
    const body = await enrol('/api/auth/passkeys');
    await api('POST', '/api/auth/passkeys/verify', body);
  } catch (err) {
    throw explain(err, 'create');
  }
}
