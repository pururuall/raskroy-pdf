export type ThemeId = 'light' | 'steel_cad' | 'dark' | 'dark_emerald';

export type ConsumptionCalculationMode =
  | 'crop_geometry_round'
  | 'crop_geometry_ceiling'
  | 'used_dimensions_round';

export type CuttingMachineMode = 'laser' | 'plasma';

export type CropOrientation = 'none' | 'vertical' | 'horizontal';

export interface PdfDrawingLayout {
  hasSheetBounds: boolean;
  isSheetHorizontal: boolean | null;
  cropOrientation: CropOrientation;
  geometryUsedRatio: number | null;
  isGeometrySideAmbiguous: boolean;
}

export interface ConsumptionModeOption {
  mode: ConsumptionCalculationMode;
  displayName: string;
  shortName: string;
}

export interface ParsedPage {
  pageNumber: number;
  fileName: string;
  rawJob: string;
  jobName: string;
  sheetSize: string;
  quantity: number;
  cnc?: string;
  reference?: string;
  material?: string;
  machine?: string;
  date?: string;

  usedX?: number;
  usedY?: number;
  remnantUsedPercent?: number;
  utilizationPercent?: number;
  isSheetHorizontalInDrawing?: boolean | null;
  cropOrientation: CropOrientation;
  geometryUsedRatio?: number | null;
  isGeometrySideAmbiguous?: boolean;
  effectiveUsedRatio?: number | null;
  machineMode: CuttingMachineMode;
  sheetConsumptionPerUnit: number;
  consumption: number;
}

export interface SheetRow {
  id: string;
  sheetSize: string;
  quantity: number;
  consumption: number;
  isConsumptionManuallyEdited?: boolean;
  pages: ParsedPage[];
}

export interface JobTab {
  id: string;
  title: string;
  rawJob: string;
  sourceFiles: string[];
  rows: SheetRow[];
  pages: ParsedPage[];
  material?: string;
  machine?: string;
  date?: string;
}

export interface ParseResult {
  tabs: Omit<JobTab, 'id'>[];
  warnings: string[];
}
