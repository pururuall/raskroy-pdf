import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildExcelWorkbook, sanitizeSheetName } from '../src/lib/excelExport';
import { parsePdfBuffer } from '../src/lib/pdfParser';
import type { JobTab } from '../src/types';

const pdf1Path = path.resolve(process.cwd(), '217 HA 2och Gv07.pdf');
const pdf2Path = path.resolve(process.cwd(), '222 HA 2och FE10 laser.pdf');
const hasRealPdfs = fs.existsSync(pdf1Path) && fs.existsSync(pdf2Path);

describe('excelExport', () => {
  it('sanitizes invalid characters, enforces 31-char limit, and guarantees unique sheet names', () => {
    const used = new Set<string>();

    expect(sanitizeSheetName('Заказ/2026: [A*B?]', used)).toBe('Заказ 2026 A B');
    const long1 = sanitizeSheetName('Очень длинное название заказа раскроя номер один', used);
    const long2 = sanitizeSheetName('Очень длинное название заказа раскроя номер один', used);

    expect(long1.length).toBeLessThanOrEqual(31);
    expect(long2.length).toBeLessThanOrEqual(31);
    expect(long1.toLowerCase()).not.toBe(long2.toLowerCase());
    expect(long2.endsWith('(2)')).toBe(true);
  });

  it('builds a multi-sheet xlsx workbook from synthetic tabs with SUM formulas', async () => {
    const tabs: JobTab[] = [
      {
        id: 't1',
        title: 'Order 101',
        rawJob: 'Order 101-JOB000123',
        sourceFiles: ['order101.pdf'],
        pages: [],
        rows: [
          { id: 'r1', sheetSize: '1250 x 2500 x 1.0', quantity: 10, pages: [] },
          { id: 'r2', sheetSize: '1500 x 3000 x 2.0', quantity: 3, pages: [] },
        ],
      },
      {
        id: 't2',
        title: 'Order 102',
        rawJob: 'Order 102-JOB000456',
        sourceFiles: ['order102.pdf'],
        pages: [],
        rows: [{ id: 'r3', sheetSize: '1500 x 3000 x 8', quantity: 5, pages: [] }],
      },
    ];

    const workbook = buildExcelWorkbook(tabs);
    const buffer = await workbook.xlsx.writeBuffer();

    const reloaded = new ExcelJS.Workbook();
    await reloaded.xlsx.load(buffer as ArrayBuffer);

    expect(reloaded.worksheets.map((ws) => ws.name)).toEqual(['Order 101', 'Order 102']);

    const ws1 = reloaded.getWorksheet('Order 101')!;
    expect(ws1.getCell('A1').value).toBe('Лист');
    expect(ws1.getCell('B1').value).toBe('Количество');
    expect(ws1.getCell('A2').value).toBe('1250 x 2500 x 1.0');
    expect(ws1.getCell('B2').value).toBe(10);
    expect(ws1.getCell('A3').value).toBe('1500 x 3000 x 2.0');
    expect(ws1.getCell('B3').value).toBe(3);
    expect(ws1.getCell('A4').value).toBe('Итого');
    expect(ws1.getCell('B4').value).toMatchObject({ formula: 'SUM(B2:B3)', result: 13 });

    const ws2 = reloaded.getWorksheet('Order 102')!;
    expect(ws2.getCell('A2').value).toBe('1500 x 3000 x 8');
    expect(ws2.getCell('B2').value).toBe(5);
    expect(ws2.getCell('A3').value).toBe('Итого');
    expect(ws2.getCell('B3').value).toMatchObject({ formula: 'SUM(B2:B2)', result: 5 });
  });

  it.skipIf(!hasRealPdfs)(
    'builds a multi-sheet xlsx workbook from real parsed PDFs with SUM formulas',
    async () => {
      const pdf1 = fs.readFileSync(pdf1Path);
      const pdf2 = fs.readFileSync(pdf2Path);

      const res1 = await parsePdfBuffer(pdf1, '217 HA 2och Gv07.pdf');
      const res2 = await parsePdfBuffer(pdf2, '222 HA 2och FE10 laser.pdf');

      const tabs: JobTab[] = [
        { id: 't1', ...res1.tabs[0] },
        { id: 't2', ...res2.tabs[0] },
      ];

      const workbook = buildExcelWorkbook(tabs);
      const buffer = await workbook.xlsx.writeBuffer();

      const reloaded = new ExcelJS.Workbook();
      await reloaded.xlsx.load(buffer as ArrayBuffer);

      expect(reloaded.worksheets.map((ws) => ws.name)).toEqual([
        '217 HA 2och Gv07',
        '222 HA 2och FE10 laser',
      ]);

      const ws1 = reloaded.getWorksheet('217 HA 2och Gv07')!;
      expect(ws1.getCell('A1').value).toBe('Лист');
      expect(ws1.getCell('B1').value).toBe('Количество');
      expect(ws1.getCell('A2').value).toBe('1250 x 2800 x 0.7');
      expect(ws1.getCell('B2').value).toBe(12);
      expect(ws1.getCell('A3').value).toBe('1250 x 2100 x 0.7');
      expect(ws1.getCell('B3').value).toBe(2);
      expect(ws1.getCell('A4').value).toBe('Итого');
      expect(ws1.getCell('B4').value).toMatchObject({ formula: 'SUM(B2:B3)', result: 14 });

      const ws2 = reloaded.getWorksheet('222 HA 2och FE10 laser')!;
      expect(ws2.getCell('A1').value).toBe('Лист');
      expect(ws2.getCell('B1').value).toBe('Количество');
      expect(ws2.getCell('A2').value).toBe('1500 x 3000 x 10');
      expect(ws2.getCell('B2').value).toBe(1);
      expect(ws2.getCell('A3').value).toBe('Итого');
      expect(ws2.getCell('B3').value).toMatchObject({ formula: 'SUM(B2:B2)', result: 1 });
    },
  );
});
