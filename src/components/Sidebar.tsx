import {
  FileSpreadsheet,
  FolderPlus,
  Home,
  Layers,
  Palette,
  PanelLeftClose,
  Pin,
  Trash2,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { THEMES } from '../lib/themes';
import { formatConsumption } from '../lib/pdfParser';
import type { ThemeId } from '../types';

interface SidebarProps {
  isOpen: boolean;
  pinned: boolean;
  theme: ThemeId;
  tabsCount: number;
  totalSheets: number;
  totalConsumption: number;
  hasActiveTab: boolean;
  onTogglePin: () => void;
  onClose: () => void;
  onUploadClick: () => void;
  onExportConsolidated: () => void;
  onExportAllSheets: () => void;
  onExportCurrent: () => void;
  onShowWelcome: () => void;
  onClearAll: () => void;
  onOpenThemeModal: () => void;
}

export function Sidebar({
  isOpen,
  pinned,
  theme,
  tabsCount,
  totalSheets,
  totalConsumption,
  hasActiveTab,
  onTogglePin,
  onClose,
  onUploadClick,
  onExportConsolidated,
  onExportAllSheets,
  onExportCurrent,
  onShowWelcome,
  onClearAll,
  onOpenThemeModal,
}: SidebarProps) {
  if (!isOpen) return null;

  const activeThemeName = THEMES.find((t) => t.id === theme)?.name || 'Светлая классическая';
  const itemClass =
    'w-full h-8 px-2.5 rounded-md flex items-center justify-between text-xs text-[var(--sidebar-muted)] hover:text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <aside className="w-[238px] shrink-0 bg-[var(--sidebar-bg)] border-r border-[var(--sidebar-border)] flex flex-col select-none h-full">
      <div className="h-11 px-3 border-b border-[var(--sidebar-border)] flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <BrandLogo height={15} accentColor="var(--accent)" />
          <span className="text-[13px] font-semibold tracking-tight text-[#f1f5f9] truncate">
            Раскрой PDF
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onTogglePin}
            className={`p-1.5 rounded transition-colors cursor-pointer ${
              pinned
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--sidebar-muted)] hover:text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)]'
            }`}
            title={pinned ? 'Панель закреплена (нажмите, чтобы открепить)' : 'Закрепить боковую панель'}
            aria-label={pinned ? 'Открепить боковую панель' : 'Закрепить боковую панель'}
          >
            <Pin className={`w-3.5 h-3.5 transition-transform ${pinned ? 'fill-current' : '-rotate-45'}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--sidebar-muted)] hover:text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] rounded transition-colors cursor-pointer"
            title="Скрыть боковую панель (Ctrl+B)"
            aria-label="Скрыть боковую панель"
          >
            <PanelLeftClose className="w-3.5 h-3.5 stroke-[1.6]" />
          </button>
        </div>
      </div>

      <div className="p-3 border-b border-[var(--sidebar-border)] space-y-2">
        <button
          type="button"
          onClick={onUploadClick}
          className="w-full h-9 px-3 rounded-md flex items-center justify-between text-xs font-medium bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer shadow-sm"
          title="Загрузить один или несколько PDF-файлов (Ctrl+O)"
        >
          <span className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 stroke-[1.75]" />
            <span>Загрузить PDF</span>
          </span>
          <kbd className="text-[10px] font-mono opacity-80 px-1.5 py-0.5 rounded bg-black/20">
            Ctrl+O
          </kbd>
        </button>

        <div className="flex items-center gap-2 px-1 text-[11px] text-[var(--sidebar-muted)] font-mono">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              tabsCount > 0 ? 'bg-emerald-400' : 'bg-slate-500'
            }`}
          />
          <span>
            {tabsCount > 0 ? `Загружено вкладок: ${tabsCount}` : 'Ожидание PDF'}
          </span>
        </div>
      </div>

      <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
        <div className="px-2.5 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--sidebar-muted)]/70">
          Выгрузка
        </div>

        <button
          type="button"
          onClick={onExportConsolidated}
          disabled={tabsCount === 0}
          className={itemClass}
          title="Сохранить сводный отчёт по всем вкладкам на 1 лист Excel с цветовой группировкой (Ctrl+E)"
        >
          <span className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">Сводный Excel (1 лист)</span>
          </span>
          {tabsCount > 0 && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-[#f1f5f9]">
              {tabsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onExportAllSheets}
          disabled={tabsCount === 0}
          className={itemClass}
          title="Выгрузить каждую вкладку на отдельный лист Excel с формулами SUM"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">Excel по вкладкам</span>
          </span>
          {tabsCount > 0 && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-[#f1f5f9]">
              {tabsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onExportCurrent}
          disabled={!hasActiveTab}
          className={itemClass}
          title="Выгрузить только активную вкладку в Excel"
        >
          <span className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Текущая вкладка</span>
          </span>
        </button>

        <div className="px-2.5 pt-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--sidebar-muted)]/70">
          Навигация
        </div>

        <button type="button" onClick={onShowWelcome} className={itemClass}>
          <span className="flex items-center gap-2 min-w-0">
            <Home className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Стартовый экран</span>
          </span>
        </button>

        <button
          type="button"
          onClick={onClearAll}
          disabled={tabsCount === 0}
          className={`${itemClass} hover:text-rose-300`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Очистить все вкладки</span>
          </span>
        </button>
      </nav>

      <div className="p-2.5 border-t border-[var(--sidebar-border)] space-y-2">
        <button
          type="button"
          onClick={onOpenThemeModal}
          className="w-full px-2.5 py-2 rounded-md flex items-center justify-between gap-2 text-xs text-[var(--sidebar-muted)] hover:text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Palette className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            <span className="truncate">Оформление</span>
          </span>
          <span className="text-[10px] font-mono truncate max-w-[92px] opacity-80">
            {activeThemeName.split(' ')[0]}
          </span>
        </button>

        <div className="px-2.5 py-1 text-[10px] font-mono text-[var(--sidebar-muted)]/80 space-y-0.5">
          <div className="flex items-center justify-between">
            <span>Вкладок: {tabsCount}</span>
            <span>Листов: {totalSheets}</span>
          </div>
          <div className="text-[var(--accent)]/90">
            Расход: {formatConsumption(totalConsumption)} л.
          </div>
        </div>
      </div>
    </aside>
  );
}
