import en from '../../messages/en.json' with { type: 'json' };
import type { Hazard } from '../../src/reports/rules.js';
import { renderPdf, type PdfLine } from './pdf.js';
import type { Cell, Stage } from './rules.js';

/**
 * The evidence export (SPEC AC21; THREAT_MODEL C5, C6). CSV and PDF carry the same facts: verified barriers (an
 * infrastructure fact: place, kind, date confirmed, repair stage, the officer's own note, an approved photo link)
 * and the grid squares that passed the privacy rule. No reporter, vote, trip or Hatid field exists in these types,
 * so none can be written. Every file starts and ends with the label, and carries an export id the audit log keeps.
 */

export type Barrier = {
  id: string;
  hazard: Hazard;
  place: string | null;
  lon: number;
  lat: number;
  /** Date only (YYYY-MM-DD), never a time (C5). */
  confirmedOn: string | null;
  stage: Stage;
  note: string | null;
  photo: string | null;
};

export type Evidence = {
  area: { name: string; demo: boolean };
  exportId: string;
  generatedAt: Date;
  since: Date;
  until: Date;
  barriers: Barrier[];
  cells: Cell[];
  hidden: number;
};

type Key = keyof typeof en;
/** A plain message from the message file with {name} placeholders filled. */
export function say(key: Key, values: Record<string, string | number> = {}): string {
  const raw = en[key];
  if (typeof raw !== 'string') throw new Error(`message ${key} is not plain text`);
  return raw.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}

export const LABEL = say('console_export_label');

const hazardName = (h: Hazard) => say(`app_icon_hazard_${h}_aria` as Key);
const stageName = (s: Stage) => say(`console_stage_${s}` as Key);
/** A date in words ("20 December 2026"), Manila time: never a bare timestamp. */
const day = (d: Date) => d.toLocaleDateString('en-PH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Manila' });
const coords = (b: Barrier) => `${b.lat.toFixed(5)}, ${b.lon.toFixed(5)}`;

/**
 * One CSV cell. Formula injection (C6): a cell starting with = + - @ tab or carriage return gets a leading
 * apostrophe so spreadsheets show it as text. Quotes are doubled; every cell is quoted.
 */
export function csvCell(value: string | number | null): string {
  let s = value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function evidenceCsv(e: Evidence): string {
  const row = (cells: (string | number | null)[]) => cells.map(csvCell).join(',');
  const lines = [
    row([LABEL]),
    row([say('console_export_title', { area: e.area.name })]),
    ...(e.area.demo ? [row([say('console_export_demo')])] : []),
    row([say('console_export_period', { since: day(e.since), until: day(new Date(e.until.getTime() - 1)) })]),
    '',
    row([say('console_export_barriers')]),
    row([
      say('console_export_col_place'), say('console_export_col_problem'), say('console_export_col_where'),
      say('console_export_col_confirmed'), say('console_export_col_stage'), say('console_export_col_note'),
      say('console_export_col_photo'),
    ]),
    ...e.barriers.map((b) =>
      row([b.place ?? e.area.name, hazardName(b.hazard), coords(b), b.confirmedOn, stageName(b.stage), b.note, b.photo]),
    ),
    ...(e.barriers.length ? [] : [row([say('console_export_no_barriers')])]),
    '',
    row([say('console_export_areas')]),
    row([say('console_export_col_place'), say('console_export_col_people'), say('console_export_col_common'), say('console_export_col_box')]),
    ...e.cells.map((c) => row([c.place ?? e.area.name, c.people, hazardName(c.top), c.bounds.join(' ')])),
    row([say('console_export_hidden', { count: e.hidden })]),
    '',
    row([LABEL]),
    row([say('console_export_made', { date: day(e.generatedAt), id: e.exportId })]),
  ];
  // UTF-8 with BOM so spreadsheet programs read place names like Parañaque correctly.
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}

export function evidencePdf(e: Evidence): Uint8Array {
  const lines: PdfLine[] = [
    { text: LABEL, size: 11, bold: true },
    { text: say('console_export_title', { area: e.area.name }), size: 18, bold: true, gap: 6 },
    ...(e.area.demo ? [{ text: say('console_export_demo'), size: 10, bold: true }] : []),
    { text: say('console_export_period', { since: day(e.since), until: day(new Date(e.until.getTime() - 1)) }), gap: 4 },
    { text: say('console_export_pdf_what'), gap: 2 },
    { text: say('console_export_barriers'), size: 13, bold: true, gap: 14 },
  ];
  if (!e.barriers.length) lines.push({ text: say('console_export_no_barriers'), gap: 4 });
  e.barriers.forEach((b, i) => {
    lines.push({ text: `${i + 1}. ${hazardName(b.hazard)}, ${b.place ?? e.area.name}`, bold: true, gap: 6 });
    lines.push({
      text: `${say('console_export_col_where')}: ${coords(b)}. ${say('console_export_col_confirmed')}: ${b.confirmedOn ?? '-'}. ${say('console_export_col_stage')}: ${stageName(b.stage)}.`,
      indent: 14,
    });
    if (b.note) lines.push({ text: `${say('console_export_col_note')}: ${b.note}`, indent: 14 });
    if (b.photo) lines.push({ text: `${say('console_export_col_photo')}: ${b.photo}`, indent: 14, size: 8 });
  });
  lines.push({ text: say('console_export_areas'), size: 13, bold: true, gap: 14 });
  for (const c of e.cells) {
    lines.push({
      text: `${c.place ?? e.area.name}: ${say('console_export_people_line', { people: c.people, problem: hazardName(c.top) })}`,
      gap: 2,
    });
  }
  lines.push({ text: say('console_export_hidden', { count: e.hidden }), gap: 6 });
  lines.push({ text: say('console_export_privacy'), gap: 6, size: 9 });
  return renderPdf(lines, (page, pages) => [
    LABEL,
    `${say('console_export_made', { date: day(e.generatedAt), id: e.exportId })} ${say('console_export_page', { page, pages })}`,
  ]);
}
