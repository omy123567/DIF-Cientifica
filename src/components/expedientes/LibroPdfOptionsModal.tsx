import React, { useState, useMemo } from 'react';
import {
  X,
  FileText,
  FileSpreadsheet,
  FileCode2,
  Calendar,
  Filter,
  Eye,
  Download,
  Hash,
  Layers,
  Compass,
  ArrowUp,
  ArrowDown,
  Check,
  GripVertical
} from 'lucide-react';
import { Expediente, InstitutionalConfig, ExpedienteCustomFields } from '../../types/sgp';
import { generateExpedientesLogbookDoc, SgpPaperSize, SgpOrientation } from '../../utils/sgpPdfGenerator';
import { exportRowsToXlsx, exportRowsToCsv, exportRowsToJson } from '../../utils/tabularExport';
import { PdfPreviewModal } from '../common/PdfPreviewModal';

interface LibroPdfOptionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  expedientes: Expediente[];
  config: InstitutionalConfig;
}

const LOGBOOK_FIELDS = [
  { key: 'expediente', label: 'Expediente/Año', defaultVisible: true },
  { key: 'fecha', label: 'Fecha Ingreso', defaultVisible: true },
  { key: 'oficio', label: 'Oficio/Año/Letra', defaultVisible: true },
  { key: 'juzgado', label: 'Juzgado / Fiscalía', defaultVisible: true },
  { key: 'dependencia', label: 'Dependencia', defaultVisible: true },
  { key: 'tipoReq', label: 'Requerimiento / Inf. Téc.', defaultVisible: true },
  { key: 'resumen', label: 'Resumen / Carátula', defaultVisible: true },
  { key: 'tarea', label: 'Diligenciamiento / Elevación', defaultVisible: true },
  { key: 'informeNro', label: 'N° Inf. Técnico', defaultVisible: false },
  { key: 'perito', label: 'Perito / Operador', defaultVisible: false },
  { key: 'estado', label: 'Estado Causa', defaultVisible: false }
];

export const LibroPdfOptionsModal: React.FC<LibroPdfOptionsModalProps> = ({
  isOpen,
  onClose,
  expedientes,
  config
}) => {
  const [outputFormat, setOutputFormat] = useState<'pdf' | 'xlsx' | 'csv' | 'json'>('pdf');
  const [periodo, setPeriodo] = useState<'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'YEAR' | 'CUSTOM'>('ALL');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [desdeNroExpediente, setDesdeNroExpediente] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<'ALL' | 'CON_OFICIO' | 'FALTA_OFICIO' | 'SOLO_PPI'>('ALL');
  const [conGraficos, setConGraficos] = useState<boolean>(true);
  const [paperSize, setPaperSize] = useState<SgpPaperSize>('a4');
  const [orientation, setOrientation] = useState<SgpOrientation>('landscape');
  const [showTabularPreview, setShowTabularPreview] = useState(false);

  const [columnOrder, setColumnOrder] = useState<string[]>(() => LOGBOOK_FIELDS.map((f) => f.key));
  const [columnsToInclude, setColumnsToInclude] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    LOGBOOK_FIELDS.forEach((f) => { init[f.key] = f.defaultVisible; });
    return init;
  });
  const [dragKey, setDragKey] = useState<string | null>(null);

  // Preview Modal state
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewFilename, setPreviewFilename] = useState('');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  // Filtered Expedientes for the Logbook
  const filteredExpedientes = useMemo(() => {
    return expedientes.filter((e) => {
      let custom: ExpedienteCustomFields = {};
      try {
        custom = e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {};
      } catch {
        // ignore
      }

      if (filtroTipo === 'CON_OFICIO' && custom.isFaltaOficio) return false;
      if (filtroTipo === 'FALTA_OFICIO' && !custom.isFaltaOficio) return false;
      if (filtroTipo === 'SOLO_PPI' && !custom.isPPI) return false;

      if (desdeNroExpediente.trim()) {
        const threshold = parseInt(desdeNroExpediente.trim().replace(/\D/g, ''), 10);
        if (!isNaN(threshold)) {
          const expNum = parseInt(String(e.nroExpediente ?? '').replace(/\D/g, ''), 10);
          if (!isNaN(expNum) && expNum < threshold) {
            return false;
          }
        }
      }

      if (periodo === 'ALL') return true;
      if (!e.fechaIngreso) return true;

      const parts = String(e.fechaIngreso).split('/');
      if (parts.length !== 3) return true;
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const y = parseInt(parts[2], 10);
      const date = new Date(y, m, d);
      const now = new Date();
      now.setHours(0, 0, 0, 0);

      if (periodo === 'TODAY') {
        return (
          date.getDate() === now.getDate() &&
          date.getMonth() === now.getMonth() &&
          date.getFullYear() === now.getFullYear()
        );
      }

      if (periodo === 'WEEK') {
        const diffDays = (now.getTime() - date.getTime()) / (1000 * 3600 * 24);
        return diffDays >= 0 && diffDays <= 7;
      }

      if (periodo === 'MONTH') {
        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      }

      if (periodo === 'YEAR') {
        return date.getFullYear() === (parseInt(String(e.anio ?? ''), 10) || now.getFullYear());
      }

      if (periodo === 'CUSTOM') {
        if (fechaDesde) {
          const [fy, fm, fd] = fechaDesde.split('-').map(Number);
          const fromDate = new Date(fy, fm - 1, fd);
          if (date < fromDate) return false;
        }
        if (fechaHasta) {
          const [ty, tm, td] = fechaHasta.split('-').map(Number);
          const toDate = new Date(ty, tm - 1, td, 23, 59, 59);
          if (date > toDate) return false;
        }
      }

      return true;
    });
  }, [expedientes, periodo, fechaDesde, fechaHasta, desdeNroExpediente, filtroTipo]);

  const orderedFields = useMemo(() => {
    const map = new Map(LOGBOOK_FIELDS.map((f) => [f.key, f]));
    return columnOrder.map((k) => map.get(k)).filter((f): f is typeof LOGBOOK_FIELDS[number] => Boolean(f));
  }, [columnOrder]);

  const activeTabularColumns = useMemo(
    () => orderedFields.filter((f) => columnsToInclude[f.key] !== false),
    [orderedFields, columnsToInclude]
  );

  const projectedRows = useMemo(() => {
    return filteredExpedientes.map((e) => {
      let custom: any = {};
      try {
        custom = e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {};
      } catch {}

      let oficioTexto = '-';
      if (custom.oficioNro) {
        oficioTexto = `${custom.oficioNro}/${custom.oficioAnio || e.anio || ''}/${custom.oficioLetras || 'S/L'}`;
      } else if (custom.oficioOrigen) {
        oficioTexto = custom.oficioOrigen;
      } else if (e.tipoOficio === 'Sin Oficio' || custom.isFaltaOficio) {
        oficioTexto = 'SIN OFICIO';
      } else {
        oficioTexto = e.tipoOficio || '-';
      }

      const perito = custom.personalDiligenciamiento || e.personalAsignado || '-';
      let tarea = '-';
      if (custom.tareaRealizada) tarea = custom.tareaRealizada;
      else if (e.estado === 'Elevado') tarea = `ELEVADO (${e.fechaElevacion || '-'})`;
      else if (e.estado === 'Diligenciado') tarea = `DILIGENCIADA (${perito})`;
      else tarea = `En trámite (${perito})`;

      return {
        expediente: `${e.nroExpediente || '-'}/${e.anio || '-'}`,
        fecha: e.fechaIngreso || '-',
        oficio: oficioTexto,
        juzgado: e.juzgado || '-',
        dependencia: e.dependenciaSolicitante || custom.dependenciaSolicitante || '-',
        tipoReq: [e.tipoRequerimiento || '-', custom.informeTecnicoNro ? `Inf. Téc. N° ${custom.informeTecnicoNro}` : ''].filter(Boolean).join(' · '),
        resumen: custom.resumen || e.caratula || '-',
        tarea,
        informeNro: custom.informeTecnicoNro || '-',
        perito,
        estado: e.estado || 'En Trámite'
      };
    });
  }, [filteredExpedientes]);

  if (!isOpen) return null;

  const moveCol = (key: string, dir: 'up' | 'down') => {
    setColumnOrder((prev) => {
      const idx = prev.indexOf(key);
      if (idx === -1) return prev;
      const target = dir === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const reorderCol = (fromKey: string, toKey: string) => {
    if (!fromKey || !toKey || fromKey === toKey) return;
    setColumnOrder((prev) => {
      const fromIdx = prev.indexOf(fromKey);
      const toIdx = prev.indexOf(toKey);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const getFilterTitle = () => {
    let t = 'Libro Oficial de Registro de Expedientes';
    if (periodo === 'TODAY') t += ' • Período Diario';
    else if (periodo === 'WEEK') t += ' • Período Semanal';
    else if (periodo === 'MONTH') t += ' • Período Mensual';
    else if (periodo === 'YEAR') t += ' • Período Anual';
    else if (periodo === 'CUSTOM') t += ` • Del ${fechaDesde || 'inicio'} al ${fechaHasta || 'cierre'}`;

    if (desdeNroExpediente.trim()) {
      t += ` (Desde Expte. N° ${desdeNroExpediente.trim()})`;
    }
    return t;
  };

  const buildDoc = (pSize = paperSize, pOrient = orientation) => {
    const title = getFilterTitle();
    return generateExpedientesLogbookDoc(config, filteredExpedientes, title, {
      paperSize: pSize,
      orientation: pOrient,
      visibleColumns: columnsToInclude,
      columnOrder,
      incluirGraficos: conGraficos
    });
  };

  const handleOpenPreview = () => {
    if (outputFormat === 'pdf') {
      const doc = buildDoc();
      const blob = doc.output('blob');
      setPreviewBlob(blob);
      setPreviewFilename(`SISDIF_Libro_Expedientes_${new Date().toISOString().slice(0, 10)}.pdf`);
      setIsPreviewOpen(true);
    } else {
      setShowTabularPreview((v) => !v);
    }
  };

  const handleDownloadDirect = async () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const baseName = `SISDIF_Libro_Expedientes_${dateStamp}`;
    if (outputFormat === 'pdf') {
      const doc = buildDoc();
      doc.save(`${baseName}.pdf`);
    } else if (outputFormat === 'xlsx') {
      await exportRowsToXlsx({
        filename: baseName,
        sheetName: 'Expedientes',
        title: getFilterTitle(),
        columns: activeTabularColumns,
        rows: projectedRows,
        summaryItems: conGraficos
          ? [
              { label: 'Total Expedientes', value: filteredExpedientes.length },
              {
                label: 'En Trámite / Iniciado',
                value: filteredExpedientes.filter((e) => e.estado === 'En Trámite' || e.estado === 'Iniciado').length
              },
              {
                label: 'Diligenciados / Elevados',
                value: filteredExpedientes.filter((e) => e.estado === 'Diligenciado' || e.estado === 'Elevado').length
              }
            ]
          : undefined
      });
    } else if (outputFormat === 'csv') {
      exportRowsToCsv(baseName, activeTabularColumns, projectedRows);
    } else {
      exportRowsToJson(baseName, activeTabularColumns, projectedRows);
    }
    onClose();
  };

  const handleChangePreviewFormat = (newSize: SgpPaperSize, newOrient: SgpOrientation) => {
    setPaperSize(newSize);
    setOrientation(newOrient);
    const doc = buildDoc(newSize, newOrient);
    setPreviewBlob(doc.output('blob'));
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 my-6 max-h-[92vh] overflow-y-auto">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-blue-100 dark:bg-blue-950/60 text-blue-600 rounded-xl">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Generar Reporte / Libro de Expedientes
                </h3>
                <p className="text-xs text-slate-500">
                  PDF o planilla, período, campos ordenables, gráficos, tamaño de papel y vista previa
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-4 text-xs">
            {/* 0. Formato de Salida */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Formato de Archivo
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'pdf', label: 'PDF Oficial', icon: FileText },
                  { id: 'xlsx', label: 'Excel (.xlsx)', icon: FileSpreadsheet },
                  { id: 'csv', label: 'CSV', icon: FileSpreadsheet },
                  { id: 'json', label: 'JSON', icon: FileCode2 }
                ].map((f) => {
                  const Icon = f.icon;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setOutputFormat(f.id as any)}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-bold transition-all ${
                        outputFormat === f.id
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{f.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 1. Selector de Tiempo / Período */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                <span>Período Temporal de la Vista</span>
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {[
                  { id: 'ALL', label: 'Todos' },
                  { id: 'TODAY', label: 'Hoy' },
                  { id: 'WEEK', label: 'Esta Semana' },
                  { id: 'MONTH', label: 'Este Mes' },
                  { id: 'YEAR', label: 'Este Año' },
                  { id: 'CUSTOM', label: 'Rango Fechas' }
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPeriodo(p.id as any)}
                    className={`py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all ${
                      periodo === p.id
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {periodo === 'CUSTOM' && (
                <div className="grid grid-cols-2 gap-3 mt-2.5 p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Desde Fecha:</label>
                    <input
                      type="date"
                      value={fechaDesde}
                      onChange={(e) => setFechaDesde(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Hasta Fecha:</label>
                    <input
                      type="date"
                      value={fechaHasta}
                      onChange={(e) => setFechaHasta(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 2. Filtro "Desde N° de Expediente" & Tipo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  <Hash className="w-3.5 h-3.5 text-blue-600" />
                  <span>Desde N° de Expediente</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Ej: 120..."
                    value={desdeNroExpediente}
                    onChange={(e) => setDesdeNroExpediente(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                  {desdeNroExpediente && (
                    <button
                      type="button"
                      onClick={() => setDesdeNroExpediente('')}
                      className="text-xs text-slate-400 hover:text-rose-500 px-1"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  <Filter className="w-3.5 h-3.5 text-blue-600" />
                  <span>Tipo de Actuaciones</span>
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {[
                    { id: 'ALL', label: 'Todos' },
                    { id: 'CON_OFICIO', label: 'Con Oficio' },
                    { id: 'FALTA_OFICIO', label: 'Sin Oficio' },
                    { id: 'SOLO_PPI', label: 'Solo PPI' }
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFiltroTipo(f.id as any)}
                      className={`py-1.5 px-1.5 text-[11px] font-bold rounded-lg transition-all ${
                        filtroTipo === f.id
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 4. Tamaño de Papel y Orientación */}
            {outputFormat === 'pdf' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    <Layers className="w-3.5 h-3.5 text-blue-600" />
                    <span>Tamaño de Papel</span>
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'a4', label: 'A4' },
                      { id: 'legal', label: 'Oficio' },
                      { id: 'letter', label: 'Carta' }
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPaperSize(p.id as any)}
                        className={`py-1.5 text-xs font-bold rounded-lg transition-all ${
                          paperSize === p.id
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    <Compass className="w-3.5 h-3.5 text-blue-600" />
                    <span>Orientación de Hoja</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'landscape', label: 'Horizontal (Recom.)' },
                      { id: 'portrait', label: 'Vertical' }
                    ].map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setOrientation(o.id as any)}
                        className={`py-1.5 text-xs font-bold rounded-lg transition-all ${
                          orientation === o.id
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Selector y Orden de Columnas */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Datos a mostrar y orden de columnas ({activeTabularColumns.length}/{LOGBOOK_FIELDS.length})
                </span>
                <div className="flex items-center gap-2 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      const allOn: Record<string, boolean> = {};
                      LOGBOOK_FIELDS.forEach((f) => { allOn[f.key] = true; });
                      setColumnsToInclude(allOn);
                    }}
                    className="text-blue-600 hover:underline font-semibold"
                  >
                    Marcar Todos
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => {
                      setColumnOrder(LOGBOOK_FIELDS.map((f) => f.key));
                      const minimal: Record<string, boolean> = {};
                      LOGBOOK_FIELDS.forEach((f) => { minimal[f.key] = f.defaultVisible; });
                      setColumnsToInclude(minimal);
                    }}
                    className="text-slate-500 hover:underline"
                  >
                    Por defecto
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-1">
                {orderedFields.map((col, idx) => {
                  const checked = columnsToInclude[col.key] !== false;
                  return (
                    <div
                      key={col.key}
                      draggable
                      onDragStart={(e) => {
                        setDragKey(col.key);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragKey && dragKey !== col.key) reorderCol(dragKey, col.key);
                        setDragKey(null);
                      }}
                      className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg border ${
                        checked
                          ? 'bg-white dark:bg-slate-900 border-blue-200 dark:border-blue-800 text-slate-900 dark:text-white font-semibold'
                          : 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const cnt = Object.values(columnsToInclude).filter(Boolean).length;
                          if (checked && cnt <= 1) return;
                          setColumnsToInclude((prev) => ({ ...prev, [col.key]: !checked }));
                        }}
                        className="flex-1 flex items-center gap-1.5 text-left min-w-0"
                      >
                        <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0 cursor-grab" />
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className="truncate text-[11px]">{col.label}</span>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveCol(col.key, 'up')}
                          className="p-0.5 text-slate-400 hover:text-blue-600 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedFields.length - 1}
                          onClick={() => moveCol(col.key, 'down')}
                          className="p-0.5 text-slate-400 hover:text-blue-600 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Opciones de Gráficos y Estadísticas */}
            {(outputFormat === 'pdf' || outputFormat === 'xlsx') && (
              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-blue-50/50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={conGraficos}
                  onChange={(e) => setConGraficos(e.target.checked)}
                  className="rounded border-blue-400 text-blue-600"
                />
                <span className="text-xs">
                  {outputFormat === 'pdf'
                    ? 'Incluir Resumen Gráfico / Estadístico en el PDF'
                    : 'Incluir hoja de Resumen Estadístico en Excel'}
                </span>
              </label>
            )}

            {/* Tabular preview for non-PDF */}
            {showTabularPreview && outputFormat !== 'pdf' && (
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-950">
                <div className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold">
                  Vista Previa ({Math.min(projectedRows.length, 10)} de {projectedRows.length} registros)
                </div>
                <div className="overflow-x-auto max-h-44">
                  <table className="w-full text-left border-collapse text-[11px] no-card-stack">
                    <thead>
                      <tr className="bg-blue-900 text-white">
                        {activeTabularColumns.map((c) => (
                          <th key={c.key} className="px-2 py-1 font-bold whitespace-nowrap">{c.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {projectedRows.slice(0, 10).map((r, i) => (
                        <tr key={i}>
                          {activeTabularColumns.map((c) => (
                            <td key={c.key} className="px-2 py-1 whitespace-nowrap max-w-[180px] truncate">
                              {String((r as any)[c.key] ?? '-')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Total Filtered Preview Counter */}
            <div className="p-3 bg-blue-50 dark:bg-blue-950/40 rounded-xl border border-blue-200 dark:border-blue-900/60 flex items-center justify-between">
              <span className="text-xs text-blue-900 dark:text-blue-300 font-medium">
                Expedientes listos para incluir en el reporte:
              </span>
              <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-800 px-2.5 py-0.5 rounded-lg border border-blue-200 dark:border-blue-800">
                {filteredExpedientes.length} expedientes
              </span>
            </div>
          </div>

          {/* Footer Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Cancelar
            </button>

            <button
              type="button"
              onClick={handleOpenPreview}
              className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-xl transition-all shadow-xs bg-slate-800 hover:bg-slate-700 text-white"
              title="Abrir vista preliminar antes de descargar"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Vista Preliminar</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadDirect}
              className="flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white rounded-xl shadow-md transition-all active:scale-95 bg-blue-600 hover:bg-blue-700"
            >
              <Download className="w-4 h-4" />
              <span>Descargar {outputFormat.toUpperCase()}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Embedded Document Preview Modal */}
      {isPreviewOpen && (
        <PdfPreviewModal
          isOpen={isPreviewOpen}
          onClose={() => setIsPreviewOpen(false)}
          title={getFilterTitle()}
          pdfBlob={previewBlob}
          filename={previewFilename}
          paperSize={paperSize}
          orientation={orientation}
          onChangeFormat={handleChangePreviewFormat}
        />
      )}
    </>
  );
};
