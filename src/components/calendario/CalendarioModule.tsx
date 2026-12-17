import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  ExternalLink,
  FileCheck2,
  FileText,
  Filter,
  List,
  MapPin,
  PackageCheck,
  Search,
  UserCheck,
  Wrench,
  X
} from 'lucide-react';
import {
  ElementoPeritado,
  Expediente,
  ExpedienteCustomFields,
  InstitutionalConfig,
  Personal
} from '../../types/sgp';

type CalendarViewMode = 'mes' | 'semana' | 'dia' | 'agenda';
type CalendarTypeFilter = 'ALL' | 'PERICIA' | 'RETIRO';

interface CalendarioModuleProps {
  expedientes: Expediente[];
  elementosPeritados: ElementoPeritado[];
  personalList: Personal[];
  institutionalConfig: InstitutionalConfig;
  onNavigate?: (module: string) => void;
}

interface CalendarEventItem {
  id: string;
  kind: 'PERICIA' | 'RETIRO';
  dateKey: string; // YYYY-MM-DD
  dateDisplay: string; // DD/MM/AAAA
  expediente: Expediente;
  casoLabel: string;
  informeTecnicoNro?: string;
  perito?: string;
  operadores: string[];
  elementosCount: number;
  elementosPreview: string[];
  retiroLugar?: string;
  retiroObservaciones?: string;
  retiroYaRecibido?: boolean;
  fechaRecepcionReal?: string;
}

const WEEKDAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre'
];

function parseCustomFields(raw?: string): ExpedienteCustomFields {
  if (!raw) return {};
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function parseLocalDate(raw?: string): Date | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  // DD/MM/YYYY or D/M/YYYY
  const dmy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      return dt;
    }
    return null;
  }

  // YYYY-MM-DD
  const ymd = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      return dt;
    }
    return null;
  }

  return null;
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toDisplayDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const y = d.getFullYear();
  return `${day}/${m}/${y}`;
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function addDays(d: Date, delta: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
}

function formatInformeLabel(raw?: string, anio?: string): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.includes('/') || !anio) return val;
  return `${val}/${anio}`;
}

export const CalendarioModule: React.FC<CalendarioModuleProps> = ({
  expedientes,
  elementosPeritados,
  personalList,
  institutionalConfig,
  onNavigate
}) => {
  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);
  const todayKey = useMemo(() => toDateKey(today), [today]);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('mes');
  const [typeFilter, setTypeFilter] = useState<CalendarTypeFilter>('ALL');
  const [cursorDate, setCursorDate] = useState<Date>(today);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventItem | null>(null);

  const elementsByExpId = useMemo(() => {
    const map = new Map<number, ElementoPeritado[]>();
    for (const el of elementosPeritados) {
      const expId = Number(el.expedienteId);
      if (!Number.isFinite(expId)) continue;
      const arr = map.get(expId) || [];
      arr.push(el);
      map.set(expId, arr);
    }
    return map;
  }, [elementosPeritados]);

  const allEvents = useMemo<CalendarEventItem[]>(() => {
    const list: CalendarEventItem[] = [];

    for (const exp of expedientes) {
      const expId = Number(exp.id || 0);
      const custom = parseCustomFields(exp.customFieldsJson);
      const casoLabel = `Caso ${exp.nroExpediente || '-'}${exp.anio ? `/${exp.anio}` : ''}`;
      const linkedElements = elementsByExpId.get(expId) || [];

      // 1. Fechas de Pericia (desde cabecera del expediente y/o elementos vinculados)
      const periciaBuckets = new Map<
        string,
        {
          dateObj: Date;
          informeSet: Set<string>;
          peritoSet: Set<string>;
          operadorSet: Set<string>;
          elNames: string[];
          elCount: number;
        }
      >();

      const headerPericiaDate = parseLocalDate(custom.fechaPericia);
      if (headerPericiaDate) {
        const key = toDateKey(headerPericiaDate);
        const bucket = {
          dateObj: headerPericiaDate,
          informeSet: new Set<string>(),
          peritoSet: new Set<string>(),
          operadorSet: new Set<string>(),
          elNames: [] as string[],
          elCount: linkedElements.length
        };
        const headerInf = formatInformeLabel(custom.informeTecnicoNro, exp.anio);
        if (headerInf) bucket.informeSet.add(headerInf);
        const headerPerito = (custom.personalDiligenciamiento || exp.personalAsignado || '').trim();
        if (headerPerito) bucket.peritoSet.add(headerPerito);
        periciaBuckets.set(key, bucket);
      }

      for (const el of linkedElements) {
        const elDate = parseLocalDate(el.fechaPericia) || headerPericiaDate;
        if (!elDate) continue;
        const key = toDateKey(elDate);
        let bucket = periciaBuckets.get(key);
        if (!bucket) {
          bucket = {
            dateObj: elDate,
            informeSet: new Set<string>(),
            peritoSet: new Set<string>(),
            operadorSet: new Set<string>(),
            elNames: [],
            elCount: 0
          };
          const headerInf = formatInformeLabel(custom.informeTecnicoNro, exp.anio);
          if (headerInf) bucket.informeSet.add(headerInf);
          const headerPerito = (custom.personalDiligenciamiento || exp.personalAsignado || '').trim();
          if (headerPerito) bucket.peritoSet.add(headerPerito);
          periciaBuckets.set(key, bucket);
        }
        const elInf = formatInformeLabel(el.informeTecnicoNro, el.anio || exp.anio);
        if (elInf) bucket.informeSet.add(elInf);
        if (el.personalDiligenciamiento?.trim()) bucket.peritoSet.add(el.personalDiligenciamiento.trim());
        if (el.operador?.trim()) bucket.operadorSet.add(el.operador.trim());
        const desc = [el.elemento, el.marca, el.modelo].filter(Boolean).join(' ').trim();
        if (desc && bucket.elNames.length < 4) {
          bucket.elNames.push(desc);
        }
        if (key !== (headerPericiaDate ? toDateKey(headerPericiaDate) : '')) {
          bucket.elCount += 1;
        }
      }

      periciaBuckets.forEach((bucket, dateKey) => {
        const informes = Array.from(bucket.informeSet);
        const peritos = Array.from(bucket.peritoSet);
        const operadores = Array.from(bucket.operadorSet);
        list.push({
          id: `pericia-${expId}-${dateKey}`,
          kind: 'PERICIA',
          dateKey,
          dateDisplay: toDisplayDate(bucket.dateObj),
          expediente: exp,
          casoLabel,
          informeTecnicoNro: informes.length > 0 ? informes.join(' · ') : undefined,
          perito: peritos.length > 0 ? peritos.join(', ') : undefined,
          operadores,
          elementosCount: bucket.elCount || linkedElements.length,
          elementosPreview: bucket.elNames
        });
      });

      // 2. Apartado Fecha de Retiro de Elementos
      const retiroDate = parseLocalDate(custom.fechaRetiroElementos);
      if (retiroDate) {
        const key = toDateKey(retiroDate);
        const elNames = linkedElements
          .slice(0, 4)
          .map((el) => [el.elemento, el.marca, el.modelo].filter(Boolean).join(' ').trim())
          .filter(Boolean);
        list.push({
          id: `retiro-${expId}-${key}`,
          kind: 'RETIRO',
          dateKey: key,
          dateDisplay: toDisplayDate(retiroDate),
          expediente: exp,
          casoLabel,
          informeTecnicoNro: formatInformeLabel(custom.informeTecnicoNro, exp.anio) || undefined,
          perito: (custom.personalDiligenciamiento || exp.personalAsignado || '').trim() || undefined,
          operadores: Array.from(
            new Set(linkedElements.map((el) => el.operador?.trim()).filter((v): v is string => Boolean(v)))
          ),
          elementosCount: linkedElements.length,
          elementosPreview: elNames,
          retiroLugar: custom.retiroLugar?.trim() || exp.dependenciaSolicitante || exp.juzgado || undefined,
          retiroObservaciones: custom.retiroObservaciones?.trim() || undefined,
          retiroYaRecibido: Boolean(custom.fechaRecepcionElementos),
          fechaRecepcionReal: custom.fechaRecepcionElementos || undefined
        });
      }
    }

    list.sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      if (a.kind !== b.kind) return a.kind === 'PERICIA' ? -1 : 1;
      return a.casoLabel.localeCompare(b.casoLabel);
    });

    return list;
  }, [expedientes, elementsByExpId]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEvents.filter((ev) => {
      if (typeFilter !== 'ALL' && ev.kind !== typeFilter) return false;
      if (!q) return true;
      const haystack = [
        ev.casoLabel,
        ev.expediente.nroExpediente,
        ev.expediente.anio,
        ev.expediente.caratula,
        ev.expediente.juzgado,
        ev.informeTecnicoNro || '',
        ev.perito || '',
        ev.operadores.join(' '),
        ev.retiroLugar || '',
        ev.retiroObservaciones || '',
        ev.dateDisplay
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allEvents, typeFilter, searchQuery]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of filteredEvents) {
      const arr = map.get(ev.dateKey) || [];
      arr.push(ev);
      map.set(ev.dateKey, arr);
    }
    return map;
  }, [filteredEvents]);

  // Period calculations
  const monthGridDays = useMemo(() => {
    const firstOfMonth = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const start = getMondayOfWeek(firstOfMonth);
    return Array.from({ length: 42 }, (_, idx) => addDays(start, idx));
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const monday = getMondayOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, idx) => addDays(monday, idx));
  }, [cursorDate]);

  const activePeriodEvents = useMemo(() => {
    if (viewMode === 'dia') {
      return filteredEvents.filter((ev) => ev.dateKey === selectedDateKey);
    }
    if (viewMode === 'semana') {
      const startKey = toDateKey(weekDays[0]);
      const endKey = toDateKey(weekDays[6]);
      return filteredEvents.filter((ev) => ev.dateKey >= startKey && ev.dateKey <= endKey);
    }
    if (viewMode === 'mes') {
      const y = cursorDate.getFullYear();
      const m = String(cursorDate.getMonth() + 1).padStart(2, '0');
      const prefix = `${y}-${m}-`;
      return filteredEvents.filter((ev) => ev.dateKey.startsWith(prefix));
    }
    return filteredEvents;
  }, [viewMode, filteredEvents, selectedDateKey, weekDays, cursorDate]);

  const periciaSummaryEvents = useMemo(
    () => activePeriodEvents.filter((ev) => ev.kind === 'PERICIA'),
    [activePeriodEvents]
  );

  const retiroSummaryEvents = useMemo(
    () => activePeriodEvents.filter((ev) => ev.kind === 'RETIRO'),
    [activePeriodEvents]
  );

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDateKey) || [],
    [eventsByDate, selectedDateKey]
  );

  const selectedDayPericias = useMemo(
    () => selectedDayEvents.filter((ev) => ev.kind === 'PERICIA'),
    [selectedDayEvents]
  );

  const selectedDayRetiros = useMemo(
    () => selectedDayEvents.filter((ev) => ev.kind === 'RETIRO'),
    [selectedDayEvents]
  );

  const totalPericiasCount = useMemo(
    () => filteredEvents.filter((e) => e.kind === 'PERICIA').length,
    [filteredEvents]
  );
  const totalRetirosCount = useMemo(
    () => filteredEvents.filter((e) => e.kind === 'RETIRO').length,
    [filteredEvents]
  );
  const pendingRetirosCount = useMemo(
    () => filteredEvents.filter((e) => e.kind === 'RETIRO' && !e.retiroYaRecibido).length,
    [filteredEvents]
  );

  const navigatePeriod = (direction: -1 | 1) => {
    if (viewMode === 'mes' || viewMode === 'agenda') {
      setCursorDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + direction, 1));
    } else if (viewMode === 'semana') {
      setCursorDate((prev) => addDays(prev, direction * 7));
    } else {
      const base = parseLocalDate(selectedDateKey) || cursorDate;
      const next = addDays(base, direction);
      setCursorDate(next);
      setSelectedDateKey(toDateKey(next));
    }
  };

  const goToday = () => {
    setCursorDate(today);
    setSelectedDateKey(todayKey);
  };

  const periodHeading = useMemo(() => {
    if (viewMode === 'mes') {
      return `${MONTHS_ES[cursorDate.getMonth()]} ${cursorDate.getFullYear()}`;
    }
    if (viewMode === 'semana') {
      const start = weekDays[0];
      const end = weekDays[6];
      return `${toDisplayDate(start)} — ${toDisplayDate(end)}`;
    }
    if (viewMode === 'dia') {
      const d = parseLocalDate(selectedDateKey) || cursorDate;
      const wdIdx = d.getDay() === 0 ? 6 : d.getDay() - 1;
      return `${WEEKDAYS_SHORT[wdIdx]} ${d.getDate()} de ${MONTHS_ES[d.getMonth()]} ${d.getFullYear()}`;
    }
    return `Agenda General (${filteredEvents.length} registros)`;
  }, [viewMode, cursorDate, weekDays, selectedDateKey, filteredEvents.length]);

  const groupedAgendaDates = useMemo(() => {
    const groups: { dateKey: string; dateDisplay: string; events: CalendarEventItem[] }[] = [];
    const byKey = new Map<string, CalendarEventItem[]>();
    for (const ev of filteredEvents) {
      const arr = byKey.get(ev.dateKey) || [];
      arr.push(ev);
      byKey.set(ev.dateKey, arr);
    }
    Array.from(byKey.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([dateKey, events]) => {
        groups.push({
          dateKey,
          dateDisplay: events[0]?.dateDisplay || dateKey,
          events
        });
      });
    return groups;
  }, [filteredEvents]);

  const handleSelectDay = (d: Date, switchToDayView = false) => {
    const key = toDateKey(d);
    setSelectedDateKey(key);
    setCursorDate(d);
    if (switchToDayView) {
      setViewMode('dia');
    }
  };

  return (
    <div className="space-y-5 pb-10">
      {/* Encabezado Principal */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                Calendario Pericial y Retiro de Elementos
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {institutionalConfig.systemName || 'S.I.S.D.I.F.'} · Seguimiento cronológico de Fechas de Pericia (Informes Técnicos) y Retiro de Elementos
              </p>
            </div>
          </div>
        </div>

        {/* KPIs rápidos del período / totales */}
        <div className="grid grid-cols-3 gap-3 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Fechas de Pericia</div>
            <div className="text-lg font-bold text-blue-600 dark:text-blue-400 tabular-nums">
              {totalPericiasCount}
            </div>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Retiros Programados</div>
            <div className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums">
              {totalRetirosCount}
            </div>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Retiros Pendientes</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {pendingRetirosCount}
            </div>
          </div>
        </div>
      </div>

      {/* Barra de Controles: Vistas, Navegación de Fechas, Filtros y Búsqueda */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Selector de Vista */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            {(
              [
                { id: 'mes', label: 'Mes' },
                { id: 'semana', label: 'Semana' },
                { id: 'dia', label: 'Día' },
                { id: 'agenda', label: 'Agenda' }
              ] as { id: CalendarViewMode; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === tab.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Navegación Temporal */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigatePeriod(-1)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Período anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => navigatePeriod(1)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Período siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="ml-2 text-sm font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
              {periodHeading}
            </span>
          </div>
        </div>

        {/* Filtro de Apartado y Búsqueda */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setTypeFilter('ALL')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                typeFilter === 'ALL'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('PERICIA')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                typeFilter === 'PERICIA'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              Pericias
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('RETIRO')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                typeFilter === 'RETIRO'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <PackageCheck className="w-3.5 h-3.5" />
              Retiro de Elementos
            </button>
          </div>

          <div className="relative min-w-[230px] flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar caso, Inf. Téc., operador, lugar..."
              className="w-full pl-9 pr-8 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* VISTA MES */}
      {viewMode === 'mes' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
            {WEEKDAYS_SHORT.map((wd) => (
              <div
                key={wd}
                className="py-2.5 px-2 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
            {monthGridDays.map((dayDate) => {
              const key = toDateKey(dayDate);
              const isCurrentMonth = dayDate.getMonth() === cursorDate.getMonth();
              const isToday = key === todayKey;
              const isSelected = key === selectedDateKey;
              const dayEvents = eventsByDate.get(key) || [];
              const visibleEvents = dayEvents.slice(0, 3);
              const overflowCount = dayEvents.length - visibleEvents.length;

              return (
                <div
                  key={key}
                  onClick={() => handleSelectDay(dayDate)}
                  className={`min-h-[118px] p-2 flex flex-col gap-1 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-blue-50/70 dark:bg-blue-950/25'
                      : isCurrentMonth
                      ? 'bg-white dark:bg-slate-900 hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      : 'bg-slate-50/60 dark:bg-slate-950/40 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectDay(dayDate, true);
                      }}
                      className={`w-6 h-6 rounded-lg text-xs font-bold tabular-nums flex items-center justify-center transition-colors ${
                        isToday
                          ? 'bg-blue-600 text-white'
                          : isSelected
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                          : isCurrentMonth
                          ? 'text-slate-800 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                          : 'text-slate-400 dark:text-slate-600'
                      }`}
                      title="Ver detalle del día"
                    >
                      {dayDate.getDate()}
                    </button>
                    {dayEvents.length > 0 && (
                      <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {dayEvents.length}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 flex-1 min-w-0">
                    {visibleEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEvent(ev);
                        }}
                        className={`w-full text-left px-1.5 py-1 rounded-lg border text-[11px] leading-tight transition-colors truncate ${
                          ev.kind === 'PERICIA'
                            ? 'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300 hover:bg-blue-500/20'
                            : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20'
                        }`}
                        title={
                          ev.kind === 'PERICIA'
                            ? `Fecha de Pericia · ${ev.informeTecnicoNro ? `Inf. Téc. ${ev.informeTecnicoNro}` : 'Sin Inf. Téc.'} (${ev.casoLabel})`
                            : `Retiro de Elementos (${ev.casoLabel})${ev.retiroLugar ? ` · ${ev.retiroLugar}` : ''}`
                        }
                      >
                        <span className="font-bold">
                          {ev.kind === 'PERICIA'
                            ? ev.informeTecnicoNro
                              ? `Pericia Inf. ${ev.informeTecnicoNro}`
                              : 'Pericia'
                            : 'Retiro Elem.'}
                        </span>{' '}
                        <span className="opacity-90">({ev.casoLabel})</span>
                      </button>
                    ))}
                    {overflowCount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectDay(dayDate, true);
                        }}
                        className="w-full text-left px-1.5 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        +{overflowCount} más en este día
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VISTA SEMANA */}
      {viewMode === 'semana' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((dayDate, idx) => {
            const key = toDateKey(dayDate);
            const isToday = key === todayKey;
            const isSelected = key === selectedDateKey;
            const dayEvents = eventsByDate.get(key) || [];

            return (
              <div
                key={key}
                onClick={() => handleSelectDay(dayDate)}
                className={`bg-white dark:bg-slate-900 border rounded-2xl p-3 flex flex-col gap-2.5 min-h-[260px] cursor-pointer transition-colors ${
                  isSelected
                    ? 'border-blue-500 ring-1 ring-blue-500/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      {WEEKDAYS_SHORT[idx]}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {toDisplayDate(dayDate)}
                    </div>
                  </div>
                  {isToday && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-600 text-white">
                      Hoy
                    </span>
                  )}
                </div>

                {dayEvents.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-center text-[11px] text-slate-400 dark:text-slate-600 px-2">
                    Sin eventos programados
                  </div>
                ) : (
                  <div className="space-y-2">
                    {dayEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEvent(ev);
                        }}
                        className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                          ev.kind === 'PERICIA'
                            ? 'bg-blue-500/5 border-blue-500/25 hover:bg-blue-500/15'
                            : 'bg-amber-500/5 border-amber-500/25 hover:bg-amber-500/15'
                        }`}
                      >
                        <div
                          className={`text-[10px] font-bold uppercase tracking-wide ${
                            ev.kind === 'PERICIA'
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {ev.kind === 'PERICIA' ? 'Fecha de Pericia' : 'Retiro de Elemento'}
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                          {ev.kind === 'PERICIA' && ev.informeTecnicoNro
                            ? `Inf. Téc. N° ${ev.informeTecnicoNro}`
                            : ev.casoLabel}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          ({ev.casoLabel})
                        </div>
                        {ev.expediente.caratula && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-1">
                            {ev.expediente.caratula}
                          </div>
                        )}
                        {ev.kind === 'PERICIA' && ev.operadores.length > 0 && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                            Op.: {ev.operadores.join(', ')}
                          </div>
                        )}
                        {ev.kind === 'RETIRO' && ev.retiroLugar && (
                          <div className="text-[10px] text-amber-700 dark:text-amber-300 mt-1 truncate">
                            {ev.retiroLugar}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* VISTA DÍA (Con los dos apartados explícitos) */}
      {viewMode === 'dia' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Apartado 1: Fechas de Pericia */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Fechas de Pericia (Informes Técnicos)
                </h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400 font-bold">
                {selectedDayPericias.length}
              </span>
            </div>

            {selectedDayPericias.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No hay pericias registradas para este día.
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedDayPericias.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className="w-full text-left p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 hover:border-blue-500/50 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                        Fecha de Pericia · {ev.informeTecnicoNro ? `Informe Técnico N° ${ev.informeTecnicoNro}` : 'Informe Técnico s/n'}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        ({ev.casoLabel})
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {ev.expediente.caratula || 'Sin carátula'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                      <span>Perito: {ev.perito || 'Sin designar'}</span>
                      <span>·</span>
                      <span>Operador: {ev.operadores.length > 0 ? ev.operadores.join(', ') : 'Sin asignar'}</span>
                      <span>·</span>
                      <span>{ev.elementosCount} elemento(s)</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Apartado 2: Fecha de Retiro de Elementos */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Apartado: Fecha de Retiro de Elementos
                </h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-amber-600 dark:text-amber-400 font-bold">
                {selectedDayRetiros.length}
              </span>
            </div>

            {selectedDayRetiros.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No hay retiros de elementos programados para este día.
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedDayRetiros.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className="w-full text-left p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 hover:border-amber-500/50 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        Retiro de Elemento · ({ev.casoLabel})
                      </span>
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {ev.retiroYaRecibido ? 'Recepción completada' : 'Pendiente de retiro'}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {ev.expediente.caratula || 'Sin carátula'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                      <span>Lugar/Dep.: {ev.retiroLugar || 'A confirmar'}</span>
                      {ev.retiroObservaciones && (
                        <>
                          <span>·</span>
                          <span>{ev.retiroObservaciones}</span>
                        </>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VISTA AGENDA */}
      {viewMode === 'agenda' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <List className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Agenda Cronológica de Pericias y Retiros
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredEvents.length} evento(s)
            </span>
          </div>

          {groupedAgendaDates.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No se encontraron fechas de pericia ni retiros de elementos con los filtros actuales.
            </div>
          ) : (
            <div className="space-y-4">
              {groupedAgendaDates.map((group) => (
                <div key={group.dateKey} className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{group.dateDisplay}</span>
                    {group.dateKey === todayKey && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-600 text-white">
                        Hoy
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pl-5">
                    {group.events.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setSelectedEvent(ev)}
                        className="text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 hover:border-blue-500/40 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-bold ${
                              ev.kind === 'PERICIA'
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {ev.kind === 'PERICIA'
                              ? `Fecha de Pericia · ${
                                  ev.informeTecnicoNro ? `Inf. Téc. ${ev.informeTecnicoNro}` : 'Inf. Téc. s/n'
                                }`
                              : 'Fecha de Retiro de Elemento'}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            ({ev.casoLabel})
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white mt-1 line-clamp-1">
                          {ev.expediente.caratula || 'Sin carátula'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {ev.kind === 'PERICIA'
                            ? `Perito: ${ev.perito || 'Sin designar'} · Operador: ${
                                ev.operadores.length > 0 ? ev.operadores.join(', ') : 'Sin asignar'
                              }`
                            : `Lugar: ${ev.retiroLugar || 'A confirmar'}${
                                ev.retiroYaRecibido ? ' · Ya recibido' : ' · Pendiente'
                              }`}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* APARTADOS INFERIORES PERMANENTES: Resumen de Pericias vs Retiro de Elementos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Apartado A: Fechas de Pericia de Informes Técnicos */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Fechas de Pericia · Informes Técnicos
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Detalle por Informe Técnico, Caso, Perito y Operador en el período activo
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {periciaSummaryEvents.length}
            </span>
          </div>

          {periciaSummaryEvents.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Sin fechas de pericia registradas en este período.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto pr-1">
              {periciaSummaryEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedEvent(ev)}
                  className="w-full text-left py-2.5 px-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Fecha de Pericia de{' '}
                      <span className="text-blue-600 dark:text-blue-400">
                        {ev.informeTecnicoNro ? `Informe Técnico N° ${ev.informeTecnicoNro}` : 'Informe Técnico s/n'}
                      </span>{' '}
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">
                        ({ev.casoLabel})
                      </span>
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                      {ev.dateDisplay}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                    {ev.expediente.caratula || 'Sin carátula'} · {ev.expediente.juzgado || 'Sin juzgado'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2">
                    <span>Perito: {ev.perito || 'Sin designar'}</span>
                    <span>·</span>
                    <span>Operador: {ev.operadores.length > 0 ? ev.operadores.join(', ') : 'Sin asignar'}</span>
                    <span>·</span>
                    <span className="tabular-nums">{ev.elementosCount} elem.</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Apartado B: Fecha de Retiro de Elementos */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Apartado: Fecha de Retiro de Elementos
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Causas con retiro programado de elementos a peritar y lugar de retiro
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {retiroSummaryEvents.length}
            </span>
          </div>

          {retiroSummaryEvents.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Sin retiros de elementos programados en este período.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto pr-1">
              {retiroSummaryEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedEvent(ev)}
                  className="w-full text-left py-2.5 px-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Retiro de Elementos{' '}
                      <span className="text-amber-600 dark:text-amber-400">({ev.casoLabel})</span>
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                      {ev.dateDisplay}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                    {ev.expediente.caratula || 'Sin carátula'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2">
                    <span>Lugar: {ev.retiroLugar || 'A confirmar'}</span>
                    <span>·</span>
                    <span className={ev.retiroYaRecibido ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
                      {ev.retiroYaRecibido
                        ? `Recibido (${ev.fechaRecepcionReal})`
                        : 'Pendiente de retiro'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Modal de Detalle del Evento */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {selectedEvent.kind === 'PERICIA' ? (
                  <Wrench className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                ) : (
                  <PackageCheck className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                )}
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {selectedEvent.kind === 'PERICIA'
                      ? `Fecha de Pericia · ${
                          selectedEvent.informeTecnicoNro
                            ? `Inf. Téc. N° ${selectedEvent.informeTecnicoNro}`
                            : 'Informe Técnico s/n'
                        }`
                      : 'Fecha de Retiro de Elementos'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {selectedEvent.dateDisplay} · ({selectedEvent.casoLabel})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Carátula / Causa
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedEvent.expediente.caratula || 'Sin carátula'}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Juzgado Interviniente
                  </div>
                  <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                    {selectedEvent.expediente.juzgado || '-'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Estado del Expediente
                  </div>
                  <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                    {selectedEvent.expediente.estado}
                  </div>
                </div>
              </div>

              {selectedEvent.kind === 'PERICIA' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5" />
                      Perito / Responsable
                    </div>
                    <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                      {selectedEvent.perito || 'Sin designar'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Filter className="w-3.5 h-3.5" />
                      Operador Designado
                    </div>
                    <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                      {selectedEvent.operadores.length > 0
                        ? selectedEvent.operadores.join(', ')
                        : 'Sin operador asignado'}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      Dependencia / Lugar de Retiro
                    </div>
                    <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                      {selectedEvent.retiroLugar || 'No especificado'}
                    </div>
                  </div>
                  {selectedEvent.retiroObservaciones && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Observaciones del Retiro
                      </div>
                      <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                        {selectedEvent.retiroObservaciones}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-1">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5" />
                  Elementos Vinculados ({selectedEvent.elementosCount})
                </div>
                {selectedEvent.elementosPreview.length > 0 ? (
                  <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                    {selectedEvent.elementosPreview.join(' · ')}
                    {selectedEvent.elementosCount > selectedEvent.elementosPreview.length
                      ? ` (+${selectedEvent.elementosCount - selectedEvent.elementosPreview.length} más)`
                      : ''}
                  </div>
                ) : (
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Sin elementos cargados aún.
                  </div>
                )}
              </div>

              {personalList.length > 0 && selectedEvent.kind === 'PERICIA' && (
                <div className="text-[11px] text-slate-400 dark:text-slate-500">
                  Nómina activa disponible: {personalList.length} agente(s).
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
              {onNavigate && (
                <>
                  {(selectedEvent.kind === 'PERICIA' || Boolean(selectedEvent.informeTecnicoNro)) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEvent(null);
                        onNavigate('informes_tecnicos');
                      }}
                      className="px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      Ir a Informes Técnicos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEvent(null);
                      onNavigate('elementos');
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    Ir a Elementos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEvent(null);
                      onNavigate('expedientes');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Ir a Expedientes
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
