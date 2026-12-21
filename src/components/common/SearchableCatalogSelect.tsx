import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, ChevronDown, Check, X, Plus } from 'lucide-react';

export interface SearchableCatalogOption {
  value: string;
  label?: string;
  hint?: string;
}

interface SearchableCatalogSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: (string | SearchableCatalogOption)[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  required?: boolean;
  allowClear?: boolean;
  highlightError?: boolean;
  className?: string;
  buttonClassName?: string;
  onRequestAddNew?: (typedQuery?: string) => void;
  addNewLabel?: string;
}

const normalizeSearch = (str: string): string =>
  String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const SearchableCatalogSelect: React.FC<SearchableCatalogSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Seleccionar...',
  searchPlaceholder = 'Buscar en catálogo...',
  emptyText = 'Sin coincidencias en el catálogo',
  disabled = false,
  allowClear = true,
  highlightError = false,
  className = '',
  buttonClassName = '',
  onRequestAddNew,
  addNewLabel = 'Agregar nuevo'
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [openUpward, setOpenUpward] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const normalizedOptions = useMemo<SearchableCatalogOption[]>(() => {
    const mapped: SearchableCatalogOption[] = options.map((opt) =>
      typeof opt === 'string'
        ? { value: opt, label: opt }
        : { value: opt.value, label: opt.label ?? opt.value, hint: opt.hint }
    );
    const seen = new Set<string>();
    const deduped: SearchableCatalogOption[] = [];
    for (const item of mapped) {
      const cleanVal = String(item.value ?? '').trim();
      if (!cleanVal) continue;
      const key = cleanVal.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push({ ...item, value: cleanVal, label: item.label || cleanVal });
    }
    const cleanCurrent = String(value ?? '').trim();
    if (cleanCurrent && !seen.has(cleanCurrent.toLowerCase())) {
      deduped.unshift({ value: cleanCurrent, label: cleanCurrent });
    }
    return deduped;
  }, [options, value]);

  const filteredOptions = useMemo(() => {
    const nq = normalizeSearch(query);
    if (!nq) return normalizedOptions;
    return normalizedOptions.filter((opt) => {
      const hay = `${opt.label || ''} ${opt.value} ${opt.hint || ''}`;
      return normalizeSearch(hay).includes(nq);
    });
  }, [normalizedOptions, query]);

  const selectedOption = useMemo(
    () => normalizedOptions.find((opt) => opt.value === value),
    [normalizedOptions, value]
  );

  useEffect(() => {
    setHighlightedIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 260 && rect.top > 240);
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(timer);
  }, [open]);

  const handleToggle = () => {
    if (disabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) setQuery('');
      return next;
    });
  };

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        filteredOptions.length === 0 ? 0 : Math.min(prev + 1, filteredOptions.length - 1)
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredOptions[highlightedIdx];
      if (target) {
        handleSelect(target.value);
      } else if (onRequestAddNew && query.trim()) {
        onRequestAddNew(query.trim());
        setOpen(false);
        setQuery('');
      }
    }
  };

  const exactMatchExists =
    Boolean(query.trim()) &&
    normalizedOptions.some((opt) => normalizeSearch(opt.value) === normalizeSearch(query));

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <div className="relative flex items-center">
        <button
          type="button"
          disabled={disabled}
          onClick={handleToggle}
          className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left rounded-lg border bg-white dark:bg-slate-900 text-slate-900 dark:text-white transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed ${
            highlightError
              ? 'border-amber-500 ring-1 ring-amber-400/50'
              : 'border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600'
          } ${buttonClassName || 'text-xs'}`}
          aria-expanded={open}
          aria-haspopup="listbox"
        >
          <span
            className={`truncate flex-1 ${
              selectedOption ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-slate-400'
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <span className="flex items-center gap-1 shrink-0">
            {allowClear && value && !disabled && (
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange('');
                  setQuery('');
                }}
                className="p-0.5 text-slate-400 hover:text-rose-500 rounded"
                title="Limpiar selección"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            )}
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
      </div>

      {open && !disabled && (
        <div
          className={`absolute left-0 right-0 z-[90] ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden`}
        >
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  title="Borrar búsqueda"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center justify-between mt-1 px-0.5 text-[10px] text-slate-400">
              <span>
                {filteredOptions.length} {filteredOptions.length === 1 ? 'resultado' : 'resultados'}
              </span>
              {query.trim() && <span>Enter para seleccionar</span>}
            </div>
          </div>

          <ul role="listbox" className="max-h-56 overflow-y-auto divide-y divide-slate-100/70 dark:divide-slate-800/70">
            {filteredOptions.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-slate-400">
                {emptyText}
              </li>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIdx;
                return (
                  <li key={`${opt.value}-${idx}`}>
                    <button
                      type="button"
                      onMouseEnter={() => setHighlightedIdx(idx)}
                      onClick={() => handleSelect(opt.value)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold'
                          : isHighlighted
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <span className="block truncate">{opt.label}</span>
                        {opt.hint && (
                          <span className="block text-[10px] text-slate-400 truncate">
                            {opt.hint}
                          </span>
                        )}
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>

          {onRequestAddNew && (
            <div className="p-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
              <button
                type="button"
                onClick={() => {
                  onRequestAddNew(query.trim());
                  setOpen(false);
                  setQuery('');
                }}
                className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {query.trim() && !exactMatchExists
                    ? `${addNewLabel}: "${query.trim()}"`
                    : `${addNewLabel}...`}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
