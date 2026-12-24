import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Palette,
  Upload,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface WelcomeScreenProps {
  existingTabsCount: number;
  loading: boolean;
  error: string | null;
  onSelectFiles: (files: FileList | File[]) => void;
  onReturnToTabs: () => void;
  onOpenThemes: () => void;
  onLoadDemo?: () => void;
}

export function WelcomeScreen({
  existingTabsCount,
  loading,
  error,
  onSelectFiles,
  onReturnToTabs,
  onOpenThemes,
  onLoadDemo,
}: WelcomeScreenProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);

  const handleDrag = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter') {
      dragDepth.current += 1;
      setDragging(true);
    } else if (e.type === 'dragover') {
      if (!dragging) setDragging(true);
    } else if (e.type === 'dragleave') {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = 0;
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onSelectFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrag}
      onDrop={handleDrop}
      className="flex-1 flex flex-col bg-[var(--bg-app)] text-[var(--text-primary)] select-none overflow-y-auto relative"
    >
      <div className="px-5 pt-3.5 flex items-center justify-between gap-3 flex-wrap">
        <div className="text-[11px] text-[var(--text-muted)] font-mono flex items-center gap-2">
          <span>АО «Мобиль»</span>
          <span>•</span>
          <span>Парсер карт раскроя Lantek PDF</span>
        </div>

        <div className="flex items-center gap-2">
          {existingTabsCount > 0 && (
            <button
              type="button"
              onClick={onReturnToTabs}
              className="flex items-center gap-1.5 text-xs text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] px-3 py-1.5 rounded-lg border border-[var(--border-main)] transition-colors cursor-pointer"
            >
              <span>К открытым вкладкам ({existingTabsCount})</span>
              <ArrowRight className="w-3.5 h-3.5 text-[var(--accent)]" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenThemes}
            className="flex items-center gap-1.5 text-xs text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] px-3 py-1.5 rounded-lg border border-[var(--border-main)] transition-colors cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Оформление</span>
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-6 md:p-10">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-14 h-14 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-main)] shadow-sm flex items-center justify-center mb-3.5">
            <BrandLogo height={28} accentColor="var(--accent)" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Раскрой PDF
          </h1>
          <p className="text-xs text-[var(--text-secondary)] max-w-md mt-2 leading-relaxed">
            Загрузите один или несколько PDF-файлов раскроя Lantek. Программа соберёт вкладки по графе «Работа», объединит одинаковые размеры листов, просуммирует количество и выгрузит всё в многолистовой Excel.
          </p>
        </div>

        {error && (
          <div className="mb-5 max-w-xl w-full p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="max-w-xl w-full space-y-4">
          <div
            onClick={() => !loading && inputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-8 md:p-10 text-center transition-all cursor-pointer bg-[var(--bg-surface)] ${
              dragging
                ? 'border-[var(--accent)] bg-[var(--accent-subtle)] scale-[1.01]'
                : 'border-[var(--border-input)] hover:border-[var(--accent)]/60 hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onSelectFiles(e.target.files);
                  e.target.value = '';
                }
              }}
              className="hidden"
              data-testid="welcome-pdf-input"
            />

            <div className="w-12 h-12 rounded-xl bg-[var(--accent-subtle)] text-[var(--accent)] flex items-center justify-center mx-auto mb-3.5">
              {loading ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Upload className="w-6 h-6" />
              )}
            </div>

            <div className="text-sm font-semibold text-[var(--text-primary)]">
              {loading
                ? 'Чтение и разбор PDF-файлов...'
                : 'Перетащите PDF-файлы сюда или нажмите для выбора'}
            </div>
            <p className="text-[11.5px] text-[var(--text-secondary)] mt-1.5">
              Поддерживается одновременная загрузка нескольких файлов раскроя (.pdf)
            </p>

            <div className="mt-5 flex items-center justify-center gap-3 flex-wrap">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium transition-colors shadow-xs">
                <FileText className="w-3.5 h-3.5" />
                <span>Выбрать PDF на компьютере</span>
              </div>
              {onLoadDemo && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onLoadDemo();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-main)] text-xs font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <span>Попробовать на демо-примере</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-main)] rounded-lg p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Вкладки по «Работа»</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                Автоматическое имя без хвоста -JOB и отдельная вкладка для каждого заказа.
              </p>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-main)] rounded-lg p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Layers className="w-3.5 h-3.5 text-emerald-500" />
                <span>Количество и расход</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                Анализ геометрии подрезки (лазер / плазма) с расчётом расхода листа до 0.1.
              </p>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-main)] rounded-lg p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <FileSpreadsheet className="w-3.5 h-3.5 text-sky-500" />
                <span>Сводный и полистовой Excel</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                Цветной сводный отчёт на 1 лист или отдельные листы по каждой вкладке с формулой SUM.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
