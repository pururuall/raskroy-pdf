import type { JobTab, ParseResult, ParsedPage, SheetRow } from '../types';
import { pdfjsLib } from './pdfLoader';

export interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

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
  const match = cleaned.match(
    /(\d+(?:[.,]\d+)?)\s*[xх×*]\s*(\d+(?:[.,]\d+)?)(?:\s*[xх×*]\s*(\d+(?:[.,]\d+)?))?/i,
  );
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
      const minH = Math.max(6, Math.min(prevHeight, item.height || prevHeight));
      const spaceThreshold = Math.max(1.8, minH * 0.22);
      if (gap > spaceThreshold && !result.endsWith(' ') && !token.startsWith(' ')) {
        result += ' ';
      }
    }

    result += token;
    const width = item.width > 0 ? item.width : Math.max(2, token.length * (item.height || 10) * 0.45);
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
  // Build contiguous word groups on this line to locate the exact label bounding box
  let groups: PositionedTextItem[][] = [];
  let current: PositionedTextItem[] = [];

  for (const item of sorted) {
    if (current.length === 0) {
      current.push(item);
      continue;
    }
    const prev = current[current.length - 1];
    const prevEnd = prev.x + (prev.width || 4);
    const gap = item.x - prevEnd;
    if (gap <= Math.max(4, (prev.height || 10) * 0.45)) {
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
      const endX = last.x + (last.width || 6);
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

  for (const line of lines) {
    const bounds = findLabelBounds(line.items, labelRegex);
    if (bounds) {
      const valueItems = allZoneItems.filter(
        (item) =>
          Math.abs(item.y - bounds.y) <= yBand &&
          item.x > bounds.endX + 4 &&
          item.x < maxX,
      );
      const valueText = reconstructTextFromItems(valueItems);
      if (valueText) return valueText;
    }

    // Fallback: regex on the reconstructed line text (strip ^/$ anchors for inline search)
    const unanchored = labelRegex.source.replace(/^\^|\$$/g, '');
    const inlineMatch = line.text.match(new RegExp(`(?:^|\\s)${unanchored}\\s*[:№]?\\s*(.+)$`, 'i'));
    if (inlineMatch?.[1]) {
      return inlineMatch[1].trim();
    }
  }

  return '';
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
    extractFieldAfterLabel(headerLines, headerItems, /^Работа$/i, { yBand: 8 }) ||
    extractFieldAfterLabel(headerLines, headerItems, /Работа/i, { yBand: 8 });
  const effectiveRawJob = rawJob || stripPdfExtension(fileName);
  const jobName = stripJobSuffix(effectiveRawJob);

  // 3. Sheet dimensions ("Лист" in top header zone only)
  const rawSheetZone = extractFieldAfterLabel(headerLines, headerItems, /^Лист$/i, {
    maxX: pageWidth * 0.84,
    yBand: 9,
  });
  let sheetSize = normalizeSheetSize(rawSheetZone);

  if (!/\d+\s*x\s*\d+/i.test(sheetSize)) {
    const sheetLine = headerLines.find((line) => /(?:^|\s)Лист(?:\s|$)/i.test(line.text));
    if (sheetLine) {
      const candidate = normalizeSheetSize(sheetLine.text);
      if (/\d+\s*x\s*\d+/i.test(candidate)) {
        sheetSize = candidate;
      }
    }
  }

  // 4. Optional metadata: CNC, Ссылка, Date, Станок, Материал
  const rawCnc = extractFieldAfterLabel(headerLines, headerItems, /^CNC$/i, {
    maxX: pageWidth * 0.84,
    yBand: 8,
  });
  const cnc = rawCnc.replace(/\b\d{2}:\d{2}:\d{2}(?:\.\d+)?\b/g, '').trim() || undefined;

  let reference: string | undefined;
  const refLine = headerLines.find((line) => /(?:^|\s)Ссылка(?:\s|$)/i.test(line.text));
  if (refLine) {
    const refBounds = findLabelBounds(refLine.items, /^Ссылка$/i);
    const qtyBounds = findLabelBounds(refLine.items, /^Количество$/i);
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

  // Middle info table (Станок / Материал)
  const midItems = items.filter(
    (item) => item.y >= pageHeight * 0.44 && item.y <= pageHeight * 0.62 && item.str.trim().length > 0,
  );
  const midLines: LabeledLine[] = clusterItemsIntoLines(midItems, 6).map((lineItems) => ({
    y: lineItems[0]?.y ?? 0,
    items: lineItems,
    text: reconstructTextFromItems(lineItems),
  }));

  const rawMachine = extractFieldAfterLabel(midLines, midItems, /^Станок$/i, {
    maxX: pageWidth * 0.49,
    yBand: 8,
  });
  const rawMaterial = extractFieldAfterLabel(midLines, midItems, /^Материал$/i, {
    maxX: pageWidth * 0.49,
    yBand: 8,
  });

  return {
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
  };
}

/**
 * Aggregates parsed PDF pages into tabs grouped by `jobName`,
 * summing quantities for identical `sheetSize` entries.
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
      existingRow.pages.push(page);
    } else {
      entry.rowsMap.set(sheetKey, {
        id: `${jobKey}::${sheetKey}::${entry.rowsMap.size}`,
        sheetSize: sheetKey,
        quantity: page.quantity,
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
 * Parses a PDF binary buffer using pdfjs-dist and groups pages into job tabs.
 */
export async function parsePdfBuffer(
  data: ArrayBuffer | Uint8Array,
  fileName: string,
): Promise<ParseResult> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const loadingTask = pdfjsLib.getDocument({ data: bytes, verbosity: 0 });
  const pdf = await loadingTask.promise;

  const pages: ParsedPage[] = [];
  const warnings: string[] = [];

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

      const parsed = parsePageItems(items, viewport.width, viewport.height, pageNum, fileName);
      if (!parsed.sheetSize) {
        warnings.push(`${fileName}, стр. ${pageNum}: не удалось определить размер в графе «Лист».`);
      }
      if (!parsed.quantity) {
        warnings.push(`${fileName}, стр. ${pageNum}: не удалось определить значение «Количество».`);
      }
      pages.push(parsed);
    }
  } finally {
    if (typeof pdf.destroy === 'function') {
      await pdf.destroy();
    }
  }

  return {
    tabs: aggregatePagesToTabs(pages),
    warnings,
  };
}
