import React, { useState, useEffect, useMemo } from 'react';
import {
  Table2,
  List,
  LayoutGrid,
  Rows3,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight
} from 'lucide-react';

export type ModuleViewMode = 'tabla' | 'lista' | 'cuadricula' | 'compacta';

export const PAGE_SIZE_OPTIONS = [20, 30, 50, 100] as const;
export type ModulePageSize = (typeof PAGE_SIZE_OPTIONS)[number];

export interface UseViewModePaginationResult<T> {
  viewMode: ModuleViewMode;
  setViewMode: (mode: ModuleViewMode) => void;
  pageSize: ModulePageSize;
  setPageSize: (size: ModulePageSize) => void;
  currentPage: number;
  setCurrentPage: (page: number) => void;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  paginatedItems: T[];
}

function readStoredViewMode(storageKey: string, fallback: ModuleViewMode): ModuleViewMode {
  try {
    const raw = localStorage.getItem(`sisdif_view_${storageKey}`);
    if (raw === 'tabla' || raw === 'lista' || raw === 'cuadricula' || raw === 'compacta') {
      return raw;
    }
  } catch {
    // ignore
  }
  return fallback;
}

function readStoredPageSize(storageKey: string, fallback: ModulePageSize): ModulePageSize {
  try {
    const raw = Number(localStorage.getItem(`sisdif_pagesize_${storageKey}`));
    if (raw === 20 || raw === 30 || raw === 50 || raw === 100) {
      return raw;
    }
  } catch {
    // ignore
  }
  return fallback;
}

export function useViewModePagination<T>(
  storageKey: string,
  items: T[],
  options?: {
    defaultViewMode?: ModuleViewMode;
    defaultPageSize?: ModulePageSize;
  }
): UseViewModePaginationResult<T> {
  const [viewMode, setViewModeState] = useState<ModuleViewMode>(() =>
    readStoredViewMode(storageKey, options?.defaultViewMode ?? 'tabla')
  );
  const [pageSize, setPageSizeState] = useState<ModulePageSize>(() =>
    readStoredPageSize(storageKey, options?.defaultPageSize ?? 20)
  );
  const [currentPage, setCurrentPage] = useState<number>(1);

  const setViewMode = (mode: ModuleViewMode) => {
    setViewModeState(mode);
    try {
      localStorage.setItem(`sisdif_view_${storageKey}`, mode);
    } catch {
      // ignore
    }
  };

  const setPageSize = (size: ModulePageSize) => {
    setPageSizeState(size);
    setCurrentPage(1);
    try {
      localStorage.setItem(`sisdif_pagesize_${storageKey}`, String(size));
    } catch {
      // ignore
    }
  };

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    } else if (currentPage < 1) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);

  const paginatedItems = useMemo(
    () => items.slice(startIndex, endIndex),
    [items, startIndex, endIndex]
  );

  return {
    viewMode,
    setViewMode,
    pageSize,
    setPageSize,
    currentPage: safePage,
    setCurrentPage,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    paginatedItems
  };
}

const VIEW_MODES: {
  id: ModuleViewMode;
  label: string;
  title: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'tabla', label: 'Tabla', title: 'Vista en Tabla tradicional', Icon: Table2 },
  { id: 'lista', label: 'Lista', title: 'Vista en Lista detallada', Icon: List },
  { id: 'cuadricula', label: 'Cuadrícula', title: 'Vista en Cuadrícula de tarjetas', Icon: LayoutGrid },
  { id: 'compacta', label: 'Compacta', title: 'Vista Compacta de alta densidad', Icon: Rows3 }
];

interface ViewModeToolbarProps {
  viewMode: ModuleViewMode;
  onChangeViewMode: (mode: ModuleViewMode) => void;
  pageSize: ModulePageSize;
  onChangePageSize: (size: ModulePageSize) => void;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  availableModes?: ModuleViewMode[];
  compact?: boolean;
}

export const ViewModeToolbar: React.FC<ViewModeToolbarProps> = ({
  viewMode,
  onChangeViewMode,
  pageSize,
  onChangePageSize,
  totalItems,
  startIndex,
  endIndex,
  availableModes,
  compact = false
}) => {
  const modes = availableModes
    ? VIEW_MODES.filter((m) => availableModes.includes(m.id))
    : VIEW_MODES;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 ${
        compact
          ? ''
          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3.5 py-2 shadow-xs'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Vista:
        </span>
        <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          {modes.map(({ id, label, title, Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                title={title}
                onClick={() => onChangeViewMode(id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          Mostrando{' '}
          <strong className="text-slate-900 dark:text-white">
            {totalItems === 0 ? 0 : startIndex + 1}–{endIndex}
          </strong>{' '}
          de <strong className="text-slate-900 dark:text-white">{totalItems}</strong>
        </span>

        <div className="inline-flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Mostrar:
          </span>
          <select
            value={pageSize}
            onChange={(e) => onChangePageSize(Number(e.target.value) as ModulePageSize)}
            className="px-2 py-1 text-[11px] font-bold font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            aria-label="Cantidad de elementos por página"
          >
            {PAGE_SIZE_OPTIONS.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};

interface PaginationFooterProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  pageSize: ModulePageSize;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: ModulePageSize) => void;
}

export const PaginationFooter: React.FC<PaginationFooterProps> = ({
  currentPage,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  pageSize,
  onPageChange,
  onPageSizeChange
}) => {
  if (totalItems === 0) return null;

  const pageNumbers: number[] = [];
  const start = Math.max(1, currentPage - 2);
  const end = Math.min(totalPages, currentPage + 2);
  for (let i = start; i <= end; i++) pageNumbers.push(i);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-2.5 text-xs shadow-xs">
      <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400">
        <span className="tabular-nums">
          Mostrando{' '}
          <strong className="text-slate-900 dark:text-white">
            {startIndex + 1}–{endIndex}
          </strong>{' '}
          de <strong className="text-slate-900 dark:text-white">{totalItems}</strong> registros
        </span>
        <div className="inline-flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase">Por página:</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value) as ModulePageSize)}
            className="px-2 py-0.5 text-[11px] font-bold font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
          >
            {PAGE_SIZE_OPTIONS.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(1)}
          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
          title="Primera página"
        >
          <ChevronsLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
          title="Página anterior"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        {start > 1 && <span className="px-1 text-slate-400">…</span>}
        {pageNumbers.map((num) => (
          <button
            key={num}
            type="button"
            onClick={() => onPageChange(num)}
            className={`min-w-[28px] h-7 px-2 rounded-lg text-[11px] font-bold font-mono tabular-nums transition-colors ${
              num === currentPage
                ? 'bg-blue-600 text-white shadow-xs'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {num}
          </button>
        ))}
        {end < totalPages && <span className="px-1 text-slate-400">…</span>}

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
          title="Página siguiente"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
          title="Última página"
        >
          <ChevronsRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
