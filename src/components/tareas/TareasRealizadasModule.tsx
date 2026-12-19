import React, { useState, useMemo } from 'react';
import {
  ClipboardCheck,
  FileText,
  Cpu,
  Filter,
  Search,
  Calendar,
  BarChart3,
  PieChart as PieChartIcon,
  User,
  Building,
  CheckCircle2,
  ExternalLink,
  Eye,
  Printer,
  X,
  FileSpreadsheet,
  GripVertical
} from 'lucide-react';
import {
  Expediente,
  ElementoPeritado,
  Personal,
  InstitutionalConfig,
  SisPolUser,
  DynamicCatalog
} from '../../types/sgp';
import {
  generateTareasRealizadasReportDoc,
  TareasReportItem,
  TareasReportStats
} from '../../utils/sgpPdfGenerator';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import { TableColumnDef, TableColumnsSelector, useTableColumns } from '../common/TableColumnsSelector';
import { ConfigurableReportModal, ConfigurableReportField } from '../common/ConfigurableReportModal';
import {
  useViewModePagination,
  ViewModeToolbar,
  PaginationFooter
} from '../common/ViewModePagination';
import { usePermissions } from '../../context/PermissionsContext';
import { formatColorEstadoDisplay } from '../../utils/elementoFieldProfile';

const TAREAS_REPORT_FIELDS: ConfigurableReportField[] = [
  { key: 'fecha', label: 'Fecha', defaultVisible: true },
  { key: 'categoria', label: 'Categoría', defaultVisible: true },
  { key: 'tipo', label: 'Requerimiento / Elemento', defaultVisible: true },
  { key: 'referencia', label: 'Expediente / Inf. Téc.', defaultVisible: true },
  { key: 'titulo', label: 'Causa / Dispositivo', defaultVisible: true },
  { key: 'descripcion', label: 'Detalle / Tarea Realizada', defaultVisible: false },
  { key: 'personal', label: 'Perito / Responsable', defaultVisible: true },
  { key: 'organismo', label: 'Juzgado / Destino', defaultVisible: false },
  { key: 'magnitud', label: 'Estado', defaultVisible: true }
];

const TAREAS_COLUMNS: TableColumnDef[] = [
  { key: 'fecha', label: 'Fecha', defaultVisible: true },
  { key: 'categoria', label: 'Categoría', defaultVisible: true },
  { key: 'tipo', label: 'Requerimiento / Elemento', defaultVisible: true },
  { key: 'titulo', label: 'Causa / Dispositivo', defaultVisible: true },
  { key: 'personal', label: 'Perito / Responsable', defaultVisible: false },
  { key: 'organismo', label: 'Juzgado / Inf. Téc.', defaultVisible: false },
  { key: 'magnitud', label: 'Estado', defaultVisible: true }
];

export interface OperationalTask {
  id: string;
  categoria: 'Tipo de Requerimiento' | 'Elementos Peritados';
  categoriaKey: 'requerimiento' | 'elementos';
  fecha: string;
  timestamp: number;
  tipoRequerimientoOTema: string;
  titulo: string;
  descripcion: string;
  referencia: string;
  personalResponsable: string;
  destinoOrganismo: string;
  magnitud?: string;
  estadoBadge: string;
  color: string;
  rawItem: any;
}

interface TareasRealizadasModuleProps {
  expedientes: Expediente[];
  elementosPeritados?: ElementoPeritado[];
  personalList?: Personal[];
  catalogs?: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  currentUser: SisPolUser;
  onNavigate: (module: string) => void;
  folios?: any[];
}

type PeriodFilter = 'TODAY' | 'WEEK' | 'MONTH' | 'YEAR' | 'ALL' | 'CUSTOM';
type CategoryFilter = 'ALL' | 'requerimiento' | 'elementos';
type SortOrder = 'DATE_DESC' | 'DATE_ASC' | 'REQ_TYPE' | 'PERSONAL';

function parseDateToTimestamp(dateStr?: string): number {
  if (!dateStr || typeof dateStr !== 'string') return 0;
  const clean = dateStr.trim();

  if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length === 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const year = parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      return isNaN(d.getTime()) ? 0 : d.getTime();
    }
  }

  if (clean.includes('-')) {
    const parts = clean.split('T')[0].split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      return isNaN(d.getTime()) ? 0 : d.getTime();
    }
  }

  const d = new Date(clean);
  return isNaN(d.getTime()) ? 0 : d.getTime();
}

export const TareasRealizadasModule: React.FC<TareasRealizadasModuleProps> = ({
  expedientes = [],
  elementosPeritados = [],
  institutionalConfig,
  onNavigate
}) => {
  const perms = usePermissions();
  const colCfg = useTableColumns('tareas', TAREAS_COLUMNS);
  const [period, setPeriod] = useState<PeriodFilter>('YEAR');
  const [customDesde, setCustomDesde] = useState<string>('');
  const [customHasta, setCustomHasta] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [selectedReqType, setSelectedReqType] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('DATE_DESC');

  // Reorderable KPI Cards State
  const [kpiCardOrder, setKpiCardOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('sisdic_tareas_kpi_order');
      if (saved) {
        const parsed: string[] = JSON.parse(saved);
        const valid = ['total', 'requerimientos', 'concluidos', 'elementos', 'elementosConcluidos'];
        const filtered = parsed.filter((k) => valid.includes(k));
        if (filtered.length === valid.length) return filtered;
      }
    } catch {}
    return ['total', 'requerimientos', 'concluidos', 'elementos', 'elementosConcluidos'];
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
      localStorage.setItem('sisdic_tareas_kpi_order', JSON.stringify(current));
    }
    setDraggedKpi(null);
    setDragOverKpi(null);
  };

  const handleKpiDragEnd = () => {
    setDraggedKpi(null);
    setDragOverKpi(null);
  };

  const [selectedTask, setSelectedTask] = useState<OperationalTask | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [pdfPreviewBlob, setPdfPreviewBlob] = useState<{
    blob: Blob;
    title: string;
    filename: string;
  } | null>(null);

  // Build list of Requerimientos Judiciales & Elementos Peritados
  const allTasks = useMemo<OperationalTask[]>(() => {
    const list: OperationalTask[] = [];

    expedientes.forEach((exp) => {
      const reqType = (exp.tipoRequerimiento || '').trim() || 'Pericia Informática';
      let custom: any = {};
      try {
        custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
      } catch {
        custom = {};
      }

      const taskDate = exp.fechaElevacion || custom.fechaPericia || exp.fechaIngreso || '01/01/2026';
      const taskTimestamp = parseDateToTimestamp(taskDate);
      const infLabel = custom.informeTecnicoNro ? ` • Inf. Téc. ${custom.informeTecnicoNro}` : '';

      list.push({
        id: `exp-${exp.id || exp.nroExpediente}`,
        categoria: 'Tipo de Requerimiento',
        categoriaKey: 'requerimiento',
        fecha: taskDate,
        timestamp: taskTimestamp,
        tipoRequerimientoOTema: reqType,
        titulo: exp.caratula || `Expediente N° ${exp.nroExpediente}`,
        descripcion: custom.resumenTareaRealizada || exp.tipoRequerimientoDetalle || exp.observaciones || `Diligenciamiento de requerimiento: ${reqType}`,
        referencia: `Expte. N° ${exp.nroExpediente || exp.id}/${exp.anio || '2026'}${infLabel}`,
        personalResponsable: custom.personalDiligenciamiento || exp.personalAsignado || custom.personalACargo || 'División Informática Forense',
        destinoOrganismo: exp.juzgado || 'Poder Judicial',
        magnitud: exp.estado === 'Elevado' ? `Elevado (Nota ${exp.nroNotaElevacion || '-'})` : exp.estado,
        estadoBadge: exp.estado,
        color: 'text-blue-600 bg-blue-500/10 border-blue-500/30',
        rawItem: exp
      });
    });

    elementosPeritados.forEach((el) => {
      const taskDate = el.fechaPericia || el.fechaIngreso || (el.createdAt ? el.createdAt.slice(0, 10) : '') || '01/01/2026';
      const taskTimestamp = parseDateToTimestamp(taskDate);
      const titleParts = [el.elemento, el.marca, el.modelo].filter(Boolean).join(' ');
      const colEst = formatColorEstadoDisplay(el);
      const techIds = [
        el.serie ? `S/N: ${el.serie}` : '',
        el.imei ? `IMEI: ${el.imei}` : '',
        el.capacidad ? `Cap.: ${el.capacidad}` : '',
        colEst ? colEst : ''
      ]
        .filter(Boolean)
        .join(' | ');

      list.push({
        id: `elem-${el.id || Math.random()}`,
        categoria: 'Elementos Peritados',
        categoriaKey: 'elementos',
        fecha: taskDate,
        timestamp: taskTimestamp,
        tipoRequerimientoOTema: el.elemento || 'Elemento Informático',
        titulo: titleParts || 'Elemento Peritado',
        descripcion: `${el.tareaRealizada || 'Pericia informática'}${techIds ? ` (${techIds})` : ''}${el.observaciones ? ` — ${el.observaciones}` : ''}`,
        referencia: `Expte. N° ${el.expedienteNro || '-'}/${el.anio || '-'}${el.informeTecnicoNro ? ` • Inf. Téc. ${el.informeTecnicoNro}` : ''}`,
        personalResponsable: el.personalDiligenciamiento || 'Laboratorio Forense D.I.F.',
        destinoOrganismo: el.informeTecnicoNro ? `Inf. Téc. N° ${el.informeTecnicoNro}` : 'División Informática Forense',
        magnitud: el.estadoPericia || 'Pendiente',
        estadoBadge: el.estadoPericia || 'Pendiente',
        color: 'text-indigo-600 bg-indigo-500/10 border-indigo-500/30',
        rawItem: el
      });
    });

    return list;
  }, [expedientes, elementosPeritados]);

  const uniqueReqTypes = useMemo(() => {
    const set = new Set<string>();
    expedientes.forEach((e) => {
      if (e.tipoRequerimiento && e.tipoRequerimiento.trim()) {
        set.add(e.tipoRequerimiento.trim());
      }
    });
    return Array.from(set).sort();
  }, [expedientes]);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()).getTime();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const startOfYear = new Date(now.getFullYear(), 0, 1).getTime();

  const customDesdeTs = customDesde ? new Date(customDesde).getTime() : 0;
  const customHastaTs = customHasta ? new Date(customHasta).getTime() + 86400000 : Infinity;

  const filteredTasks = useMemo(() => {
    return allTasks
      .filter((task) => {
        if (categoryFilter !== 'ALL' && task.categoriaKey !== categoryFilter) {
          return false;
        }

        if (selectedReqType !== 'ALL') {
          if (task.categoriaKey === 'requerimiento' && task.tipoRequerimientoOTema !== selectedReqType) {
            return false;
          }
        }

        if (period === 'TODAY' && task.timestamp < startOfToday) return false;
        if (period === 'WEEK' && task.timestamp < startOfWeek) return false;
        if (period === 'MONTH' && task.timestamp < startOfMonth) return false;
        if (period === 'YEAR' && task.timestamp < startOfYear) return false;
        if (period === 'CUSTOM') {
          if (task.timestamp < customDesdeTs || task.timestamp > customHastaTs) return false;
        }

        if (searchTerm.trim()) {
          const q = searchTerm.toLowerCase().trim();
          const matchTitle = task.titulo.toLowerCase().includes(q);
          const matchDesc = task.descripcion.toLowerCase().includes(q);
          const matchRef = task.referencia.toLowerCase().includes(q);
          const matchPers = task.personalResponsable.toLowerCase().includes(q);
          const matchDest = task.destinoOrganismo.toLowerCase().includes(q);
          const matchReq = task.tipoRequerimientoOTema.toLowerCase().includes(q);
          return matchTitle || matchDesc || matchRef || matchPers || matchDest || matchReq;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortOrder === 'DATE_DESC') return b.timestamp - a.timestamp;
        if (sortOrder === 'DATE_ASC') return a.timestamp - b.timestamp;
        if (sortOrder === 'REQ_TYPE') return a.tipoRequerimientoOTema.localeCompare(b.tipoRequerimientoOTema);
        if (sortOrder === 'PERSONAL') return a.personalResponsable.localeCompare(b.personalResponsable);
        return 0;
      });
  }, [allTasks, categoryFilter, selectedReqType, period, customDesdeTs, customHastaTs, searchTerm, sortOrder, startOfToday, startOfWeek, startOfMonth, startOfYear]);

  const viewPager = useViewModePagination('tareas', filteredTasks, {
    defaultViewMode: 'tabla',
    defaultPageSize: 20
  });

  const stats = useMemo(() => {
    let reqCount = 0;
    let reqElevados = 0;
    let elemCount = 0;
    let elemConcluidos = 0;

    filteredTasks.forEach((t) => {
      if (t.categoriaKey === 'requerimiento') {
        reqCount++;
        const exp = t.rawItem as Expediente;
        if (exp.estado === 'Elevado' || exp.estado === 'Diligenciado') {
          reqElevados++;
        }
      }
      if (t.categoriaKey === 'elementos') {
        elemCount++;
        const el = t.rawItem as ElementoPeritado;
        if (
          el.estadoPericia === 'Peritado' ||
          el.estadoPericia === 'Exitoso' ||
          el.estadoPericia === 'Fallido' ||
          el.estadoPericia === 'Entregado'
        ) {
          elemConcluidos++;
        }
      }
    });

    return {
      total: filteredTasks.length,
      requerimientos: reqCount,
      requerimientosElevados: reqElevados,
      elementos: elemCount,
      elementosConcluidos: elemConcluidos
    };
  }, [filteredTasks]);

  const monthlyData = useMemo(() => {
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const reqCounts = new Array(12).fill(0);
    const elemCounts = new Array(12).fill(0);

    filteredTasks.forEach((t) => {
      if (t.timestamp > 0) {
        const d = new Date(t.timestamp);
        const m = d.getMonth();
        if (m >= 0 && m < 12) {
          if (t.categoriaKey === 'requerimiento') reqCounts[m]++;
          if (t.categoriaKey === 'elementos') elemCounts[m]++;
        }
      }
    });

    const max = Math.max(...reqCounts.map((v, i) => v + elemCounts[i]), 1);
    return months.map((name, i) => ({
      name,
      reqCount: reqCounts[i],
      elemCount: elemCounts[i],
      totalCount: reqCounts[i] + elemCounts[i],
      heightPercent: ((reqCounts[i] + elemCounts[i]) / max) * 100
    }));
  }, [filteredTasks]);

  const reqDistribution = useMemo(() => {
    const map: Record<string, number> = {};
    filteredTasks.forEach((t) => {
      if (t.categoriaKey === 'requerimiento') {
        const r = t.tipoRequerimientoOTema;
        map[r] = (map[r] || 0) + 1;
      }
    });

    const totalReq = Math.max(stats.requerimientos, 1);
    return Object.entries(map)
      .map(([name, count]) => ({
        name,
        count,
        percentage: Math.round((count / totalReq) * 100)
      }))
      .sort((a, b) => b.count - a.count);
  }, [filteredTasks, stats.requerimientos]);

  const topPersonnel = useMemo(() => {
    const counts: Record<string, { name: string; reqs: number; elems: number; total: number }> = {};

    filteredTasks.forEach((t) => {
      const name = t.personalResponsable.trim();
      if (!name || name === 'División Informática Forense' || name === 'Laboratorio Forense D.I.F.') return;
      if (!counts[name]) {
        counts[name] = { name, reqs: 0, elems: 0, total: 0 };
      }
      if (t.categoriaKey === 'requerimiento') counts[name].reqs++;
      if (t.categoriaKey === 'elementos') counts[name].elems++;
      counts[name].total++;
    });

    return Object.values(counts)
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [filteredTasks]);

  const handleGeneratePdf = () => {
    if (!perms.canExport) return;
    const reportItems: TareasReportItem[] = filteredTasks.map((t) => ({
      fecha: t.fecha,
      submodulo: t.categoria === 'Tipo de Requerimiento' ? `Requerimiento: ${t.tipoRequerimientoOTema}` : `Elemento: ${t.tipoRequerimientoOTema}`,
      referencia: t.referencia,
      titulo: t.titulo,
      descripcion: t.descripcion,
      personalResponsable: t.personalResponsable,
      destinoOrganismo: t.destinoOrganismo,
      magnitud: t.magnitud
    }));

    const periodLabel = period === 'TODAY'
      ? 'Día de la Fecha'
      : period === 'WEEK'
      ? 'Semana en Curso'
      : period === 'MONTH'
      ? 'Mes en Curso'
      : period === 'YEAR'
      ? `Año ${new Date().getFullYear()}`
      : period === 'CUSTOM'
      ? `Desde ${customDesde || 'Inicio'} hasta ${customHasta || 'Fin'}`
      : 'Historial Completo';

    const pdfStats: Partial<TareasReportStats> = {
      total: stats.total,
      peritajes: stats.requerimientos,
      elementosPeritados: stats.elementos,
      requerimientosElevados: stats.requerimientosElevados,
      elementosConcluidos: stats.elementosConcluidos
    };

    const mappedVisCols = {
      fecha: colCfg.isVisible('fecha'),
      submodulo: colCfg.isVisible('categoria'),
      referencia: true,
      titulo: colCfg.isVisible('titulo'),
      personalResponsable: colCfg.isVisible('personal'),
      destinoOrganismo: colCfg.isVisible('organismo'),
      magnitud: colCfg.isVisible('magnitud')
    };

    const keyMap: Record<string, string> = {
      fecha: 'fecha',
      categoria: 'submodulo',
      tipo: 'referencia',
      titulo: 'titulo',
      personal: 'personalResponsable',
      organismo: 'destinoOrganismo',
      magnitud: 'magnitud'
    };
    const columnOrder = colCfg.orderedKeys.map((k) => keyMap[k] || k);

    const doc = generateTareasRealizadasReportDoc(
      institutionalConfig,
      reportItems,
      pdfStats,
      periodLabel,
      { orientation: 'landscape', paperSize: 'a4', visibleColumns: mappedVisCols, columnOrder }
    );

    const blob = doc.output('blob');
    setPdfPreviewBlob({
      blob,
      title: `Informe Oficial de Tareas Realizadas - ${periodLabel}`,
      filename: `SISDIF_Tareas_Realizadas_${periodLabel.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`
    });
  };

  const reportRows = useMemo(() => {
    return filteredTasks.map((t) => ({
      fecha: t.fecha,
      categoria: t.categoria,
      tipo: t.tipoRequerimientoOTema,
      referencia: t.referencia,
      titulo: t.titulo,
      descripcion: t.descripcion,
      personal: t.personalResponsable,
      organismo: t.destinoOrganismo,
      magnitud: t.magnitud || t.estadoBadge
    }));
  }, [filteredTasks]);

  const reportChartSummary = useMemo(() => ({
    donutTitle: 'Distribución de Tareas',
    donutCenterLabel: 'TAREAS',
    donutItems: [
      { label: 'Requerimientos', value: stats.requerimientos, color: '#2563EB' },
      { label: 'Elementos Peritados', value: stats.elementos, color: '#4F46E5' }
    ],
    barsTitle: 'Tipos de Requerimiento',
    barsItems: reqDistribution.slice(0, 6).map((r) => ({ label: r.name, value: r.count })),
    kpis: [
      { label: 'Total Tareas', value: stats.total },
      { label: 'Requerimientos', value: stats.requerimientos },
      { label: 'Elementos Peritados', value: stats.elementos },
      { label: 'Concluidas', value: stats.requerimientosElevados + stats.elementosConcluidos }
    ]
  }), [stats, reqDistribution]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Banner & Module Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 tracking-wider uppercase">
              S.I.S.D.I.F. • DIVISIÓN INFORMÁTICA FORENSE (D.I.F.)
            </span>
            <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
              Auditoría de Requerimientos y Elementos Peritados
            </span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1 tracking-tight flex items-center gap-2.5">
            <div className="p-2 bg-blue-600/10 text-blue-600 dark:text-blue-400 rounded-xl">
              <ClipboardCheck className="w-6 h-6" />
            </div>
            <span>Registro de Tareas Realizadas</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl mt-1">
            Consolidación y auditoría de tareas cumplidas por <strong>Requerimientos Judiciales</strong> y <strong>Elementos Informáticos Peritados</strong> con trazabilidad por perito asignado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {perms.canExport && (
            <>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-xl border border-emerald-200 dark:border-emerald-800 transition-colors shadow-xs"
                title="Configurar reporte en PDF, Excel, CSV o JSON con campos, gráficos y vista previa"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Reportes (PDF / Excel)</span>
              </button>

              <button
                onClick={handleGeneratePdf}
                className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-xl shadow-md transition-all active:scale-95"
                title="Vista rápida de informe oficial policial con gráficos y cuadro de firmas"
              >
                <Printer className="w-4 h-4 text-blue-200" />
                <span>PDF Oficial</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {kpiCardOrder.map((key) => {
          const isDragging = draggedKpi === key;
          const isOver = dragOverKpi === key;

          const renderContent = () => {
            switch (key) {
              case 'total':
                return (
                  <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1 h-full flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-slate-400">
                        <span className="text-[10px] font-bold uppercase tracking-wider">Total Tareas</span>
                        <div className="flex items-center gap-1">
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 opacity-50 group-hover:opacity-100 cursor-grab" />
                          <ClipboardCheck className="w-4 h-4 text-blue-600" />
                        </div>
                      </div>
                      <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                        {stats.total}
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 font-medium truncate">Requerimientos + Elementos</p>
                  </div>
                );
              case 'requerimientos':
                return (
                  <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1 h-full flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-slate-400">
                        <span className="text-[10px] font-bold uppercase tracking-wider">Requerimientos</span>
                        <div className="flex items-center gap-1">
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 opacity-50 group-hover:opacity-100 cursor-grab" />
                          <FileText className="w-4 h-4 text-blue-500" />
                        </div>
                      </div>
                      <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
                        {stats.requerimientos}
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 font-medium truncate">Expedientes registrados</p>
                  </div>
                );
              case 'concluidos':
                return (
                  <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1 h-full flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-slate-400">
                        <span className="text-[10px] font-bold uppercase tracking-wider">Exptes. Concluidos</span>
                        <div className="flex items-center gap-1">
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 opacity-50 group-hover:opacity-100 cursor-grab" />
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        </div>
                      </div>
                      <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                        {stats.requerimientosElevados}
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 font-medium truncate">Diligenciados o Elevados</p>
                  </div>
                );
              case 'elementos':
                return (
                  <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1 h-full flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-slate-400">
                        <span className="text-[10px] font-bold uppercase tracking-wider">Elementos Peritados</span>
                        <div className="flex items-center gap-1">
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 opacity-50 group-hover:opacity-100 cursor-grab" />
                          <Cpu className="w-4 h-4 text-indigo-500" />
                        </div>
                      </div>
                      <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                        {stats.elementos}
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 font-medium truncate">Dispositivos informáticos</p>
                  </div>
                );
              case 'elementosConcluidos':
                return (
                  <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1 h-full flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-slate-400">
                        <span className="text-[10px] font-bold uppercase tracking-wider">Pericias Concluidas</span>
                        <div className="flex items-center gap-1">
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 opacity-50 group-hover:opacity-100 cursor-grab" />
                          <CheckCircle2 className="w-4 h-4 text-purple-500" />
                        </div>
                      </div>
                      <div className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">
                        {stats.elementosConcluidos}
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 font-medium truncate">Peritados o Entregados</p>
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
              className={`group cursor-grab active:cursor-grabbing select-none transition-all ${
                isDragging ? 'opacity-40 scale-95' : 'opacity-100'
              } ${isOver ? 'ring-2 ring-blue-500 rounded-2xl' : ''}`}
            >
              {renderContent()}
            </div>
          );
        })}
      </div>

      {/* Visual Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-blue-500/10 text-blue-600 rounded-lg">
                <BarChart3 className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Evolución de Tareas Realizadas (Requerimientos vs Elementos Peritados)
              </h3>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              Total: {stats.total} tareas
            </span>
          </div>

          <div className="h-44 flex items-end justify-between gap-2 pt-6 pb-2 px-2 border-b border-slate-100 dark:border-slate-800">
            {monthlyData.map((m, idx) => (
              <div key={idx} className="flex-1 flex flex-col items-center gap-1 group h-full justify-end">
                <span className="text-[10px] font-mono font-bold text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity">
                  {m.totalCount}
                </span>

                <div
                  className="w-full max-w-[28px] rounded-t-lg overflow-hidden flex flex-col-reverse justify-start transition-all duration-300"
                  style={{ height: `${Math.max(m.heightPercent, 4)}%` }}
                  title={`${m.name}: ${m.reqCount} requerimientos, ${m.elemCount} elementos peritados`}
                >
                  <div
                    className="w-full bg-blue-600 group-hover:bg-blue-500"
                    style={{ height: `${m.totalCount > 0 ? (m.reqCount / m.totalCount) * 100 : 100}%` }}
                  />
                  <div
                    className="w-full bg-indigo-500 group-hover:bg-indigo-400"
                    style={{ height: `${m.totalCount > 0 ? (m.elemCount / m.totalCount) * 100 : 0}%` }}
                  />
                </div>

                <span className="text-[10px] font-bold text-slate-500 pt-1">
                  {m.name}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                Requerimientos Judiciales ({stats.requerimientos})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                Elementos Peritados ({stats.elementos})
              </span>
            </div>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Promedio: {Math.round(stats.total / 12)} tareas/mes
            </span>
          </div>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="p-1.5 bg-indigo-500/10 text-indigo-600 rounded-lg">
                <PieChartIcon className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Desglose de Requerimientos Periciales
              </h3>
            </div>

            <p className="text-xs text-slate-500 mb-3">
              Distribución de causas por Tipo de Requerimiento:
            </p>

            <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
              {reqDistribution.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  Sin requerimientos registrados
                </div>
              ) : (
                reqDistribution.map((item) => (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[170px]" title={item.name}>
                        {item.name}
                      </span>
                      <span className="font-mono text-slate-500 text-[11px] shrink-0">
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full transition-all duration-500"
                        style={{ width: `${item.percentage}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {topPersonnel.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 mt-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                Efectivo Más Activo:
              </span>
              <div className="flex items-center justify-between text-xs p-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <User className="w-3.5 h-3.5 text-blue-500" />
                  <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[150px]">
                    {topPersonnel[0].name}
                  </span>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                  {topPersonnel[0].total} tareas
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Filter and Search Control Toolbar */}
      <div className="p-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
            <span className="text-xs font-bold text-slate-500 mr-1 shrink-0 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-blue-500" />
              Período:
            </span>
            {[
              { id: 'YEAR', label: `Año ${new Date().getFullYear()}` },
              { id: 'MONTH', label: 'Este Mes' },
              { id: 'WEEK', label: 'Esta Semana' },
              { id: 'TODAY', label: 'Hoy' },
              { id: 'ALL', label: 'Todo el Historial' },
              { id: 'CUSTOM', label: 'Personalizado' }
            ].map((p) => {
              const isActive = period === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setPeriod(p.id as PeriodFilter)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all shrink-0 ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar requerimiento, elemento, perito..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as SortOrder)}
              className="text-xs px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 font-semibold"
            >
              <option value="DATE_DESC">Fecha: Más reciente</option>
              <option value="DATE_ASC">Fecha: Más antigua</option>
              <option value="REQ_TYPE">Tipo / Elemento A-Z</option>
              <option value="PERSONAL">Efectivo A-Z</option>
            </select>
          </div>
        </div>

        {period === 'CUSTOM' && (
          <div className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs animate-in fade-in">
            <span className="font-bold text-slate-600 dark:text-slate-300">Rango de Fechas:</span>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Desde:</span>
              <input
                type="date"
                value={customDesde}
                onChange={(e) => setCustomDesde(e.target.value)}
                className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Hasta:</span>
              <input
                type="date"
                value={customHasta}
                onChange={(e) => setCustomHasta(e.target.value)}
                className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5 text-blue-500" />
              Filtrar por:
            </span>
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setCategoryFilter('ALL')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                  categoryFilter === 'ALL'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Todas las Tareas ({allTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter('requerimiento')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                  categoryFilter === 'requerimiento'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Tipo de Requerimiento ({stats.requerimientos})
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter('elementos')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                  categoryFilter === 'elementos'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Elementos Peritados ({stats.elementos})
              </button>
            </div>
          </div>

          {uniqueReqTypes.length > 0 && categoryFilter !== 'elementos' && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-semibold">Tipo específico:</span>
              <select
                value={selectedReqType}
                onChange={(e) => setSelectedReqType(e.target.value)}
                className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 font-medium"
              >
                <option value="ALL">Todos los Requerimientos</option>
                {uniqueReqTypes.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              Tabla Oficial de Tareas Realizadas (Requerimientos y Elementos Peritados)
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              {filteredTasks.length} registradas
            </span>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-[11px] text-slate-400">
              Haga clic en cualquier fila para ver la ficha detallada
            </span>
            <TableColumnsSelector
              columns={colCfg.columns}
              orderedColumns={colCfg.orderedColumns}
              visibleKeys={colCfg.visibleKeys}
              onToggle={colCfg.toggleColumn}
              onMoveColumn={colCfg.moveColumn}
              onReorderColumns={colCfg.reorderColumns}
              onResetPrincipales={colCfg.setPrincipales}
              onShowAll={colCfg.showAll}
              isUsingPrincipales={colCfg.isUsingPrincipales}
            />
          </div>
        </div>

        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
          <ViewModeToolbar
            viewMode={viewPager.viewMode}
            onChangeViewMode={viewPager.setViewMode}
            pageSize={viewPager.pageSize}
            onChangePageSize={viewPager.setPageSize}
            totalItems={viewPager.totalItems}
            startIndex={viewPager.startIndex}
            endIndex={viewPager.endIndex}
            compact
          />
        </div>

        {viewPager.viewMode === 'tabla' ? (
        <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 z-10">
              <tr>
                {colCfg.orderedVisibleColumns.map((col) => (
                  <th
                    key={col.key}
                    className={`p-3.5 whitespace-nowrap ${
                      col.key === 'fecha' ? 'text-center w-24' : col.key === 'magnitud' ? 'text-center' : ''
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
                <th className="p-3.5 text-right w-16 whitespace-nowrap">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={1 + colCfg.orderedVisibleColumns.length} className="p-12 text-center text-slate-400">
                    <ClipboardCheck className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <p className="font-semibold text-sm text-slate-600 dark:text-slate-400">
                      No se encontraron tareas registradas bajo los filtros seleccionados.
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Intente ampliar el período o seleccionar "Todas las Tareas".
                    </p>
                  </td>
                </tr>
              ) : (
                viewPager.paginatedItems.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => setSelectedTask(t)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer group"
                  >
                    {colCfg.orderedVisibleColumns.map((col) => {
                      switch (col.key) {
                        case 'fecha':
                          return (
                            <td key={col.key} className="p-3.5 text-center whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-400">
                              {t.fecha}
                            </td>
                          );
                        case 'categoria':
                          return (
                            <td key={col.key} className="p-3.5 whitespace-nowrap">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                t.categoriaKey === 'requerimiento'
                                  ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800'
                                  : 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800'
                              }`}>
                                {t.categoria}
                              </span>
                            </td>
                          );
                        case 'tipo':
                          return (
                            <td key={col.key} className="p-3.5 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {t.tipoRequerimientoOTema}
                            </td>
                          );
                        case 'titulo':
                          return (
                            <td key={col.key} className="p-3.5 max-w-sm">
                              <div className="font-semibold text-slate-900 dark:text-white line-clamp-1 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {t.titulo}
                              </div>
                              <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                                {t.descripcion}
                              </div>
                            </td>
                          );
                        case 'personal':
                          return (
                            <td key={col.key} className="p-3.5 font-medium text-slate-800 dark:text-slate-200 max-w-[150px] truncate" title={t.personalResponsable}>
                              {t.personalResponsable}
                            </td>
                          );
                        case 'organismo':
                          return (
                            <td key={col.key} className="p-3.5 text-slate-600 dark:text-slate-400 max-w-[140px] truncate" title={t.destinoOrganismo}>
                              {t.destinoOrganismo}
                            </td>
                          );
                        case 'magnitud':
                          return (
                            <td key={col.key} className="p-3.5 text-center whitespace-nowrap">
                              <span
                                className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                                  t.estadoBadge === 'Exitoso'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                    : t.estadoBadge === 'Fallido'
                                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                                    : 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800'
                                }`}
                              >
                                {t.magnitud || t.estadoBadge}
                              </span>
                            </td>
                          );
                        default:
                          return null;
                      }
                    })}

                    <td className="p-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedTask(t);
                        }}
                        className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-lg transition-colors"
                        title="Ver Ficha Completa de la Tarea"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        ) : viewPager.viewMode === 'lista' ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {viewPager.paginatedItems.map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedTask(t)}
                className="p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-slate-500">{t.fecha}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      {t.categoria}
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">{t.referencia}</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{t.titulo}</div>
                  <div className="text-[11px] text-slate-500 truncate">{t.tipoRequerimientoOTema} • {t.personalResponsable}</div>
                </div>
                <Eye className="w-4 h-4 text-blue-600 shrink-0" />
              </div>
            ))}
          </div>
        ) : viewPager.viewMode === 'cuadricula' ? (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {viewPager.paginatedItems.map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedTask(t)}
                className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 hover:border-blue-400 cursor-pointer flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold text-slate-500">{t.fecha}</span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">{t.categoria}</span>
                  </div>
                  <div className="font-mono text-xs font-bold text-slate-900 dark:text-white truncate">{t.referencia}</div>
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-200 line-clamp-2">{t.titulo}</div>
                </div>
                <div className="text-[11px] text-slate-500 truncate border-t border-slate-200 dark:border-slate-700 pt-2">
                  {t.personalResponsable}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {viewPager.paginatedItems.map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedTask(t)}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="font-mono text-[10px] text-slate-500 w-20 shrink-0">{t.fecha}</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white w-24 shrink-0 truncate">{t.referencia}</span>
                  <span className="truncate text-slate-700 dark:text-slate-200">{t.titulo}</span>
                </div>
                <Eye className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              </div>
            ))}
          </div>
        )}

        <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800">
          <PaginationFooter
            currentPage={viewPager.currentPage}
            totalPages={viewPager.totalPages}
            totalItems={viewPager.totalItems}
            startIndex={viewPager.startIndex}
            endIndex={viewPager.endIndex}
            pageSize={viewPager.pageSize}
            onPageChange={viewPager.setCurrentPage}
            onPageSizeChange={viewPager.setPageSize}
          />
        </div>
      </div>

      {/* Task Detail Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-5 my-6 animate-in fade-in">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-600/10 text-blue-600 rounded-xl">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Ficha Oficial de Tarea Realizada
                  </h3>
                  <p className="text-xs text-slate-500">
                    Registro de auditoría pericial D.I.F.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedTask(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between">
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  selectedTask.categoriaKey === 'requerimiento'
                    ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800'
                    : 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800'
                }`}>
                  {selectedTask.categoria}: {selectedTask.tipoRequerimientoOTema}
                </span>
                <span className="font-mono text-xs text-slate-500 font-bold">
                  {selectedTask.fecha}
                </span>
              </div>
              <h4 className="text-sm font-black text-slate-900 dark:text-white">
                {selectedTask.titulo}
              </h4>
              <div className="flex items-center gap-2 text-xs font-mono text-blue-600 dark:text-blue-400 font-bold">
                <span>Ref: {selectedTask.referencia}</span>
                {selectedTask.magnitud && (
                  <span>• {selectedTask.magnitud}</span>
                )}
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="font-bold text-slate-500 uppercase block text-[10px] mb-1">
                  Descripción de la Tarea / Objeto Cumplido:
                </span>
                <div className="p-3 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {selectedTask.descripcion}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1">
                  <span className="font-bold text-slate-500 uppercase block text-[10px]">Perito / Efectivo Responsable:</span>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <User className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    <span className="truncate">{selectedTask.personalResponsable}</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1">
                  <span className="font-bold text-slate-500 uppercase block text-[10px]">Juzgado / Informe Técnico:</span>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <Building className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="truncate">{selectedTask.destinoOrganismo}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const targetMod = selectedTask.categoriaKey === 'requerimiento' ? 'expedientes' : 'elementos';
                  setSelectedTask(null);
                  onNavigate(targetMod);
                }}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-xl transition-colors border border-blue-200 dark:border-blue-900"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>
                  Ir al Módulo de Origen ({selectedTask.categoriaKey === 'requerimiento' ? 'Expedientes' : 'Elementos Peritados'})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl"
              >
                Cerrar Ficha
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Document Preview Modal */}
      {pdfPreviewBlob && (
        <PdfPreviewModal
          isOpen={true}
          pdfBlob={pdfPreviewBlob.blob}
          title={pdfPreviewBlob.title}
          filename={pdfPreviewBlob.filename}
          paperSize="a4"
          orientation="landscape"
          onClose={() => setPdfPreviewBlob(null)}
        />
      )}

      <ConfigurableReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        title="Registro de Tareas Realizadas"
        subtitle={`${filteredTasks.length} tareas filtradas (${stats.requerimientos} req. / ${stats.elementos} elem.)`}
        filenameBase="SISDIF_Tareas_Realizadas"
        sheetName="Tareas Realizadas"
        config={institutionalConfig}
        fields={TAREAS_REPORT_FIELDS}
        rows={reportRows}
        chartSummary={reportChartSummary}
      />
    </div>
  );
};
