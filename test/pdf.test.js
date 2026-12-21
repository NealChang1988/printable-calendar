import test from 'node:test';
import assert from 'node:assert/strict';
import * as PDFLib from 'pdf-lib';
import { monthlyModel } from '../src/lib/models.js';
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
