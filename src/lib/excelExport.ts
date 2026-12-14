import ExcelJS from 'exceljs';
import type { JobTab } from '../types';

const EXCEL_MAX_SHEET_NAME = 31;
const INVALID_SHEET_CHARS = /[\\/*?:[\]]/g;

/**
 * Cleans a tab title to satisfy Excel worksheet naming rules (max 31 chars, unique).
 */
export function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  let base = name
    .replace(INVALID_SHEET_CHARS, ' ')
    .replace(/^'+|'+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!base) {
    base = 'Лист';
  }

  const candidate = base.slice(0, EXCEL_MAX_SHEET_NAME).trim() || 'Лист';
  if (!usedNames.has(candidate.toLowerCase())) {
    usedNames.add(candidate.toLowerCase());
    return candidate;
  }

  let suffixIndex = 2;
  while (true) {
    const suffix = ` (${suffixIndex})`;
    const maxBaseLen = Math.max(1, EXCEL_MAX_SHEET_NAME - suffix.length);
    const numbered = `${base.slice(0, maxBaseLen).trim()}${suffix}`;
    if (!usedNames.has(numbered.toLowerCase())) {
      usedNames.add(numbered.toLowerCase());
      return numbered;
    }
    suffixIndex += 1;
  }
}

/**
 * Builds an ExcelJS Workbook where each JobTab becomes a dedicated worksheet.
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
    ];

    const headerRow = worksheet.addRow(['Лист', 'Количество']);
    headerRow.height = 24;
    headerRow.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7ECF2' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 2 ? 'right' : 'left',
      };
      cell.border = {
        top: { style: 'thin', color: headerBorderColor },
        left: { style: 'thin', color: headerBorderColor },
        bottom: { style: 'medium', color: { argb: 'FF94A3B8' } },
        right: { style: 'thin', color: headerBorderColor },
      };
    });

    let totalQuantity = 0;
    tab.rows.forEach((row, idx) => {
      const qty = Number.isFinite(row.quantity) ? row.quantity : 0;
      totalQuantity += qty;

      const dataRow = worksheet.addRow([row.sheetSize, qty]);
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
    const sumCellValue =
      tab.rows.length > 0
        ? { formula: `SUM(B2:B${lastDataRow})`, result: totalQuantity }
        : 0;

    const totalRow = worksheet.addRow(['Итого', sumCellValue]);
    totalRow.height = 22;
    totalRow.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      if (colNumber === 2) {
        cell.numFmt = '0';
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

function buildDefaultFileName(tabs: JobTab[]): string {
  if (tabs.length === 1) {
    const clean = tabs[0].title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'Раскрой';
    return `${clean}.xlsx`;
  }
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `Раскрой_PDF_${yyyy}-${mm}-${dd}.xlsx`;
}

/**
 * Generates an `.xlsx` file and triggers browser download.
 */
export async function exportTabsToExcel(tabs: JobTab[], fileName?: string): Promise<string> {
  if (tabs.length === 0) {
    throw new Error('Нет открытых вкладок для экспорта');
  }
  const workbook = buildExcelWorkbook(tabs);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const targetName = fileName || buildDefaultFileName(tabs);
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
