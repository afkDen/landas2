import { existsSync } from 'node:fs';

/** Loads .env.local into process.env for CLI scripts and tests (values are never printed). */
export function loadLocalEnv(file = '.env.local'): void {
  if (existsSync(file)) process.loadEnvFile(file);
}

/** Reads a connection string from a named env var, failing with the NAME only (never the value). */
export function requireUrl(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
