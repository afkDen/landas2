// Every user-facing string comes from messages/*.json through the compiled `m` functions.
export { m } from './paraglide/messages.js';
export {
  applyLocale,
  getAppLocale,
  resetAppLocale,
  setAppLocale,
  useLocale,
  type AppLocale,
} from './locale';
