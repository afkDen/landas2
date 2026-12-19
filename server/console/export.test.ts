import { describe, expect, test } from 'vitest';
import { LABEL, csvCell, evidenceCsv, evidencePdf, type Evidence } from './export.js';
import { renderPdf, winAnsi } from './pdf.js';

const sample = (over: Partial<Evidence> = {}): Evidence => ({
  area: { name: 'Demo City (test)', demo: true },
  exportId: 'ab12cd34',
  generatedAt: new Date('2026-12-20T03:00:00Z'),
  since: new Date('2025-11-30T16:00:00Z'),
  until: new Date('2026-12-19T16:00:00Z'),
  barriers: [
    {
      id: '00000000-0000-4000-8000-000000000001', hazard: 'no_curb_ramp', place: 'Demo Barangay Uno', lon: 121.01234, lat: 14.61234,
      confirmedOn: '2026-12-01', stage: 'scheduled', note: '=HYPERLINK("http://x")', photo: null,
    },
  ],
  cells: [{ id: '1:2', bounds: [120, 14, 120.0025, 14.0025], people: 10, level: 1, top: 'broken_surface', place: 'Parañaque' }],
  hidden: 3,
  ...over,
});

describe('evidence exports (THREAT_MODEL C6)', () => {
  test('the label is the exact wording the spec asks for', () => {
    expect(LABEL).toBe('BP 344 benchmark evidence (not a compliance certificate)');
  });

  test('CSV: BOM, label first and last, demo warning, export number, hidden count', () => {
    const csv = evidenceCsv(sample());
    expect(csv.startsWith('\ufeff')).toBe(true);
    const lines = csv.slice(1).trimEnd().split('\r\n');
    expect(lines[0]).toBe(`"${LABEL}"`);
    expect(lines.at(-2)).toBe(`"${LABEL}"`);
    expect(lines.at(-1)).toContain('ab12cd34');
    expect(csv).toContain('Demo area');
    expect(csv).toContain('Areas with too few reports to show: 3');
    expect(csv).toContain('Parañaque');
  });

  test('CSV cells cannot start a formula, and quotes are doubled', () => {
    for (const bad of ['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx']) expect(csvCell(bad)).toMatch(/^"'/);
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(null)).toBe('""');
    expect(evidenceCsv(sample())).toContain(`"'=HYPERLINK(""http://x"")"`);
  });

  test('no reporter, vote, trip or Hatid field can appear: the types carry none, and the output has no account ids', () => {
    const csv = evidenceCsv(sample());
    expect(csv).not.toMatch(/reporter_id|user_id|handle|alias|hatid_|votes?\b/i);
  });

  test('PDF: a valid text-only file with the label on every page and the export number', () => {
    const many = sample({
      barriers: Array.from({ length: 90 }, (_, i) => ({ ...sample().barriers[0]!, id: `id-${i}`, note: `Work order ${i}` })),
    });
    const bytes = evidencePdf(many);
    const text = Buffer.from(bytes).toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    const pages = Number(/\/Count (\d+)/.exec(text)![1]);
    expect(pages).toBeGreaterThan(1);
    const drawn = `(${LABEL.replace(/[()]/g, (c) => `\\${c}`)})`;
    expect(text.split(drawn).length - 1).toBeGreaterThanOrEqual(pages + 1);
    expect(text).toContain('ab12cd34');
    // No active content.
    expect(text).not.toMatch(/\/JavaScript|\/JS|\/OpenAction|\/AA|\/URI|\/Launch|\/EmbeddedFile|\/AcroForm/);
    // The xref offsets point at the objects they name.
    const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
    const offsets = text.slice(xref).split('\n').slice(3).filter((l) => / n $/.test(l)).map((l) => Number(l.slice(0, 10)));
    offsets.forEach((o, i) => expect(text.slice(o, o + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });

  test('PDF strings escape brackets and backslashes, and map Filipino letters to WinAnsi', () => {
    expect(winAnsi('Parañaque')).toContain(0xf1);
    expect(winAnsi('漢')).toEqual([0x3f]);
    const text = Buffer.from(renderPdf([{ text: 'a (b) \\ c' }], () => ['f'])).toString('latin1');
    expect(text).toContain('(a \\(b\\) \\\\ c)');
  });
});
