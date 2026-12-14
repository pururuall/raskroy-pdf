import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  aggregatePagesToTabs,
  deduplicateTabTitle,
  normalizeSheetSize,
  parsePageItems,
  parsePdfBuffer,
  stripJobSuffix,
  type PositionedTextItem,
} from '../src/lib/pdfParser';

const pdf1Path = path.resolve(process.cwd(), '217 HA 2och Gv07.pdf');
const pdf2Path = path.resolve(process.cwd(), '222 HA 2och FE10 laser.pdf');

describe('pdfParser helpers', () => {
  it('strips -JOB suffix cleanly and preserves names without it', () => {
    expect(stripJobSuffix('Order 101-JOB000123')).toBe('Order 101');
    expect(stripJobSuffix('222 HA 2och FE10 laser-JOB020222')).toBe('222 HA 2och FE10 laser');
    expect(stripJobSuffix('Заказ 105 без хвоста')).toBe('Заказ 105 без хвоста');
  });

  it('normalizes sheet dimensions across separators and decimal commas', () => {
    expect(normalizeSheetSize('1250 x 2800 x 0.7')).toBe('1250 x 2800 x 0.7');
    expect(normalizeSheetSize('1250х2100×0,7')).toBe('1250 x 2100 x 0.7');
    expect(normalizeSheetSize('1500 * 3000')).toBe('1500 x 3000');
  });

  it('deduplicates tab titles case-insensitively', () => {
    expect(deduplicateTabTitle('Order 101', [])).toBe('Order 101');
    expect(deduplicateTabTitle('Order 101', ['order 101'])).toBe('Order 101 (2)');
    expect(deduplicateTabTitle('Order 101', ['Order 101', 'Order 101 (2)'])).toBe(
      'Order 101 (3)',
    );
  });

  it('parses coordinate items with split x glyphs, ignores lower Лист column and right date, and sums duplicates', () => {
    const makeSyntheticPage = (
      sheetDims: [string, string, string],
      qty: string,
      cnc: string,
    ): PositionedTextItem[] => [
      // Header zone (y <= 28% of 842 = 235)
      { str: 'Ссылка', x: 135, y: 34, width: 90, height: 24 },
      { str: '1A', x: 249, y: 32, width: 25, height: 17 },
      { str: 'Количество', x: 460, y: 31, width: 87, height: 15 },
      { str: qty, x: 550, y: 31, width: 10, height: 15 },
      { str: 'Работа', x: 135, y: 51, width: 43, height: 12 },
      { str: 'Order 101-JOB000123', x: 250, y: 51, width: 150, height: 12 },
      { str: 'Лист', x: 135, y: 69, width: 47, height: 20 },
      { str: sheetDims[0], x: 335, y: 66, width: 22, height: 10 },
      { str: 'x', x: 382, y: 66, width: 5, height: 10 },
      { str: sheetDims[1], x: 394, y: 66, width: 22, height: 10 },
      { str: 'x', x: 443, y: 66, width: 5, height: 10 },
      { str: sheetDims[2], x: 453, y: 66, width: 14, height: 10 },
      { str: '01.12.2026', x: 512, y: 67, width: 62, height: 12 },
      { str: 'CNC', x: 135, y: 83, width: 27, height: 12 },
      { str: cnc, x: 249, y: 83, width: 70, height: 12 },
      // Middle zone
      { str: 'Материал', x: 10, y: 440, width: 50, height: 10 },
      { str: 'Laser', x: 150, y: 440, width: 30, height: 10 },
      // Decoy lower parts table "Лист" header (must be ignored)
      { str: 'Лист', x: 260, y: 510, width: 25, height: 10 },
      { str: '999 x 999', x: 480, y: 530, width: 45, height: 10 },
    ];

    const p1 = parsePageItems(makeSyntheticPage(['1250', '2500', '1.0'], '6', '101-01'), 595, 842, 1, 'order.pdf');
    const p2 = parsePageItems(makeSyntheticPage(['1250', '2500', '1.0'], '4', '101-02'), 595, 842, 2, 'order.pdf');
    const p3 = parsePageItems(makeSyntheticPage(['1500', '3000', '2.0'], '3', '101-03'), 595, 842, 3, 'order.pdf');

    const tabs = aggregatePagesToTabs([p1, p2, p3]);
    expect(tabs).toHaveLength(1);
    expect(tabs[0].title).toBe('Order 101');
    expect(tabs[0].rawJob).toBe('Order 101-JOB000123');
    expect(tabs[0].material).toBe('Laser');
    expect(tabs[0].rows).toHaveLength(2);
    expect(tabs[0].rows[0]).toMatchObject({ sheetSize: '1250 x 2500 x 1.0', quantity: 10 });
    expect(tabs[0].rows[0].pages).toHaveLength(2);
    expect(tabs[0].rows[1]).toMatchObject({ sheetSize: '1500 x 3000 x 2.0', quantity: 3 });
  });
});

describe('real Lantek PDF integration', () => {
  it.skipIf(!fs.existsSync(pdf1Path))(
    'parses 217 HA 2och Gv07.pdf and sums duplicate sheet sizes across pages',
    async () => {
      const data = fs.readFileSync(pdf1Path);
      const result = await parsePdfBuffer(data, '217 HA 2och Gv07.pdf');

      expect(result.warnings).toEqual([]);
      expect(result.tabs).toHaveLength(1);

      const tab = result.tabs[0];
      expect(tab.title).toBe('217 HA 2och Gv07');
      expect(tab.rawJob).toBe('217 HA 2och Gv07-JOB020217');
      expect(tab.pages).toHaveLength(4);
      expect(tab.rows).toHaveLength(2);

      expect(tab.rows[0].sheetSize).toBe('1250 x 2800 x 0.7');
      expect(tab.rows[0].quantity).toBe(12);
      expect(tab.rows[0].pages).toHaveLength(2);
      expect(tab.rows[0].pages[0]).toMatchObject({
        pageNumber: 1,
        quantity: 8,
        cnc: '217 Gv07 04',
      });
      expect(tab.rows[0].pages[1]).toMatchObject({
        pageNumber: 2,
        quantity: 4,
        cnc: '217 Gv07 01',
      });

      expect(tab.rows[1].sheetSize).toBe('1250 x 2100 x 0.7');
      expect(tab.rows[1].quantity).toBe(2);
      expect(tab.rows[1].pages).toHaveLength(2);
      expect(tab.rows[1].pages[0]).toMatchObject({
        pageNumber: 3,
        quantity: 1,
        cnc: '217 Gv07 02',
      });
      expect(tab.rows[1].pages[1]).toMatchObject({
        pageNumber: 4,
        quantity: 1,
        cnc: '217 Gv07 03',
      });
    },
  );

  it.skipIf(!fs.existsSync(pdf2Path))('parses 222 HA 2och FE10 laser.pdf accurately', async () => {
    const data = fs.readFileSync(pdf2Path);
    const result = await parsePdfBuffer(data, '222 HA 2och FE10 laser.pdf');

    expect(result.warnings).toEqual([]);
    expect(result.tabs).toHaveLength(1);

    const tab = result.tabs[0];
    expect(tab.title).toBe('222 HA 2och FE10 laser');
    expect(tab.rawJob).toBe('222 HA 2och FE10 laser-JOB020222');
    expect(tab.pages).toHaveLength(1);
    expect(tab.rows).toHaveLength(1);

    expect(tab.rows[0].sheetSize).toBe('1500 x 3000 x 10');
    expect(tab.rows[0].quantity).toBe(1);
    expect(tab.rows[0].pages[0]).toMatchObject({
      pageNumber: 1,
      quantity: 1,
      cnc: '222 FE10',
    });
  });
});
