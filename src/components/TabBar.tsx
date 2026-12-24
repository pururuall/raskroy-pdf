import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Home,
  Layers,
  Menu,
  Plus,
  X,
} from 'lucide-react';
import type { JobTab } from '../types';
import { formatConsumption, roundToOneDecimal } from '../lib/pdfParser';

interface TabBarProps {
  tabs: JobTab[];
  activeTabId: string | null;
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
  onShowWelcome: () => void;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onRenameTab: (id: string, title: string) => void;
  onAddFilesClick: () => void;
  onExportConsolidated: () => void;
  onExportAllSheets: () => void;
}

export function TabBar({
  tabs,
  activeTabId,
  sidebarOpen,
  onOpenSidebar,
  onShowWelcome,
  onSelectTab,
  onCloseTab,
  onRenameTab,
  onAddFilesClick,
  onExportConsolidated,
  onExportAllSheets,
}: TabBarProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const updateScrollArrows = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollArrows();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateScrollArrows());
    observer.observe(el);
    return () => observer.disconnect();
  }, [tabs.length, sidebarOpen, updateScrollArrows]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !activeTabId) return;
    const activeEl = el.querySelector('[data-active-tab="true"]');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeTabId, tabs.length]);

  const scrollTabs = (dir: number) => {
    scrollRef.current?.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
      updateScrollArrows();
    }
  };

  const commitRename = (id: string) => {
    const next = draftTitle.trim();
    if (next) {
      onRenameTab(id, next);
    }
    setEditingId(null);
  };

  const showArrows = canScrollLeft || canScrollRight;

  return (
    <div className="h-10 shrink-0 bg-[var(--bg-tabs)] border-b border-[var(--border-main)] px-2.5 flex items-end justify-between gap-2 select-none relative z-20">
      <div className="flex items-end gap-1.5 flex-1 min-w-0 h-full pt-1.5">
        {!sidebarOpen && (
          <button
            type="button"
            onClick={onOpenSidebar}
            className="mb-1 shrink-0 h-7 px-2.5 rounded border border-[var(--border-main)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center gap-1.5 text-[11.5px] font-medium transition-colors cursor-pointer"
            title="Раскрыть боковую панель меню (Ctrl+B)"
          >
            <Menu className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Меню</span>
          </button>
        )}

        <button
          type="button"
          onClick={onShowWelcome}
          className="mb-1 shrink-0 w-7 h-7 rounded border border-[var(--border-main)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
          title="Стартовый экран (Загрузка PDF)"
          aria-label="Стартовый экран"
        >
          <Home className="w-3.5 h-3.5" />
        </button>

        {showArrows && (
          <button
            type="button"
            onClick={() => scrollTabs(-1)}
            disabled={!canScrollLeft}
            className="mb-1 shrink-0 w-6 h-7 rounded border border-[var(--border-main)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default"
            title="Прокрутить вкладки влево"
            aria-label="Прокрутить вкладки влево"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}

        <div
          ref={scrollRef}
          onScroll={updateScrollArrows}
          onWheel={handleWheel}
          className="flex items-end gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0"
        >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            const tabTotalQty = tab.rows.reduce((sum, r) => sum + (r.quantity || 0), 0);
            const tabTotalCons = roundToOneDecimal(
              tab.rows.reduce((sum, r) => sum + Math.max(0, r.consumption ?? r.quantity ?? 0), 0),
            );
            const hasFractionalDiff = Math.abs(tabTotalCons - tabTotalQty) > 1e-6;

            return (
              <div
                key={tab.id}
                data-active-tab={isActive ? 'true' : 'false'}
                onClick={() => onSelectTab(tab.id)}
                onDoubleClick={() => {
                  setEditingId(tab.id);
                  setDraftTitle(tab.title);
                }}
                title={`${tab.title} • ${tab.rows.length} поз. • ${tabTotalQty} шт. • расход ${formatConsumption(tabTotalCons)} л.`}
                className={`group shrink-0 h-8 max-w-[290px] px-2.5 rounded-t-md border-t border-x flex items-center gap-2 text-[11.5px] transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-main)] border-b-transparent font-semibold -mb-[1px] pb-[1px]'
                    : 'bg-[var(--bg-tab-inactive)] text-[var(--text-secondary)] border-transparent hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isActive ? 'bg-[var(--accent)]' : 'bg-[var(--text-muted)]/50'
                  }`}
                />

                {editingId === tab.id ? (
                  <input
                    type="text"
                    autoFocus
                    value={draftTitle}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onBlur={() => commitRename(tab.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename(tab.id);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    className="w-32 bg-[var(--bg-subtle)] border border-[var(--accent)] rounded px-1 py-0.5 text-[11px] text-[var(--text-primary)] focus:outline-none"
                  />
                ) : (
                  <span className="truncate">{tab.title}</span>
                )}

                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-muted)] shrink-0">
                  {tabTotalQty} шт
                  {hasFractionalDiff && (
                    <span className="text-[var(--accent)] ml-1">
                      · {formatConsumption(tabTotalCons)} л
                    </span>
                  )}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className="p-0.5 rounded text-[var(--text-muted)] hover:text-rose-500 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer opacity-70 group-hover:opacity-100"
                  title="Закрыть вкладку"
                  aria-label={`Закрыть вкладку ${tab.title}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={onAddFilesClick}
            className="mb-1 shrink-0 w-7 h-7 rounded border border-[var(--border-main)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center transition-colors cursor-pointer"
            title="Добавить ещё PDF-файлы"
            aria-label="Добавить ещё PDF-файлы"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {showArrows && (
          <button
            type="button"
            onClick={() => scrollTabs(1)}
            disabled={!canScrollRight}
            className="mb-1 shrink-0 w-6 h-7 rounded border border-[var(--border-main)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default"
            title="Прокрутить вкладки вправо"
            aria-label="Прокрутить вкладки вправо"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="pb-1 shrink-0 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onExportAllSheets}
          disabled={tabs.length === 0}
          className="h-7 px-2.5 rounded border border-[var(--border-main)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          title="Выгрузить все вкладки на отдельные листы Excel (.xlsx)"
        >
          <Layers className="w-3.5 h-3.5 text-sky-500" />
          <span className="hidden lg:inline">По вкладкам</span>
        </button>

        <button
          type="button"
          onClick={onExportConsolidated}
          disabled={tabs.length === 0}
          className="h-7 px-3 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
          title="Сохранить сводный отчёт по всем вкладкам на один лист Excel с цветами (Ctrl+E)"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Сводный Excel</span>
          {tabs.length > 0 && (
            <span className="text-[10px] font-mono bg-black/20 px-1.5 rounded">
              {tabs.length}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
