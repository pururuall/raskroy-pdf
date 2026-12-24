import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Upload } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { TabBar } from './components/TabBar';
import { WelcomeScreen } from './components/WelcomeScreen';
import { KpiStrip } from './components/KpiStrip';
import { SheetTable } from './components/SheetTable';
import { ThemeModal } from './components/ThemeModal';
import { exportConsolidatedToExcel, exportTabsToExcel } from './lib/excelExport';
import { createDemoTabs } from './lib/demoData';
import {
  CONSUMPTION_MODE_OPTIONS,
  deduplicateTabTitle,
  formatConsumption,
  loadSavedConsumptionMode,
  parsePdfBuffer,
  recalculateTabConsumption,
  roundToOneDecimal,
  saveConsumptionMode,
  scaleRowConsumptionForQuantity,
} from './lib/pdfParser';
import { THEMES, applyTheme, loadSavedTheme } from './lib/themes';
import type { ConsumptionCalculationMode, JobTab, SheetRow, ThemeId } from './types';

const SIDEBAR_PIN_KEY = 'raskroy_pdf_sidebar_pinned';

function loadPinnedState(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_PIN_KEY) === 'true';
  } catch {
    return false;
  }
}

function parseInitialParams() {
  if (typeof window === 'undefined') {
    return { demo: false, expand: false, themes: false, theme: null as ThemeId | null };
  }
  const params = new URLSearchParams(window.location.search);
  const rawTheme = params.get('theme');
  const validTheme =
    rawTheme && THEMES.some((t) => t.id === rawTheme) ? (rawTheme as ThemeId) : null;
  return {
    demo: params.get('demo') === '1',
    expand: params.get('expand') === '1',
    themes: params.get('themes') === '1',
    theme: validTheme,
  };
}

function formatIssues(issues: string[]): string {
  if (issues.length === 0) return '';
  const MAX_VISIBLE = 5;
  const joined = issues.slice(0, MAX_VISIBLE).join(' | ');
  return issues.length > MAX_VISIBLE
    ? `${joined} (и ещё ${issues.length - MAX_VISIBLE})`
    : joined;
}

export function App() {
  const [initialParams] = useState(parseInitialParams);
  const [consumptionMode, setConsumptionMode] = useState<ConsumptionCalculationMode>(
    loadSavedConsumptionMode,
  );
  const [initialDemoTabs] = useState<JobTab[]>(() =>
    initialParams.demo ? createDemoTabs(loadSavedConsumptionMode()) : [],
  );
  const [tabs, setTabs] = useState<JobTab[]>(initialDemoTabs);
  const [activeTabId, setActiveTabId] = useState<string | null>(
    initialDemoTabs[0]?.id ?? null,
  );
  const [showWelcome, setShowWelcome] = useState(!initialParams.demo);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarPinned, setSidebarPinned] = useState<boolean>(loadPinnedState);
  const [theme, setTheme] = useState<ThemeId>(() => {
    const resolved = initialParams.theme ?? loadSavedTheme();
    applyTheme(resolved);
    return resolved;
  });
  const [themeModalOpen, setThemeModalOpen] = useState(initialParams.themes);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'warning'; text: string } | null>(null);
  const [globalDragging, setGlobalDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const globalDragDepth = useRef(0);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const showToast = useCallback((kind: 'success' | 'warning', text: string) => {
    setToast({ kind, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  const handleConsumptionModeChange = useCallback(
    (nextMode: ConsumptionCalculationMode) => {
      setConsumptionMode(nextMode);
      saveConsumptionMode(nextMode);
      setTabs((prev) => prev.map((tab) => recalculateTabConsumption(tab, nextMode)));
    },
    [],
  );

  const handleFilesUpload = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf',
      );
      if (files.length === 0) {
        setErrorMsg('Выберите файлы формата PDF (.pdf).');
        return;
      }

      setLoadingFiles(true);
      setErrorMsg(null);
      setWarningMsg(null);

      try {
        const parsedTabs: JobTab[] = [];
        const allWarnings: string[] = [];
        const fileErrors: string[] = [];
        const existingTitles = tabs.map((t) => t.title);

        for (const file of files) {
          try {
            const buffer = await file.arrayBuffer();
            const result = await parsePdfBuffer(buffer, file.name, consumptionMode);
            allWarnings.push(...result.warnings);

            for (const rawTab of result.tabs) {
              const uniqueTitle = deduplicateTabTitle(rawTab.title, [
                ...existingTitles,
                ...parsedTabs.map((t) => t.title),
              ]);
              const tabId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
              parsedTabs.push({
                ...rawTab,
                id: tabId,
                title: uniqueTitle,
              });
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            fileErrors.push(`${file.name}: ${msg}`);
          }
        }

        const combinedIssues = [...fileErrors, ...allWarnings];
        if (combinedIssues.length > 0) {
          setWarningMsg(formatIssues(combinedIssues));
        }

        if (parsedTabs.length === 0) {
          setErrorMsg(
            fileErrors.length > 0
              ? `Ошибка чтения PDF: ${fileErrors[0]}`
              : 'Не удалось извлечь данные раскроя из выбранных PDF.',
          );
          return;
        }

        setTabs((prev) => [...prev, ...parsedTabs]);
        setActiveTabId(parsedTabs[0].id);
        setShowWelcome(false);

        if (fileErrors.length > 0) {
          showToast(
            'warning',
            `Загружено вкладок: ${parsedTabs.length}, ошибок файлов: ${fileErrors.length}.`,
          );
        } else if (allWarnings.length > 0) {
          showToast('warning', `Загружено вкладок: ${parsedTabs.length}. ${allWarnings[0]}`);
        } else {
          showToast('success', `Загружено вкладок: ${parsedTabs.length}`);
        }
      } finally {
        setLoadingFiles(false);
      }
    },
    [tabs, consumptionMode, showToast],
  );

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0] || null;
  const totalSheets = tabs.reduce(
    (sum, tab) => sum + tab.rows.reduce((s, r) => s + (r.quantity || 0), 0),
    0,
  );
  const totalConsumption = roundToOneDecimal(
    tabs.reduce(
      (sum, tab) =>
        sum + tab.rows.reduce((s, r) => s + Math.max(0, r.consumption ?? r.quantity ?? 0), 0),
      0,
    ),
  );

  const handleExportConsolidated = useCallback(async () => {
    if (tabs.length === 0) return;
    try {
      const fileName = await exportConsolidatedToExcel(tabs);
      showToast(
        'success',
        `Сводный отчёт сохранён: ${fileName} (материалов: ${tabs.length})`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(`Ошибка экспорта Excel: ${msg}`);
    }
  }, [tabs, showToast]);

  const handleExportAllSheets = useCallback(async () => {
    if (tabs.length === 0) return;
    try {
      const fileName = await exportTabsToExcel(tabs);
      showToast('success', `Сохранено в Excel: ${fileName} (листов: ${tabs.length})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(`Ошибка экспорта Excel: ${msg}`);
    }
  }, [tabs, showToast]);

  const handleExportCurrent = useCallback(async () => {
    if (!activeTab) return;
    try {
      const fileName = await exportTabsToExcel([activeTab]);
      showToast('success', `Сохранено в Excel: ${fileName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(`Ошибка экспорта Excel: ${msg}`);
    }
  }, [activeTab, showToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        handleExportConsolidated();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExportConsolidated]);

  const handleTogglePin = () => {
    setSidebarPinned((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_PIN_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleCloseTab = (id: string) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      const next = prev.filter((t) => t.id !== id);
      if (activeTabId === id) {
        const fallback = next[idx] || next[idx - 1] || null;
        setActiveTabId(fallback ? fallback.id : null);
      }
      if (next.length === 0) {
        setShowWelcome(true);
      }
      return next;
    });
  };

  const handleRenameTab = (id: string, title: string) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, title } : t)));
  };

  const handleUpdateRow = (
    tabId: string,
    rowId: string,
    patch: Partial<
      Pick<SheetRow, 'sheetSize' | 'quantity' | 'consumption' | 'isConsumptionManuallyEdited'>
    >,
  ) => {
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === tabId
          ? {
              ...tab,
              rows: tab.rows.map((r) => {
                if (r.id !== rowId) return r;
                if (patch.quantity !== undefined && patch.consumption === undefined) {
                  return {
                    ...scaleRowConsumptionForQuantity(r, patch.quantity),
                    ...(patch.sheetSize !== undefined ? { sheetSize: patch.sheetSize } : {}),
                  };
                }
                return { ...r, ...patch };
              }),
            }
          : tab,
      ),
    );
  };

  const handleDeleteRow = (tabId: string, rowId: string) => {
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === tabId
          ? { ...tab, rows: tab.rows.filter((r) => r.id !== rowId) }
          : tab,
      ),
    );
  };

  const handleAddRow = (tabId: string) => {
    const rowId = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === tabId
          ? {
              ...tab,
              rows: [
                ...tab.rows,
                {
                  id: rowId,
                  sheetSize: '1250 x 2500 x 1.0',
                  quantity: 1,
                  consumption: 1,
                  isConsumptionManuallyEdited: false,
                  pages: [],
                },
              ],
            }
          : tab,
      ),
    );
  };

  const handleClearAll = () => {
    setTabs([]);
    setActiveTabId(null);
    setShowWelcome(true);
    setErrorMsg(null);
    setWarningMsg(null);
  };

  const handleWindowDrag = (e: React.DragEvent<HTMLDivElement>) => {
    if (showWelcome) return;
    e.preventDefault();
    if (e.type === 'dragenter') {
      globalDragDepth.current += 1;
      setGlobalDragging(true);
    } else if (e.type === 'dragover') {
      if (!globalDragging) setGlobalDragging(true);
    } else if (e.type === 'dragleave') {
      globalDragDepth.current = Math.max(0, globalDragDepth.current - 1);
      if (globalDragDepth.current === 0) setGlobalDragging(false);
    }
  };

  const handleWindowDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (showWelcome) return;
    e.preventDefault();
    globalDragDepth.current = 0;
    setGlobalDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesUpload(e.dataTransfer.files);
    }
  };

  const showingWorkspace = !showWelcome && activeTab !== null;

  return (
    <div
      onDragEnter={handleWindowDrag}
      onDragLeave={handleWindowDrag}
      onDragOver={handleWindowDrag}
      onDrop={handleWindowDrop}
      className="h-screen w-screen flex bg-[var(--bg-app)] text-[var(--text-primary)] overflow-hidden relative"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesUpload(e.target.files);
            e.target.value = '';
          }
        }}
        className="hidden"
        data-testid="global-pdf-input"
      />

      <Sidebar
        isOpen={sidebarOpen}
        pinned={sidebarPinned}
        theme={theme}
        tabsCount={tabs.length}
        totalSheets={totalSheets}
        totalConsumption={totalConsumption}
        hasActiveTab={Boolean(activeTab)}
        onTogglePin={handleTogglePin}
        onClose={() => setSidebarOpen(false)}
        onUploadClick={() => fileInputRef.current?.click()}
        onExportConsolidated={handleExportConsolidated}
        onExportAllSheets={handleExportAllSheets}
        onExportCurrent={handleExportCurrent}
        onShowWelcome={() => setShowWelcome(true)}
        onClearAll={handleClearAll}
        onOpenThemeModal={() => setThemeModalOpen(true)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {showingWorkspace && (
          <TabBar
            tabs={tabs}
            activeTabId={activeTab?.id ?? null}
            sidebarOpen={sidebarOpen}
            onOpenSidebar={() => setSidebarOpen(true)}
            onShowWelcome={() => setShowWelcome(true)}
            onSelectTab={(id) => {
              setActiveTabId(id);
              setShowWelcome(false);
            }}
            onCloseTab={handleCloseTab}
            onRenameTab={handleRenameTab}
            onAddFilesClick={() => fileInputRef.current?.click()}
            onExportConsolidated={handleExportConsolidated}
            onExportAllSheets={handleExportAllSheets}
          />
        )}

        {!showingWorkspace ? (
          <WelcomeScreen
            existingTabsCount={tabs.length}
            loading={loadingFiles}
            error={errorMsg}
            onSelectFiles={handleFilesUpload}
            onReturnToTabs={() => {
              if (tabs.length > 0) {
                if (!activeTabId) setActiveTabId(tabs[0].id);
                setShowWelcome(false);
              }
            }}
            onOpenThemes={() => setThemeModalOpen(true)}
            onLoadDemo={() => {
              const demoTabs = createDemoTabs(consumptionMode);
              setTabs(demoTabs);
              setActiveTabId(demoTabs[0].id);
              setShowWelcome(false);
              setErrorMsg(null);
              setWarningMsg(null);
            }}
          />
        ) : (
          <main className="flex-1 flex flex-col overflow-y-auto">
            <div className="p-4 md:p-5 space-y-3.5 max-w-6xl w-full mx-auto flex-1">
              {errorMsg && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {warningMsg && (
                <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-500" />
                  <span className="truncate" title={warningMsg}>
                    {warningMsg}
                  </span>
                </div>
              )}

              <KpiStrip tab={activeTab} />

              <SheetTable
                key={activeTab.id}
                tab={activeTab}
                initialExpandedRowId={initialParams.expand ? activeTab.rows[0]?.id : undefined}
                onRenameTab={(title) => handleRenameTab(activeTab.id, title)}
                onUpdateRow={(rowId, patch) => handleUpdateRow(activeTab.id, rowId, patch)}
                onDeleteRow={(rowId) => handleDeleteRow(activeTab.id, rowId)}
                onAddRow={() => handleAddRow(activeTab.id)}
                onExportTab={handleExportCurrent}
              />
            </div>

            <footer className="border-t border-[var(--border-main)] bg-[var(--bg-surface)] py-2 px-5 text-[11px] text-[var(--text-muted)] font-mono flex items-center justify-between gap-4 shrink-0 mt-auto flex-wrap">
              <div className="flex items-center gap-2.5">
                <label
                  htmlFor="consumption-mode-select"
                  className="text-[var(--text-secondary)] font-sans text-[11.5px] font-medium"
                >
                  Расход:
                </label>
                <select
                  id="consumption-mode-select"
                  aria-label="Метод расчёта расхода"
                  value={consumptionMode}
                  onChange={(e) =>
                    handleConsumptionModeChange(e.target.value as ConsumptionCalculationMode)
                  }
                  className="bg-[var(--bg-subtle)] border border-[var(--border-input)] rounded px-2 py-1 text-[11.5px] font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
                  title="Метод расчёта расхода листа при подрезке (алгоритм Krot)"
                >
                  {CONSUMPTION_MODE_OPTIONS.map((opt) => (
                    <option key={opt.mode} value={opt.mode}>
                      {opt.shortName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-3 min-w-0">
                <span className="truncate">
                  Вкладок: {tabs.length} • Листов: {totalSheets} • Расход:{' '}
                  {formatConsumption(totalConsumption)} л.
                </span>
                <span className="hidden xl:inline text-[var(--text-muted)]/70">•</span>
                <span className="hidden xl:inline truncate">
                  {activeTab.sourceFiles.join(', ') || 'Ручной ввод'}
                </span>
              </div>
            </footer>
          </main>
        )}
      </div>

      {globalDragging && !showWelcome && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-[var(--bg-surface)] border-2 border-dashed border-[var(--accent)] rounded-2xl px-10 py-8 text-center shadow-2xl">
            <Upload className="w-8 h-8 text-[var(--accent)] mx-auto mb-2.5" />
            <div className="text-sm font-bold text-[var(--text-primary)]">
              Отпустите PDF-файлы для добавления вкладок
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Новые заказы откроются рядом с текущими вкладками
            </p>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-12 right-5 z-40 max-w-sm bg-[var(--bg-surface)] border border-[var(--border-main)] shadow-lg rounded-lg px-3.5 py-2.5 flex items-center gap-2.5 text-xs">
          {toast.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
          )}
          <span className="text-[var(--text-primary)]">{toast.text}</span>
        </div>
      )}

      <ThemeModal
        isOpen={themeModalOpen}
        currentTheme={theme}
        onSelectTheme={(nextTheme) => setTheme(nextTheme)}
        onClose={() => setThemeModalOpen(false)}
      />
    </div>
  );
}

export default App;
