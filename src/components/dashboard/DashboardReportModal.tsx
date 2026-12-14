import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  FileText,
  Eye,
  Download,
  Calendar,
  CheckSquare,
  Square,
  Sliders,
  CheckCircle2
} from 'lucide-react';
import { Expediente, ElementoPeritado, InstitutionalConfig } from '../../types/sgp';
import {
  DashboardPeriodFilter,
  DashboardReportSections,
  DEFAULT_REPORT_SECTIONS,
  computeDashboardMetrics
} from '../../utils/dashboardMetrics';
import {
  generateSgpDashboardReportDoc,
  exportSgpDashboardReportPDF,
  SgpPaperSize,
  SgpOrientation,
  DashboardCustomReportPayload,
  DashboardReportStats
} from '../../utils/sgpPdfGenerator';

interface DashboardReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  expedientes: Expediente[];
  elementosPeritados: ElementoPeritado[];
  institutionalConfig: InstitutionalConfig;
  availableYears: string[];
  initialPeriod: DashboardPeriodFilter;
  initialYear: string;
  initialCustomStart?: string;
  initialCustomEnd?: string;
  initialPaperSize: SgpPaperSize;
  initialOrientation: SgpOrientation;
  onOpenPreview: (payload: {
    blob: Blob;
    title: string;
    filename: string;
    paperSize: SgpPaperSize;
    orientation: SgpOrientation;
    regenerate: (size: SgpPaperSize, orient: SgpOrientation) => Blob;
  }) => void;
}

const SECTION_ITEMS: { key: keyof DashboardReportSections; label: string; desc: string }[] = [
  {
    key: 'resumenEjecutivo',
    label: 'Resumen Ejecutivo y Evolución Temporal',
    desc: 'Indicadores generales consolidados y gráfico de evolución por período.'
  },
  {
    key: 'pendientesVsFinalizados',
    label: 'Pendientes vs. Finalizados',
    desc: 'Comparativa gráfica de expedientes y elementos en trámite vs. concluidos.'
  },
  {
    key: 'tareasRealizadas',
    label: 'Tareas Realizadas y Requerimientos',
    desc: 'Cantidad de tareas realizadas y distribución por tipo de requerimiento.'
  },
  {
    key: 'elementosCantidad',
    label: 'Cantidad de Elementos Informáticos',
    desc: 'Desglose por tipo de dispositivo, marca registrada y tarea pericial.'
  },
  {
    key: 'resultadosPericiales',
    label: 'Resultados Periciales (Exitosos / Fallidos)',
    desc: 'Gráfico y conteo de Exitosos, Fallidos, Peritados, Entregados y Pendientes.'
  },
  {
    key: 'porJuzgados',
    label: 'Estadística por Juzgados',
    desc: 'Gráfico comparativo y matriz por órgano judicial interviniente.'
  },
  {
    key: 'conYSinOficio',
    label: 'Con Oficio vs. Sin Oficio',
    desc: 'Distribución de ingresos con oficio judicial y actuaciones sin oficio.'
  },
  {
    key: 'informesYPersonal',
    label: 'E. Informes Técnicos y Personal de Diligenciamiento',
    desc: 'Informes técnicos designados, peritos asignados y detalle nominal.'
  },
  {
    key: 'causasPpi',
    label: 'Causas con Personal Policial Involucrado (PPI)',
    desc: 'Gráfico y detalle de expedientes con efectivos policiales involucrados.'
  }
];

export const DashboardReportModal: React.FC<DashboardReportModalProps> = ({
  isOpen,
  onClose,
  expedientes,
  elementosPeritados,
  institutionalConfig,
  availableYears,
  initialPeriod,
  initialYear,
  initialCustomStart = '',
  initialCustomEnd = '',
  initialPaperSize,
  initialOrientation,
  onOpenPreview
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const monthStartIso = `${todayIso.slice(0, 8)}01`;

  const [period, setPeriod] = useState<DashboardPeriodFilter>(initialPeriod);
  const [year, setYear] = useState<string>(initialYear || String(new Date().getFullYear()));
  const [customStart, setCustomStart] = useState<string>(initialCustomStart || monthStartIso);
  const [customEnd, setCustomEnd] = useState<string>(initialCustomEnd || todayIso);
  const [paperSize, setPaperSize] = useState<SgpPaperSize>(initialPaperSize);
  const [orientation, setOrientation] = useState<SgpOrientation>(initialOrientation);
  const [sections, setSections] = useState<DashboardReportSections>({ ...DEFAULT_REPORT_SECTIONS });

  useEffect(() => {
    if (isOpen) {
      setPeriod(initialPeriod);
      setYear(initialYear || String(new Date().getFullYear()));
      setCustomStart(initialCustomStart || monthStartIso);
      setCustomEnd(initialCustomEnd || todayIso);
      setPaperSize(initialPaperSize);
      setOrientation(initialOrientation);
    }
  }, [isOpen, initialPeriod, initialYear, initialCustomStart, initialCustomEnd, initialPaperSize, initialOrientation, monthStartIso, todayIso]);

  const metrics = useMemo(() => {
    return computeDashboardMetrics(
      expedientes,
      elementosPeritados,
      institutionalConfig,
      period,
      year,
      customStart,
      customEnd
    );
  }, [expedientes, elementosPeritados, institutionalConfig, period, year, customStart, customEnd]);

  if (!isOpen) return null;

  const toggleSection = (key: keyof DashboardReportSections) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectAllData = () => {
    setSections({
      resumenEjecutivo: true,
      pendientesVsFinalizados: true,
      tareasRealizadas: true,
      elementosCantidad: true,
      resultadosPericiales: true,
      porJuzgados: true,
      conYSinOficio: true,
      informesYPersonal: true,
      causasPpi: true,
      incluirGraficos: true,
      incluirListadoExpedientes: true
    });
  };

  const selectExecutiveOnly = () => {
    setSections({
      resumenEjecutivo: true,
      pendientesVsFinalizados: true,
      tareasRealizadas: false,
      elementosCantidad: false,
      resultadosPericiales: true,
      porJuzgados: false,
      conYSinOficio: false,
      informesYPersonal: false,
      causasPpi: false,
      incluirGraficos: true,
      incluirListadoExpedientes: false
    });
  };

  const selectedCoreCount = SECTION_ITEMS.filter((item) => sections[item.key]).length;
  const canGenerate = selectedCoreCount > 0 || sections.incluirListadoExpedientes;

  const buildReportInputs = () => {
    const stats: DashboardReportStats = {
      totalExpedientes: metrics.summary.totalExpedientes,
      enTramite: metrics.summary.expedientesPendientes,
      elevados: metrics.summary.expedientesFinalizados,
      vencidos: metrics.summary.expedientesVencidos,
      proximos: metrics.summary.expedientesProximos,
      conOficio: metrics.summary.conOficioCount,
      sinOficio: metrics.summary.faltaOficioCount,
      informesDesignados: metrics.summary.informesDesignadosCount,
      conPeritoAsignado: metrics.summary.conPeritoAsignadoCount,
      ppiCount: metrics.summary.ppiCount,
      ppiConOficio: metrics.summary.ppiConOficio,
      ppiSinOficio: metrics.summary.ppiSinOficio,
      ppiPendientes: metrics.summary.ppiPendientes,
      ppiFinalizados: metrics.summary.ppiFinalizados,
      totalTareasRealizadas: metrics.summary.totalTareasRealizadas,
      tareasExpedientesRealizadas: metrics.summary.tareasExpedientesRealizadas,
      tareasElementosRealizados: metrics.summary.tareasElementosRealizados
    };

    const reqDist = metrics.reqComparison.map((r) => ({ req: r.req, count: r.totalCasos }));
    const courtDist = metrics.courtMatrix.map((c) => ({ court: c.juzgado, count: c.total }));
    const peritosShort = metrics.personalDiligenciamientoStats.map((p) => ({
      personal: p.personal,
      count: p.expedientesTotal
    }));

    const customPayload: DashboardCustomReportPayload = {
      sections,
      courtMatrix: metrics.courtMatrix,
      reqComparison: metrics.reqComparison,
      peritoStats: metrics.personalDiligenciamientoStats,
      informesList: metrics.informesList,
      timelineSeries: metrics.timelineSeries,
      expedientesList: metrics.filteredExpedientes
    };

    return { stats, reqDist, courtDist, peritosShort, customPayload };
  };

  const handleOpenPreview = () => {
    if (!canGenerate) return;
    const { stats, reqDist, courtDist, peritosShort, customPayload } = buildReportInputs();
    const yearTag = period === 'year' || period === 'all' ? year : String(new Date().getFullYear());
    const regenerate = (sz: SgpPaperSize, ori: SgpOrientation): Blob => {
      const doc = generateSgpDashboardReportDoc(
        institutionalConfig,
        yearTag,
        metrics.periodLabel,
        stats,
        reqDist,
        courtDist,
        { paperSize: sz, orientation: ori },
        metrics.elementosStats,
        peritosShort,
        customPayload
      );
      return doc.output('blob');
    };

    const blob = regenerate(paperSize, orientation);
    onOpenPreview({
      blob,
      title: `Reporte Estadístico Personalizado — S.I.S.D.I.F. (${metrics.periodLabel})`,
      filename: `SISDIF_Reporte_Estadistico_${new Date().toISOString().slice(0, 10)}.pdf`,
      paperSize,
      orientation,
      regenerate
    });
    onClose();
  };

  const handleDirectDownload = () => {
    if (!canGenerate) return;
    const { stats, reqDist, courtDist, peritosShort, customPayload } = buildReportInputs();
    const yearTag = period === 'year' || period === 'all' ? year : String(new Date().getFullYear());
    exportSgpDashboardReportPDF(
      institutionalConfig,
      yearTag,
      metrics.periodLabel,
      stats,
      reqDist,
      courtDist,
      { paperSize, orientation },
      metrics.elementosStats,
      peritosShort,
      customPayload
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900/50">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Generar Reporte Estadístico Personalizado — S.I.S.D.I.F.
              </h3>
              <p className="text-xs text-slate-500">
                Seleccione los datos de interés, el período temporal, formato de hoja y abra la vista preliminar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* 1. Período Temporal */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                <span>1. Período de Tiempo Deseado</span>
              </label>
              <span className="text-[11px] font-mono font-semibold text-blue-700 dark:text-blue-400">
                {metrics.periodLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'today', label: 'Hoy' },
                  { id: 'week', label: 'Semana' },
                  { id: 'month', label: 'Mes' },
                  { id: 'year', label: 'Año' },
                  { id: 'all', label: 'Histórico' },
                  { id: 'custom', label: 'Personalizado' }
                ] as { id: DashboardPeriodFilter; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    period === opt.id
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              {(period === 'year' || period === 'all') && (
                <select
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="ALL">Todos los años</option>
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      Año {y}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {period === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Fecha Desde
                  </label>
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Fecha Hasta
                  </label>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>
            )}

            {/* Live Period Metrics Preview Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/50 text-xs">
              <div>
                <span className="text-[10px] font-semibold uppercase text-slate-500 block">Expedientes</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {metrics.summary.totalExpedientes}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase text-slate-500 block">Pend. / Finaliz.</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {metrics.summary.expedientesPendientes} / {metrics.summary.expedientesFinalizados}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase text-slate-500 block">Tareas Realiz.</span>
                <span className="font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">
                  {metrics.summary.totalTareasRealizadas}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase text-slate-500 block">Elementos</span>
                <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400">
                  {metrics.elementosStats.total} ({metrics.elementosStats.exitosos} exit.)
                </span>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase text-slate-500 block">Inf. Téc. / PPI</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {metrics.summary.informesDesignadosCount} / {metrics.summary.ppiCount}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Datos de Interés */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                <span>2. Datos de Interés a Incluir ({selectedCoreCount} secciones)</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllData}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Seleccionar Todo
                </button>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <button
                  type="button"
                  onClick={selectExecutiveOnly}
                  className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:underline"
                >
                  Solo Resumen
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SECTION_ITEMS.map((item) => {
                const checked = sections[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleSection(item.key)}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                      checked
                        ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-300 dark:border-blue-800'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-snug">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 leading-snug mt-0.5">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Extra options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => toggleSection('incluirGraficos')}
                className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                  sections.incluirGraficos
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                {sections.incluirGraficos ? (
                  <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Incluir gráficos estadísticos en el PDF
                </div>
              </button>

              <button
                type="button"
                onClick={() => toggleSection('incluirListadoExpedientes')}
                className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                  sections.incluirListadoExpedientes
                    ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-300 dark:border-indigo-800'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                {sections.incluirListadoExpedientes ? (
                  <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Anexar listado nominal de expedientes ({metrics.filteredExpedientes.length})
                </div>
              </button>
            </div>
          </div>

          {/* 3. Tamaño y Orientación de Papel */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 block">
                3. Tamaño de Papel
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'a4', label: 'A4', sub: '210×297 mm' },
                    { id: 'legal', label: 'Oficio', sub: '216×356 mm' },
                    { id: 'letter', label: 'Carta', sub: '216×279 mm' }
                  ] as { id: SgpPaperSize; label: string; sub: string }[]
                ).map((sz) => (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => setPaperSize(sz.id)}
                    className={`p-2 rounded-xl border text-center transition-colors ${
                      paperSize === sz.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold">{sz.label}</div>
                    <div className={`text-[10px] font-mono ${paperSize === sz.id ? 'text-blue-100' : 'text-slate-400'}`}>
                      {sz.sub}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 block">
                4. Orientación de Hoja
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'portrait', label: 'Vertical', sub: 'Estándar lectura' },
                    { id: 'landscape', label: 'Horizontal', sub: 'Tablas amplias' }
                  ] as { id: SgpOrientation; label: string; sub: string }[]
                ).map((ori) => (
                  <button
                    key={ori.id}
                    type="button"
                    onClick={() => setOrientation(ori.id)}
                    className={`p-2 rounded-xl border text-center transition-colors ${
                      orientation === ori.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold">{ori.label}</div>
                    <div className={`text-[10px] ${orientation === ori.id ? 'text-blue-100' : 'text-slate-400'}`}>
                      {ori.sub}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Puede ajustar el tamaño y orientación también dentro de la Vista Preliminar.
            </span>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              Cancelar
            </button>

            <button
              type="button"
              disabled={!canGenerate}
              onClick={handleDirectDownload}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-white bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Descargar PDF</span>
            </button>

            <button
              type="button"
              disabled={!canGenerate}
              onClick={handleOpenPreview}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-sm active:scale-95 disabled:opacity-40 whitespace-nowrap"
            >
              <Eye className="w-4 h-4" />
              <span>Vista Preliminar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
