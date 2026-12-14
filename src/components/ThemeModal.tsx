import { useEffect } from 'react';
import { Check, Palette, X } from 'lucide-react';
import { THEMES } from '../lib/themes';
import type { ThemeId } from '../types';

interface ThemeModalProps {
  isOpen: boolean;
  currentTheme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onClose: () => void;
}

export function ThemeModal({
  isOpen,
  currentTheme,
  onSelectTheme,
  onClose,
}: ThemeModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Оформление интерфейса"
        className="w-full max-w-2xl bg-[var(--bg-surface)] border border-[var(--border-main)] rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[var(--border-main)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Оформление интерфейса (стиль «Раскрой Про»)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            aria-label="Закрыть окно оформления"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {THEMES.map((option) => {
            const selected = option.id === currentTheme;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onSelectTheme(option.id)}
                className={`text-left p-3.5 rounded-xl border transition-[border-color,box-shadow] cursor-pointer ${
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent-subtle)]/50 ring-1 ring-[var(--accent)]'
                    : 'border-[var(--border-main)] bg-[var(--bg-subtle)] hover:border-[var(--accent)]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {option.name}
                  </span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-mono flex items-center gap-1 ${
                      selected
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {selected && <Check className="w-2.5 h-2.5" />}
                    {option.badge}
                  </span>
                </div>

                <div
                  className="h-10 rounded-lg border border-black/10 overflow-hidden flex mb-2.5"
                  style={{ backgroundColor: option.preview.bg }}
                >
                  <div className="w-10 h-full" style={{ backgroundColor: option.preview.sidebar }} />
                  <div className="flex-1 p-1.5 flex items-center justify-between gap-1.5">
                    <div
                      className="h-full flex-1 rounded"
                      style={{ backgroundColor: option.preview.surface }}
                    />
                    <div
                      className="w-5 h-5 rounded"
                      style={{ backgroundColor: option.preview.accent }}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                  {option.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
