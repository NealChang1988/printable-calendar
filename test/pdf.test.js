import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import * as PDFLib from 'pdf-lib';
import { monthlyModel, weeklyCalendarModel } from '../src/lib/models.js';
import { buildPdf } from '../src/lib/pdf.js';
import { pageSize } from '../src/lib/paper.js';

test('Letter and A4 PDF page sizes', async () => {
  const model = monthlyModel({
    year: 2027,
    month: 1,
    weekStart: 'sunday',
    holidays: true,
    notes: { '2027-01-15': 'Dentist' },
  });

  const letter = await buildPdf(PDFLib, model, { paper: 'letter', orientation: 'portrait' });
  const letterDoc = await PDFLib.PDFDocument.load(letter);
  assert.deepEqual(letterDoc.getPage(0).getSize(), { width: 612, height: 792 });

  const a4 = await buildPdf(PDFLib, model, { paper: 'a4', orientation: 'portrait' });
  const a4Doc = await PDFLib.PDFDocument.load(a4);
  const size = a4Doc.getPage(0).getSize();
  assert.equal(Number(size.width.toFixed(2)), 595.28);
  assert.equal(Number(size.height.toFixed(2)), 841.89);

  const [lw, lh] = pageSize('letter', 'landscape');
  assert.deepEqual([lw, lh], [792, 612]);
});

test('weekly calendar PDF uses a clean date range with no question marks', async () => {
  const model = weeklyCalendarModel({ startDate: '2027-01-06', weekStart: 'sunday' });
  const bytes = await buildPdf(PDFLib, model, { paper: 'letter', orientation: 'portrait' });
  const text = extractPdfText(bytes);
  assert.match(text, /January 3 - January 9, 2027/);
  assert.equal(text.includes('?'), false);
  assert.match(text, /Sun 3/);
});

/** @param {Uint8Array} bytes */
function extractPdfText(bytes) {
  const raw = Buffer.from(bytes).toString('latin1');
  let decoded = '';
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRe.exec(raw))) {
    const chunk = Buffer.from(match[1], 'latin1');
    try {
      decoded += inflateSync(chunk).toString('latin1');
    } catch {
      decoded += match[1];
    }
  }
  const parts = [];
  for (const hex of decoded.matchAll(/<([0-9A-Fa-f]+)>/g)) {
    parts.push(Buffer.from(hex[1], 'hex').toString('latin1'));
  }
  for (const literal of decoded.matchAll(/\((?:\\.|[^\\)])*\)/g)) {
    parts.push(literal[0].slice(1, -1));
  }
  return parts.join('\n');
}
