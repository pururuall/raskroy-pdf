import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  aggregatePagesToTabs,
  applyConsumptionCalculation,
  deduplicateTabTitle,
  normalizeSheetSize,
  parsePageItems,
  parsePdfBuffer,
  recalculateTabConsumption,
  resolveMachineMode,
  stripJobSuffix,
  type PositionedTextItem,
} from '../src/lib/pdfParser';
import type { JobTab, ParsedPage } from '../src/types';

const pdf1Path = path.resolve(process.cwd(), '217 HA 2och Gv07.pdf');
const pdf2Path = path.resolve(process.cwd(), '222 HA 2och FE10 laser.pdf');

function buildLantekFrameAndDividersStream(): string {
  return `
0 0 0 RG 0.8 w
5.52 8.96 m 5.52 833.84 l S
588.72 8.96 m 588.72 833.84 l S
5.52 434.60 m 588.72 434.60 l S
5.52 755.96 m 588.72 755.96 l S
`;
}

function buildSinglePageVectorPdfBytes(contentStream: string): Uint8Array {
  const normalizedStream = contentStream.replace(/\r\n/g, '\n').trim() + '\n';
  const streamLen = Buffer.byteLength(normalizedStream, 'ascii');

  const offsets: number[] = [];
  let out = '%PDF-1.4\n';
  const push = (chunk: string) => {
    offsets.push(Buffer.byteLength(out, 'ascii'));
    out += chunk;
  };

  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  push('2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj\n');
  push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << >> /Contents 4 0 R >>\nendobj\n',
  );
  push(`4 0 obj\n<< /Length ${streamLen} >>\nstream\n${normalizedStream}endstream\nendobj\n`);

  const xrefOffset = Buffer.byteLength(out, 'ascii');
  out += `xref\n0 5\n0000000000 65535 f \n`;
  for (const off of offsets) {
    out += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new Uint8Array(Buffer.from(out, 'ascii'));
}

function buildMinimalZeroPagePdfBytes(): Uint8Array {
  const offsets: number[] = [];
  let out = '%PDF-1.4\n';
  const push = (chunk: string) => {
    offsets.push(Buffer.byteLength(out, 'ascii'));
    out += chunk;
  };
  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  push('2 0 obj\n<< /Type /Pages /Count 0 /Kids [] >>\nendobj\n');

  const xrefOffset = Buffer.byteLength(out, 'ascii');
  out += `xref\n0 3\n0000000000 65535 f \n`;
  for (const off of offsets) {
    out += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'ascii'));
}

function makeBasePage(overrides: Partial<ParsedPage> = {}): ParsedPage {
  return {
    pageNumber: 1,
    fileName: 'test.pdf',
    rawJob: 'Job',
    jobName: 'Job',
    sheetSize: '1500 x 3000 x 2',
    quantity: 1,
    cropOrientation: 'none',
    machineMode: 'laser',
    sheetConsumptionPerUnit: 1,
    consumption: 1,
    ...overrides,
  };
}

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
      { str: 'Материал', x: 10, y: 440, width: 50, height: 10 },
      { str: 'Laser', x: 150, y: 440, width: 30, height: 10 },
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
    expect(tabs[0].rows[0]).toMatchObject({ sheetSize: '1250 x 2500 x 1.0', quantity: 10, consumption: 10 });
    expect(tabs[0].rows[0].pages).toHaveLength(2);
    expect(tabs[0].rows[1]).toMatchObject({ sheetSize: '1500 x 3000 x 2.0', quantity: 3, consumption: 3 });
  });

  it('respects maxX bounds, tight spacing, and trailing colons', () => {
    const items: PositionedTextItem[] = [
      { str: 'Количество:', x: 450, y: 31, width: 88, height: 20 },
      { str: '7', x: 543, y: 31, width: 10, height: 20 },
      { str: 'Работа:', x: 135, y: 51, width: 48, height: 12 },
      { str: 'Order 303-JOB01', x: 240, y: 51, width: 120, height: 12 },
      { str: 'Лист:', x: 135, y: 69, width: 50, height: 20 },
      { str: '1500x3000x2', x: 240, y: 69, width: 90, height: 12 },
      { str: 'CNC', x: 135, y: 85, width: 27, height: 12 },
      { str: '14:20:00 RIGHT_COLUMN', x: 515, y: 85, width: 75, height: 12 },
      { str: 'Материал', x: 20, y: 440, width: 50, height: 10 },
      { str: 'OTHER_SIDE', x: 350, y: 440, width: 70, height: 10 },
    ];

    const parsed = parsePageItems(items, 595, 842, 1, '303.pdf');
    expect(parsed.jobName).toBe('Order 303');
    expect(parsed.sheetSize).toBe('1500 x 3000 x 2');
    expect(parsed.quantity).toBe(7);
    expect(parsed.cnc).toBeUndefined();
    expect(parsed.material).toBeUndefined();
  });

  it('throws clear Russian error on corrupt PDF and warns on zero-page PDF', async () => {
    const garbage = new Uint8Array(Buffer.from('NOT A VALID PDF FILE CONTENT', 'ascii'));
    await expect(parsePdfBuffer(garbage, 'bad.pdf')).rejects.toThrow(/bad\.pdf.*повреждён/);

    const empty = await parsePdfBuffer(buildMinimalZeroPagePdfBytes(), 'empty_pages.pdf');
    expect(empty.tabs).toHaveLength(0);
    expect(empty.warnings.some((w) => w.includes('не содержит страниц'))).toBe(true);
  });
});

describe('Krot consumption calculation rules', () => {
  it('applies laser rules: vertical whole, horizontal fractional, 85% cutoff, min 0.1', () => {
    const laserVert = makeBasePage({
      sheetSize: '1250 x 2800 x 0.7',
      material: 'Laser',
      machine: 'Soitaab / Plasma Expert',
      quantity: 4,
      isSheetHorizontalInDrawing: false,
      cropOrientation: 'vertical',
      geometryUsedRatio: 0.5,
    });
    applyConsumptionCalculation(laserVert, 'crop_geometry_round');
    expect(laserVert.machineMode).toBe('laser');
    expect(laserVert.consumption).toBe(4);

    const laserHoriz = makeBasePage({
      sheetSize: '1500 x 3000 x 10',
      material: 'Laser',
      quantity: 1,
      isSheetHorizontalInDrawing: false,
      cropOrientation: 'horizontal',
      geometryUsedRatio: 0.23,
      usedY: 540,
    });
    applyConsumptionCalculation(laserHoriz, 'crop_geometry_round');
    expect(laserHoriz.consumption).toBe(0.2);

    applyConsumptionCalculation(laserHoriz, 'crop_geometry_ceiling');
    expect(laserHoriz.consumption).toBe(0.3);

    applyConsumptionCalculation(laserHoriz, 'used_dimensions_round');
    expect(laserHoriz.consumption).toBe(0.2);

    const over85 = makeBasePage({ material: 'Laser', cropOrientation: 'horizontal', geometryUsedRatio: 0.86 });
    applyConsumptionCalculation(over85, 'crop_geometry_round');
    expect(over85.consumption).toBe(1);

    const exactly85 = makeBasePage({ material: 'Laser', cropOrientation: 'horizontal', geometryUsedRatio: 0.85 });
    applyConsumptionCalculation(exactly85, 'crop_geometry_round');
    expect(exactly85.consumption).toBe(0.9);

    const tiny = makeBasePage({ material: 'Laser', cropOrientation: 'horizontal', geometryUsedRatio: 0.03 });
    applyConsumptionCalculation(tiny, 'crop_geometry_round');
    expect(tiny.consumption).toBe(0.1);
  });

  it('applies plasma (aria b) rules and prioritizes explicit material over aspect ratio', () => {
    const plasmaHoriz = makeBasePage({
      sheetSize: '1500 x 3000 x 10',
      material: 'aria b',
      quantity: 2,
      isSheetHorizontalInDrawing: true,
      cropOrientation: 'horizontal',
      geometryUsedRatio: 0.4,
    });
    applyConsumptionCalculation(plasmaHoriz, 'crop_geometry_round');
    expect(plasmaHoriz.machineMode).toBe('plasma');
    expect(plasmaHoriz.consumption).toBe(2);

    const plasmaVert = makeBasePage({
      sheetSize: '3000 x 1500 x 10',
      material: 'aria b',
      quantity: 3,
      isSheetHorizontalInDrawing: null,
      cropOrientation: 'vertical',
      geometryUsedRatio: 0.23,
      usedX: 720,
    });
    applyConsumptionCalculation(plasmaVert, 'crop_geometry_round');
    expect(plasmaVert.machineMode).toBe('plasma');
    expect(plasmaVert.consumption).toBe(0.6);

    applyConsumptionCalculation(plasmaVert, 'crop_geometry_ceiling');
    expect(plasmaVert.consumption).toBe(0.9);

    applyConsumptionCalculation(plasmaVert, 'used_dimensions_round');
    expect(plasmaVert.consumption).toBe(0.6);

    const laserRemnant = makeBasePage({
      sheetSize: '1250 x 1000 x 2',
      material: 'FE 2 LASER',
      machine: 'Soitaab / Plasma Expert',
      isSheetHorizontalInDrawing: true,
      cropOrientation: 'horizontal',
      usedY: 400,
    });
    expect(resolveMachineMode(laserRemnant)).toBe('laser');
    applyConsumptionCalculation(laserRemnant, 'used_dimensions_round');
    expect(laserRemnant.consumption).toBe(0.4);

    const plasmaRemnant = makeBasePage({
      sheetSize: '1000 x 1500 x 10',
      material: 'XD FE 130A O2/ARIA B',
      isSheetHorizontalInDrawing: false,
      cropOrientation: 'vertical',
      usedX: 250,
    });
    expect(resolveMachineMode(plasmaRemnant)).toBe('plasma');
    applyConsumptionCalculation(plasmaRemnant, 'used_dimensions_round');
    expect(plasmaRemnant.consumption).toBe(0.3);

    const plasmaExpertWithoutAria = makeBasePage({
      sheetSize: '1500 x 3000 x 10',
      material: 'FE 10',
      machine: 'Soitaab / Plasma Expert',
      isSheetHorizontalInDrawing: false,
      cropOrientation: 'horizontal',
      geometryUsedRatio: 0.85 + 1e-7,
    });
    expect(resolveMachineMode(plasmaExpertWithoutAria)).toBe('laser');
    applyConsumptionCalculation(plasmaExpertWithoutAria, 'crop_geometry_round');
    expect(plasmaExpertWithoutAria.consumption).toBe(0.9);
  });

  it('recalculates non-manual rows on mode change while preserving manual edits', () => {
    const p1 = applyConsumptionCalculation(
      makeBasePage({
        jobName: 'ModeJob',
        sheetSize: '1500 x 3000 x 8',
        material: 'Laser',
        cropOrientation: 'horizontal',
        geometryUsedRatio: 0.23,
      }),
      'crop_geometry_round',
    );
    const p2 = applyConsumptionCalculation(
      makeBasePage({
        jobName: 'ModeJob',
        sheetSize: '1250 x 2500 x 2',
        material: 'Laser',
        cropOrientation: 'horizontal',
        geometryUsedRatio: 0.23,
      }),
      'crop_geometry_round',
    );
    const rawTab = aggregatePagesToTabs([p1, p2])[0];
    const tab: JobTab = {
      id: 't1',
      ...rawTab,
      rows: [
        rawTab.rows[0],
        { ...rawTab.rows[1], consumption: 0.7, isConsumptionManuallyEdited: true },
      ],
    };

    const updated = recalculateTabConsumption(tab, 'crop_geometry_ceiling');
    expect(updated.rows[0].consumption).toBe(0.3);
    expect(updated.rows[1].consumption).toBe(0.7);
    expect(updated.rows[1].isConsumptionManuallyEdited).toBe(true);
  });
});

describe('Krot vector geometry extraction', () => {
  it('detects wide horizontal plasma sheet with vertical vs horizontal crop', async () => {
    const vertStream =
      buildLantekFrameAndDividersStream() +
      `
0 0 0 RG 0.8 w
13.8 453.0 m 580.4 453.0 l S
580.4 453.0 m 580.4 737.0 l S
13.8 737.0 m 580.4 737.0 l S
13.8 453.0 m 13.8 737.0 l S
0 0 0 rg
65.0 453.0 m 580.4 453.0 l 580.4 737.0 l 65.0 737.0 l h f
1 1 0 RG 1 w
65.0 453.0 m 65.0 737.0 l S
`;
    const vertRes = await parsePdfBuffer(buildSinglePageVectorPdfBytes(vertStream), 'aria_b_plasma_vert.pdf');
    const vertPage = vertRes.tabs[0].pages[0];
    expect(vertPage.isSheetHorizontalInDrawing).toBe(true);
    expect(vertPage.machineMode).toBe('plasma');
    expect(vertPage.cropOrientation).toBe('vertical');
    expect(vertPage.geometryUsedRatio).toBeGreaterThanOrEqual(0.08);
    expect(vertPage.geometryUsedRatio).toBeLessThanOrEqual(0.1);
    expect(vertPage.sheetConsumptionPerUnit).toBe(0.1);

    const horizStream =
      buildLantekFrameAndDividersStream() +
      `
0 0 0 RG 0.8 w
13.8 453.0 m 580.4 453.0 l S
580.4 453.0 m 580.4 737.0 l S
13.8 737.0 m 580.4 737.0 l S
13.8 453.0 m 13.8 737.0 l S
0 0 0 rg
13.8 453.0 m 580.4 453.0 l 580.4 580.0 l 13.8 580.0 l h f
1 1 0 RG 1 w
13.8 580.0 m 580.4 580.0 l S
`;
    const horizRes = await parsePdfBuffer(buildSinglePageVectorPdfBytes(horizStream), 'aria_b_plasma_horiz.pdf');
    const horizPage = horizRes.tabs[0].pages[0];
    expect(horizPage.machineMode).toBe('plasma');
    expect(horizPage.cropOrientation).toBe('horizontal');
    expect(horizPage.sheetConsumptionPerUnit).toBe(1);
  });

  it('computes exact polygon area for stepped L-shaped yellow crop', async () => {
    const stream =
      buildLantekFrameAndDividersStream() +
      `
0 0 0 RG 0.8 w
220.0 443.0 m 372.0 443.0 l S
372.0 443.0 m 372.0 747.0 l S
220.0 747.0 m 372.0 747.0 l S
220.0 443.0 m 220.0 747.0 l S
0 0 0 rg
220.0 443.0 m 372.0 443.0 l 372.0 680.0 l 273.0 680.0 l 273.0 668.0 l 220.0 668.0 l h f
1 1 0 RG 1 w
220.0 668.0 m 273.0 668.0 l S
273.0 668.0 m 273.0 680.0 l S
273.0 680.0 m 372.0 680.0 l S
`;
    const pdfBytes = buildSinglePageVectorPdfBytes(stream);

    const roundRes = await parsePdfBuffer(pdfBytes, 'laser_stepped.pdf', 'crop_geometry_round');
    const roundPage = roundRes.tabs[0].pages[0];
    expect(roundPage.isSheetHorizontalInDrawing).toBe(false);
    expect(roundPage.machineMode).toBe('laser');
    expect(roundPage.cropOrientation).toBe('horizontal');
    expect(roundPage.geometryUsedRatio).toBeGreaterThanOrEqual(0.22);
    expect(roundPage.geometryUsedRatio).toBeLessThanOrEqual(0.25);
    expect(roundPage.sheetConsumptionPerUnit).toBe(0.2);

    const ceilRes = await parsePdfBuffer(pdfBytes, 'laser_stepped.pdf', 'crop_geometry_ceiling');
    expect(ceilRes.tabs[0].pages[0].sheetConsumptionPerUnit).toBe(0.3);
  });

  it('ignores non-crop colored lines and deduplicates multiple remnants and narrow strips', async () => {
    const coloredStream =
      buildLantekFrameAndDividersStream() +
      `
0 0 0 RG 0.8 w
220.0 443.0 m 372.0 443.0 l S
372.0 443.0 m 372.0 747.0 l S
220.0 747.0 m 372.0 747.0 l S
220.0 443.0 m 220.0 747.0 l S
0 0 1 RG 1 w
220.0 600.0 m 372.0 600.0 l S
1 0 0 RG 1 w
240.0 500.0 m 350.0 500.0 l S
`;
    const coloredRes = await parsePdfBuffer(buildSinglePageVectorPdfBytes(coloredStream), 'full_sheet_colored.pdf');
    expect(coloredRes.tabs[0].pages[0].cropOrientation).toBe('none');
    expect(coloredRes.tabs[0].pages[0].geometryUsedRatio).toBeNull();
    expect(coloredRes.tabs[0].pages[0].sheetConsumptionPerUnit).toBe(1);

    const multiStream =
      buildLantekFrameAndDividersStream() +
      `
0 0 0 RG 0.8 w
220.0 443.0 152.0 304.0 re S
0 0 0 rg
220.0 443.0 m 372.0 443.0 l 372.0 625.4 l 220.0 625.4 l h f
220.0 443.0 m 372.0 443.0 l 372.0 625.4 l 220.0 625.4 l h f
220.0 625.4 m 296.0 625.4 l 296.0 686.2 l 220.0 686.2 l h f
1 1 0 RG 1 w
220.0 686.2 m 296.0 686.2 l S
296.0 686.2 m 296.0 625.4 l S
296.0 625.4 m 372.0 625.4 l S
`;
    const multiRes = await parsePdfBuffer(buildSinglePageVectorPdfBytes(multiStream), 'laser_multi_remnant.pdf');
    expect(multiRes.tabs[0].pages[0].geometryUsedRatio).toBeGreaterThanOrEqual(0.29);
    expect(multiRes.tabs[0].pages[0].geometryUsedRatio).toBeLessThanOrEqual(0.31);
    expect(multiRes.tabs[0].pages[0].sheetConsumptionPerUnit).toBe(0.3);

    const stripStream =
      buildLantekFrameAndDividersStream() +
      `
0 0 0 RG 0.8 w
220.0 443.0 20.0 304.0 re S
0 0 0 rg
220.0 443.0 m 240.0 443.0 l 240.0 686.2 l 220.0 686.2 l h f
1 1 0 RG 1 w
220.0 686.2 m 240.0 686.2 l S
`;
    const stripRes = await parsePdfBuffer(buildSinglePageVectorPdfBytes(stripStream), 'laser_strip.pdf');
    expect(stripRes.tabs[0].pages[0].geometryUsedRatio).toBeGreaterThanOrEqual(0.19);
    expect(stripRes.tabs[0].pages[0].geometryUsedRatio).toBeLessThanOrEqual(0.21);
    expect(stripRes.tabs[0].pages[0].sheetConsumptionPerUnit).toBe(0.2);
  });

  it('flags ambiguous side when no remnant fill exists and disambiguates via table X/Y', async () => {
    const stream =
      buildLantekFrameAndDividersStream() +
      `
0 0 0 RG 0.8 w
220.0 443.0 152.0 304.0 re S
1 1 0 RG 1 w
220.0 680.0 m 372.0 680.0 l S
0 0 0 RG 0.5 w
240.0 700.0 m 340.0 700.0 l S
230.0 460.0 m 270.0 500.0 l S
260.0 460.0 m 300.0 500.0 l S
290.0 460.0 m 330.0 500.0 l S
230.0 520.0 m 270.0 560.0 l S
260.0 520.0 m 300.0 560.0 l S
`;
    const result = await parsePdfBuffer(buildSinglePageVectorPdfBytes(stream), 'laser_hatched_nofill.pdf');
    const page = result.tabs[0].pages[0];
    expect(page.isGeometrySideAmbiguous).toBe(true);
    expect(page.cropOrientation).toBe('horizontal');

    page.sheetSize = '1250 x 2500 x 2';
    page.usedY = 550;
    page.geometryUsedRatio = 0.78;
    page.quantity = 1;
    applyConsumptionCalculation(page, 'crop_geometry_round');
    expect(page.sheetConsumptionPerUnit).toBe(0.2);
    expect(page.effectiveUsedRatio).toBeGreaterThanOrEqual(0.21);
    expect(page.effectiveUsedRatio).toBeLessThanOrEqual(0.23);
  });
});

describe('real Lantek PDF integration', () => {
  it.skipIf(!fs.existsSync(pdf1Path))(
    'parses 217 HA 2och Gv07.pdf with Krot geometry and consumption (vertical laser -> whole sheets)',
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
      expect(tab.rows[0].consumption).toBe(12);
      expect(tab.rows[0].pages[0]).toMatchObject({
        pageNumber: 1,
        quantity: 8,
        cnc: '217 Gv07 04',
        machineMode: 'laser',
        cropOrientation: 'vertical',
        consumption: 8,
      });
      expect(tab.rows[0].pages[1]).toMatchObject({
        pageNumber: 2,
        quantity: 4,
        cnc: '217 Gv07 01',
        consumption: 4,
      });

      expect(tab.rows[1].sheetSize).toBe('1250 x 2100 x 0.7');
      expect(tab.rows[1].quantity).toBe(2);
      expect(tab.rows[1].consumption).toBe(2);
    },
  );

  it.skipIf(!fs.existsSync(pdf2Path))(
    'parses 222 HA 2och FE10 laser.pdf across all 3 modes (horizontal laser -> 0.2)',
    async () => {
      const data = fs.readFileSync(pdf2Path);
      for (const mode of [
        'crop_geometry_round',
        'crop_geometry_ceiling',
        'used_dimensions_round',
      ] as const) {
        const result = await parsePdfBuffer(data, '222 HA 2och FE10 laser.pdf', mode);
        expect(result.warnings).toEqual([]);
        expect(result.tabs).toHaveLength(1);

        const tab = result.tabs[0];
        expect(tab.title).toBe('222 HA 2och FE10 laser');
        expect(tab.rawJob).toBe('222 HA 2och FE10 laser-JOB020222');
        expect(tab.pages).toHaveLength(1);
        expect(tab.rows).toHaveLength(1);

        expect(tab.rows[0].sheetSize).toBe('1500 x 3000 x 10');
        expect(tab.rows[0].quantity).toBe(1);
        expect(tab.rows[0].consumption).toBe(0.2);
        expect(tab.rows[0].pages[0]).toMatchObject({
          pageNumber: 1,
          quantity: 1,
          cnc: '222 FE10',
          machineMode: 'laser',
          cropOrientation: 'horizontal',
          usedX: 1457.5,
          usedY: 540,
        });
      }
    },
  );
});
