import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Columns3, RotateCcw, Check, ArrowUp, ArrowDown, GripVertical } from 'lucide-react';

export interface TableColumnDef {
  key: string;
  label: string;
  defaultVisible?: boolean;
}

const LEGACY_STORAGE_PREFIX = 'sisdif_table_cols_';
const V2_STORAGE_PREFIX = 'sisdif_table_cols_v2_';

interface StoredColumnState {
  visibleKeys: string[];
  orderedKeys: string[];
}

function getDefaultVisibleKeys(columns: TableColumnDef[]): string[] {
  const defaultKeys = columns.filter((c) => c.defaultVisible !== false).map((c) => c.key);
  return defaultKeys.length > 0 ? defaultKeys : columns.map((c) => c.key);
}

function normalizeOrderedKeys(rawOrder: unknown, columns: TableColumnDef[]): string[] {
  const validSet = new Set(columns.map((c) => c.key));
  const seen = new Set<string>();
  const result: string[] = [];

  if (Array.isArray(rawOrder)) {
    for (const item of rawOrder) {
      if (typeof item === 'string' && validSet.has(item) && !seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    }
  }
  for (const col of columns) {
    if (!seen.has(col.key)) {
      seen.add(col.key);
      result.push(col.key);
    }
  }
  return result;
}

function readStoredState(tableId: string, columns: TableColumnDef[]): StoredColumnState {
  const fallbackOrder = columns.map((c) => c.key);
  const fallbackVisible = getDefaultVisibleKeys(columns);
  const validSet = new Set(fallbackOrder);

  try {
    const v2Raw = localStorage.getItem(`${V2_STORAGE_PREFIX}${tableId}`);
    if (v2Raw) {
      const parsed = JSON.parse(v2Raw);
      if (parsed && typeof parsed === 'object') {
        const orderedKeys = normalizeOrderedKeys(parsed.orderedKeys, columns);
        const visibleRaw = Array.isArray(parsed.visibleKeys)
          ? parsed.visibleKeys.filter((k: unknown): k is string => typeof k === 'string' && validSet.has(k))
          : [];
        const visibleSet = new Set(visibleRaw.length > 0 ? visibleRaw : fallbackVisible);
        const visibleKeys = orderedKeys.filter((k) => visibleSet.has(k));
        return {
          orderedKeys,
          visibleKeys: visibleKeys.length > 0 ? visibleKeys : fallbackVisible
        };
      }
    }

    const legacyRaw = localStorage.getItem(`${LEGACY_STORAGE_PREFIX}${tableId}`);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((k): k is string => typeof k === 'string' && validSet.has(k));
        if (filtered.length > 0) {
          return {
            orderedKeys: fallbackOrder,
            visibleKeys: filtered
          };
        }
      }
    }
  } catch {
    // ignore storage read errors
  }

  return {
    orderedKeys: fallbackOrder,
    visibleKeys: fallbackVisible
  };
}

export function useTableColumns(tableId: string, columns: TableColumnDef[]) {
  const [state, setState] = useState<StoredColumnState>(() => readStoredState(tableId, columns));

  useEffect(() => {
    setState(readStoredState(tableId, columns));
    // Re-sync only when tableId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);

  const persist = useCallback(
    (nextState: StoredColumnState) => {
      try {
        localStorage.setItem(`${V2_STORAGE_PREFIX}${tableId}`, JSON.stringify(nextState));
        localStorage.setItem(`${LEGACY_STORAGE_PREFIX}${tableId}`, JSON.stringify(nextState.visibleKeys));
      } catch {
        // ignore storage quota errors
      }
    },
    [tableId]
  );

  const visibleSet = useMemo(() => new Set(state.visibleKeys), [state.visibleKeys]);

  const colMap = useMemo(() => {
    const map = new Map<string, TableColumnDef>();
    columns.forEach((c) => map.set(c.key, c));
    return map;
  }, [columns]);

  const orderedKeys = useMemo(
    () => normalizeOrderedKeys(state.orderedKeys, columns),
    [state.orderedKeys, columns]
  );

  const orderedColumns = useMemo(
    () => orderedKeys.map((k) => colMap.get(k)).filter((c): c is TableColumnDef => Boolean(c)),
    [orderedKeys, colMap]
  );

  const orderedVisibleColumns = useMemo(
    () => orderedColumns.filter((c) => visibleSet.has(c.key)),
    [orderedColumns, visibleSet]
  );

  const isVisible = useCallback((key: string) => visibleSet.has(key), [visibleSet]);

  const toggleColumn = useCallback(
    (key: string) => {
      setState((prev) => {
        const normOrder = normalizeOrderedKeys(prev.orderedKeys, columns);
        const exists = prev.visibleKeys.includes(key);
        let nextVisible: string[];
        if (exists) {
          if (prev.visibleKeys.length <= 1) return prev;
          nextVisible = prev.visibleKeys.filter((k) => k !== key);
        } else {
          const nextSet = new Set([...prev.visibleKeys, key]);
          nextVisible = normOrder.filter((k) => nextSet.has(k));
        }
        const nextState = { orderedKeys: normOrder, visibleKeys: nextVisible };
        persist(nextState);
        return nextState;
      });
    },
    [columns, persist]
  );

  const moveColumn = useCallback(
    (key: string, direction: 'up' | 'down') => {
      setState((prev) => {
        const normOrder = normalizeOrderedKeys(prev.orderedKeys, columns);
        const idx = normOrder.indexOf(key);
        if (idx === -1) return prev;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= normOrder.length) return prev;

        const nextOrder = [...normOrder];
        const [moved] = nextOrder.splice(idx, 1);
        nextOrder.splice(targetIdx, 0, moved);

        const visSet = new Set(prev.visibleKeys);
        const nextVisible = nextOrder.filter((k) => visSet.has(k));
        const nextState = { orderedKeys: nextOrder, visibleKeys: nextVisible };
        persist(nextState);
        return nextState;
      });
    },
    [columns, persist]
  );

  const reorderColumns = useCallback(
    (fromKey: string, toKey: string) => {
      if (!fromKey || !toKey || fromKey === toKey) return;
      setState((prev) => {
        const normOrder = normalizeOrderedKeys(prev.orderedKeys, columns);
        const fromIdx = normOrder.indexOf(fromKey);
        const toIdx = normOrder.indexOf(toKey);
        if (fromIdx === -1 || toIdx === -1) return prev;

        const nextOrder = [...normOrder];
        const [moved] = nextOrder.splice(fromIdx, 1);
        nextOrder.splice(toIdx, 0, moved);

        const visSet = new Set(prev.visibleKeys);
        const nextVisible = nextOrder.filter((k) => visSet.has(k));
        const nextState = { orderedKeys: nextOrder, visibleKeys: nextVisible };
        persist(nextState);
        return nextState;
      });
    },
    [columns, persist]
  );

  const setPrincipales = useCallback(() => {
    const defaultOrder = columns.map((c) => c.key);
    const defaults = getDefaultVisibleKeys(columns);
    const nextState = { orderedKeys: defaultOrder, visibleKeys: defaults };
    setState(nextState);
    persist(nextState);
  }, [columns, persist]);

  const showAll = useCallback(() => {
    setState((prev) => {
      const normOrder = normalizeOrderedKeys(prev.orderedKeys, columns);
      const nextState = { orderedKeys: normOrder, visibleKeys: [...normOrder] };
      persist(nextState);
      return nextState;
    });
  }, [columns, persist]);

  const resetOrder = useCallback(() => {
    setState((prev) => {
      const defaultOrder = columns.map((c) => c.key);
      const visSet = new Set(prev.visibleKeys);
      const nextVisible = defaultOrder.filter((k) => visSet.has(k));
      const nextState = {
        orderedKeys: defaultOrder,
        visibleKeys: nextVisible.length > 0 ? nextVisible : getDefaultVisibleKeys(columns)
      };
      persist(nextState);
      return nextState;
    });
  }, [columns, persist]);

  const isUsingPrincipales = useMemo(() => {
    const defaults = getDefaultVisibleKeys(columns);
    const defaultOrder = columns.map((c) => c.key);
    const orderMatches =
      orderedKeys.length === defaultOrder.length && orderedKeys.every((k, i) => k === defaultOrder[i]);
    if (!orderMatches || defaults.length !== state.visibleKeys.length) return false;
    return defaults.every((k) => visibleSet.has(k));
  }, [columns, orderedKeys, state.visibleKeys.length, visibleSet]);

  return {
    columns,
    orderedColumns,
    orderedVisibleColumns,
    visibleKeys: state.visibleKeys,
    orderedKeys,
    isVisible,
    toggleColumn,
    moveColumn,
    reorderColumns,
    setPrincipales,
    showAll,
    resetOrder,
    visibleCount: state.visibleKeys.length,
    totalCount: columns.length,
    isUsingPrincipales
  };
}

interface TableColumnsSelectorProps {
  columns: TableColumnDef[];
  orderedColumns?: TableColumnDef[];
  visibleKeys: string[];
  onToggle: (key: string) => void;
  onMoveColumn?: (key: string, direction: 'up' | 'down') => void;
  onReorderColumns?: (fromKey: string, toKey: string) => void;
  onResetPrincipales: () => void;
  onShowAll: () => void;
  isUsingPrincipales?: boolean;
  align?: 'left' | 'right';
}

export const TableColumnsSelector: React.FC<TableColumnsSelectorProps> = ({
  columns,
  orderedColumns,
  visibleKeys,
  onToggle,
  onMoveColumn,
  onReorderColumns,
  onResetPrincipales,
  onShowAll,
  isUsingPrincipales = false,
  align = 'right'
}) => {
  const [open, setOpen] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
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
  const displayColumns = orderedColumns && orderedColumns.length > 0 ? orderedColumns : columns;
  const supportsReordering = Boolean(onMoveColumn || onReorderColumns);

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
        title="Seleccionar y reordenar columnas visibles en la tabla"
      >
        <Columns3 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
        <span>Columnas</span>
        <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.2 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
          {visibleKeys.length}/{columns.length}
        </span>
      </button>

      {open && (
        <div
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl z-40 p-3 space-y-2.5`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {supportsReordering ? 'Campos y Orden' : 'Campos de la tabla'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onResetPrincipales}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 whitespace-nowrap"
                title="Restablecer orden y campos principales por defecto"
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

          <div className="space-y-1 max-h-72 overflow-y-auto pr-0.5">
            {displayColumns.map((col, idx) => {
              const checked = visibleSet.has(col.key);
              const isLastActive = checked && visibleKeys.length <= 1;
              const isDragging = dragKey === col.key;
              const isDragOver = dragOverKey === col.key && dragKey !== col.key;

              return (
                <div
                  key={col.key}
                  draggable={Boolean(onReorderColumns)}
                  onDragStart={(e) => {
                    if (!onReorderColumns) return;
                    setDragKey(col.key);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', col.key);
                  }}
                  onDragOver={(e) => {
                    if (!onReorderColumns || !dragKey || dragKey === col.key) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    setDragOverKey(col.key);
                  }}
                  onDragLeave={() => setDragOverKey(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (onReorderColumns && dragKey && dragKey !== col.key) {
                      onReorderColumns(dragKey, col.key);
                    }
                    setDragKey(null);
                    setDragOverKey(null);
                  }}
                  onDragEnd={() => {
                    setDragKey(null);
                    setDragOverKey(null);
                  }}
                  className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-xl text-xs transition-colors ${
                    checked
                      ? 'bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  } ${isDragging ? 'opacity-50' : ''} ${isDragOver ? 'ring-2 ring-blue-500' : ''}`}
                >
                  <button
                    type="button"
                    disabled={isLastActive}
                    onClick={() => onToggle(col.key)}
                    className={`flex-1 flex items-center gap-2 min-w-0 text-left ${
                      isLastActive ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    {onReorderColumns && (
                      <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0 cursor-grab" />
                    )}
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
                  </button>

                  {onMoveColumn && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveColumn(col.key, 'up')}
                        className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed"
                        title="Mover columna hacia arriba / izquierda"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === displayColumns.length - 1}
                        onClick={() => onMoveColumn(col.key, 'down')}
                        className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed"
                        title="Mover columna hacia abajo / derecha"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {supportsReordering && (
            <p className="text-[10px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
              Arrastrá o usá las flechas para cambiar el orden de las columnas.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
