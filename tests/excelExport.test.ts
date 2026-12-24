import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  CONSOLIDATED_GROUP_FILL_PALETTE,
  buildConsolidatedWorkbook,
  buildDefaultFileName,
  buildExcelWorkbook,
  buildTsvForClipboard,
  sanitizeSheetName,
  stripInvalidXmlChars,
} from '../src/lib/excelExport';
import { parsePdfBuffer } from '../src/lib/pdfParser';
import type { JobTab } from '../src/types';

const pdf1Path = path.resolve(process.cwd(), '217 HA 2och Gv07.pdf');
const pdf2Path = path.resolve(process.cwd(), '222 HA 2och FE10 laser.pdf');
const hasRealPdfs = fs.existsSync(pdf1Path) && fs.existsSync(pdf2Path);

describe('excelExport', () => {
  it('sanitizes invalid chars, apostrophes, reserved History, and enforces 31-char limit', () => {
    const used = new Set<string>();

    expect(sanitizeSheetName('Заказ/2026: [A*B?]', used)).toBe('Заказ 2026 A B');
    expect(sanitizeSheetName('Лист\u0001A', used)).toBe('ЛистA');
    expect(sanitizeSheetName('ЛистA', used)).toBe('ЛистA (2)');
    expect(sanitizeSheetName(" ' Заказ ' ", used)).toBe('Заказ');
    expect(sanitizeSheetName('History', used)).toBe('History (1)');
    expect(sanitizeSheetName('history', used)).toBe('History (2)');

    const long1 = sanitizeSheetName('Очень длинное название заказа раскроя номер один', used);
    const long2 = sanitizeSheetName('Очень длинное название заказа раскроя номер один', used);
    expect(long1.length).toBeLessThanOrEqual(31);
    expect(long2.length).toBeLessThanOrEqual(31);
    expect(long1.toLowerCase()).not.toBe(long2.toLowerCase());
    expect(long2.endsWith('(2)')).toBe(true);
  });

  it('strips illegal XML chars while preserving surrogate pairs and builds safe filenames / TSV', () => {
    expect(stripInvalidXmlChars('A\u0001\u{1F4C4}\uD800B')).toBe('A\u{1F4C4}B');

    expect(
      buildDefaultFileName([{ id: '1', title: 'CON', rawJob: '', sourceFiles: [], rows: [], pages: [] }]),
    ).toBe('_CON.xlsx');
    expect(
      buildDefaultFileName([{ id: '1', title: 'aux.test', rawJob: '', sourceFiles: [], rows: [], pages: [] }]),
    ).toBe('_aux.test.xlsx');
    expect(
      buildDefaultFileName([{ id: '1', title: 'Order 101...', rawJob: '', sourceFiles: [], rows: [], pages: [] }]),
    ).toBe('Order 101.xlsx');

    const tab: JobTab = {
      id: 't',
      title: 'Order',
      rawJob: '',
      sourceFiles: [],
      pages: [],
      rows: [{ id: 'r1', sheetSize: '1250\tx\r\n2500', quantity: 5, consumption: 2.4, pages: [] }],
    };
    expect(buildTsvForClipboard(tab)).toBe('Лист\tКоличество\tРасход\n1250 x 2500\t5\t2.4');
  });

  it('builds a multi-sheet xlsx workbook with Количество, Расход, and SUM formulas', async () => {
    const tabs: JobTab[] = [
      {
        id: 't1',
        title: 'Order 101',
        rawJob: 'Order 101-JOB000123',
        sourceFiles: ['order101.pdf'],
        pages: [],
        rows: [
          { id: 'r1', sheetSize: '1250 x 2500 x 1.0', quantity: 10, consumption: 10, pages: [] },
          { id: 'r2', sheetSize: '1500 x 3000 x 2.0', quantity: 3, consumption: 2.2, pages: [] },
        ],
      },
      {
        id: 't2',
        title: 'Order 102',
        rawJob: 'Order 102-JOB000456',
        sourceFiles: ['order102.pdf'],
        pages: [],
        rows: [{ id: 'r3', sheetSize: '1500 x 3000 x 8', quantity: 5, consumption: 1.5, pages: [] }],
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
    expect(ws1.getCell('C1').value).toBe('Расход');
    expect(ws1.getCell('A2').value).toBe('1250 x 2500 x 1.0');
    expect(ws1.getCell('B2').value).toBe(10);
    expect(ws1.getCell('C2').value).toBe(10);
    expect(ws1.getCell('A3').value).toBe('1500 x 3000 x 2.0');
    expect(ws1.getCell('B3').value).toBe(3);
    expect(ws1.getCell('C3').value).toBe(2.2);
    expect(ws1.getCell('A4').value).toBe('Итого');
    expect(ws1.getCell('B4').value).toMatchObject({ formula: 'SUM(B2:B3)', result: 13 });
    expect(ws1.getCell('C4').value).toMatchObject({ formula: 'ROUND(SUM(C2:C3),1)', result: 12.2 });
  });

  it('builds a consolidated single-sheet report with 16-color palette wrapping and no Итого row', async () => {
    const tabs: JobTab[] = [];
    for (let i = 0; i < 17; i += 1) {
      tabs.push({
        id: `tab-${i}`,
        title: `Mat ${i + 1}`,
        rawJob: '',
        sourceFiles: [],
        pages: [],
        rows: [
          {
            id: `${i}-1`,
            sheetSize: '1250 x 2800 x 0.9',
            quantity: i + 1,
            consumption: i === 0 ? 0.2 : i + 1,
            pages: [],
          },
          ...(i < 2
            ? [
                {
                  id: `${i}-2`,
                  sheetSize: '1250 x 2600 x 0.9',
                  quantity: (i + 1) * 2,
                  consumption: (i + 1) * 2,
                  pages: [],
                },
              ]
            : []),
        ],
      });
    }

    const workbook = buildConsolidatedWorkbook(tabs);
    const buffer = await workbook.xlsx.writeBuffer();

    const reloaded = new ExcelJS.Workbook();
    await reloaded.xlsx.load(buffer as ArrayBuffer);

    expect(reloaded.worksheets).toHaveLength(1);
    const ws = reloaded.getWorksheet('Сводный отчёт')!;
    expect(ws).toBeDefined();

    // 1 header + 19 data rows
    expect(ws.rowCount).toBe(20);
    expect(ws.getCell('A1').value).toBe('Материал');
    expect(ws.getCell('B1').value).toBe('Лист');
    expect(ws.getCell('C1').value).toBe('Количество');
    expect(ws.getCell('D1').value).toBe('Расход');

    // Mat 1 rows share color 0
    expect(ws.getCell('A2').value).toBe('Mat 1');
    expect(ws.getCell('D2').value).toBe(0.2);
    expect((ws.getCell('A2').fill as ExcelJS.FillPattern).fgColor?.argb).toBe(
      CONSOLIDATED_GROUP_FILL_PALETTE[0],
    );
    expect((ws.getCell('A3').fill as ExcelJS.FillPattern).fgColor?.argb).toBe(
      CONSOLIDATED_GROUP_FILL_PALETTE[0],
    );

    // Mat 2 rows share color 1
    expect(ws.getCell('A4').value).toBe('Mat 2');
    expect((ws.getCell('A4').fill as ExcelJS.FillPattern).fgColor?.argb).toBe(
      CONSOLIDATED_GROUP_FILL_PALETTE[1],
    );

    // Mat 17 wraps around to color 0
    expect(ws.getCell('A20').value).toBe('Mat 17');
    expect((ws.getCell('A20').fill as ExcelJS.FillPattern).fgColor?.argb).toBe(
      CONSOLIDATED_GROUP_FILL_PALETTE[0],
    );
  });

  it.skipIf(!hasRealPdfs)(
    'builds a multi-sheet xlsx workbook from real parsed PDFs with Расход and SUM formulas',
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
      expect(ws1.getCell('B2').value).toBe(12);
      expect(ws1.getCell('C2').value).toBe(12);
      expect(ws1.getCell('B3').value).toBe(2);
      expect(ws1.getCell('C3').value).toBe(2);
      expect(ws1.getCell('B4').value).toMatchObject({ formula: 'SUM(B2:B3)', result: 14 });
      expect(ws1.getCell('C4').value).toMatchObject({ formula: 'ROUND(SUM(C2:C3),1)', result: 14 });

      const ws2 = reloaded.getWorksheet('222 HA 2och FE10 laser')!;
      expect(ws2.getCell('B2').value).toBe(1);
      expect(ws2.getCell('C2').value).toBe(0.2);
      expect(ws2.getCell('B3').value).toMatchObject({ formula: 'SUM(B2:B2)', result: 1 });
      expect(ws2.getCell('C3').value).toMatchObject({ formula: 'ROUND(SUM(C2:C2),1)', result: 0.2 });
    },
  );
});
