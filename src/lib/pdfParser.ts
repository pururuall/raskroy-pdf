import type {
  ConsumptionCalculationMode,
  ConsumptionModeOption,
  CropOrientation,
  CuttingMachineMode,
  JobTab,
  ParseResult,
  ParsedPage,
  PdfDrawingLayout,
  SheetRow,
} from '../types';
import { extractDrawingLayout } from './pdfGeometry';
import { pdfjsLib } from './pdfLoader';

export interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const CONSUMPTION_MODE_OPTIONS: ConsumptionModeOption[] = [
  {
    mode: 'crop_geometry_round',
    displayName: 'По линии подрезки (обычное округление до 0.1)',
    shortName: 'По подрезке (обычное 0.1)',
  },
  {
    mode: 'crop_geometry_ceiling',
    displayName: 'По линии подрезки (округление вверх до 0.1)',
    shortName: 'По подрезке (вверх до 0.1)',
  },
  {
    mode: 'used_dimensions_round',
    displayName: 'По полям X/Y таблицы (обычное округление до 0.1)',
    shortName: 'По X/Y таблицы (0.1)',
  },
];

export const CONSUMPTION_MODE_STORAGE_KEY = 'raskroy_pdf_consumption_mode';

export function loadSavedConsumptionMode(): ConsumptionCalculationMode {
  try {
    const raw = localStorage.getItem(CONSUMPTION_MODE_STORAGE_KEY);
    if (raw && CONSUMPTION_MODE_OPTIONS.some((o) => o.mode === raw)) {
      return raw as ConsumptionCalculationMode;
    }
  } catch {
    // Ignore storage errors
  }
  return 'crop_geometry_round';
}

export function saveConsumptionMode(mode: ConsumptionCalculationMode): void {
  try {
    localStorage.setItem(CONSUMPTION_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Rounds a non-negative number to 0.1 using MidpointRounding.AwayFromZero semantics
 * (matching Krot's C# `Math.Round(val, 1, MidpointRounding.AwayFromZero)`).
 */
export function roundToOneDecimal(value: number): number {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  return Math.floor(safe * 10 + 0.5 + 1e-9) / 10;
}

export function formatConsumption(value: number): string {
  const rounded = roundToOneDecimal(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/\.0$/, '');
}

export function formatMachineMode(mode: CuttingMachineMode): string {
  return mode === 'plasma' ? 'Плазма' : 'Лазер';
}

export function formatCropOrientation(orientation: CropOrientation): string {
  switch (orientation) {
    case 'horizontal':
      return 'Гориз. подрезка';
    case 'vertical':
      return 'Верт. подрезка';
    default:
      return 'Без подрезки';
  }
}

export function formatUsedPercentShort(page: ParsedPage): string {
  if (page.effectiveUsedRatio == null || page.cropOrientation === 'none') {
    return '';
  }
  const pct = Math.floor(page.effectiveUsedRatio * 100 + 0.5 + 1e-9);
  return `(${pct}%)`;
}

export function buildConsumptionDiagnosticTooltip(page: ParsedPage): string {
  const lines: string[] = [
    `Станок: ${formatMachineMode(page.machineMode)}`,
    `Подрезка: ${formatCropOrientation(page.cropOrientation)}`,
  ];

  if (page.geometryUsedRatio != null) {
    lines.push(`По геометрии: ${(page.geometryUsedRatio * 100).toFixed(1)}%`);
  }

  if (page.usedX != null || page.usedY != null) {
    const xText = page.usedX != null ? String(roundToOneDecimal(page.usedX)) : '—';
    const yText = page.usedY != null ? String(roundToOneDecimal(page.usedY)) : '—';
    lines.push(`Поля таблицы X/Y: ${xText} / ${yText}`);
  }

  if (page.remnantUsedPercent != null) {
    lines.push(`Остаток (%) из таблицы: ${page.remnantUsedPercent.toFixed(1)}%`);
  }

  if (page.effectiveUsedRatio != null) {
    lines.push(`Итоговая доля листа: ${(page.effectiveUsedRatio * 100).toFixed(1)}%`);
  }

  if (page.isGeometrySideAmbiguous) {
    lines.push('Внимание: сторона детали без заливки остатка уточнялась по таблице');
  }

  lines.push(`Расход на 1 лист: ${formatConsumption(page.sheetConsumptionPerUnit)}`);
  return lines.join('\n');
}

const SHEET_DIMENSIONS_REGEX =
  /(\d+(?:[.,]\d+)?)\s*[xх×*]\s*(\d+(?:[.,]\d+)?)(?:\s*[xх×*]\s*(\d+(?:[.,]\d+)?))?/i;

const DECIMAL_NUMBER_REGEX = /\d+(?:[.,]\d+)?/g;

/**
 * Strips the trailing `-JOB...` suffix from Lantek job names.
 */
export function stripJobSuffix(rawJob: string): string {
  const trimmed = rawJob.trim();
  const stripped = trimmed.replace(/\s*[-–—]\s*JOB[A-Za-z0-9_-]*$/i, '').trim();
  return stripped || trimmed;
}

/**
 * Normalizes sheet dimensions like `1250 x 2800 x 0,7` into `1250 x 2800 x 0.7`.
 */
export function normalizeSheetSize(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  const match = cleaned.match(SHEET_DIMENSIONS_REGEX);
  if (!match) {
    return cleaned;
  }

  const normalizeNum = (val: string) => val.replace(',', '.');
  const dims = [normalizeNum(match[1]), normalizeNum(match[2])];
  if (match[3]) {
    dims.push(normalizeNum(match[3]));
  }
  return dims.join(' x ');
}

/**
 * Reconstructs readable text from positioned glyphs/fragments on a single line.
 */
export function reconstructTextFromItems(items: PositionedTextItem[]): string {
  if (items.length === 0) return '';
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let result = '';
  let prevEnd = sorted[0].x;
  let prevHeight = sorted[0].height || 10;

  for (let i = 0; i < sorted.length; i += 1) {
    const item = sorted[i];
    const token = item.str;
    if (!token) continue;

    if (i > 0) {
      const gap = item.x - prevEnd;
      const itemH = item.height > 0 ? item.height : prevHeight;
      const minH = Math.max(6, Math.min(prevHeight, itemH));
      const spaceThreshold = Math.max(1.8, minH * 0.22);
      if (gap > spaceThreshold && !result.endsWith(' ') && !token.startsWith(' ')) {
        result += ' ';
      }
    }

    result += token;
    const width =
      item.width > 0 ? item.width : Math.max(2, token.length * (item.height > 0 ? item.height : 10) * 0.45);
    prevEnd = Math.max(prevEnd, item.x + width);
    if (item.height > 0) {
      prevHeight = item.height;
    }
  }

  return result.replace(/\s+/g, ' ').trim();
}

/**
 * Clusters positioned text items into visual horizontal lines ordered top-to-bottom.
 */
export function clusterItemsIntoLines(
  items: PositionedTextItem[],
  yTolerance = 6,
): PositionedTextItem[][] {
  if (items.length === 0) return [];
  const sortedByY = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: Array<{ anchorY: number; items: PositionedTextItem[] }> = [];

  for (const item of sortedByY) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(item.y - last.anchorY) <= yTolerance) {
      last.items.push(item);
    } else {
      lines.push({ anchorY: item.y, items: [item] });
    }
  }

  return lines.map((line) => line.items.sort((a, b) => a.x - b.x));
}

interface LabeledLine {
  y: number;
  items: PositionedTextItem[];
  text: string;
}

function findLabelBounds(
  lineItems: PositionedTextItem[],
  labelRegex: RegExp,
): { startX: number; endX: number; y: number } | null {
  const sorted = [...lineItems].sort((a, b) => a.x - b.x);
  const groups: PositionedTextItem[][] = [];
  let current: PositionedTextItem[] = [];

  for (const item of sorted) {
    if (current.length === 0) {
      current.push(item);
      continue;
    }
    const prev = current[current.length - 1];
    const prevEnd = prev.x + (prev.width > 0 ? prev.width : 4);
    const gap = item.x - prevEnd;
    const prevH = prev.height > 0 ? prev.height : 10;
    if (gap <= Math.max(2.5, Math.min(prevH * 0.25, 4.5))) {
      current.push(item);
    } else {
      groups.push(current);
      current = [item];
    }
  }
  if (current.length > 0) {
    groups.push(current);
  }

  for (const group of groups) {
    const text = reconstructTextFromItems(group);
    if (labelRegex.test(text)) {
      const first = group[0];
      const last = group[group.length - 1];
      const endX = last.x + (last.width > 0 ? last.width : 6);
      return { startX: first.x, endX, y: first.y };
    }
  }

  return null;
}

function extractFieldAfterLabel(
  lines: LabeledLine[],
  allZoneItems: PositionedTextItem[],
  labelRegex: RegExp,
  options: { maxX?: number; yBand?: number } = {},
): string {
  const yBand = options.yBand ?? 8;
  const maxX = options.maxX ?? Number.POSITIVE_INFINITY;
  let unanchored = labelRegex.source.replace(/^\^|\$$/g, '');
  if (unanchored.endsWith(':?')) {
    unanchored = unanchored.slice(0, -2);
  }

  for (const line of lines) {
    const bounds = findLabelBounds(line.items, labelRegex);
    if (bounds) {
      if (bounds.startX >= maxX) {
        continue;
      }
      const valueItems = allZoneItems.filter(
        (item) =>
          Math.abs(item.y - bounds.y) <= yBand &&
          item.x > bounds.endX + 1.5 &&
          item.x < maxX,
      );
      const valueText = reconstructTextFromItems(valueItems).replace(/^[:№\s]+/, '');
      if (valueText) return valueText;
      continue;
    }

    const scopedLineText = Number.isFinite(maxX)
      ? reconstructTextFromItems(line.items.filter((item) => item.x < maxX))
      : line.text;
    if (!scopedLineText) continue;

    const inlineMatch = scopedLineText.match(
      new RegExp(`(?:^|\\s)${unanchored}\\s*[:№]?\\s*(.+)$`, 'i'),
    );
    if (inlineMatch?.[1]?.trim()) {
      return inlineMatch[1].trim();
    }
  }

  return '';
}

function parseFirstDecimal(text: string): number | undefined {
  if (!text) return undefined;
  const match = text.match(/\d+(?:[.,]\d+)?/);
  if (!match) return undefined;
  const val = Number.parseFloat(match[0].replace(',', '.'));
  return Number.isFinite(val) ? val : undefined;
}

function parseAllDecimals(text: string): number[] {
  if (!text) return [];
  const matches = text.match(DECIMAL_NUMBER_REGEX);
  if (!matches) return [];
  const result: number[] = [];
  for (const token of matches) {
    const val = Number.parseFloat(token.replace(',', '.'));
    if (Number.isFinite(val)) result.push(val);
  }
  return result;
}

function clampRatio(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function containsPlasmaMarker(text?: string): boolean {
  if (!text) return false;
  return /aria|плазм/i.test(text);
}

function containsLaserMarker(text?: string): boolean {
  if (!text) return false;
  return /laser|лазер/i.test(text);
}

/**
 * Resolves whether the nesting card belongs to Laser or Plasma cutting mode
 * following Krot's exact priority rules.
 */
export function resolveMachineMode(page: Pick<
  ParsedPage,
  'material' | 'machine' | 'rawJob' | 'fileName' | 'isSheetHorizontalInDrawing' | 'sheetSize'
>): CuttingMachineMode {
  if (page.material) {
    if (containsPlasmaMarker(page.material)) return 'plasma';
    if (containsLaserMarker(page.material)) return 'laser';
  }

  if (page.machine && /aria/i.test(page.machine)) {
    return 'plasma';
  }

  const jobAndFile = `${page.rawJob ?? ''} ${page.fileName ?? ''}`;
  if (containsPlasmaMarker(jobAndFile)) return 'plasma';
  if (containsLaserMarker(jobAndFile)) return 'laser';

  if (page.isSheetHorizontalInDrawing != null) {
    return page.isSheetHorizontalInDrawing ? 'plasma' : 'laser';
  }

  if (page.sheetSize) {
    const dimMatch = page.sheetSize.match(SHEET_DIMENSIONS_REGEX);
    if (dimMatch) {
      const d1 = Number.parseFloat(dimMatch[1].replace(',', '.'));
      const d2 = Number.parseFloat(dimMatch[2].replace(',', '.'));
      if (Number.isFinite(d1) && Number.isFinite(d2) && d1 > 0 && d2 > 0) {
        if (d1 > d2 * 1.05) return 'plasma';
        if (d2 > d1 * 1.05) return 'laser';
      }
    }
  }

  return 'laser';
}

function tryComputeDimensionsUsedRatio(page: ParsedPage): number | null {
  if (!page.sheetSize) return null;
  const match = page.sheetSize.match(SHEET_DIMENSIONS_REGEX);
  if (!match) return null;

  const d1 = Number.parseFloat(match[1].replace(',', '.'));
  const d2 = Number.parseFloat(match[2].replace(',', '.'));
  if (!Number.isFinite(d1) || !Number.isFinite(d2) || d1 <= 0 || d2 <= 0) {
    return null;
  }

  let sheetX = d1;
  let sheetY = d2;

  if (page.isSheetHorizontalInDrawing != null) {
    if (page.isSheetHorizontalInDrawing && sheetX < sheetY) {
      sheetX = d2;
      sheetY = d1;
    } else if (!page.isSheetHorizontalInDrawing && sheetX > sheetY) {
      sheetX = d2;
      sheetY = d1;
    }
  }

  if (page.cropOrientation === 'horizontal' && page.usedY != null && page.usedY > 0) {
    let denom = sheetY;
    if (page.usedY > denom * 1.02 && page.usedY <= sheetX * 1.02) {
      denom = sheetX;
    }
    return clampRatio(page.usedY / denom, 0, 1);
  }

  if (page.cropOrientation === 'vertical' && page.usedX != null && page.usedX > 0) {
    let denom = sheetX;
    if (page.usedX > denom * 1.02 && page.usedX <= sheetY * 1.02) {
      denom = sheetY;
    }
    return clampRatio(page.usedX / denom, 0, 1);
  }

  return null;
}

function tryGetRemnantTableRatio(page: ParsedPage): number | null {
  if (page.remnantUsedPercent == null || page.remnantUsedPercent <= 0) {
    return null;
  }
  return clampRatio(page.remnantUsedPercent / 100, 0, 1);
}

/**
 * Applies Krot's sheet consumption calculation rules to a parsed PDF page in place.
 */
export function applyConsumptionCalculation(
  page: ParsedPage,
  mode: ConsumptionCalculationMode = 'crop_geometry_round',
): ParsedPage {
  const CUTOFF_85 = 0.85 + 1e-6;

  page.machineMode = resolveMachineMode(page);

  const allowFractional =
    (page.machineMode === 'laser' && page.cropOrientation === 'horizontal') ||
    (page.machineMode === 'plasma' && page.cropOrientation === 'vertical');

  let effectiveUsedRatio: number | null = null;
  let perUnit = 1;

  if (allowFractional) {
    let geomRatio = page.geometryUsedRatio ?? null;
    if (geomRatio != null && page.isGeometrySideAmbiguous) {
      const refRatio = tryComputeDimensionsUsedRatio(page) ?? tryGetRemnantTableRatio(page);
      if (refRatio != null) {
        const diffDirect = Math.abs(geomRatio - refRatio);
        const diffInverted = Math.abs(1 - geomRatio - refRatio);
        if (diffInverted + 1e-6 < diffDirect) {
          geomRatio = clampRatio(1 - geomRatio, 0, 1);
        }
      }
    }

    const usedRatio =
      mode === 'used_dimensions_round'
        ? tryComputeDimensionsUsedRatio(page) ?? geomRatio ?? tryGetRemnantTableRatio(page)
        : geomRatio ?? tryComputeDimensionsUsedRatio(page) ?? tryGetRemnantTableRatio(page);

    effectiveUsedRatio = usedRatio;

    if (usedRatio != null && usedRatio > 0 && usedRatio <= CUTOFF_85) {
      if (mode === 'crop_geometry_ceiling') {
        const scaled = Math.round(usedRatio * 10 * 1e6) / 1e6;
        perUnit = Math.min(1, Math.max(0.1, Math.ceil(scaled) / 10));
      } else {
        perUnit = Math.min(1, Math.max(0.1, roundToOneDecimal(usedRatio)));
      }
    }
  }

  page.effectiveUsedRatio = effectiveUsedRatio;
  page.sheetConsumptionPerUnit = perUnit;
  page.consumption = roundToOneDecimal(perUnit * Math.max(0, page.quantity));
  return page;
}

/**
 * Pure immutable recalculation of a tab's page and row consumption values
 * when switching the consumption calculation mode. Preserves manually edited rows.
 */
export function recalculateTabConsumption(tab: JobTab, mode: ConsumptionCalculationMode): JobTab {
  const pageMap = new Map<ParsedPage, ParsedPage>();
  const nextPages = tab.pages.map((p) => {
    const clone: ParsedPage = { ...p };
    applyConsumptionCalculation(clone, mode);
    pageMap.set(p, clone);
    return clone;
  });

  const nextRows = tab.rows.map((row) => {
    const remappedPages = row.pages.map((p) => pageMap.get(p) ?? applyConsumptionCalculation({ ...p }, mode));
    if (row.pages.length === 0 || row.isConsumptionManuallyEdited) {
      return { ...row, pages: remappedPages };
    }

    const pagesQty = remappedPages.reduce((sum, p) => sum + Math.max(0, p.quantity || 0), 0);
    const pagesCons = remappedPages.reduce((sum, p) => sum + Math.max(0, p.consumption || 0), 0);

    let nextConsumption: number;
    if (pagesQty <= 0) {
      nextConsumption = roundToOneDecimal(Math.max(0, row.quantity));
    } else if (row.quantity === pagesQty) {
      nextConsumption = roundToOneDecimal(pagesCons);
    } else {
      nextConsumption = roundToOneDecimal((pagesCons / pagesQty) * Math.max(0, row.quantity));
    }

    return {
      ...row,
      pages: remappedPages,
      consumption: nextConsumption,
      isConsumptionManuallyEdited: false,
    };
  });

  return {
    ...tab,
    pages: nextPages,
    rows: nextRows,
  };
}

/**
 * Proportionally scales a row's automatic consumption when the user edits its quantity.
 */
export function scaleRowConsumptionForQuantity(row: SheetRow, nextQty: number): SheetRow {
  const safeQty = Math.max(0, Math.trunc(nextQty));
  if (row.isConsumptionManuallyEdited) {
    return { ...row, quantity: safeQty };
  }

  if (row.pages.length === 0) {
    return { ...row, quantity: safeQty, consumption: roundToOneDecimal(safeQty) };
  }

  const pagesQty = row.pages.reduce((sum, p) => sum + Math.max(0, p.quantity || 0), 0);
  const pagesCons = row.pages.reduce((sum, p) => sum + Math.max(0, p.consumption || 0), 0);
  const scaled =
    pagesQty > 0 ? roundToOneDecimal((pagesCons / pagesQty) * safeQty) : roundToOneDecimal(safeQty);

  return {
    ...row,
    quantity: safeQty,
    consumption: scaled,
  };
}

function stripPdfExtension(fileName: string): string {
  return fileName.replace(/\.pdf$/i, '').trim() || 'Без названия';
}

/**
 * Extracts structured Lantek nesting metadata from positioned page text items.
 * Coordinates must be in top-down viewport space (y=0 at top).
 */
export function parsePageItems(
  items: PositionedTextItem[],
  pageWidth: number,
  pageHeight: number,
  pageNumber: number,
  fileName: string,
  drawingLayout?: PdfDrawingLayout | null,
  consumptionMode: ConsumptionCalculationMode = 'crop_geometry_round',
): ParsedPage {
  const headerMaxY = pageHeight * 0.28;
  const headerItems = items.filter((item) => item.y <= headerMaxY && item.str.trim().length > 0);
  const headerLines: LabeledLine[] = clusterItemsIntoLines(headerItems, 6).map((lineItems) => ({
    y: lineItems[0]?.y ?? 0,
    items: lineItems,
    text: reconstructTextFromItems(lineItems),
  }));

  // 1. Quantity ("Количество" in top-right)
  let quantity = 0;
  for (const line of headerLines) {
    if (/Количество/i.test(line.text)) {
      const bounds = findLabelBounds(line.items, /Количество/i);
      if (bounds) {
        const rightItems = headerItems.filter(
          (item) => Math.abs(item.y - bounds.y) <= 10 && item.x > bounds.endX - 2,
        );
        const rightText = reconstructTextFromItems(rightItems);
        const numMatch = rightText.match(/(\d+)/);
        if (numMatch) {
          quantity = Number.parseInt(numMatch[1], 10);
          break;
        }
      }
      const fallbackMatch = line.text.match(/Количество\s*[:№]?\s*(\d+)/i);
      if (fallbackMatch) {
        quantity = Number.parseInt(fallbackMatch[1], 10);
        break;
      }
    }
  }

  // 2. Job name ("Работа")
  const rawJob =
    extractFieldAfterLabel(headerLines, headerItems, /^Работа:?$/i, { yBand: 8 }) ||
    extractFieldAfterLabel(headerLines, headerItems, /Работа/i, { yBand: 8 });
  const effectiveRawJob = rawJob || stripPdfExtension(fileName);
  const jobName = stripJobSuffix(effectiveRawJob);

  // 3. Sheet dimensions ("Лист" in top header zone only, left of date)
  const rawSheetZone = extractFieldAfterLabel(headerLines, headerItems, /^Лист:?$/i, {
    maxX: pageWidth * 0.84,
    yBand: 9,
  });
  let sheetSize = normalizeSheetSize(rawSheetZone);

  if (!SHEET_DIMENSIONS_REGEX.test(sheetSize)) {
    const sheetLine = headerLines.find((line) => /(?:^|\s)Лист:?(?:\s|$)/i.test(line.text));
    if (sheetLine) {
      const scopedText = reconstructTextFromItems(
        sheetLine.items.filter((item) => item.x < pageWidth * 0.84),
      );
      const candidate = normalizeSheetSize(scopedText);
      if (SHEET_DIMENSIONS_REGEX.test(candidate)) {
        sheetSize = candidate;
      }
    }
  }

  // 4. Optional metadata: CNC, Ссылка, Date
  const rawCnc = extractFieldAfterLabel(headerLines, headerItems, /^CNC:?$/i, {
    maxX: pageWidth * 0.84,
    yBand: 8,
  });
  const cnc = rawCnc.replace(/\b\d{2}:\d{2}:\d{2}(?:\.\d+)?\b/g, '').trim() || undefined;

  let reference: string | undefined;
  const refLine = headerLines.find((line) => /(?:^|\s)Ссылка:?(?:\s|$)/i.test(line.text));
  if (refLine) {
    const refBounds = findLabelBounds(refLine.items, /^Ссылка:?$/i);
    const qtyBounds = findLabelBounds(refLine.items, /^Количество:?$/i);
    if (refBounds) {
      const refMaxX = qtyBounds ? qtyBounds.startX - 6 : pageWidth * 0.72;
      const refItems = headerItems.filter(
        (item) =>
          Math.abs(item.y - refBounds.y) <= 10 &&
          item.x > refBounds.endX + 4 &&
          item.x < refMaxX,
      );
      const refText = reconstructTextFromItems(refItems);
      if (refText) reference = refText;
    }
  }

  const headerFullText = headerLines.map((l) => l.text).join(' ');
  const dateMatch = headerFullText.match(/\b(\d{2}\.\d{2}\.\d{4})\b/);
  const date = dateMatch ? dateMatch[1] : undefined;

  // 5. Middle info table (Станок / Материал / X / Y / Остаток / Использование)
  const midItems = items.filter(
    (item) =>
      item.y >= pageHeight * 0.44 &&
      item.y <= pageHeight * 0.62 &&
      item.str.trim().length > 0,
  );
  const midLines: LabeledLine[] = clusterItemsIntoLines(midItems, 6).map((lineItems) => ({
    y: lineItems[0]?.y ?? 0,
    items: lineItems,
    text: reconstructTextFromItems(lineItems),
  }));

  // Limit numeric fields to Y <= 0.59 * pageHeight to avoid bleeding into lower parts table
  const midNumericItems = midItems.filter((item) => item.y <= pageHeight * 0.59);

  let leftTableMaxX = pageWidth * 0.5;
  for (const line of midLines) {
    if (line.y > pageHeight * 0.59) continue;
    const xBounds = findLabelBounds(line.items, /^X:?$/i);
    if (xBounds && xBounds.startX >= pageWidth * 0.45) {
      leftTableMaxX = Math.max(pageWidth * 0.45, xBounds.startX - 4);
      break;
    }
  }

  const rawMachine = extractFieldAfterLabel(midLines, midItems, /^Станок:?$/i, {
    maxX: leftTableMaxX,
    yBand: 8,
  });
  const rawMaterial = extractFieldAfterLabel(midLines, midItems, /^Материал:?$/i, {
    maxX: leftTableMaxX,
    yBand: 8,
  });

  const midRightItems = midNumericItems.filter((item) => item.x >= leftTableMaxX);
  const midRightLines: LabeledLine[] = clusterItemsIntoLines(midRightItems, 6).map((lineItems) => ({
    y: lineItems[0]?.y ?? 0,
    items: lineItems,
    text: reconstructTextFromItems(lineItems),
  }));

  const usedX = parseFirstDecimal(
    extractFieldAfterLabel(midRightLines, midRightItems, /^X:?$/i, { yBand: 8 }),
  );
  const usedY = parseFirstDecimal(
    extractFieldAfterLabel(midRightLines, midRightItems, /^Y:?$/i, { yBand: 8 }),
  );
  const utilizationPercent = parseFirstDecimal(
    extractFieldAfterLabel(midRightLines, midRightItems, /^Использование\s*\(%\):?$/i, { yBand: 8 }),
  );

  const midLeftItems = midNumericItems.filter((item) => item.x < leftTableMaxX);
  const midLeftLines: LabeledLine[] = clusterItemsIntoLines(midLeftItems, 6).map((lineItems) => ({
    y: lineItems[0]?.y ?? 0,
    items: lineItems,
    text: reconstructTextFromItems(lineItems),
  }));
  const rawRemnant = extractFieldAfterLabel(midLeftLines, midLeftItems, /^Остаток\s*\(%\):?$/i, {
    maxX: leftTableMaxX,
    yBand: 8,
  });
  const remnantNums = parseAllDecimals(rawRemnant);
  const remnantUsedPercent =
    remnantNums.length >= 2
      ? remnantNums[1]
      : remnantNums.length === 1
        ? remnantNums[0]
        : undefined;

  const parsed: ParsedPage = {
    pageNumber,
    fileName,
    rawJob: effectiveRawJob,
    jobName,
    sheetSize,
    quantity,
    cnc,
    reference,
    material: rawMaterial || undefined,
    machine: rawMachine || undefined,
    date,
    usedX,
    usedY,
    remnantUsedPercent,
    utilizationPercent,
    isSheetHorizontalInDrawing: drawingLayout?.isSheetHorizontal ?? null,
    cropOrientation: drawingLayout?.cropOrientation ?? 'none',
    geometryUsedRatio: drawingLayout?.geometryUsedRatio ?? null,
    isGeometrySideAmbiguous: drawingLayout?.isGeometrySideAmbiguous === true,
    effectiveUsedRatio: null,
    machineMode: 'laser',
    sheetConsumptionPerUnit: 1,
    consumption: 0,
  };

  return applyConsumptionCalculation(parsed, consumptionMode);
}

/**
 * Aggregates parsed PDF pages into tabs grouped by `jobName`,
 * summing quantities and consumptions for identical `sheetSize` entries.
 */
export function aggregatePagesToTabs(pages: ParsedPage[]): Omit<JobTab, 'id'>[] {
  const jobMap = new Map<
    string,
    {
      title: string;
      rawJob: string;
      sourceFiles: Set<string>;
      pages: ParsedPage[];
      rowsMap: Map<string, SheetRow>;
      material?: string;
      machine?: string;
      date?: string;
    }
  >();

  for (const page of pages) {
    const jobKey = page.jobName || stripPdfExtension(page.fileName);
    let entry = jobMap.get(jobKey);
    if (!entry) {
      entry = {
        title: jobKey,
        rawJob: page.rawJob,
        sourceFiles: new Set<string>(),
        pages: [],
        rowsMap: new Map<string, SheetRow>(),
        material: page.material,
        machine: page.machine,
        date: page.date,
      };
      jobMap.set(jobKey, entry);
    }

    entry.sourceFiles.add(page.fileName);
    entry.pages.push(page);
    if (!entry.material && page.material) entry.material = page.material;
    if (!entry.machine && page.machine) entry.machine = page.machine;
    if (!entry.date && page.date) entry.date = page.date;

    const sheetKey = page.sheetSize || 'Не распознано';
    const existingRow = entry.rowsMap.get(sheetKey);
    if (existingRow) {
      existingRow.quantity += page.quantity;
      existingRow.consumption = roundToOneDecimal(existingRow.consumption + (page.consumption || 0));
      existingRow.pages.push(page);
    } else {
      entry.rowsMap.set(sheetKey, {
        id: `${jobKey}::${sheetKey}::${entry.rowsMap.size}`,
        sheetSize: sheetKey,
        quantity: page.quantity,
        consumption: roundToOneDecimal(page.consumption || 0),
        isConsumptionManuallyEdited: false,
        pages: [page],
      });
    }
  }

  return Array.from(jobMap.values()).map((entry) => ({
    title: entry.title,
    rawJob: entry.rawJob,
    sourceFiles: Array.from(entry.sourceFiles),
    rows: Array.from(entry.rowsMap.values()),
    pages: entry.pages,
    material: entry.material,
    machine: entry.machine,
    date: entry.date,
  }));
}

/**
 * Ensures a newly created tab title does not collide case-insensitively with existing tabs.
 */
export function deduplicateTabTitle(title: string, existingTitles: string[]): string {
  const normalizedExisting = new Set(existingTitles.map((t) => t.trim().toLowerCase()));
  const cleanTitle = title.trim() || 'Без названия';
  if (!normalizedExisting.has(cleanTitle.toLowerCase())) {
    return cleanTitle;
  }

  let index = 2;
  while (normalizedExisting.has(`${cleanTitle} (${index})`.toLowerCase())) {
    index += 1;
  }
  return `${cleanTitle} (${index})`;
}

/**
 * Parses a PDF binary buffer using pdfjs-dist (text layer + vector drawing geometry)
 * and groups pages into job tabs with Krot-compatible consumption calculation.
 */
export async function parsePdfBuffer(
  data: ArrayBuffer | Uint8Array,
  fileName: string,
  consumptionMode: ConsumptionCalculationMode = 'crop_geometry_round',
): Promise<ParseResult> {
  const effectiveName = fileName?.trim() || 'document.pdf';
  const rawBytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (rawBytes.byteLength === 0) {
    throw new Error('PDF-файл пуст.');
  }
  // Copy bytes so pdfjs-dist transferring the buffer to a worker never empties the caller's Uint8Array
  const bytes = rawBytes.slice();

  const pages: ParsedPage[] = [];
  const warnings: string[] = [];

  let pdf: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>;
  try {
    const loadingTask = pdfjsLib.getDocument({ data: bytes, verbosity: 0 });
    pdf = await loadingTask.promise;
  } catch (err) {
    const errName = err instanceof Error ? err.name : '';
    const errMsg = err instanceof Error ? err.message : String(err);
    if (/password|encrypt/i.test(errName) || /password|encrypt/i.test(errMsg)) {
      throw new Error(`PDF-файл «${effectiveName}» защищён паролем и не может быть прочитан.`);
    }
    throw new Error(`Файл «${effectiveName}» повреждён или не является корректным PDF.`);
  }

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();

      const items: PositionedTextItem[] = [];
      for (const rawItem of textContent.items) {
        if (!rawItem || !('str' in rawItem) || !('transform' in rawItem)) continue;
        if (typeof rawItem.str !== 'string' || !rawItem.str.trim()) continue;
        const transformed = pdfjsLib.Util.transform(viewport.transform, rawItem.transform);
        const height =
          Math.hypot(transformed[2], transformed[3]) || Math.abs(rawItem.height ?? 0) || 10;
        const width = Math.abs((rawItem.width ?? 0) * viewport.scale);
        items.push({
          str: rawItem.str,
          x: transformed[4],
          y: transformed[5],
          width,
          height,
        });
      }

      const drawingLayout = await extractDrawingLayout(page);
      const parsed = parsePageItems(
        items,
        viewport.width,
        viewport.height,
        pageNum,
        effectiveName,
        drawingLayout,
        consumptionMode,
      );

      if (!parsed.sheetSize) {
        warnings.push(`${effectiveName}, стр. ${pageNum}: не удалось определить размер в графе «Лист».`);
      }
      if (!parsed.quantity) {
        warnings.push(`${effectiveName}, стр. ${pageNum}: не удалось определить значение «Количество».`);
      }
      pages.push(parsed);
    }
  } finally {
    if (typeof pdf.destroy === 'function') {
      await pdf.destroy();
    }
  }

  if (pages.length === 0) {
    warnings.push(`${effectiveName}: документ не содержит страниц.`);
  }

  return {
    tabs: aggregatePagesToTabs(pages),
    warnings,
  };
}
