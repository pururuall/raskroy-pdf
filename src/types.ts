export type ThemeId = 'light' | 'steel_cad' | 'dark' | 'dark_emerald';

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
}

export interface SheetRow {
  id: string;
  sheetSize: string;
  quantity: number;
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
