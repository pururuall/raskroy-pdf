import type { JobTab } from '../types';
import { formatConsumption, roundToOneDecimal } from '../lib/pdfParser';

interface KpiStripProps {
  tab: JobTab;
}

export function KpiStrip({ tab }: KpiStripProps) {
  const totalQuantity = tab.rows.reduce((sum, r) => sum + (r.quantity || 0), 0);
  const totalConsumption = roundToOneDecimal(
    tab.rows.reduce((sum, r) => sum + Math.max(0, r.consumption ?? r.quantity ?? 0), 0),
  );
  const uniqueSizes = tab.rows.length;
  const pageCount = tab.pages.length;

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-main)] border-t-2 border-t-slate-500 rounded-lg p-3 flex flex-col justify-between">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          Всего листов
        </span>
        <div className="mt-1.5">
          <div className="text-xl font-bold font-mono text-[var(--text-primary)] leading-tight">
            {totalQuantity}{' '}
            <span className="text-xs text-[var(--text-muted)] font-normal">шт.</span>
          </div>
          <div className="text-[11px] text-[var(--accent)] font-mono mt-0.5 font-medium">
            Расход с подрезкой: {formatConsumption(totalConsumption)} л.
          </div>
        </div>
      </div>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-main)] border-t-2 border-t-emerald-500 rounded-lg p-3 flex flex-col justify-between">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          Типоразмеров листов
        </span>
        <div className="mt-1.5">
          <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 leading-tight">
            {uniqueSizes}{' '}
            <span className="text-xs text-[var(--text-muted)] font-normal">поз.</span>
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-mono mt-0.5">
            Уникальных размеров
          </div>
        </div>
      </div>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-main)] border-t-2 border-t-sky-500 rounded-lg p-3 flex flex-col justify-between">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          Карт раскроя в PDF
        </span>
        <div className="mt-1.5">
          <div className="text-xl font-bold font-mono text-sky-600 dark:text-sky-400 leading-tight">
            {pageCount}{' '}
            <span className="text-xs text-[var(--text-muted)] font-normal">стр.</span>
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-mono mt-0.5 truncate">
            {tab.sourceFiles.join(', ') || 'Ручной ввод'}
          </div>
        </div>
      </div>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-main)] border-t-2 border-t-amber-500 rounded-lg p-3 flex flex-col justify-between">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          Материал / Станок
        </span>
        <div className="mt-1.5">
          <div className="text-sm font-bold text-[var(--text-primary)] leading-tight truncate">
            {tab.material || 'Не указан'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-mono mt-1 truncate">
            {tab.machine || tab.date || 'Lantek Expert'}
          </div>
        </div>
      </div>
    </div>
  );
}
