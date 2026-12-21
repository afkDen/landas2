// Every user-facing string comes from messages/*.json through the compiled `m` functions.
export { loadMessages, m } from './messages.full';
export {
  applyLocale,
  getAppLocale,
  messagesReady,
  prepareLocales,
  resetAppLocale,
  setAppLocale,
  useLocale,
  type AppLocale,
} from './locale';
