/** Both languages, compiled in: dev, unit tests and anything outside the client build. See split-messages.ts. */
import type { AppLocale } from './locale';

export { m } from './paraglide/messages.js';

/** What a language still has to download before it can be shown: nothing here. */
export const loadMessages: (locale: AppLocale, part?: 'first' | 'all') => Promise<void> | null = () => null;

export const showMessages: (locale: AppLocale) => void = () => undefined;
