import React, { useState, useMemo } from 'react';
import {
  ShieldAlert,
  Search,
  Filter,
  Plus,
  Download,
  FileText,
  User,
  Scale,
  CheckCircle,
  Clock,
  Eye,
  Edit,
  ShieldCheck,
  X,
  FileCheck,
  FileCheck2,
  FileSpreadsheet,
  Calendar
} from 'lucide-react';
import {
  Expediente,
  Personal,
  DynamicCatalog,
  InstitutionalConfig,
  ExpedienteCustomFields
} from '../../types/sgp';
import { ExpedienteFormModal } from '../expedientes/ExpedienteFormModal';
import { AttachmentZoomModal } from '../common/AttachmentZoomModal';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import { TableColumnDef, TableColumnsSelector, useTableColumns } from '../common/TableColumnsSelector';
import { ConfigurableReportModal, ConfigurableReportField } from '../common/ConfigurableReportModal';
import {
  useViewModePagination,
  ViewModeToolbar,
  PaginationFooter
} from '../common/ViewModePagination';
import { drawSgpHeader, drawSgpSignatureBlock, applySgpPageFooters } from '../../utils/sgpPdfGenerator';
import { sgpManager } from '../../db/dexieDb';
import { usePermissions } from '../../context/PermissionsContext';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const PPI_REPORT_FIELDS: ConfigurableReportField[] = [
  { key: 'expediente', label: 'Expediente', defaultVisible: true },
  { key: 'subLabel', label: 'Oficio Judicial', defaultVisible: true },
  { key: 'efectivo', label: 'Efectivo Involucrado', defaultVisible: true },
  { key: 'plaza', label: 'Plaza', defaultVisible: true },
  { key: 'dni', label: 'DNI', defaultVisible: false },
  { key: 'juzgado', label: 'Juzgado Solicitante', defaultVisible: true },
  { key: 'labor', label: 'Labor Requerida', defaultVisible: true },
  { key: 'infTecnico', label: 'N° Informe Técnico', defaultVisible: true },
  { key: 'estado', label: 'Estado', defaultVisible: true },
  { key: 'fecha', label: 'Fecha Ingreso', defaultVisible: false },
  { key: 'elevacion', label: 'Condición / Elevación', defaultVisible: true },
  { key: 'caratulResumen', label: 'Carátula / Motivo', defaultVisible: false }
];

const PPI_COLUMNS: TableColumnDef[] = [
  { key: 'expediente', label: 'Expediente / Oficio', defaultVisible: true },
  { key: 'efectivo', label: 'Efectivo Involucrado', defaultVisible: true },
  { key: 'plaza', label: 'Plaza', defaultVisible: true },
  { key: 'juzgado', label: 'Juzgado Solicitante', defaultVisible: false },
  { key: 'labor', label: 'Labor Requerida', defaultVisible: false },
  { key: 'infTecnico', label: 'Informe Técnico', defaultVisible: false },
  { key: 'estado', label: 'Estado', defaultVisible: true },
  { key: 'elevacion', label: 'Fecha / Elevación', defaultVisible: false }
];

interface PpiModuleProps {
  expedientes: Expediente[];
  personalList: Personal[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  delegacionId?: number;
  onNavigate?: (module: string) => void;
  onRefresh: () => void;
  onOpenExpediente?: (exp: Expediente) => void;
}

interface UnifiedPpiItem {
  key: string;
  expediente: Expediente;
  custom: ExpedienteCustomFields;
  officers: Array<{
    jerarquia: string;
    apellidoNombre: string;
    dni: string;
    plaza: string;
    observaciones: string;
  }>;
  actuacionLabel: string;
  subLabel: string;
  jerarquia: string;
  apellidoNombre: string;
  dni: string;
  plazaValue: string;
  juzgado: string;
  requerimiento: string;
  caratulaOrResumen: string;
  detalles: string;
  fecha: string;
  estado: string;
  isFaltaOficio: boolean;
  isDelivered: boolean;
  fechaElevacion?: string;
}

export const PpiModule: React.FC<PpiModuleProps> = ({
  expedientes,
  personalList,
  catalogs,
  institutionalConfig,
  delegacionId,
  onNavigate,
  onRefresh
}) => {
  const perms = usePermissions();
  const colCfg = useTableColumns('ppi', PPI_COLUMNS);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterJerarquia, setFilterJerarquia] = useState('');
  const [filterJuzgado, setFilterJuzgado] = useState('');
  const [filterEstado, setFilterEstado] = useState('');
  const [filterOficio, setFilterOficio] = useState('');
  const [showFilters, setShowFilters] = useState(true);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchTerm.trim()) count++;
    if (filterJerarquia) count++;
    if (filterJuzgado) count++;
    if (filterEstado) count++;
    if (filterOficio) count++;
    return count;
  }, [searchTerm, filterJerarquia, filterJuzgado, filterEstado, filterOficio]);

  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterJerarquia('');
    setFilterJuzgado('');
    setFilterEstado('');
    setFilterOficio('');
  };

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingExpediente, setEditingExpediente] = useState<Expediente | null>(null);
  const [viewingDetailCase, setViewingDetailCase] = useState<Expediente | null>(null);
  const [zoomImage, setZoomImage] = useState<{ src: string; title: string } | null>(null);
  const [previewPdf, setPreviewPdf] = useState<{ blob: Blob; title: string; filename: string } | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);

  const jerarquias = catalogs.filter((c) => c.category === 'Jerarquias').map((c) => c.value);

  const ppiItems = useMemo<UnifiedPpiItem[]>(() => {
    const items: UnifiedPpiItem[] = [];

    expedientes.forEach((e) => {
      let custom: ExpedienteCustomFields = {};
      try {
        custom = e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {};
      } catch {
        return;
      }
      if (!custom.isPPI) return;
      const officers =
        Array.isArray(custom.personalPolicialInvolucrado) && custom.personalPolicialInvolucrado.length > 0
          ? custom.personalPolicialInvolucrado.map((p) => ({
              jerarquia: p.jerarquia || '',
              apellidoNombre: p.apellidoNombre || 'Sin nombre registrado',
              dni: p.dni || '',
              plaza: p.plaza || 'S/P',
              observaciones: p.observaciones || ''
            }))
          : [{
              jerarquia: custom.ppiJerarquia || '',
              apellidoNombre: custom.ppiApellidoNombre || 'Sin nombre registrado',
              dni: custom.ppiDni || '',
              plaza: custom.ppiPlaza || 'S/P',
              observaciones: custom.ppiDetalles || ''
            }];
      const primaryOfficer = officers[0];
      items.push({
        key: `exp-${e.id}`,
        expediente: e,
        custom,
        officers,
        actuacionLabel: custom.isFaltaOficio ? `S/O-${e.nroExpediente}` : `Expte. N° ${e.nroExpediente}/${e.anio}`,
        subLabel: `Oficio: ${custom.oficioOrigen || e.tipoOficio}${custom.letrasOficio ? ` (${custom.letrasOficio})` : ''}`,
        jerarquia: primaryOfficer.jerarquia,
        apellidoNombre: primaryOfficer.apellidoNombre,
        dni: primaryOfficer.dni,
        plazaValue: primaryOfficer.plaza,
        juzgado: e.juzgado || 'S/D',
        requerimiento: e.tipoRequerimiento || 'Peritaje',
        caratulaOrResumen: e.caratula || e.observaciones || '',
        detalles: primaryOfficer.observaciones,
        fecha: e.fechaIngreso || '',
        estado: e.estado,
        isFaltaOficio: Boolean(custom.isFaltaOficio),
        isDelivered: custom.condicionElevacion === 'Entregado' || e.estado === 'Elevado',
        fechaElevacion: e.fechaElevacion
      });
    });

    return items;
  }, [expedientes]);

  const juzgados = useMemo(
    () => Array.from(new Set(ppiItems.map((i) => i.juzgado).filter((j) => j && j !== 'S/D'))),
    [ppiItems]
  );

  const filteredList = useMemo(() => {
    return ppiItems.filter((item) => {
      if (filterJerarquia && !item.officers.some((o) => o.jerarquia === filterJerarquia)) return false;
      if (filterJuzgado && item.juzgado !== filterJuzgado) return false;
      if (filterEstado && item.estado !== filterEstado) return false;

      if (filterOficio === 'CON_OFICIO' && item.isFaltaOficio) return false;
      if (filterOficio === 'SIN_OFICIO' && !item.isFaltaOficio) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const hay = [
          item.actuacionLabel,
          item.subLabel,
          ...item.officers.flatMap((o) => [o.apellidoNombre, o.plaza, o.dni, o.jerarquia, o.observaciones]),
          item.juzgado,
          item.caratulaOrResumen
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }

      return true;
    });
  }, [ppiItems, filterJerarquia, filterJuzgado, filterEstado, filterOficio, searchTerm]);

  const viewPager = useViewModePagination('ppi', filteredList, {
    defaultViewMode: 'cuadricula',
    defaultPageSize: 20
  });

  const metrics = useMemo(() => {
    const total = ppiItems.length;
    let conOficio = 0;
    let sinOficio = 0;
    let enTramite = 0;
    let elevados = 0;
    const uniqueOfficers = new Set<string>();

    ppiItems.forEach((item) => {
      if (item.isFaltaOficio) sinOficio++;
      else conOficio++;
      if (item.isDelivered) elevados++;
      else enTramite++;

      item.officers.forEach((o) => {
        const officerKey = (o.plaza && o.plaza !== 'S/P' ? o.plaza : '') || o.dni || o.apellidoNombre;
        if (officerKey) uniqueOfficers.add(officerKey);
      });
    });

    return {
      total,
      conOficio,
      sinOficio,
      enTramite,
      elevados,
      totalOfficers: uniqueOfficers.size
    };
  }, [ppiItems]);

  const handleOpenNewPpiCase = () => {
    if (!perms.canCreate) return;
    const defaultPpiData: Partial<Expediente> = {
      nroExpediente: '',
      anio: new Date().getFullYear().toString(),
      tipoOficio: 'Oficio J',
      tipoRequerimiento: 'Resguardo de Evidencia',
      delegacionId: delegacionId || 1,
      customFieldsJson: JSON.stringify({
        isPPI: true,
        ppiJerarquia: jerarquias[0] || 'Sargento',
        ppiPlaza: '',
        ppiApellidoNombre: '',
        ppiDni: '',
        condicionElevacion: 'No entregado'
      })
    };
    setEditingExpediente(defaultPpiData as Expediente);
    setIsFormOpen(true);
  };

  const handleExportPdf = () => {
    if (!perms.canExport) return;
    const doc = new jsPDF({ orientation: 'landscape', format: 'a4' });
    const todayStr = new Date().toLocaleDateString('es-AR');

    const startY = drawSgpHeader(
      doc,
      institutionalConfig,
      'REGISTRO OFICIAL DE CAUSAS CON PERSONAL POLICIAL INVOLUCRADO (PPI)',
      `División Informática Forense (D.I.F.) • Emisión: ${todayStr} | Total registros: ${filteredList.length} | Clasificado Institucional`
    );

    const tableData = filteredList.map((item) => {
      const officer = item.officers
        .map((o) => `${o.jerarquia || 'S/D'} ${o.apellidoNombre || 'Sin Asignar'} (Plaza: ${o.plaza}${o.dni ? ` | DNI: ${o.dni}` : ''})`)
        .join('\n');
      const elevation = item.isDelivered ? `Elevado: ${item.fechaElevacion || 'Sí'}` : 'No entregado';

      return [
        item.actuacionLabel,
        item.subLabel,
        officer,
        item.juzgado,
        item.requerimiento,
        item.caratulaOrResumen || '-',
        item.estado,
        elevation
      ];
    });

    autoTable(doc, {
      startY,
      head: [
        [
          'Expediente',
          'Oficio Judicial',
          'Personal Policial Involucrado',
          'Juzgado Interviniente',
          'Requerimiento',
          'Carátula / Motivo',
          'Estado',
          'Condición'
        ]
      ],
      body: tableData.length > 0
        ? tableData
        : [['-', '-', 'Sin causas PPI registradas', '-', '-', '-', '-', '-']],
      theme: 'grid',
      headStyles: {
        fillColor: [3, 105, 161],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold'
      },
      bodyStyles: {
        fontSize: 7.5,
        textColor: [30, 41, 59]
      },
      styles: {
        cellPadding: 2.5,
        overflow: 'linebreak'
      },
      columnStyles: {
        0: { cellWidth: 26, fontStyle: 'bold' },
        1: { cellWidth: 28 },
        2: { cellWidth: 50, fontStyle: 'bold' },
        3: { cellWidth: 40 },
        4: { cellWidth: 30 },
        5: { cellWidth: 52 },
        6: { cellWidth: 22 },
        7: { cellWidth: 24 }
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          data.cell.styles.fillColor = [240, 249, 255];
        }
      }
    });

    drawSgpSignatureBlock(doc, institutionalConfig, (doc as any).lastAutoTable.finalY);
    applySgpPageFooters(doc, institutionalConfig);

    const blob = doc.output('blob');
    setPreviewPdf({
      blob,
      title: 'Registro Oficial de Causas PPI (Personal Policial Involucrado)',
      filename: `SISDIF_Registro_PPI_${todayStr.replace(/\//g, '-')}.pdf`
    });
  };

  const reportRows = useMemo(() => {
    return filteredList.map((item) => ({
      expediente: item.actuacionLabel,
      subLabel: item.subLabel,
      efectivo: item.officers.map((o) => `${o.jerarquia} ${o.apellidoNombre}`.trim()).join(' / '),
      plaza: item.officers.map((o) => o.plaza).join(' / '),
      dni: item.officers.map((o) => o.dni).filter(Boolean).join(' / ') || '-',
      juzgado: item.juzgado,
      labor: item.requerimiento,
      infTecnico: item.custom?.informeTecnicoNro ? `N° ${item.custom.informeTecnicoNro}/${item.expediente.anio}` : '-',
      estado: item.estado,
      fecha: item.fecha || '-',
      elevacion: item.isDelivered ? `Elevado (${item.fechaElevacion || 'Formal'})` : 'No entregado',
      caratulResumen: item.caratulaOrResumen || '-'
    }));
  }, [filteredList]);

  const reportChartSummary = useMemo(() => ({
    donutTitle: 'Situación de Oficio PPI',
    donutCenterLabel: 'PPI',
    donutItems: [
      { label: 'Con Oficio', value: metrics.conOficio, color: '#0284C7' },
      { label: 'Sin Oficio', value: metrics.sinOficio, color: '#EA580C' }
    ],
    barsTitle: 'Tramitación de Causas',
    barsItems: [
      { label: 'En Trámite', value: metrics.enTramite },
      { label: 'Elevadas / Entregadas', value: metrics.elevados }
    ],
    kpis: [
      { label: 'Total Causas PPI', value: metrics.total },
      { label: 'Efectivos Registrados', value: metrics.totalOfficers },
      { label: 'En Trámite', value: metrics.enTramite },
      { label: 'Elevadas', value: metrics.elevados }
    ]
  }), [metrics]);

  return (
    <div className="space-y-6">
      {onNavigate && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 rounded-2xl text-xs">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-sky-800 dark:text-sky-300">Módulo Padre:</span>
            <button
              onClick={() => onNavigate('expedientes')}
              className="font-bold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1"
            >
              ← Volver a Expedientes & Evidencias
            </button>
            <span className="text-slate-400">/</span>
            <span className="font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 shadow-2xs">
              Submódulo: Causas PPI
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('informes_tecnicos')}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 transition-colors"
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>Ir a Informes Técnicos</span>
          </button>
        </div>
      )}

      {/* Institutional Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-sky-900 via-slate-900 to-slate-950 p-6 rounded-3xl text-white shadow-lg border border-sky-800/40">
        <div className="flex items-start gap-4">
          <div className="p-3 bg-sky-600/30 ring-2 ring-sky-500/50 rounded-2xl">
            <ShieldAlert className="w-8 h-8 text-sky-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono tracking-wider uppercase text-sky-300 font-bold bg-sky-950/80 px-2 py-0.5 rounded-full border border-sky-800">
                Módulo Especial de Seguridad
              </span>
              <span className="text-xs text-slate-400">
                {institutionalConfig.subdivision || 'División Informática Forense (D.I.F.)'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white mt-1">
              Causas con Personal Policial Involucrado (PPI)
            </h1>
            <p className="text-xs text-sky-200/80 mt-1 max-w-2xl leading-relaxed">
              Registro clasificado y seguimiento procesal de causas judiciales y requerimientos periciales que involucran a efectivos policiales.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {perms.canExport && (
            <>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 rounded-xl transition-all shadow-xs"
                title="Configurar reporte PDF, Excel, CSV o JSON con campos y vista previa"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Reportes (PDF / Excel)</span>
              </button>

              <button
                onClick={handleExportPdf}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-sky-950 hover:bg-sky-900 text-sky-200 border border-sky-800 rounded-xl transition-all shadow-xs"
                title="Vista rápida de reporte oficial en PDF"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF Oficial</span>
              </button>
            </>
          )}

          {perms.canCreate && (
            <button
              onClick={handleOpenNewPpiCase}
              className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-500 rounded-xl shadow-md transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>+ Nueva Causa PPI</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">TOTAL CAUSAS PPI</span>
            <ShieldAlert className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-black text-sky-700 dark:text-sky-400 mt-1">
            {metrics.total}
          </div>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5 block">
            {metrics.conOficio} C/Of • {metrics.sinOficio} S/Of
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">EFECTIVOS REGISTRADOS</span>
            <User className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {metrics.totalOfficers}
          </div>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5 block">
            Identificados con Plaza/DNI
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">EN TRÁMITE</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {metrics.enTramite}
          </div>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5 block">
            Actuaciones en curso
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">ELEVADAS / ENTREGADAS</span>
            <CheckCircle className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {metrics.elevados}
          </div>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5 block">
            Con recibo de elevación
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">TASA DILIGENCIAMIENTO</span>
            <Scale className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
            {metrics.total > 0 ? `${Math.round((metrics.elevados / metrics.total) * 100)}%` : '0%'}
          </div>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5 block">
            Conclusión pericial
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                showFilters
                  ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-800'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>{showFilters ? 'Ocultar Filtros' : 'Mostrar Filtros'}</span>
              {activeFiltersCount > 0 && (
                <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[10px] flex items-center justify-center font-black">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {viewPager.viewMode === 'tabla' && (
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
            )}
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
        </div>

        {showFilters && (
          <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800 animate-in fade-in duration-200">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <div className="relative sm:col-span-2">
                <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar por efectivo (Apellido, Plaza, DNI), Expediente N°, juzgado..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <select
                  value={filterJerarquia}
                  onChange={(e) => setFilterJerarquia(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white"
                >
                  <option value="">Todas las Jerarquías</option>
                  {jerarquias.map((j, idx) => (
                    <option key={idx} value={j}>{j}</option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={filterJuzgado}
                  onChange={(e) => setFilterJuzgado(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white"
                >
                  <option value="">Todos los Juzgados</option>
                  {juzgados.map((j, idx) => (
                    <option key={idx} value={j}>{j}</option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={filterOficio}
                  onChange={(e) => setFilterOficio(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white"
                >
                  <option value="">Con y Sin Oficio</option>
                  <option value="CON_OFICIO">Solo Con Oficio Formal</option>
                  <option value="SIN_OFICIO">Solo Sin Oficio</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1.5 pt-1 text-xs">
              <span className="text-slate-400 font-semibold mr-1">Estado:</span>
              {['', 'Iniciado', 'En Trámite', 'Diligenciado', 'Elevado'].map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterEstado(st)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors ${
                    filterEstado === st
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200'
                  }`}
                >
                  {st === '' ? 'Todos' : st}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      {filteredList.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-12 text-center border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="w-12 h-12 bg-sky-50 dark:bg-sky-950/50 text-sky-600 rounded-2xl flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            No se registran causas PPI con los filtros aplicados
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Para registrar una nueva causa con efectivo policial involucrado, presione el botón "+ Nueva Causa PPI" arriba o marque la casilla correspondiente al cargar un expediente.
          </p>
          {perms.canCreate && (
            <button
              onClick={handleOpenNewPpiCase}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-all shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar Primera Causa PPI</span>
            </button>
          )}
        </div>
      ) : viewPager.viewMode === 'cuadricula' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {viewPager.paginatedItems.map((item) => {
            const exp = item.expediente;
            const custom = item.custom;

            return (
              <div
                key={item.key}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col justify-between"
              >
                <div className="p-4 bg-gradient-to-r from-sky-50 to-slate-50 dark:from-sky-950/40 dark:to-slate-900 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 rounded-xl ring-1 ring-sky-300 dark:ring-sky-700">
                        <ShieldAlert className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-sm font-mono text-sky-900 dark:text-sky-300">
                            {item.actuacionLabel}
                          </span>
                          {item.isFaltaOficio && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 rounded border border-amber-300">
                              Sin Oficio
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-500 font-mono">
                          {item.subLabel}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        item.estado === 'Elevado'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                          : item.estado === 'Diligenciado'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}>
                        {item.estado}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 space-y-3.5 flex-1 text-xs">
                  <div className="p-3 bg-sky-50/70 dark:bg-sky-950/30 rounded-xl border border-sky-200 dark:border-sky-900/60 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-900 dark:text-sky-300 flex items-center gap-1">
                        <User className="w-3.5 h-3.5" />
                        {item.officers.length > 1
                          ? `Personal Policial Involucrado (${item.officers.length})`
                          : 'Efectivo Policial Involucrado'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {item.officers.map((officer, oIdx) => (
                        <div
                          key={oIdx}
                          className={oIdx > 0 ? 'pt-2 border-t border-sky-200/70 dark:border-sky-800/50 space-y-1' : 'space-y-1'}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <span className="text-sm font-black text-slate-900 dark:text-white">
                                {officer.jerarquia} {officer.apellidoNombre}
                              </span>
                              {officer.dni && (
                                <span className="text-[11px] font-mono text-slate-500">
                                  (DNI: {officer.dni})
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-xs font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-md border border-sky-200 dark:border-sky-700 text-sky-800 dark:text-sky-300">
                              Plaza: {officer.plaza}
                            </span>
                          </div>
                          {officer.observaciones && (
                            <p className="text-[11px] text-sky-950 dark:text-sky-200 italic bg-white/60 dark:bg-slate-900/60 p-2 rounded-lg border border-sky-100 dark:border-sky-900/40 line-clamp-3">
                              {officer.observaciones}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                      <Scale className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="font-semibold text-slate-700 dark:text-slate-300">Juzgado:</span>
                      <span className="truncate">{item.juzgado}</span>
                    </div>

                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                      <FileCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                      <span className="font-semibold text-slate-700 dark:text-slate-300">Labor Requerida:</span>
                      <span className="font-bold text-teal-700 dark:text-teal-400">{item.requerimiento}</span>
                    </div>

                    {custom.informeTecnicoNro && (
                      <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                        <FileText className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span className="font-semibold text-slate-700 dark:text-slate-300">Inf. Técnico:</span>
                        <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">{custom.informeTecnicoNro}</span>
                      </div>
                    )}

                    {item.caratulaOrResumen && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 p-2 rounded-lg border border-slate-100 dark:border-slate-800 line-clamp-2">
                        {item.caratulaOrResumen}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>Ingreso: <strong>{item.fecha}</strong></span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {item.isDelivered ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle className="w-3.5 h-3.5" />
                          Elevado ({item.fechaElevacion || 'Formal'})
                        </span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-400 font-semibold flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          No entregado aún
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {custom.imagenOficioUri && (
                      <button
                        onClick={() => setZoomImage({ src: custom.imagenOficioUri!, title: `Oficio Causa PPI - Expte N° ${exp.nroExpediente}` })}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950 rounded-lg"
                        title="Ver Oficio Adjunto"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setViewingDetailCase(exp)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      Ver Detalle
                    </button>

                    {perms.canEdit && (
                      <button
                        onClick={() => {
                          setEditingExpediente(exp);
                          setIsFormOpen(true);
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-all"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : viewPager.viewMode === 'lista' ? (
        <div className="space-y-2.5">
          {viewPager.paginatedItems.map((item) => (
            <div
              key={item.key}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 border-l-4 border-l-sky-500 p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-black text-sm text-sky-900 dark:text-sky-300">
                    {item.actuacionLabel}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">{item.subLabel}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {item.estado}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {item.officers.map((o) => `${o.jerarquia} ${o.apellidoNombre} (Plaza ${o.plaza})`).join(' · ')}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {item.juzgado} • {item.requerimiento}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setViewingDetailCase(item.expediente)}
                  className="p-1.5 text-slate-500 hover:text-sky-600 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-950"
                  title="Ver Ficha Detallada"
                >
                  <Eye className="w-4 h-4" />
                </button>
                {perms.canEdit && (
                  <button
                    onClick={() => {
                      setEditingExpediente(item.expediente);
                      setIsFormOpen(true);
                    }}
                    className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950"
                    title="Editar Causa"
                  >
                    <Edit className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : viewPager.viewMode === 'compacta' ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
          {viewPager.paginatedItems.map((item) => (
            <div
              key={item.key}
              className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="font-mono font-bold text-sky-900 dark:text-sky-300 w-24 shrink-0 truncate">
                  {item.actuacionLabel}
                </span>
                <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                  {item.officers.map((o) => `${o.jerarquia} ${o.apellidoNombre}`).join(', ')}
                </span>
                <span className="hidden md:inline truncate text-slate-500 text-[11px]">
                  {item.juzgado}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                  {item.estado}
                </span>
                <button
                  onClick={() => setViewingDetailCase(item.expediente)}
                  className="p-1 text-slate-500 hover:text-sky-600 rounded"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-sky-900/10 dark:bg-sky-950/40 text-sky-900 dark:text-sky-300 font-bold border-b border-sky-200 dark:border-sky-900 uppercase text-[10px]">
                  {colCfg.orderedVisibleColumns.map((col) => (
                    <th key={col.key} className="py-3 px-4 whitespace-nowrap">
                      {col.key === 'efectivo'
                        ? 'Efectivo PPI Involucrado'
                        : col.key === 'infTecnico'
                        ? 'Inf. Técnico'
                        : col.key === 'expediente'
                        ? 'Expediente'
                        : col.label}
                    </th>
                  ))}
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {viewPager.paginatedItems.map((item) => {
                  const exp = item.expediente;
                  const infTecNro = item.custom?.informeTecnicoNro;
                  return (
                    <tr key={item.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      {colCfg.orderedVisibleColumns.map((col) => {
                        switch (col.key) {
                          case 'expediente':
                            return (
                              <td key={col.key} className="py-3 px-4 font-mono font-bold text-sky-900 dark:text-sky-300 whitespace-nowrap">
                                {item.actuacionLabel}
                                <div className="text-[10px] text-slate-400 font-normal">
                                  {item.subLabel}
                                </div>
                              </td>
                            );
                          case 'efectivo':
                            return (
                              <td key={col.key} className="py-3 px-4">
                                <div className="space-y-1">
                                  {item.officers.map((o, oIdx) => (
                                    <div key={oIdx}>
                                      <div className="font-bold text-slate-900 dark:text-white">
                                        {o.jerarquia} {o.apellidoNombre}
                                      </div>
                                      {o.dni && (
                                        <div className="text-[10px] text-slate-500 font-mono">
                                          DNI: {o.dni}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </td>
                            );
                          case 'plaza':
                            return (
                              <td key={col.key} className="py-3 px-4 font-mono font-bold text-indigo-700 dark:text-indigo-400 whitespace-nowrap">
                                {item.officers.map((o) => o.plaza).join(' / ')}
                              </td>
                            );
                          case 'juzgado':
                            return (
                              <td key={col.key} className="py-3 px-4 max-w-xs truncate text-slate-700 dark:text-slate-300">
                                {item.juzgado}
                              </td>
                            );
                          case 'labor':
                            return (
                              <td key={col.key} className="py-3 px-4 font-semibold text-teal-700 dark:text-teal-400">
                                {item.requerimiento}
                              </td>
                            );
                          case 'infTecnico':
                            return (
                              <td key={col.key} className="py-3 px-4 font-mono font-bold text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                                {infTecNro ? (
                                  onNavigate ? (
                                    <button
                                      type="button"
                                      onClick={() => onNavigate('informes_tecnicos')}
                                      className="hover:underline text-left"
                                      title="Ver en módulo Informes Técnicos"
                                    >
                                      N° {infTecNro}/{exp.anio}
                                    </button>
                                  ) : (
                                    `N° ${infTecNro}/${exp.anio}`
                                  )
                                ) : (
                                  '-'
                                )}
                              </td>
                            );
                          case 'estado':
                            return (
                              <td key={col.key} className="py-3 px-4 whitespace-nowrap">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  item.estado === 'Elevado'
                                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                                    : item.estado === 'Diligenciado'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                }`}>
                                  {item.estado}
                                </span>
                              </td>
                            );
                          case 'elevacion':
                            return (
                              <td key={col.key} className="py-3 px-4 whitespace-nowrap">
                                {item.isDelivered ? (
                                  <span className="text-emerald-700 dark:text-emerald-400 font-bold text-[11px] flex items-center gap-1">
                                    <CheckCircle className="w-3 h-3" />
                                    {item.fechaElevacion || 'Elevado'}
                                  </span>
                                ) : (
                                  <span className="text-amber-600 dark:text-amber-400 text-[11px]">
                                    No entregado
                                  </span>
                                )}
                              </td>
                            );
                          default:
                            return null;
                        }
                      })}

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setViewingDetailCase(exp)}
                            className="p-1.5 text-slate-500 hover:text-sky-600 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-950"
                            title="Ver Ficha Detallada"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {perms.canEdit && (
                            <button
                              onClick={() => {
                                setEditingExpediente(exp);
                                setIsFormOpen(true);
                              }}
                              className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950"
                              title="Editar Causa"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination Footer */}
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

      {/* Detail Modal for PPI Case */}
      {viewingDetailCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-sky-600" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Ficha Oficial de Causa PPI: Expte N° {viewingDetailCase.nroExpediente}/{viewingDetailCase.anio}
                </h3>
              </div>
              <button
                onClick={() => setViewingDetailCase(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              let c: ExpedienteCustomFields = {};
              try {
                c = viewingDetailCase.customFieldsJson ? JSON.parse(viewingDetailCase.customFieldsJson) : {};
              } catch {
                // ignore
              }

              const detailOfficers =
                Array.isArray(c.personalPolicialInvolucrado) && c.personalPolicialInvolucrado.length > 0
                  ? c.personalPolicialInvolucrado
                  : [{
                      jerarquia: c.ppiJerarquia || '',
                      plaza: c.ppiPlaza || '',
                      apellidoNombre: c.ppiApellidoNombre || '',
                      dni: c.ppiDni || '',
                      observaciones: c.ppiDetalles || ''
                    }];

              return (
                <div className="space-y-4 text-xs">
                  <div className="p-4 bg-sky-50 dark:bg-sky-950/40 rounded-xl border border-sky-200 dark:border-sky-800 space-y-3">
                    <span className="text-[10px] font-bold uppercase text-sky-900 dark:text-sky-300">
                      Datos del Personal Policial Involucrado ({detailOfficers.length})
                    </span>
                    {detailOfficers.map((officer, oIdx) => (
                      <div
                        key={oIdx}
                        className={oIdx > 0 ? 'pt-3 border-t border-sky-200 dark:border-sky-800 space-y-2' : 'space-y-2'}
                      >
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-semibold">
                          <div>
                            <span className="text-slate-400 block text-[10px]">Jerarquía:</span>
                            <span className="text-slate-800 dark:text-slate-200">{officer.jerarquia || '-'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Plaza / Legajo:</span>
                            <span className="font-mono text-sky-700 dark:text-sky-400 font-bold">{officer.plaza || '-'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Apellido y Nombre:</span>
                            <span className="text-slate-800 dark:text-slate-200">{officer.apellidoNombre || '-'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">DNI:</span>
                            <span className="font-mono text-slate-800 dark:text-slate-200">{officer.dni || 'S/D'}</span>
                          </div>
                        </div>

                        {officer.observaciones && (
                          <div className="pt-1">
                            <span className="text-slate-400 block text-[10px]">Observaciones del Efectivo / Sumario:</span>
                            <p className="text-slate-800 dark:text-slate-200 italic mt-0.5">{officer.observaciones}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Juzgado:</span>
                      <span className="font-semibold">{viewingDetailCase.juzgado}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Informe Técnico N°:</span>
                      <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                        {c.informeTecnicoNro || 'Pendiente de designación'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Tipo Requerimiento:</span>
                      <span className="font-bold text-teal-600">{viewingDetailCase.tipoRequerimiento}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Perito / Personal a Cargo:</span>
                      <span className="font-semibold">
                        {c.personalDiligenciamiento || c.personalACargo || viewingDetailCase.personalAsignado || 'Sin designar'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <span className="text-slate-400 block text-[10px] mb-1 font-bold">Carátula / Resumen Operativo:</span>
                    <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 whitespace-pre-wrap font-mono text-[11px]">
                      {viewingDetailCase.caratula || viewingDetailCase.observaciones}
                    </div>
                  </div>

                  <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
                    <button
                      onClick={() => setViewingDetailCase(null)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl"
                    >
                      Cerrar
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      <ExpedienteFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingExpediente(null);
        }}
        onSave={async (savedExp) => {
          if (savedExp.id ? !perms.canEdit : !perms.canCreate) return;
          const expToSave = {
            ...savedExp,
            delegacionId: savedExp.delegacionId || delegacionId || 1
          };
          await sgpManager.saveExpediente(expToSave);
          await onRefresh();
          setIsFormOpen(false);
          setEditingExpediente(null);
        }}
        initialData={editingExpediente}
        catalogs={catalogs}
        personalList={personalList}
        delegacionId={delegacionId}
        existingExpedientes={expedientes}
        institutionalConfig={institutionalConfig}
      />

      {zoomImage && (
        <AttachmentZoomModal
          isOpen={true}
          onClose={() => setZoomImage(null)}
          imageSrc={zoomImage.src}
          title={zoomImage.title}
        />
      )}

      {previewPdf && (
        <PdfPreviewModal
          isOpen={true}
          pdfBlob={previewPdf.blob}
          title={previewPdf.title}
          filename={previewPdf.filename}
          onClose={() => setPreviewPdf(null)}
        />
      )}

      <ConfigurableReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        title="Registro de Causas PPI (Personal Policial Involucrado)"
        subtitle={`Causas filtradas: ${filteredList.length} • ${metrics.totalOfficers} efectivos identificados`}
        filenameBase="SISDIF_Causas_PPI"
        sheetName="Causas PPI"
        config={institutionalConfig}
        fields={PPI_REPORT_FIELDS}
        rows={reportRows}
        chartSummary={reportChartSummary}
      />
    </div>
  );
};
