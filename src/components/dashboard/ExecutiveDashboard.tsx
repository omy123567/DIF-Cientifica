import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Printer,
  ChevronRight,
  GripVertical,
  Cpu,
  HardDrive,
  FileCheck2,
  UserCheck,
  CheckCircle2,
  Clock,
  FileText,
  ShieldAlert,
  BarChart3,
  SlidersHorizontal
} from 'lucide-react';
import {
  Expediente,
  ElementoPeritado,
  Personal,
  DynamicCatalog,
  InstitutionalConfig
} from '../../types/sgp';
import {
  SgpPaperSize,
  SgpOrientation
} from '../../utils/sgpPdfGenerator';
import {
  DashboardPeriodFilter,
  computeDashboardMetrics,
  parseExpCustom
} from '../../utils/dashboardMetrics';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import { DashboardReportModal } from './DashboardReportModal';
import { TableColumnDef, TableColumnsSelector, useTableColumns } from '../common/TableColumnsSelector';
import { usePermissions } from '../../context/PermissionsContext';

const DASH_COURTS_COLUMNS: TableColumnDef[] = [
  { key: 'juzgado', label: 'Juzgado / Unidad Judicial', defaultVisible: true },
  { key: 'pendientes', label: 'Pendientes', defaultVisible: true },
  { key: 'finalizados', label: 'Finalizados', defaultVisible: true },
  { key: 'conOficio', label: 'Con Oficio', defaultVisible: true },
  { key: 'sinOficio', label: 'Sin Oficio', defaultVisible: true },
  { key: 'elementos', label: 'Elementos', defaultVisible: true },
  { key: 'ppi', label: 'PPI', defaultVisible: true },
  { key: 'total', label: 'TOTAL', defaultVisible: true }
];

const DASH_REQ_COLUMNS: TableColumnDef[] = [
  { key: 'req', label: 'Tipo de Requerimiento', defaultVisible: true },
  { key: 'conOficio', label: 'Con Oficio', defaultVisible: true },
  { key: 'faltaOficio', label: 'Sin Oficio', defaultVisible: true },
  { key: 'pendFin', label: 'Pend. / Finaliz.', defaultVisible: true },
  { key: 'total', label: 'Total', defaultVisible: true },
  { key: 'proporcion', label: 'Proporción C/Of vs S/Of', defaultVisible: true }
];

const DASH_PERSONAL_COLUMNS: TableColumnDef[] = [
  { key: 'personal', label: 'Personal a Cargo del Diligenciamiento', defaultVisible: true },
  { key: 'expedientes', label: 'Expedientes', defaultVisible: true },
  { key: 'informes', label: 'Inf. Técnicos', defaultVisible: true },
  { key: 'pendientes', label: 'Pendientes', defaultVisible: true },
  { key: 'finalizados', label: 'Finalizados', defaultVisible: true },
  { key: 'elementos', label: 'Elementos', defaultVisible: true }
];

const DASH_INFORMES_COLUMNS: TableColumnDef[] = [
  { key: 'informeNro', label: 'N° Inf. Técnico', defaultVisible: true },
  { key: 'expediente', label: 'Expediente', defaultVisible: true },
  { key: 'fechaPericia', label: 'Fecha Pericia', defaultVisible: true },
  { key: 'perito', label: 'Personal a Cargo', defaultVisible: true },
  { key: 'juzgado', label: 'Juzgado', defaultVisible: true },
  { key: 'estado', label: 'Estado', defaultVisible: true }
];

interface ExecutiveDashboardProps {
  expedientes: Expediente[];
  elementosPeritados?: ElementoPeritado[];
  personalList: Personal[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  selectedYear: string;
  onSelectYear: (year: string) => void;
  onNavigate: (module: string) => void;
}

const CHART_COLORS = [
  '#2563EB', // blue-600
  '#0D9488', // teal-600
  '#4F46E5', // indigo-600
  '#D97706', // amber-600
  '#0284C7', // sky-600
  '#059669', // emerald-600
  '#E11D48', // rose-600
  '#7C3AED'  // violet-600
];

interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

const SvgDonutChart: React.FC<{
  segments: DonutSegment[];
  centerValue: string | number;
  centerLabel: string;
  size?: number;
}> = ({ segments, centerValue, centerLabel, size = 144 }) => {
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  const r = 40;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
        <circle
          cx="50"
          cy="50"
          r={r}
          stroke="currentColor"
          strokeWidth="15"
          className="text-slate-200 dark:text-slate-800 fill-none"
        />
        {total > 0 &&
          segments
            .filter((s) => s.value > 0)
            .map((seg, idx) => {
              const len = (seg.value / total) * c;
              const dashOffset = -offset;
              offset += len;
              return (
                <circle
                  key={`${seg.label}-${idx}`}
                  cx="50"
                  cy="50"
                  r={r}
                  stroke={seg.color}
                  strokeWidth="15"
                  strokeDasharray={`${len} ${Math.max(0, c - len)}`}
                  strokeDashoffset={dashOffset}
                  className="fill-none transition-all duration-500"
                >
                  <title>{`${seg.label}: ${seg.value}`}</title>
                </circle>
              );
            })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-xl font-black text-slate-900 dark:text-white font-mono tabular-nums">
          {centerValue}
        </span>
        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
          {centerLabel}
        </span>
      </div>
    </div>
  );
};

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  expedientes,
  elementosPeritados = [],
  personalList,
  institutionalConfig,
  selectedYear,
  onSelectYear,
  onNavigate
}) => {
  const perms = usePermissions();
  const courtsCols = useTableColumns('dash_courts', DASH_COURTS_COLUMNS);
  const reqCols = useTableColumns('dash_req_comp', DASH_REQ_COLUMNS);
  const personalCols = useTableColumns('dash_personal', DASH_PERSONAL_COLUMNS);
  const informesCols = useTableColumns('dash_informes', DASH_INFORMES_COLUMNS);
  const todayIso = new Date().toISOString().slice(0, 10);
  const monthStartIso = `${todayIso.slice(0, 8)}01`;

  const [period, setPeriod] = useState<DashboardPeriodFilter>('month');
  const [customStart, setCustomStart] = useState<string>(monthStartIso);
  const [customEnd, setCustomEnd] = useState<string>(todayIso);
  const [showAllInformes, setShowAllInformes] = useState(false);

  // Report Builder & PDF Preview State
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [pdfPreviewState, setPdfPreviewState] = useState<{
    blob: Blob;
    title: string;
    filename: string;
    paperSize: SgpPaperSize;
    orientation: SgpOrientation;
    regenerate: (size: SgpPaperSize, orient: SgpOrientation) => Blob;
  } | null>(null);

  // Reorderable KPI Cards
  const [kpiCardOrder, setKpiCardOrder] = useState<string[]>(() => {
    const defaultOrder = ['tareas', 'pendientes_finalizados', 'elementos', 'oficios', 'informes', 'ppi'];
    try {
      const saved =
        localStorage.getItem('sisdif_dashboard_kpi_order') ||
        localStorage.getItem('sisdic_dashboard_kpi_order');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every((k) => defaultOrder.includes(k)) && parsed.length === defaultOrder.length) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return defaultOrder;
  });
  const [draggedKpi, setDraggedKpi] = useState<string | null>(null);
  const [dragOverKpi, setDragOverKpi] = useState<string | null>(null);

  const handleKpiDragStart = (e: React.DragEvent, id: string) => {
    setDraggedKpi(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleKpiDragOver = (e: React.DragEvent, id: string) => {
    if (!draggedKpi || draggedKpi === id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverKpi(id);
  };

  const handleKpiDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedKpi || draggedKpi === targetId) {
      setDraggedKpi(null);
      setDragOverKpi(null);
      return;
    }
    const current = [...kpiCardOrder];
    const srcIdx = current.indexOf(draggedKpi);
    const tgtIdx = current.indexOf(targetId);
    if (srcIdx !== -1 && tgtIdx !== -1) {
      const [removed] = current.splice(srcIdx, 1);
      current.splice(tgtIdx, 0, removed);
      setKpiCardOrder(current);
      localStorage.setItem('sisdif_dashboard_kpi_order', JSON.stringify(current));
    }
    setDraggedKpi(null);
    setDragOverKpi(null);
  };

  const handleKpiDragEnd = () => {
    setDraggedKpi(null);
    setDragOverKpi(null);
  };

  // Available Years
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    years.add(String(new Date().getFullYear()));
    years.add('2026');
    years.add('2025');
    years.add('2024');
    expedientes.forEach((e) => {
      if (e.anio) years.add(e.anio);
    });
    elementosPeritados.forEach((el) => {
      if (el.anio) years.add(el.anio);
    });
    return Array.from(years).sort().reverse();
  }, [expedientes, elementosPeritados]);

  // Verified consolidated metrics
  const metrics = useMemo(() => {
    return computeDashboardMetrics(
      expedientes,
      elementosPeritados,
      institutionalConfig,
      period,
      selectedYear,
      customStart,
      customEnd
    );
  }, [expedientes, elementosPeritados, institutionalConfig, period, selectedYear, customStart, customEnd]);

  const {
    periodLabel,
    filteredExpedientes,
    summary,
    elementosStats,
    courtMatrix,
    reqComparison,
    personalDiligenciamientoStats,
    informesList,
    timelineSeries
  } = metrics;

  const ppiExpedientes = useMemo(() => {
    return filteredExpedientes.filter((exp) => {
      const c = parseExpCustom(exp);
      return Boolean(c.isPPI) || (Array.isArray(c.personalPolicialInvolucrado) && c.personalPolicialInvolucrado.length > 0);
    });
  }, [filteredExpedientes]);

  const maxTimelineVal = useMemo(() => {
    return Math.max(
      1,
      ...timelineSeries.map((b) => Math.max(b.expedientes, b.elementos, b.tareasRealizadas))
    );
  }, [timelineSeries]);

  const handlePrint = () => {
    if (!perms.canExport) return;
    window.print();
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12 print:p-0 print:space-y-4">
      {/* Top Filter and Actions Bar (Hidden during printing) */}
      <div className="print:hidden bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 tracking-wider uppercase">
              S.I.S.D.I.F. • DIVISIÓN INFORMÁTICA FORENSE (D.I.F.)
            </span>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              Panel Estadístico y Reporte Ejecutivo Forense
            </h1>
            <p className="text-xs text-slate-500">
              Control verificado de expedientes, tareas realizadas, elementos peritados, juzgados, informes técnicos y causas PPI ({personalList.length} efectivos activos).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Year selector */}
            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <Calendar className="w-4 h-4 text-slate-500 ml-1" />
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Año:</span>
              <select
                value={selectedYear}
                onChange={(e) => {
                  onSelectYear(e.target.value);
                  if (period !== 'year' && period !== 'all') {
                    setPeriod('year');
                  }
                }}
                className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold text-xs px-2.5 py-1 rounded-lg border-0 shadow-xs cursor-pointer focus:outline-none"
              >
                <option value="ALL">Todos</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Temporal filter */}
            <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {(
                [
                  { id: 'today', label: 'Hoy' },
                  { id: 'week', label: 'Semana' },
                  { id: 'month', label: 'Mes' },
                  { id: 'year', label: 'Año' },
                  { id: 'all', label: 'Histórico' },
                  { id: 'custom', label: 'Personalizado' }
                ] as { id: DashboardPeriodFilter; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                    period === p.id
                      ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Export / Report Modal & Print buttons */}
            {perms.canExport && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors shadow-xs whitespace-nowrap shrink-0"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsReportModalOpen(true)}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-md active:scale-95 whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Generar Reporte PDF</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Custom Date Range Row */}
        {period === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="font-bold text-slate-600 dark:text-slate-300 uppercase text-[11px]">
              Rango personalizado:
            </span>
            <div className="flex items-center gap-2">
              <label className="text-slate-500">Desde</label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-500">Hasta</label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* =========================================================================
          OFFICIAL INSTITUTIONAL REPORT CONTAINER
         ========================================================================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 shadow-sm space-y-8 print:border-none print:shadow-none print:p-0">
        {/* Header Document Titles */}
        <div className="text-center space-y-1 pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 tracking-wide uppercase">
            REPORTE OFICIAL DE GESTIÓN FORENSE Y ESTADÍSTICA S.I.S.D.I.F.
          </h2>
          <div className="text-xs text-slate-500 font-medium">
            División Informática Forense (D.I.F.) • Período Analizado:{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">{periodLabel}</span>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300 font-semibold bg-slate-50 dark:bg-slate-800/40 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap gap-x-4 gap-y-1">
          <span>EXPEDIENTES: {summary.totalExpedientes}</span>
          <span>• PENDIENTES: {summary.expedientesPendientes}</span>
          <span>• FINALIZADOS: {summary.expedientesFinalizados}</span>
          <span>• TAREAS REALIZADAS: {summary.totalTareasRealizadas}</span>
          <span>• ELEMENTOS: {elementosStats.total} ({elementosStats.exitosos} exit. / {elementosStats.fallidos} fall.)</span>
          <span>• CON OFICIO: {summary.conOficioCount} / SIN OFICIO: {summary.faltaOficioCount}</span>
          <span>• INF. TÉCNICOS: {summary.informesDesignadosCount}</span>
          <span>• PPI: {summary.ppiCount}</span>
        </div>

        {/* Reorderable KPI Cards */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              Indicadores Principales del Período
            </h3>
            <span className="text-[10px] text-slate-400 font-semibold flex items-center gap-1 select-none print:hidden">
              <GripVertical className="w-3 h-3" />
              <span>Tarjetas reordenables</span>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {kpiCardOrder.map((key) => {
              const isDragging = draggedKpi === key;
              const isOver = dragOverKpi === key;

              const renderCardContent = () => {
                switch (key) {
                  case 'tareas':
                    return (
                      <div
                        onClick={() => onNavigate?.('tareas')}
                        className="cursor-pointer hover:bg-teal-50/40 dark:hover:bg-teal-950/20 transition-colors p-3.5"
                        title="Abrir Módulo de Tareas Realizadas"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            TAREAS REALIZ.
                          </span>
                          <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                        </div>
                        <span className="text-2xl font-black font-mono tabular-nums text-teal-600 dark:text-teal-400 block mt-1">
                          {summary.totalTareasRealizadas}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono tabular-nums mt-0.5 block">
                          {summary.tareasExpedientesRealizadas} exp. | {summary.tareasElementosRealizados} elem.
                        </span>
                      </div>
                    );
                  case 'pendientes_finalizados':
                    return (
                      <div
                        onClick={() => onNavigate?.('expedientes')}
                        className="cursor-pointer hover:bg-amber-50/40 dark:hover:bg-amber-950/20 transition-colors p-3.5"
                        title="Ver Expedientes"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            PEND. / FINALIZ.
                          </span>
                          <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                        </div>
                        <span className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white block mt-1">
                          <span className="text-amber-600 dark:text-amber-400">{summary.expedientesPendientes}</span>
                          <span className="text-slate-400 mx-1 text-lg">/</span>
                          <span className="text-emerald-600 dark:text-emerald-400">{summary.expedientesFinalizados}</span>
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono tabular-nums mt-0.5 block">
                          {summary.expedientesVencidos} venc. | {summary.expedientesProximos} próx.
                        </span>
                      </div>
                    );
                  case 'elementos':
                    return (
                      <div
                        onClick={() => onNavigate?.('elementos')}
                        className="cursor-pointer hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors p-3.5"
                        title="Abrir Módulo Elementos Peritados"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            ELEMENTOS
                          </span>
                          <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                        </div>
                        <span className="text-2xl font-black font-mono tabular-nums text-blue-600 dark:text-blue-400 block mt-1">
                          {elementosStats.total}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono tabular-nums mt-0.5 block">
                          {elementosStats.exitosos} exit. | {elementosStats.fallidos} fall.
                        </span>
                      </div>
                    );
                  case 'oficios':
                    return (
                      <div className="p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            CON / SIN OFICIO
                          </span>
                          <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                        </div>
                        <span className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white block mt-1">
                          <span className="text-emerald-600 dark:text-emerald-400">{summary.conOficioCount}</span>
                          <span className="text-slate-400 mx-1 text-lg">/</span>
                          <span className="text-orange-600 dark:text-orange-400">{summary.faltaOficioCount}</span>
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono tabular-nums mt-0.5 block">
                          Total: {summary.totalExpedientes} exp.
                        </span>
                      </div>
                    );
                  case 'informes':
                    return (
                      <div className="p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            INF. TÉCNICOS
                          </span>
                          <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                        </div>
                        <span className="text-2xl font-black font-mono tabular-nums text-indigo-600 dark:text-indigo-400 block mt-1">
                          {summary.informesDesignadosCount}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono tabular-nums mt-0.5 block">
                          {summary.conPeritoAsignadoCount} con perito
                        </span>
                      </div>
                    );
                  case 'ppi':
                    return (
                      <div
                        onClick={() => onNavigate?.('ppi')}
                        className="cursor-pointer hover:bg-sky-50/40 dark:hover:bg-sky-950/20 transition-colors p-3.5"
                        title="Abrir Módulo Causas PPI"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            CAUSAS PPI
                          </span>
                          <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                        </div>
                        <span className="text-2xl font-black font-mono tabular-nums text-sky-600 dark:text-sky-400 block mt-1">
                          {summary.ppiCount}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono tabular-nums mt-0.5 block">
                          {summary.ppiConOficio} C/Of | {summary.ppiSinOficio} S/Of
                        </span>
                      </div>
                    );
                  default:
                    return null;
                }
              };

              return (
                <div
                  key={key}
                  draggable={true}
                  onDragStart={(e) => handleKpiDragStart(e, key)}
                  onDragOver={(e) => handleKpiDragOver(e, key)}
                  onDrop={(e) => handleKpiDrop(e, key)}
                  onDragEnd={handleKpiDragEnd}
                  className={`group bg-white dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs cursor-grab active:cursor-grabbing transition-all select-none ${
                    isDragging ? 'opacity-40 scale-95' : 'opacity-100'
                  } ${isOver ? 'ring-2 ring-blue-500 bg-blue-50/50 dark:bg-blue-950/30' : ''}`}
                >
                  {renderCardContent()}
                </div>
              );
            })}
          </div>
        </div>

        {/* =========================================================================
            EVOLUCIÓN TEMPORAL & PENDIENTES VS FINALIZADOS (CON GRÁFICOS)
           ========================================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Temporal Evolution Bar Chart */}
          <div className="lg:col-span-7 bg-slate-50/70 dark:bg-slate-800/30 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-600" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Evolución Temporal de Ingresos y Pericias
                </h4>
              </div>
              <div className="flex items-center gap-3 text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" /> Expedientes
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-teal-600" /> Elementos
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500" /> Tareas Realiz.
                </span>
              </div>
            </div>

            {timelineSeries.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-slate-400">
                Sin registros temporales en este período.
              </div>
            ) : (
              <div className="overflow-x-auto pt-2">
                <div className="min-w-[420px] h-44 flex items-end justify-between gap-2 px-2 pb-1 border-b border-slate-200 dark:border-slate-700">
                  {timelineSeries.map((bucket) => {
                    const hExp = bucket.expedientes > 0 ? Math.max(8, (bucket.expedientes / maxTimelineVal) * 124) : 2;
                    const hEl = bucket.elementos > 0 ? Math.max(8, (bucket.elementos / maxTimelineVal) * 124) : 2;
                    const hTar = bucket.tareasRealizadas > 0 ? Math.max(8, (bucket.tareasRealizadas / maxTimelineVal) * 124) : 2;
                    return (
                      <div key={bucket.label} className="flex-1 flex flex-col items-center justify-end gap-1.5 group">
                        <div className="flex items-end gap-1 h-32">
                          <div
                            className="w-2.5 sm:w-3 rounded-t bg-blue-600 transition-all duration-300 relative"
                            style={{ height: `${hExp}px` }}
                            title={`${bucket.label} — Expedientes: ${bucket.expedientes}`}
                          />
                          <div
                            className="w-2.5 sm:w-3 rounded-t bg-teal-600 transition-all duration-300 relative"
                            style={{ height: `${hEl}px` }}
                            title={`${bucket.label} — Elementos: ${bucket.elementos}`}
                          />
                          <div
                            className="w-2.5 sm:w-3 rounded-t bg-indigo-500 transition-all duration-300 relative"
                            style={{ height: `${hTar}px` }}
                            title={`${bucket.label} — Tareas realizadas: ${bucket.tareasRealizadas}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="min-w-[420px] flex justify-between gap-2 px-2 pt-1.5">
                  {timelineSeries.map((bucket) => (
                    <div key={bucket.label} className="flex-1 text-center">
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block truncate">
                        {bucket.label}
                      </span>
                      <span className="text-[9px] font-mono tabular-nums text-slate-400 block">
                        {bucket.expedientes}/{bucket.elementos}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Pendientes vs Finalizados (Donut Charts) */}
          <div className="lg:col-span-5 bg-slate-50/70 dark:bg-slate-800/30 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Pendientes vs. Finalizados</span>
              </h4>
              <span className="text-[10px] font-mono font-bold text-slate-500">
                EXPEDIENTES Y ELEMENTOS
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              {/* Expedientes Donut */}
              <div className="flex flex-col items-center p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-500 mb-2">Expedientes</span>
                <SvgDonutChart
                  size={110}
                  centerValue={summary.totalExpedientes}
                  centerLabel="EXP."
                  segments={[
                    { label: 'Pendientes', value: summary.expedientesPendientes, color: '#D97706' },
                    { label: 'Finalizados', value: summary.expedientesFinalizados, color: '#059669' }
                  ]}
                />
                <div className="w-full mt-2.5 space-y-1 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-full bg-amber-600" /> Pendientes
                    </span>
                    <span className="font-mono tabular-nums font-bold text-amber-600">
                      {summary.expedientesPendientes}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-full bg-emerald-600" /> Finalizados
                    </span>
                    <span className="font-mono tabular-nums font-bold text-emerald-600">
                      {summary.expedientesFinalizados}
                    </span>
                  </div>
                </div>
              </div>

              {/* Elementos Donut */}
              <div className="flex flex-col items-center p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-500 mb-2">Elementos</span>
                <SvgDonutChart
                  size={110}
                  centerValue={elementosStats.total}
                  centerLabel="ELEM."
                  segments={[
                    { label: 'Pendientes / En Proc.', value: elementosStats.pendientesTotal, color: '#D97706' },
                    { label: 'Finalizados / Perit.', value: elementosStats.finalizadosTotal, color: '#2563EB' }
                  ]}
                />
                <div className="w-full mt-2.5 space-y-1 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-full bg-amber-600" /> Pendientes
                    </span>
                    <span className="font-mono tabular-nums font-bold text-amber-600">
                      {elementosStats.pendientesTotal}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-full bg-blue-600" /> Finalizados
                    </span>
                    <span className="font-mono tabular-nums font-bold text-blue-600">
                      {elementosStats.finalizadosTotal}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* =========================================================================
            SECTION A. CANTIDAD DE TAREAS REALIZADAS Y REQUERIMIENTOS PERICIALES
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
              <span>A. TAREAS REALIZADAS Y DISTRIBUCIÓN POR TIPO DE REQUERIMIENTO</span>
            </h4>
            <span className="text-xs font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">
              Total Tareas Realizadas: {summary.totalTareasRealizadas}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            <div className="md:col-span-2 space-y-2.5">
              {reqComparison.length === 0 ? (
                <p className="text-xs text-slate-500 italic">
                  Sin requerimientos o tareas registradas para el período seleccionado.
                </p>
              ) : (
                reqComparison.map((r, idx) => {
                  const maxTotal = reqComparison[0]?.totalCasos || 1;
                  const pct = Math.max(4, (r.totalCasos / maxTotal) * 100);
                  const finPct = r.totalCasos > 0 ? Math.round((r.finalizados / r.totalCasos) * 100) : 0;
                  return (
                    <div key={r.req} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">
                          {r.req}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
                          <strong className="text-slate-900 dark:text-white">{r.totalCasos}</strong> total ·{' '}
                          <span className="text-emerald-600 font-semibold">{r.finalizados} finaliz. ({finPct}%)</span> ·{' '}
                          <span className="text-amber-600 font-semibold">{r.pendientes} pend.</span>
                        </span>
                      </div>
                      <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: CHART_COLORS[idx % CHART_COLORS.length]
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex flex-col items-center justify-center p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800">
              <SvgDonutChart
                size={136}
                centerValue={summary.totalTareasRealizadas}
                centerLabel="TAREAS REALIZ."
                segments={
                  reqComparison.length > 0
                    ? reqComparison.slice(0, 6).map((r, i) => ({
                        label: r.req,
                        value: r.totalCasos,
                        color: CHART_COLORS[i % CHART_COLORS.length]
                      }))
                    : [{ label: 'Sin datos', value: 0, color: '#CBD5E1' }]
                }
              />
              <div className="mt-3 w-full space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <div className="flex justify-between">
                  <span>Expedientes diligenciados / con tarea:</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {summary.tareasExpedientesRealizadas}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Elementos informáticos peritados:</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {summary.tareasElementosRealizados}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* =========================================================================
            SECTION B. ELEMENTOS INFORMÁTICOS Y RESULTADOS PERICIALES (CON GRÁFICOS)
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-blue-600" />
              <span>B. CANTIDAD DE ELEMENTOS INFORMÁTICOS Y RESULTADOS PERICIALES</span>
            </h4>
            <button
              type="button"
              onClick={() => onNavigate?.('elementos')}
              className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:underline flex items-center gap-1 print:hidden"
            >
              <span>Abrir Elementos Peritados</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 7 Status KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {elementosStats.total}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">Pendientes</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {elementosStats.pendientes}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-900/40 bg-blue-50/50 dark:bg-blue-950/20">
              <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">En Proceso</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                {elementosStats.enProceso}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-teal-200 dark:border-teal-900/40 bg-teal-50/50 dark:bg-teal-950/20">
              <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">Peritados</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400">
                {elementosStats.peritados}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Exitosos</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {elementosStats.exitosos}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-950/20">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">Fallidos</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {elementosStats.fallidos}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-900/40 bg-indigo-50/50 dark:bg-indigo-950/20">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">Entregados</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                {elementosStats.entregados}
              </div>
            </div>
          </div>

          {elementosStats.total === 0 ? (
            <p className="text-xs text-slate-500 italic pl-1">
              No se registran elementos informáticos para el período seleccionado.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Gráfico Donut de Resultados Periciales */}
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-between space-y-3">
                <div className="w-full flex items-center justify-between">
                  <h5 className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
                    Gráfico por Resultado
                  </h5>
                  <span className="text-[11px] font-mono tabular-nums font-bold text-emerald-600">
                    Éxito: {elementosStats.tasaExitoPct}%
                  </span>
                </div>

                <SvgDonutChart
                  size={132}
                  centerValue={elementosStats.total}
                  centerLabel="ELEMENTOS"
                  segments={[
                    { label: 'Exitosos', value: elementosStats.exitosos, color: '#059669' },
                    { label: 'Fallidos', value: elementosStats.fallidos, color: '#E11D48' },
                    { label: 'Peritados', value: elementosStats.peritados, color: '#0D9488' },
                    { label: 'Entregados', value: elementosStats.entregados, color: '#4F46E5' },
                    { label: 'En Proceso', value: elementosStats.enProceso, color: '#2563EB' },
                    { label: 'Pendientes', value: elementosStats.pendientes, color: '#D97706' }
                  ]}
                />

                <div className="w-full grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  {[
                    { label: 'Exitosos', val: elementosStats.exitosos, color: 'bg-emerald-600' },
                    { label: 'Fallidos', val: elementosStats.fallidos, color: 'bg-rose-600' },
                    { label: 'Peritados', val: elementosStats.peritados, color: 'bg-teal-600' },
                    { label: 'Entregados', val: elementosStats.entregados, color: 'bg-indigo-600' },
                    { label: 'En Proceso', val: elementosStats.enProceso, color: 'bg-blue-600' },
                    { label: 'Pendientes', val: elementosStats.pendientes, color: 'bg-amber-600' }
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate">
                        <span className={`w-2 h-2 rounded-full ${item.color}`} />
                        {item.label}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {item.val}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* By Tipo Bar Chart */}
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <h5 className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-blue-600" />
                  <span>Dispositivos por Tipo de Elemento</span>
                </h5>
                <div className="space-y-2">
                  {elementosStats.byTipo.slice(0, 6).map((item, idx) => {
                    const maxV = elementosStats.byTipo[0]?.count || 1;
                    return (
                      <div key={item.label} className="flex items-center gap-3">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 w-32 truncate">
                          {item.label}
                        </span>
                        <div className="flex-1 h-4 bg-slate-200/70 dark:bg-slate-800 rounded-md overflow-hidden">
                          <div
                            className="h-full rounded-md flex items-center px-2 text-[10px] font-bold font-mono tabular-nums text-white"
                            style={{
                              width: `${Math.max(12, (item.count / maxV) * 100)}%`,
                              backgroundColor: CHART_COLORS[idx % CHART_COLORS.length]
                            }}
                          >
                            {item.count}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* By Marca & Tarea */}
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <h5 className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
                  Principales Marcas y Tareas Periciales
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Marcas</div>
                    {elementosStats.byMarca.slice(0, 5).map((m) => (
                      <div
                        key={m.label}
                        className="flex items-center justify-between bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-700"
                      >
                        <span className="truncate font-medium text-slate-700 dark:text-slate-300">{m.label}</span>
                        <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                          {m.count}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Tareas</div>
                    {elementosStats.byTarea.slice(0, 5).map((t) => (
                      <div
                        key={t.label}
                        className="flex items-center justify-between bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-700"
                      >
                        <span className="truncate font-medium text-slate-700 dark:text-slate-300">{t.label}</span>
                        <span className="font-mono tabular-nums font-bold text-teal-600 dark:text-teal-400">
                          {t.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* =========================================================================
            SECTION C. ESTADÍSTICA POR JUZGADOS (CON GRÁFICO PENDIENTES VS FINALIZADOS)
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase">
              C. ESTADÍSTICA POR JUZGADOS / ÓRGANOS JUDICIALES
            </h4>
            <div className="flex items-center gap-3 text-[10px] font-semibold text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" /> Pendientes
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" /> Finalizados
              </span>
            </div>
          </div>

          {courtMatrix.length === 0 ? (
            <p className="text-xs text-slate-500 italic">
              No se registran causas vinculadas a juzgados en el período seleccionado.
            </p>
          ) : (
            <>
              {/* Stacked Horizontal Bar Chart by Juzgado */}
              <div className="space-y-2 bg-slate-50/70 dark:bg-slate-800/30 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <h5 className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-2">
                  Gráfico Comparativo: Juzgados por Volumen (Pendientes vs. Finalizados)
                </h5>
                {courtMatrix.slice(0, 7).map((c) => {
                  const maxT = courtMatrix[0]?.total || 1;
                  const totalW = Math.max(8, (c.total / maxT) * 100);
                  const pendPct = c.total > 0 ? (c.pendientes / c.total) * 100 : 0;
                  const finPct = c.total > 0 ? (c.finalizados / c.total) * 100 : 0;
                  return (
                    <div key={c.juzgado} className="flex items-center gap-3">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300 w-44 sm:w-56 truncate" title={c.juzgado}>
                        {c.juzgado}
                      </span>
                      <div className="flex-1 h-5 bg-slate-200/70 dark:bg-slate-800 rounded-md overflow-hidden flex items-center">
                        <div className="h-full flex overflow-hidden rounded-md" style={{ width: `${totalW}%` }}>
                          {c.pendientes > 0 && (
                            <div
                              className="h-full bg-amber-500"
                              style={{ width: `${pendPct}%` }}
                              title={`${c.juzgado}: ${c.pendientes} pendientes`}
                            />
                          )}
                          {c.finalizados > 0 && (
                            <div
                              className="h-full bg-emerald-600"
                              style={{ width: `${finPct}%` }}
                              title={`${c.juzgado}: ${c.finalizados} finalizados`}
                            />
                          )}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] font-bold text-slate-800 dark:text-slate-200 w-24 text-right shrink-0">
                        {c.total} ({c.pendientes}P/{c.finalizados}F)
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Courts Matrix Table */}
              <div className="space-y-2">
                <div className="flex justify-end print:hidden">
                  <TableColumnsSelector
                    columns={courtsCols.columns}
                    orderedColumns={courtsCols.orderedColumns}
                    visibleKeys={courtsCols.visibleKeys}
                    onToggle={courtsCols.toggleColumn}
                    onMoveColumn={courtsCols.moveColumn}
                    onReorderColumns={courtsCols.reorderColumns}
                    onResetPrincipales={courtsCols.setPrincipales}
                    onShowAll={courtsCols.showAll}
                    isUsingPrincipales={courtsCols.isUsingPrincipales}
                  />
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100/80 dark:bg-slate-800/80 text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase border-b border-slate-200 dark:border-slate-700">
                        {courtsCols.orderedVisibleColumns.map((col) => (
                          <th
                            key={col.key}
                            className={`p-2.5 whitespace-nowrap ${
                              col.key === 'juzgado'
                                ? ''
                                : col.key === 'total'
                                ? 'text-right font-black'
                                : 'text-center'
                            }`}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {courtMatrix.map((c) => (
                        <tr key={c.juzgado} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          {courtsCols.orderedVisibleColumns.map((col) => {
                            switch (col.key) {
                              case 'juzgado':
                                return <td key={col.key} className="p-2.5 font-medium text-slate-800 dark:text-slate-200">{c.juzgado}</td>;
                              case 'pendientes':
                                return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums font-bold text-amber-600">{c.pendientes}</td>;
                              case 'finalizados':
                                return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums font-bold text-emerald-600">{c.finalizados}</td>;
                              case 'conOficio':
                                return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums">{c.conOficio}</td>;
                              case 'sinOficio':
                                return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-orange-600">{c.sinOficio}</td>;
                              case 'elementos':
                                return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-blue-600">{c.elementos}</td>;
                              case 'ppi':
                                return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-sky-600">{c.ppi}</td>;
                              case 'total':
                                return (
                                  <td key={col.key} className="p-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                    {c.total}
                                  </td>
                                );
                              default:
                                return null;
                            }
                          })}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-xs border-t border-slate-300 dark:border-slate-700">
                        {courtsCols.orderedVisibleColumns.map((col) => {
                          switch (col.key) {
                            case 'juzgado':
                              return <td key={col.key} className="p-2.5 uppercase text-slate-900 dark:text-white">TOTAL CONSOLIDADO</td>;
                            case 'pendientes':
                              return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-amber-600">{summary.expedientesPendientes}</td>;
                            case 'finalizados':
                              return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-emerald-600">{summary.expedientesFinalizados}</td>;
                            case 'conOficio':
                              return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums">{summary.conOficioCount}</td>;
                            case 'sinOficio':
                              return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-orange-600">{summary.faltaOficioCount}</td>;
                            case 'elementos':
                              return (
                                <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-blue-600">
                                  {courtMatrix.reduce((acc, c) => acc + c.elementos, 0)}
                                </td>
                              );
                            case 'ppi':
                              return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-sky-600">{summary.ppiCount}</td>;
                            case 'total':
                              return (
                                <td key={col.key} className="p-2.5 text-right font-mono tabular-nums font-black text-blue-700 dark:text-blue-300">
                                  {summary.totalExpedientes}
                                </td>
                              );
                            default:
                              return null;
                          }
                        })}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* =========================================================================
            SECTION D. CON OFICIO VS SIN OFICIO POR REQUERIMIENTO (CON GRÁFICOS)
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-emerald-600" />
              <span>D. CON OFICIO VS. SIN OFICIO DISCRIMINADO POR REQUERIMIENTO</span>
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <SvgDonutChart
                size={104}
                centerValue={summary.totalExpedientes}
                centerLabel="CAUSAS"
                segments={[
                  { label: 'Con Oficio', value: summary.conOficioCount, color: '#059669' },
                  { label: 'Sin Oficio', value: summary.faltaOficioCount, color: '#EA580C' }
                ]}
              />

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-emerald-600 shrink-0" />
                  <span className="font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-400">
                    CON OFICIO: {summary.conOficioCount} (
                    {summary.totalExpedientes > 0
                      ? Math.round((summary.conOficioCount / summary.totalExpedientes) * 100)
                      : 0}
                    %)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-orange-600 shrink-0" />
                  <span className="font-bold font-mono tabular-nums text-orange-700 dark:text-orange-400">
                    SIN OFICIO: {summary.faltaOficioCount} (
                    {summary.totalExpedientes > 0
                      ? Math.round((summary.faltaOficioCount / summary.totalExpedientes) * 100)
                      : 0}
                    %)
                  </span>
                </div>
              </div>
            </div>

            <div className="md:col-span-2 space-y-2">
              <div className="flex justify-end print:hidden">
                <TableColumnsSelector
                  columns={reqCols.columns}
                  orderedColumns={reqCols.orderedColumns}
                  visibleKeys={reqCols.visibleKeys}
                  onToggle={reqCols.toggleColumn}
                  onMoveColumn={reqCols.moveColumn}
                  onReorderColumns={reqCols.reorderColumns}
                  onResetPrincipales={reqCols.setPrincipales}
                  onShowAll={reqCols.showAll}
                  isUsingPrincipales={reqCols.isUsingPrincipales}
                />
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase border-b">
                      {reqCols.orderedVisibleColumns.map((col) => (
                        <th
                          key={col.key}
                          className={`p-2 whitespace-nowrap ${
                            col.key === 'conOficio'
                              ? 'text-center text-emerald-700 dark:text-emerald-400'
                              : col.key === 'faltaOficio'
                              ? 'text-center text-orange-700 dark:text-orange-400'
                              : col.key === 'pendFin'
                              ? 'text-center'
                              : col.key === 'total'
                              ? 'text-center font-bold'
                              : ''
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {reqComparison.length === 0 ? (
                      <tr>
                        <td colSpan={reqCols.orderedVisibleColumns.length} className="p-3 text-slate-500 italic text-center">
                          Sin registros en el período.
                        </td>
                      </tr>
                    ) : (
                      reqComparison.map((r) => (
                        <tr key={r.req}>
                          {reqCols.orderedVisibleColumns.map((col) => {
                            switch (col.key) {
                              case 'req':
                                return <td key={col.key} className="p-2 text-slate-800 dark:text-slate-200">{r.req}</td>;
                              case 'conOficio':
                                return (
                                  <td key={col.key} className="p-2 text-center font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-bold">
                                    {r.conOficio}
                                  </td>
                                );
                              case 'faltaOficio':
                                return (
                                  <td key={col.key} className="p-2 text-center font-mono tabular-nums text-orange-700 dark:text-orange-400 font-bold">
                                    {r.faltaOficio}
                                  </td>
                                );
                              case 'pendFin':
                                return (
                                  <td key={col.key} className="p-2 text-center font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                    {r.pendientes} / {r.finalizados}
                                  </td>
                                );
                              case 'total':
                                return <td key={col.key} className="p-2 text-center font-mono tabular-nums font-bold">{r.totalCasos}</td>;
                              case 'proporcion':
                                return (
                                  <td key={col.key} className="p-2 w-32">
                                    <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                                      <div
                                        className="h-full bg-emerald-600"
                                        style={{ width: `${(r.conOficio / (r.totalCasos || 1)) * 100}%` }}
                                      />
                                      <div
                                        className="h-full bg-orange-500"
                                        style={{ width: `${(r.faltaOficio / (r.totalCasos || 1)) * 100}%` }}
                                      />
                                    </div>
                                  </td>
                                );
                              default:
                                return null;
                            }
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 dark:bg-slate-800 font-bold border-t">
                      {reqCols.orderedVisibleColumns.map((col) => {
                        switch (col.key) {
                          case 'req':
                            return <td key={col.key} className="p-2 uppercase">TOTAL CONSOLIDADO</td>;
                          case 'conOficio':
                            return (
                              <td key={col.key} className="p-2 text-center font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                                {summary.conOficioCount}
                              </td>
                            );
                          case 'faltaOficio':
                            return (
                              <td key={col.key} className="p-2 text-center font-mono tabular-nums text-orange-700 dark:text-orange-400">
                                {summary.faltaOficioCount}
                              </td>
                            );
                          case 'pendFin':
                            return (
                              <td key={col.key} className="p-2 text-center font-mono tabular-nums">
                                {summary.expedientesPendientes} / {summary.expedientesFinalizados}
                              </td>
                            );
                          case 'total':
                            return <td key={col.key} className="p-2 text-center font-mono tabular-nums">{summary.totalExpedientes}</td>;
                          case 'proporcion':
                            return (
                              <td key={col.key} className="p-2">
                                <div className="h-2.5 w-full bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden flex">
                                  <div
                                    className="h-full bg-emerald-600"
                                    style={{
                                      width: `${summary.totalExpedientes > 0 ? (summary.conOficioCount / summary.totalExpedientes) * 100 : 0}%`
                                    }}
                                  />
                                  <div
                                    className="h-full bg-orange-500"
                                    style={{
                                      width: `${summary.totalExpedientes > 0 ? (summary.faltaOficioCount / summary.totalExpedientes) * 100 : 0}%`
                                    }}
                                  />
                                </div>
                              </td>
                            );
                          default:
                            return null;
                        }
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* =========================================================================
            SECTION E. INFORMES TÉCNICOS DESIGNADOS Y PERSONAL A CARGO DEL DILIGENCIAMIENTO
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase flex items-center gap-1.5">
              <FileCheck2 className="w-3.5 h-3.5 text-blue-600" />
              <span>E. INFORMES TÉCNICOS DESIGNADOS Y PERSONAL A CARGO DEL DILIGENCIAMIENTO</span>
            </h4>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400">
                {summary.informesDesignadosCount} Informes Designados
              </span>
              <button
                type="button"
                onClick={() => onNavigate?.('informes_tecnicos')}
                className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:underline flex items-center gap-1 print:hidden"
              >
                <span>Abrir Informes Técnicos</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Left summary + donut */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col items-center justify-between space-y-3">
              <div className="w-full text-center">
                <span className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300 block">
                  Cobertura de Informes Técnicos
                </span>
              </div>
              <SvgDonutChart
                size={120}
                centerValue={summary.informesDesignadosCount}
                centerLabel="INFORMES"
                segments={[
                  { label: 'Con Inf. Técnico', value: summary.informesDesignadosCount, color: '#2563EB' },
                  { label: 'Sin Designar', value: summary.sinInformeCount, color: '#94A3B8' }
                ]}
              />
              <div className="w-full space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Con Informe Técnico:</span>
                  <span className="font-mono tabular-nums font-bold text-blue-600">{summary.informesDesignadosCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Pendientes de designación:</span>
                  <span className="font-mono tabular-nums font-bold text-slate-500">{summary.sinInformeCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Con personal asignado:</span>
                  <span className="font-mono tabular-nums font-bold text-teal-600">{summary.conPeritoAsignadoCount}</span>
                </div>
              </div>
            </div>

            {/* Right: Perito Bar Chart + Table */}
            <div className="lg:col-span-2 space-y-3">
              {personalDiligenciamientoStats.length > 0 && (
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 space-y-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Carga de Trabajo por Personal de Diligenciamiento (Pendientes vs. Finalizados)
                  </div>
                  {personalDiligenciamientoStats.slice(0, 6).map((p) => {
                    const maxExp = personalDiligenciamientoStats[0]?.expedientesTotal || 1;
                    const barW = Math.max(8, (p.expedientesTotal / maxExp) * 100);
                    const pPct = p.expedientesTotal > 0 ? (p.pendientes / p.expedientesTotal) * 100 : 0;
                    const fPct = p.expedientesTotal > 0 ? (p.finalizados / p.expedientesTotal) * 100 : 0;
                    return (
                      <div key={p.personal} className="flex items-center gap-3">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 w-40 truncate">
                          {p.personal}
                        </span>
                        <div className="flex-1 h-4 bg-slate-200/70 dark:bg-slate-800 rounded-md overflow-hidden flex">
                          <div className="h-full flex overflow-hidden rounded-md" style={{ width: `${barW}%` }}>
                            {p.pendientes > 0 && <div className="h-full bg-amber-500" style={{ width: `${pPct}%` }} />}
                            {p.finalizados > 0 && <div className="h-full bg-blue-600" style={{ width: `${fPct}%` }} />}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] font-bold text-slate-700 dark:text-slate-300 w-24 text-right shrink-0">
                          {p.expedientesTotal} exp · {p.elementosAsignados} el.
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end print:hidden">
                <TableColumnsSelector
                  columns={personalCols.columns}
                  orderedColumns={personalCols.orderedColumns}
                  visibleKeys={personalCols.visibleKeys}
                  onToggle={personalCols.toggleColumn}
                  onMoveColumn={personalCols.moveColumn}
                  onReorderColumns={personalCols.reorderColumns}
                  onResetPrincipales={personalCols.setPrincipales}
                  onShowAll={personalCols.showAll}
                  isUsingPrincipales={personalCols.isUsingPrincipales}
                />
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase border-b">
                      {personalCols.orderedVisibleColumns.map((col) => (
                        <th
                          key={col.key}
                          className={`p-2.5 whitespace-nowrap ${
                            col.key === 'personal'
                              ? ''
                              : col.key === 'elementos'
                              ? 'text-right'
                              : 'text-center'
                          }`}
                        >
                          {col.key === 'personal' ? (
                            <span className="inline-flex items-center gap-1.5">
                              <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                              <span>{col.label}</span>
                            </span>
                          ) : (
                            col.label
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {personalDiligenciamientoStats.length === 0 ? (
                      <tr>
                        <td colSpan={personalCols.orderedVisibleColumns.length} className="p-3 text-slate-500 italic">
                          Sin personal asignado en el período seleccionado.
                        </td>
                      </tr>
                    ) : (
                      personalDiligenciamientoStats.map((row) => (
                        <tr key={row.personal} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          {personalCols.orderedVisibleColumns.map((col) => {
                            switch (col.key) {
                              case 'personal':
                                return <td key={col.key} className="p-2.5 font-medium text-slate-800 dark:text-slate-200">{row.personal}</td>;
                              case 'expedientes':
                                return (
                                  <td key={col.key} className="p-2.5 text-center font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400">
                                    {row.expedientesTotal}
                                  </td>
                                );
                              case 'informes':
                                return (
                                  <td key={col.key} className="p-2.5 text-center font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                                    {row.informesDesignados}
                                  </td>
                                );
                              case 'pendientes':
                                return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-amber-600">{row.pendientes}</td>;
                              case 'finalizados':
                                return <td key={col.key} className="p-2.5 text-center font-mono tabular-nums text-emerald-600">{row.finalizados}</td>;
                              case 'elementos':
                                return (
                                  <td key={col.key} className="p-2.5 text-right font-mono tabular-nums font-bold text-teal-600">
                                    {row.elementosAsignados}
                                  </td>
                                );
                              default:
                                return null;
                            }
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Detail list of Informes Técnicos Designados */}
          {informesList.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">
                  Nómina de Informes Técnicos Designados ({informesList.length})
                </span>
                <div className="flex items-center gap-2 print:hidden">
                  <TableColumnsSelector
                    columns={informesCols.columns}
                    orderedColumns={informesCols.orderedColumns}
                    visibleKeys={informesCols.visibleKeys}
                    onToggle={informesCols.toggleColumn}
                    onMoveColumn={informesCols.moveColumn}
                    onReorderColumns={informesCols.reorderColumns}
                    onResetPrincipales={informesCols.setPrincipales}
                    onShowAll={informesCols.showAll}
                    isUsingPrincipales={informesCols.isUsingPrincipales}
                  />
                  {informesList.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setShowAllInformes((v) => !v)}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {showAllInformes ? 'Ver menos' : `Ver los ${informesList.length} informes`}
                    </button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase border-b">
                      {informesCols.orderedVisibleColumns.map((col) => (
                        <th key={col.key} className={`p-2 whitespace-nowrap ${col.key === 'estado' ? 'text-right' : ''}`}>
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(showAllInformes ? informesList : informesList.slice(0, 6)).map((inf, idx) => (
                      <tr key={`${inf.expedienteId || idx}-${inf.informeTecnicoNro}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        {informesCols.orderedVisibleColumns.map((col) => {
                          switch (col.key) {
                            case 'informeNro':
                              return (
                                <td key={col.key} className="p-2 font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-400">
                                  {onNavigate ? (
                                    <button
                                      type="button"
                                      onClick={() => onNavigate('informes_tecnicos')}
                                      className="hover:underline text-left"
                                      title="Ver en módulo Informes Técnicos"
                                    >
                                      {inf.informeTecnicoNro}
                                    </button>
                                  ) : (
                                    inf.informeTecnicoNro
                                  )}
                                </td>
                              );
                            case 'expediente':
                              return (
                                <td key={col.key} className="p-2 font-mono tabular-nums">
                                  {inf.expedienteNro}/{inf.anio}
                                </td>
                              );
                            case 'fechaPericia':
                              return (
                                <td key={col.key} className="p-2 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                  {inf.fechaPericia}
                                </td>
                              );
                            case 'perito':
                              return <td key={col.key} className="p-2 font-medium text-slate-800 dark:text-slate-200">{inf.perito}</td>;
                            case 'juzgado':
                              return <td key={col.key} className="p-2 text-slate-600 dark:text-slate-300 truncate max-w-[200px]">{inf.juzgado}</td>;
                            case 'estado':
                              return <td key={col.key} className="p-2 text-right font-semibold text-slate-700 dark:text-slate-300">{inf.estado}</td>;
                            default:
                              return null;
                          }
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* =========================================================================
            SECTION F. CAUSAS CON PERSONAL POLICIAL INVOLUCRADO (PPI) (CON GRÁFICO)
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-sky-50/70 dark:bg-sky-950/30 px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-900/50 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-sky-900 dark:text-sky-200 uppercase flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-sky-600" />
              <span>F. CAUSAS CON PERSONAL POLICIAL INVOLUCRADO (PPI: {summary.ppiCount} CASOS)</span>
            </h4>
            <button
              type="button"
              onClick={() => onNavigate?.('ppi')}
              className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:underline flex items-center gap-1 print:hidden"
            >
              <span>Abrir Módulo PPI</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summary.ppiCount === 0 ? (
            <p className="text-xs text-slate-500 italic pl-1">
              No se registran causas con personal policial involucrado en el período seleccionado.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              {/* PPI Donut Chart */}
              <div className="p-4 rounded-xl border border-sky-200/80 dark:border-sky-900/50 bg-sky-50/40 dark:bg-sky-950/20 flex flex-col items-center space-y-3">
                <SvgDonutChart
                  size={118}
                  centerValue={summary.ppiCount}
                  centerLabel="PPI"
                  segments={[
                    { label: 'Con Oficio', value: summary.ppiConOficio, color: '#0284C7' },
                    { label: 'Sin Oficio', value: summary.ppiSinOficio, color: '#EA580C' }
                  ]}
                />
                <div className="w-full space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-full bg-sky-600" /> PPI Con Oficio
                    </span>
                    <span className="font-mono tabular-nums font-bold text-sky-700 dark:text-sky-400">
                      {summary.ppiConOficio}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-full bg-orange-600" /> PPI Sin Oficio
                    </span>
                    <span className="font-mono tabular-nums font-bold text-orange-600">
                      {summary.ppiSinOficio}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-sky-200/60 dark:border-sky-900/40">
                    <span className="text-slate-600 dark:text-slate-400">Pend. / Finaliz.:</span>
                    <span className="font-mono tabular-nums font-bold text-slate-800 dark:text-white">
                      {summary.ppiPendientes} / {summary.ppiFinalizados}
                    </span>
                  </div>
                </div>
              </div>

              {/* PPI Cases Cards */}
              <div className="lg:col-span-2 space-y-2">
                {ppiExpedientes.map((exp) => {
                  const c = parseExpCustom(exp);
                  return (
                    <div
                      key={exp.id}
                      onClick={() => onNavigate?.('ppi')}
                      className="p-3 bg-sky-50/50 dark:bg-sky-950/20 rounded-xl border border-sky-200 dark:border-sky-900/60 text-xs flex justify-between items-center cursor-pointer hover:bg-sky-100/60 dark:hover:bg-sky-900/30 transition-colors"
                      title="Haga clic para ver en el Módulo Especial PPI"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold font-mono tabular-nums text-sky-800 dark:text-sky-300">
                            Expte N° {exp.nroExpediente}/{exp.anio}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            • Efectivo: {c.ppiJerarquia || ''} {c.ppiApellidoNombre || 'Sin Asignar'} (Plaza: {c.ppiPlaza || 'S/P'})
                          </span>
                        </div>
                        <span className="text-slate-700 dark:text-slate-300 block mt-0.5 truncate">
                          {exp.caratula}
                        </span>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          Juzgado: {exp.juzgado} • Inf. Téc.: {c.informeTecnicoNro || '-'} • Perito:{' '}
                          {c.personalDiligenciamiento || exp.personalAsignado || 'S/D'} • Req.: {exp.tipoRequerimiento}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200 whitespace-nowrap ml-2 shrink-0">
                        {exp.estado}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Custom Report Builder Modal */}
      <DashboardReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        expedientes={expedientes}
        elementosPeritados={elementosPeritados}
        institutionalConfig={institutionalConfig}
        availableYears={availableYears}
        initialPeriod={period}
        initialYear={selectedYear}
        initialCustomStart={customStart}
        initialCustomEnd={customEnd}
        initialPaperSize={pdfPreviewState?.paperSize || 'a4'}
        initialOrientation={pdfPreviewState?.orientation || 'portrait'}
        onOpenPreview={(payload) => setPdfPreviewState(payload)}
      />

      {/* PDF Document Preview Modal */}
      {pdfPreviewState && (
        <PdfPreviewModal
          isOpen={true}
          pdfBlob={pdfPreviewState.blob}
          title={pdfPreviewState.title}
          filename={pdfPreviewState.filename}
          paperSize={pdfPreviewState.paperSize}
          orientation={pdfPreviewState.orientation}
          onChangeFormat={(size, orient) => {
            const updatedBlob = pdfPreviewState.regenerate(size, orient);
            setPdfPreviewState((prev) =>
              prev ? { ...prev, blob: updatedBlob, paperSize: size, orientation: orient } : null
            );
          }}
          onClose={() => setPdfPreviewState(null)}
        />
      )}
    </div>
  );
};
