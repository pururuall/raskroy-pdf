import { Fragment, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type { JobTab, SheetRow } from '../types';

interface SheetTableProps {
  tab: JobTab;
  initialExpandedRowId?: string;
  onRenameTab: (title: string) => void;
  onUpdateRow: (rowId: string, patch: Partial<Pick<SheetRow, 'sheetSize' | 'quantity'>>) => void;
  onDeleteRow: (rowId: string) => void;
  onAddRow: () => void;
  onExportTab: () => void;
}

export function SheetTable({
  tab,
  initialExpandedRowId,
  onRenameTab,
  onUpdateRow,
  onDeleteRow,
  onAddRow,
  onExportTab,
}: SheetTableProps) {
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>(() =>
    initialExpandedRowId ? { [initialExpandedRowId]: true } : {},
  );
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(tab.title);
  const [copied, setCopied] = useState(false);

  const toggleExpand = (rowId: string) => {
    setExpandedRows((prev) => ({ ...prev, [rowId]: !prev[rowId] }));
  };

  const commitTitle = () => {
    const clean = titleDraft.trim();
    if (clean) {
      onRenameTab(clean);
    } else {
      setTitleDraft(tab.title);
    }
    setEditingTitle(false);
  };

  const handleCopyTsv = async () => {
    const lines = ['Лист\tКоличество', ...tab.rows.map((r) => `${r.sheetSize}\t${r.quantity}`)];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const totalQty = tab.rows.reduce((sum, r) => sum + (r.quantity || 0), 0);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-main)] rounded-lg overflow-hidden flex flex-col">
      <div className="p-3.5 pb-3 border-b border-[var(--border-subtle)] flex items-center justify-between flex-wrap gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {editingTitle ? (
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(tab.title);
                    setEditingTitle(false);
                  }
                }}
                className="bg-[var(--bg-subtle)] border border-[var(--accent)] rounded px-2 py-0.5 text-sm font-semibold text-[var(--text-primary)] focus:outline-none"
              />
            ) : (
              <div className="flex items-center gap-1.5 min-w-0">
                <h2
                  onDoubleClick={() => {
                    setTitleDraft(tab.title);
                    setEditingTitle(true);
                  }}
                  className="text-sm font-bold text-[var(--text-primary)] truncate cursor-text"
                  title="Двойной клик для переименования вкладки и листа Excel"
                >
                  {tab.title}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(tab.title);
                    setEditingTitle(true);
                  }}
                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  title="Переименовать вкладку"
                  aria-label="Переименовать вкладку"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              </div>
            )}

            <span className="text-[10px] text-[var(--text-secondary)] bg-[var(--bg-muted)] px-1.5 py-0.5 rounded font-mono">
              {tab.rows.length} поз.
            </span>
          </div>

          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 font-mono truncate">
            Работа в PDF: {tab.rawJob || '—'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={handleCopyTsv}
            className="flex items-center gap-1.5 text-xs text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] px-2.5 py-1.5 rounded border border-[var(--border-main)] transition-colors cursor-pointer"
            title="Скопировать таблицу для вставки в Excel"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            )}
            <span>{copied ? 'Скопировано' : 'Копировать'}</span>
          </button>

          <button
            type="button"
            onClick={onAddRow}
            className="flex items-center gap-1.5 text-xs text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] px-2.5 py-1.5 rounded border border-[var(--border-main)] transition-colors cursor-pointer"
            title="Добавить строку вручную"
          >
            <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Строка</span>
          </button>

          <button
            type="button"
            onClick={onExportTab}
            className="flex items-center gap-1.5 text-xs text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 rounded transition-colors cursor-pointer font-medium"
            title="Выгрузить эту вкладку в отдельный файл Excel"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel (вкладка)</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left min-w-[520px]">
          <thead className="text-[var(--text-muted)] font-medium border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
            <tr>
              <th className="py-2 px-3 w-10">№</th>
              <th className="py-2 px-3">Лист</th>
              <th className="py-2 px-3 w-40">Количество</th>
              <th className="py-2 px-3 w-44">Карты в PDF</th>
              <th className="py-2 px-3 w-10 text-right" />
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--border-subtle)]">
            {tab.rows.map((row, idx) => {
              const isExpanded = Boolean(expandedRows[row.id]);
              return (
                <Fragment key={row.id}>
                  <tr className="hover:bg-[var(--bg-hover)]/50 transition-colors">
                    <td className="py-2 px-3 text-[var(--text-muted)] font-mono">
                      {idx + 1}
                    </td>

                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={row.sheetSize}
                        onChange={(e) => onUpdateRow(row.id, { sheetSize: e.target.value })}
                        aria-label={`Лист строка ${idx + 1}`}
                        className="w-full max-w-xs bg-[var(--bg-subtle)] border border-[var(--border-input)] rounded px-2.5 py-1 text-[var(--text-primary)] font-mono text-xs focus:outline-none focus:border-[var(--accent)]"
                      />
                    </td>

                    <td className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={row.quantity}
                        onChange={(e) => {
                          const val = Number.parseInt(e.target.value, 10);
                          onUpdateRow(row.id, { quantity: Number.isNaN(val) ? 0 : Math.max(0, val) });
                        }}
                        aria-label={`Количество строка ${idx + 1}`}
                        className="w-28 bg-[var(--bg-subtle)] border border-[var(--border-input)] rounded px-2.5 py-1 text-right text-[var(--text-primary)] font-mono font-semibold text-xs focus:outline-none focus:border-[var(--accent)]"
                      />
                    </td>

                    <td className="py-2 px-3">
                      {row.pages.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => toggleExpand(row.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-main)] text-[11px] text-[var(--text-secondary)] transition-colors cursor-pointer font-mono"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3 h-3 text-[var(--accent)]" />
                          ) : (
                            <ChevronRight className="w-3 h-3 text-[var(--text-muted)]" />
                          )}
                          <span>{row.pages.length} стр.</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)] font-mono">
                          Вручную
                        </span>
                      )}
                    </td>

                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteRow(row.id)}
                        className="p-1 text-[var(--text-muted)] hover:text-rose-500 rounded transition-colors cursor-pointer"
                        title="Удалить строку"
                        aria-label={`Удалить строку ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>

                  {isExpanded && row.pages.length > 0 && (
                    <tr className="bg-[var(--bg-subtle)]/70">
                      <td colSpan={5} className="px-6 py-2.5">
                        <div className="text-[11px] text-[var(--text-secondary)] space-y-1">
                          <div className="font-semibold text-[var(--text-primary)] mb-1">
                            Исходные страницы PDF для размера {row.sheetSize}:
                          </div>
                          {row.pages.map((p, pIdx) => (
                            <div
                              key={`${p.fileName}-${p.pageNumber}-${pIdx}`}
                              className="flex items-center justify-between gap-4 py-1 px-2.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[11px]"
                            >
                              <div className="flex items-center gap-3 min-w-0 truncate">
                                <span className="text-[var(--text-muted)]">Стр. {p.pageNumber}</span>
                                {p.cnc && (
                                  <span className="text-[var(--text-primary)]">CNC: {p.cnc}</span>
                                )}
                                {p.reference && (
                                  <span className="text-[var(--text-muted)]">
                                    Ссылка: {p.reference}
                                  </span>
                                )}
                                <span className="text-[var(--text-muted)] truncate">
                                  ({p.fileName})
                                </span>
                              </div>
                              <span className="font-semibold text-[var(--text-primary)] shrink-0">
                                {p.quantity} шт.
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}

            {tab.rows.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[var(--text-muted)] text-xs">
                  В этой вкладке нет строк. Нажмите «+ Строка», чтобы добавить вручную.
                </td>
              </tr>
            )}
          </tbody>

          <tfoot className="bg-[var(--bg-subtle)] border-t border-[var(--border-main)]">
            <tr>
              <td className="py-2.5 px-3" />
              <td className="py-2.5 px-3 font-semibold text-[var(--text-primary)]">
                Итого по вкладке
              </td>
              <td className="py-2.5 px-3 font-mono font-bold text-sm text-[var(--text-primary)]">
                <div className="w-28 text-right pr-2.5">{totalQty} шт.</div>
              </td>
              <td colSpan={2} className="py-2.5 px-3 text-[11px] text-[var(--text-muted)] font-mono">
                Выгрузится на лист «{tab.title.slice(0, 31)}»
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
