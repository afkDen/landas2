// The LANDAS icon catalogue for the gallery page (page.mjs): every name and its group.
import { ICONS } from './icons.mjs';
export const CATEGORY_ZH = {};
export const CATALOG = Object.keys(ICONS).map((name) => ({ name, category: 'landas' }));
