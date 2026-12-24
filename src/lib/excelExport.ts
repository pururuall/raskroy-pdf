import ExcelJS from 'exceljs';
import type { JobTab } from '../types';
import { formatConsumption, roundToOneDecimal } from './pdfParser';

const EXCEL_MAX_SHEET_NAME = 31;
const MAX_DEFAULT_FILE_NAME_BASE_LENGTH = 120;
const INVALID_SHEET_CHARS = /[\\/*?:[\]]/g;
const INVALID_FILE_NAME_CHARS = /[\\/:*?"<>|]/g;

const RESERVED_WINDOWS_FILE_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

/**
 * Palette of 16 distinct fill colors matching Krot's consolidated Excel report.
 */
export const CONSOLIDATED_GROUP_FILL_PALETTE: readonly string[] = [
  'FFFFFF00', // 0: Жёлтый
  'FFF8CBAD', // 1: Персиковый
  'FFFFC000', // 2: Золотой
  'FFA9D08E', // 3: Светло-зелёный
  'FF0070C0', // 4: Синий
  'FFDBDBDB', // 5: Светло-серый
  'FFACB9CA', // 6: Серо-голубой
  'FF00B0F0', // 7: Голубой
  'FF92D050', // 8: Салатовый
  'FFD5B8E8', // 9: Сиреневый
  'FFF7B6C8', // 10: Розовый
  'FFFFE699', // 11: Светло-золотой
  'FF7FD8BE', // 12: Бирюзовый
  'FFF4A261', // 13: Оранжевый
  'FFB4C6E7', // 14: Небесно-голубой
  'FFDCD3B2', // 15: Песочный
];

/**
 * Removes XML-illegal control characters while preserving valid UTF-16 surrogate pairs.
 */
export function stripInvalidXmlChars(value: string): string {
  if (!value) return '';
  let result = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        result += value[i] + value[i + 1];
        i += 1;
        continue;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code <= 0xd7ff) || code >= 0xe000) {
      result += value[i];
    }
  }
  return result;
}

function trimSheetEdges(value: string): string {
  let start = 0;
  let end = value.length - 1;
  while (start <= end && (/\s/.test(value[start]) || value[start] === "'")) {
    start += 1;
  }
  while (end >= start && (/\s/.test(value[end]) || value[end] === "'")) {
    end -= 1;
  }
  return start <= end ? value.slice(start, end + 1) : '';
}

/**
 * Cleans a tab title to satisfy Excel worksheet naming rules (max 31 chars, unique, no History).
 */
export function sanitizeSheetName(name: string, usedNames?: Set<string>): string {
  const xmlSafe = stripInvalidXmlChars(name || '');
  let base = xmlSafe.replace(INVALID_SHEET_CHARS, ' ').replace(/\s+/g, ' ');
  base = trimSheetEdges(base);

  if (!base) {
    base = 'Лист';
  }

  let candidate = base.length > EXCEL_MAX_SHEET_NAME ? trimSheetEdges(base.slice(0, EXCEL_MAX_SHEET_NAME)) : base;
  if (!candidate) {
    candidate = 'Лист';
  }

  let suffixStart = 2;
  if (candidate.toLowerCase() === 'history') {
    base = 'History';
    candidate = 'History (1)';
    suffixStart = 2;
  }

  if (!usedNames) {
    return candidate;
  }

  if (!usedNames.has(candidate.toLowerCase())) {
    usedNames.add(candidate.toLowerCase());
    return candidate;
  }

  let suffixIndex = suffixStart;
  while (true) {
    const suffix = ` (${suffixIndex})`;
    const maxBaseLen = Math.max(1, EXCEL_MAX_SHEET_NAME - suffix.length);
    const trimmedBase =
      trimSheetEdges(base.length > maxBaseLen ? base.slice(0, maxBaseLen) : base) || 'Лист';
    const numbered = `${trimmedBase}${suffix}`;
    if (!usedNames.has(numbered.toLowerCase())) {
      usedNames.add(numbered.toLowerCase());
      return numbered;
    }
    suffixIndex += 1;
  }
}

export function buildDefaultFileName(tabs: JobTab[], consolidated = false): string {
  if (!consolidated && tabs.length === 1 && tabs[0]) {
    let clean = (tabs[0].title || '')
      .replace(/[\x00-\x1f]/g, ' ')
      .replace(INVALID_FILE_NAME_CHARS, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[. ]+$/, '');

    if (clean.length > MAX_DEFAULT_FILE_NAME_BASE_LENGTH) {
      clean = clean.slice(0, MAX_DEFAULT_FILE_NAME_BASE_LENGTH).replace(/[. ]+$/, '');
    }

    if (!clean) {
      clean = 'Раскрой';
    }

    const baseBeforeDot = clean.split('.')[0].trim().toUpperCase();
    if (RESERVED_WINDOWS_FILE_NAMES.has(baseBeforeDot)) {
      clean = `_${clean}`;
    }

    return `${clean}.xlsx`;
  }

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `Раскрой_PDF_${yyyy}-${mm}-${dd}.xlsx`;
}

/**
 * Formats a tab as 3-column TSV (`Лист\tКоличество\tРасход`) suitable for pasting into Excel.
 */
export function buildTsvForClipboard(tab: JobTab | null | undefined): string {
  const header = 'Лист\tКоличество\tРасход';
  if (!tab?.rows || tab.rows.length === 0) {
    return header;
  }
  const lines = [header];
  for (const row of tab.rows) {
    const safeSheet = (row.sheetSize || '').replace(/\s+/g, ' ').trim();
    const qty = Math.max(0, Number.isFinite(row.quantity) ? row.quantity : 0);
    const consumption = formatConsumption(row.consumption ?? qty);
    lines.push(`${safeSheet}\t${qty}\t${consumption}`);
  }
  return lines.join('\n');
}

/**
 * Builds a multi-sheet ExcelJS Workbook where each JobTab becomes a dedicated worksheet
 * with columns `Лист`, `Количество`, `Расход` and dynamic summary formulas.
 */
export function buildExcelWorkbook(tabs: JobTab[]): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Раскрой PDF';
  workbook.created = new Date();

  const usedNames = new Set<string>();
  const thinBorderColor = { argb: 'FFE2E8F0' };
  const headerBorderColor = { argb: 'FFCBD5E1' };

  for (const tab of tabs) {
    const sheetName = sanitizeSheetName(tab.title, usedNames);
    const worksheet = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    worksheet.columns = [
      { key: 'sheetSize', width: 28 },
      { key: 'quantity', width: 15 },
      { key: 'consumption', width: 15 },
    ];

    const headerRow = worksheet.addRow(['Лист', 'Количество', 'Расход']);
    headerRow.height = 24;
    headerRow.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7ECF2' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber >= 2 ? 'right' : 'left',
      };
      cell.border = {
        top: { style: 'thin', color: headerBorderColor },
        left: { style: 'thin', color: headerBorderColor },
        bottom: { style: 'medium', color: { argb: 'FF94A3B8' } },
        right: { style: 'thin', color: headerBorderColor },
      };
    });

    let totalQuantity = 0;
    let totalConsumption = 0;

    tab.rows.forEach((row, idx) => {
      const qty = Math.max(0, Number.isFinite(row.quantity) ? row.quantity : 0);
      const consumption = roundToOneDecimal(row.consumption ?? qty);
      totalQuantity += qty;
      totalConsumption += consumption;

      const dataRow = worksheet.addRow([stripInvalidXmlChars(row.sheetSize), qty, consumption]);
      dataRow.height = 20;
      const isEven = idx % 2 === 1;

      dataRow.eachCell((cell, colNumber) => {
        cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF0F172A' } };
        if (isEven) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        }
        if (colNumber === 2) {
          cell.numFmt = '0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (colNumber === 3) {
          cell.numFmt = 'General';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        }
        cell.border = {
          top: { style: 'thin', color: thinBorderColor },
          left: { style: 'thin', color: thinBorderColor },
          bottom: { style: 'thin', color: thinBorderColor },
          right: { style: 'thin', color: thinBorderColor },
        };
      });
    });

    const lastDataRow = 1 + tab.rows.length;
    const roundedTotalConsumption = roundToOneDecimal(totalConsumption);
    const sumQtyCell =
      tab.rows.length > 0
        ? { formula: `SUM(B2:B${lastDataRow})`, result: totalQuantity }
        : 0;
    const sumConsCell =
      tab.rows.length > 0
        ? { formula: `ROUND(SUM(C2:C${lastDataRow}),1)`, result: roundedTotalConsumption }
        : 0;

    const totalRow = worksheet.addRow(['Итого', sumQtyCell, sumConsCell]);
    totalRow.height = 22;
    totalRow.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      if (colNumber === 2) {
        cell.numFmt = '0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber === 3) {
        cell.numFmt = 'General';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF64748B' } },
        left: { style: 'thin', color: headerBorderColor },
        bottom: { style: 'thin', color: headerBorderColor },
        right: { style: 'thin', color: headerBorderColor },
      };
    });
  }

  return workbook;
}

/**
 * Builds Krot's consolidated single-sheet Excel workbook (`Сводный отчёт`)
 * with columns `Материал`, `Лист`, `Количество`, `Расход` and distinct color per tab group.
 */
export function buildConsolidatedWorkbook(tabs: JobTab[]): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Раскрой PDF';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Сводный отчёт', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  let maxMaterialLen = 'Материал'.length;
  let maxSheetLen = 'Лист'.length;
  for (const tab of tabs) {
    if ((tab.title || '').length > maxMaterialLen) maxMaterialLen = tab.title.length;
    for (const row of tab.rows) {
      if ((row.sheetSize || '').length > maxSheetLen) maxSheetLen = row.sheetSize.length;
    }
  }

  worksheet.columns = [
    { key: 'material', width: Math.max(28, Math.min(54, maxMaterialLen + 4)) },
    { key: 'sheetSize', width: Math.max(24, Math.min(36, maxSheetLen + 4)) },
    { key: 'quantity', width: 15 },
    { key: 'consumption', width: 15 },
  ];

  const thinBorderColor = { argb: 'FFE2E8F0' };
  const headerBorderColor = { argb: 'FFCBD5E1' };

  const headerRow = worksheet.addRow(['Материал', 'Лист', 'Количество', 'Расход']);
  headerRow.height = 24;
  headerRow.eachCell((cell, colNumber) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7ECF2' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNumber >= 3 ? 'right' : 'left',
    };
    cell.border = {
      top: { style: 'thin', color: headerBorderColor },
      left: { style: 'thin', color: headerBorderColor },
      bottom: { style: 'medium', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: headerBorderColor },
    };
  });

  let groupIndex = 0;
  for (const tab of tabs) {
    if (!tab.rows || tab.rows.length === 0) continue;

    const fillArgb =
      CONSOLIDATED_GROUP_FILL_PALETTE[groupIndex % CONSOLIDATED_GROUP_FILL_PALETTE.length];
    const materialName = stripInvalidXmlChars(tab.title || '');

    for (const row of tab.rows) {
      const qty = Math.max(0, Number.isFinite(row.quantity) ? row.quantity : 0);
      const consumption = roundToOneDecimal(row.consumption ?? qty);

      const dataRow = worksheet.addRow([
        materialName,
        stripInvalidXmlChars(row.sheetSize || ''),
        qty,
        consumption,
      ]);
      dataRow.height = 20;

      dataRow.eachCell((cell, colNumber) => {
        cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
        if (colNumber === 3) {
          cell.numFmt = '0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (colNumber === 4) {
          cell.numFmt = 'General';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        }
        cell.border = {
          top: { style: 'thin', color: thinBorderColor },
          left: { style: 'thin', color: thinBorderColor },
          bottom: { style: 'thin', color: thinBorderColor },
          right: { style: 'thin', color: thinBorderColor },
        };
      });
    }

    groupIndex += 1;
  }

  return workbook;
}

async function downloadWorkbook(workbook: ExcelJS.Workbook, targetName: string): Promise<string> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = targetName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return targetName;
}

/**
 * Generates a multi-sheet `.xlsx` file (1 tab = 1 sheet) and triggers browser download.
 */
export async function exportTabsToExcel(tabs: JobTab[], fileName?: string): Promise<string> {
  if (tabs.length === 0) {
    throw new Error('Нет открытых вкладок для экспорта');
  }
  const workbook = buildExcelWorkbook(tabs);
  const targetName = fileName || buildDefaultFileName(tabs, false);
  return downloadWorkbook(workbook, targetName);
}

/**
 * Generates Krot's consolidated single-sheet `.xlsx` report and triggers browser download.
 */
export async function exportConsolidatedToExcel(
  tabs: JobTab[],
  fileName?: string,
): Promise<string> {
  if (tabs.length === 0) {
    throw new Error('Нет открытых вкладок для экспорта');
  }
  const workbook = buildConsolidatedWorkbook(tabs);
  const targetName = fileName || buildDefaultFileName(tabs, true);
  return downloadWorkbook(workbook, targetName);
}
