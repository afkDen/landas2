/**
 * A small text-only PDF writer for the console's evidence export (THREAT_MODEL C6: "the PDF generator draws text
 * only, no HTML"). PDF 1.4, A4 portrait, the standard Helvetica faces with WinAnsi encoding, uncompressed content.
 * No fonts, images, links, scripts or forms are written, so nothing in a report can become active content.
 * Why not a library: docs/DECISIONS.md ("Console evidence export").
 */

export type PdfLine = { text: string; size?: number; bold?: boolean; gap?: number; indent?: number };

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 56;
const FOOTER_H = 40;

/** WinAnsi (cp1252) bytes for the characters Filipino place names and plain English need; anything else is "?". */
const CP1252_EXTRA: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a,
  '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97,
  '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};

export function winAnsi(text: string): number[] {
  const out: number[] = [];
  for (const ch of text.normalize('NFC')) {
    const code = ch.codePointAt(0)!;
    if (code >= 0x20 && code <= 0x7e) out.push(code);
    else if (code >= 0xa0 && code <= 0xff) out.push(code);
    else if (CP1252_EXTRA[ch] !== undefined) out.push(CP1252_EXTRA[ch]);
    else if (code === 0x09) out.push(0x20);
    else out.push(0x3f);
  }
  return out;
}

/** A PDF literal string: WinAnsi bytes with ( ) \ escaped, as a latin1 JS string. */
function literal(text: string): string {
  let s = '(';
  for (const b of winAnsi(text)) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) s += '\\' + String.fromCharCode(b);
    else s += String.fromCharCode(b);
  }
  return s + ')';
}

/** Rough Helvetica width (0.5 em average, 0.56 bold): enough to wrap without running off the page. */
function wrap(text: string, size: number, bold: boolean, width: number): string[] {
  const perChar = size * (bold ? 0.56 : 0.5);
  const max = Math.max(10, Math.floor(width / perChar));
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= max) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
    while (line.length > max) {
      lines.push(line.slice(0, max));
      line = line.slice(max);
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/**
 * Lays the lines out on as many pages as needed and writes the file. `footer(page, pages)` is drawn at the bottom
 * of every page, so the label can never be cropped off a printed page.
 */
export function renderPdf(lines: readonly PdfLine[], footer: (page: number, pages: number) => string[]): Uint8Array {
  type Placed = { text: string; size: number; bold: boolean; x: number; y: number };
  const pages: Placed[][] = [[]];
  let y = PAGE_H - MARGIN;
  const bottom = MARGIN + FOOTER_H;
  for (const l of lines) {
    const size = l.size ?? 10;
    const bold = !!l.bold;
    const indent = l.indent ?? 0;
    y -= l.gap ?? 0;
    for (const part of wrap(l.text, size, bold, PAGE_W - 2 * MARGIN - indent)) {
      const lead = size * 1.4;
      if (y - lead < bottom) {
        pages.push([]);
        y = PAGE_H - MARGIN;
      }
      y -= lead;
      pages.at(-1)!.push({ text: part, size, bold, x: MARGIN + indent, y });
    }
  }

  const objects: string[] = [];
  // push returns the new length, which is the 1-based object number.
  const add = (body: string) => objects.push(body);
  const catalog = add('');
  const pagesObj = add('');
  const regular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const boldFont = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  pages.forEach((placed, i) => {
    const foot = footer(i + 1, pages.length);
    const all: Placed[] = [
      ...placed,
      ...foot.map((text, j) => ({ text, size: 8, bold: j === 0, x: MARGIN, y: MARGIN + (foot.length - 1 - j) * 11 })),
    ];
    const stream = all
      .map((p) => `BT /${p.bold ? 'F2' : 'F1'} ${p.size} Tf ${p.x.toFixed(2)} ${p.y.toFixed(2)} Td ${literal(p.text)} Tj ET`)
      .join('\n');
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(
      add(
        `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
          `/Resources << /Font << /F1 ${regular} 0 R /F2 ${boldFont} 0 R >> >> /Contents ${content} 0 R >>`,
      ),
    );
  });
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  // Every character above is one byte (latin1), so string offsets are byte offsets.
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}
