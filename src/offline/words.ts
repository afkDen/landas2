/** Sizes in the walker's words, from message keys (docs/VOICE.md §6.4). */
import { m } from '../i18n';
import { progressText, sizeText, underOneMb } from './format';

export function sizeWords(bytes: number): string {
  if (underOneMb(bytes)) return m.offline_size_small();
  const [n, unit] = sizeText(bytes).split(' ') as [string, 'MB' | 'GB'];
  return unit === 'GB' ? m.offline_size_gb({ size: n }) : m.offline_size_mb({ size: n });
}

export function progressWords(done: number, total: number): { done: string; total: string } {
  const p = progressText(done, total);
  return { done: p.done, total: sizeWords(total) };
}
