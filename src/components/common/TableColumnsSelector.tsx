import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Columns3, RotateCcw, Check } from 'lucide-react';

export interface TableColumnDef {
  key: string;
  label: string;
  defaultVisible?: boolean;
}

const STORAGE_PREFIX = 'sisdif_table_cols_';

function readStoredColumns(tableId: string, columns: TableColumnDef[]): string[] {
  const defaultKeys = columns.filter((c) => c.defaultVisible !== false).map((c) => c.key);
  const fallbackKeys = defaultKeys.length > 0 ? defaultKeys : columns.map((c) => c.key);
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${tableId}`);
    if (!raw) return fallbackKeys;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallbackKeys;
    const validSet = new Set(columns.map((c) => c.key));
    const filtered = parsed.filter((k): k is string => typeof k === 'string' && validSet.has(k));
    return filtered.length > 0 ? filtered : fallbackKeys;
  } catch {
    return fallbackKeys;
  }
}

export function useTableColumns(tableId: string, columns: TableColumnDef[]) {
  const [visibleKeys, setVisibleKeys] = useState<string[]>(() => readStoredColumns(tableId, columns));

  useEffect(() => {
    setVisibleKeys(readStoredColumns(tableId, columns));
    // Re-sync only if tableId changes (e.g. switching between custom modules)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);

  const persist = useCallback(
    (nextKeys: string[]) => {
      try {
        localStorage.setItem(`${STORAGE_PREFIX}${tableId}`, JSON.stringify(nextKeys));
      } catch {
        // ignore storage quota errors
      }
    },
    [tableId]
  );

  const visibleSet = useMemo(() => new Set(visibleKeys), [visibleKeys]);

  const isVisible = useCallback((key: string) => visibleSet.has(key), [visibleSet]);

  const toggleColumn = useCallback(
    (key: string) => {
      setVisibleKeys((prev) => {
        const exists = prev.includes(key);
        if (exists) {
          if (prev.length <= 1) return prev; // keep at least 1 visible data column
          const next = prev.filter((k) => k !== key);
          persist(next);
          return next;
        }
        const orderSet = new Set([...prev, key]);
        const next = columns.map((c) => c.key).filter((k) => orderSet.has(k));
        persist(next);
        return next;
      });
    },
    [columns, persist]
  );

  const setPrincipales = useCallback(() => {
    const defaults = columns.filter((c) => c.defaultVisible !== false).map((c) => c.key);
    const next = defaults.length > 0 ? defaults : columns.map((c) => c.key);
    setVisibleKeys(next);
    persist(next);
  }, [columns, persist]);

  const showAll = useCallback(() => {
    const next = columns.map((c) => c.key);
    setVisibleKeys(next);
    persist(next);
  }, [columns, persist]);

  const isUsingPrincipales = useMemo(() => {
    const defaults = columns.filter((c) => c.defaultVisible !== false).map((c) => c.key);
    if (defaults.length !== visibleKeys.length) return false;
    return defaults.every((k) => visibleSet.has(k));
  }, [columns, visibleKeys.length, visibleSet]);

  return {
    columns,
    visibleKeys,
    isVisible,
    toggleColumn,
    setPrincipales,
    showAll,
    visibleCount: visibleKeys.length,
    totalCount: columns.length,
    isUsingPrincipales
  };
}

interface TableColumnsSelectorProps {
  columns: TableColumnDef[];
  visibleKeys: string[];
  onToggle: (key: string) => void;
  onResetPrincipales: () => void;
  onShowAll: () => void;
  isUsingPrincipales?: boolean;
  align?: 'left' | 'right';
}

export const TableColumnsSelector: React.FC<TableColumnsSelectorProps> = ({
  columns,
  visibleKeys,
  onToggle,
  onResetPrincipales,
  onShowAll,
  isUsingPrincipales = false,
  align = 'right'
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const visibleSet = new Set(visibleKeys);

  return (
    <div ref={containerRef} className="relative inline-block shrink-0 print:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
          open || !isUsingPrincipales
            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
        title="Seleccionar columnas visibles en la tabla"
      >
        <Columns3 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
        <span>Columnas</span>
        <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.2 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
          {visibleKeys.length}/{columns.length}
        </span>
      </button>

      {open && (
        <div
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl z-40 p-3 space-y-2.5`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Campos de la tabla
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onResetPrincipales}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 whitespace-nowrap"
                title="Mostrar únicamente los campos principales por defecto"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Principales</span>
              </button>
              <button
                type="button"
                onClick={onShowAll}
                className="px-2 py-1 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Todas
              </button>
            </div>
          </div>

          <div className="space-y-1 max-h-64 overflow-y-auto pr-0.5">
            {columns.map((col) => {
              const checked = visibleSet.has(col.key);
              const isLastActive = checked && visibleKeys.length <= 1;
              return (
                <button
                  key={col.key}
                  type="button"
                  disabled={isLastActive}
                  onClick={() => onToggle(col.key)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs transition-colors ${
                    checked
                      ? 'bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  } ${isLastActive ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span className="truncate">{col.label}</span>
                  </div>
                  {col.defaultVisible !== false && (
                    <span className="text-[10px] font-semibold text-slate-400 shrink-0">Principal</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
