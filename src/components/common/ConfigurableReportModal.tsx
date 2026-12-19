import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  FileText,
  FileSpreadsheet,
  FileCode2,
  Eye,
  Download,
  Layers,
  Compass,
  ArrowUp,
  ArrowDown,
  Check,
  BarChart3,
  GripVertical
} from 'lucide-react';
import { InstitutionalConfig } from '../../types/sgp';
import {
  generateDynamicTableReportDoc,
  SgpPaperSize,
  SgpOrientation
} from '../../utils/sgpPdfGenerator';
import {
  exportRowsToXlsx,
  exportRowsToCsv,
  exportRowsToJson,
  TabularColumnSpec,
  TabularSummaryItem
} from '../../utils/tabularExport';
import { PdfPreviewModal } from './PdfPreviewModal';

export type ReportOutputFormat = 'pdf' | 'xlsx' | 'csv' | 'json';

export interface ConfigurableReportField extends TabularColumnSpec {
  defaultVisible?: boolean;
}

export interface ConfigurableReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  filenameBase: string;
  sheetName?: string;
  config: InstitutionalConfig;
  fields: ConfigurableReportField[];
  rows: Record<string, unknown>[];
  defaultOrientation?: SgpOrientation;
  defaultFormat?: ReportOutputFormat;
  chartSummary?: {
    donutTitle?: string;
    donutCenterLabel?: string;
    donutItems?: { label: string; value: number; color?: string }[];
    barsTitle?: string;
    barsItems?: { label: string; value: number; color?: string }[];
    kpis?: TabularSummaryItem[];
  };
}

export const ConfigurableReportModal: React.FC<ConfigurableReportModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  filenameBase,
  sheetName = 'Reporte',
  config,
  fields,
  rows,
  defaultOrientation = 'landscape',
  defaultFormat = 'pdf',
  chartSummary
}) => {
  const [format, setFormat] = useState<ReportOutputFormat>(defaultFormat);
  const [paperSize, setPaperSize] = useState<SgpPaperSize>('a4');
  const [orientation, setOrientation] = useState<SgpOrientation>(defaultOrientation);
  const [incluirGraficos, setIncluirGraficos] = useState<boolean>(true);
  const [showInlinePreview, setShowInlinePreview] = useState<boolean>(false);

  const [orderedKeys, setOrderedKeys] = useState<string[]>(() => fields.map((f) => f.key));
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    fields.forEach((f) => {
      map[f.key] = f.defaultVisible !== false;
    });
    return map;
  });

  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // PDF Preview state
  const [pdfPreviewBlob, setPdfPreviewBlob] = useState<Blob | null>(null);
  const [isPdfPreviewOpen, setIsPdfPreviewOpen] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setOrderedKeys(fields.map((f) => f.key));
    const map: Record<string, boolean> = {};
    fields.forEach((f) => {
      map[f.key] = f.defaultVisible !== false;
    });
    setSelectedKeys(map);
    setFormat(defaultFormat);
    setOrientation(defaultOrientation);
    setShowInlinePreview(false);
    setPreviewError(null);
  }, [isOpen, fields, defaultFormat, defaultOrientation]);

  const fieldMap = useMemo(() => new Map(fields.map((f) => [f.key, f])), [fields]);

  const orderedFields = useMemo(
    () => orderedKeys.map((k) => fieldMap.get(k)).filter((f): f is ConfigurableReportField => Boolean(f)),
    [orderedKeys, fieldMap]
  );

  const activeColumns = useMemo(
    () => orderedFields.filter((f) => selectedKeys[f.key] !== false),
    [orderedFields, selectedKeys]
  );

  if (!isOpen) return null;

  const moveField = (key: string, dir: 'up' | 'down') => {
    setOrderedKeys((prev) => {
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

  const reorderField = (fromKey: string, toKey: string) => {
    if (!fromKey || !toKey || fromKey === toKey) return;
    setOrderedKeys((prev) => {
      const fromIdx = prev.indexOf(fromKey);
      const toIdx = prev.indexOf(toKey);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const toggleField = (key: string) => {
    const activeCount = Object.values(selectedKeys).filter(Boolean).length;
    if (selectedKeys[key] && activeCount <= 1) return;
    setSelectedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const dateStamp = new Date().toISOString().slice(0, 10);
  const fullFilename = `${filenameBase}_${dateStamp}`;

  const buildPdfDoc = (pSize = paperSize, pOrient = orientation) => {
    return generateDynamicTableReportDoc(config, {
      reportTitle: title,
      subtitle: subtitle || `${rows.length} registros incluidos`,
      columns: activeColumns,
      rows,
      incluirGraficos,
      paperSize: pSize,
      orientation: pOrient,
      donutTitle: chartSummary?.donutTitle,
      donutCenterLabel: chartSummary?.donutCenterLabel,
      donutItems: chartSummary?.donutItems,
      barsTitle: chartSummary?.barsTitle,
      barsItems: chartSummary?.barsItems,
      kpis: chartSummary?.kpis
    });
  };

  const handleOpenPreview = () => {
    setPreviewError(null);
    if (format === 'pdf') {
      try {
        const doc = buildPdfDoc();
        setPdfPreviewBlob(doc.output('blob'));
        setIsPdfPreviewOpen(true);
      } catch (err: any) {
        console.error('Error generando PDF para vista preliminar:', err);
        setPreviewError(err?.message || 'No se pudo generar la vista preliminar del PDF.');
      }
    } else {
      setShowInlinePreview((v) => !v);
    }
  };

  const handleDownload = async () => {
    setIsExporting(true);
    try {
      if (format === 'pdf') {
        const doc = buildPdfDoc();
        doc.save(`${fullFilename}.pdf`);
      } else if (format === 'xlsx') {
        const summaryItems: TabularSummaryItem[] | undefined = incluirGraficos
          ? [
              ...(chartSummary?.kpis || []),
              ...(chartSummary?.donutItems || []).map((d) => ({
                label: `${chartSummary?.donutTitle || 'Estado'}: ${d.label}`,
                value: d.value
              })),
              ...(chartSummary?.barsItems || []).map((b) => ({
                label: `${chartSummary?.barsTitle || 'Categoría'}: ${b.label}`,
                value: b.value
              }))
            ]
          : undefined;
        await exportRowsToXlsx({
          filename: fullFilename,
          sheetName,
          title,
          subtitle: subtitle || `${rows.length} registros`,
          columns: activeColumns,
          rows,
          summaryItems
        });
      } else if (format === 'csv') {
        exportRowsToCsv(fullFilename, activeColumns, rows);
      } else {
        exportRowsToJson(fullFilename, activeColumns, rows);
      }
      onClose();
    } finally {
      setIsExporting(false);
    }
  };

  const handleChangePreviewFormat = (newSize: SgpPaperSize, newOrient: SgpOrientation) => {
    setPaperSize(newSize);
    setOrientation(newOrient);
    const doc = buildPdfDoc(newSize, newOrient);
    setPdfPreviewBlob(doc.output('blob'));
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full p-5 sm:p-6 shadow-2xl space-y-4 my-6 max-h-[92vh] overflow-y-auto">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Configurar Reporte y Exportación
                </h3>
                <p className="text-xs text-slate-500">
                  {title} · {rows.length} registros filtrados disponibles
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-4 text-xs">
            {/* 1. Formato de Salida */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Formato de Archivo
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'pdf', label: 'PDF Oficial', icon: FileText },
                  { id: 'xlsx', label: 'Excel (.xlsx)', icon: FileSpreadsheet },
                  { id: 'csv', label: 'CSV (Planilla)', icon: FileSpreadsheet },
                  { id: 'json', label: 'JSON', icon: FileCode2 }
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = format === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormat(opt.id as ReportOutputFormat)}
                      className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-bold transition-all whitespace-nowrap ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Papel y Orientación (para PDF / Vista Impresa) */}
            {format === 'pdf' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                        onClick={() => setPaperSize(p.id as SgpPaperSize)}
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
                    <span>Orientación</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'landscape', label: 'Horizontal' },
                      { id: 'portrait', label: 'Vertical' }
                    ].map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setOrientation(o.id as SgpOrientation)}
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

            {/* 3. Datos a incluir y orden de columnas */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Datos a mostrar y orden de columnas ({activeColumns.length}/{fields.length})
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      const all: Record<string, boolean> = {};
                      fields.forEach((f) => { all[f.key] = true; });
                      setSelectedKeys(all);
                    }}
                    className="text-blue-600 dark:text-blue-400 font-bold hover:underline"
                  >
                    Marcar todos
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => {
                      setOrderedKeys(fields.map((f) => f.key));
                      const defaults: Record<string, boolean> = {};
                      fields.forEach((f) => { defaults[f.key] = f.defaultVisible !== false; });
                      setSelectedKeys(defaults);
                    }}
                    className="text-slate-500 hover:underline font-semibold"
                  >
                    Principales
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
                {orderedFields.map((col, idx) => {
                  const checked = selectedKeys[col.key] !== false;
                  const isDragging = dragKey === col.key;
                  const isDragOver = dragOverKey === col.key && dragKey !== col.key;

                  return (
                    <div
                      key={col.key}
                      draggable
                      onDragStart={(e) => {
                        setDragKey(col.key);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', col.key);
                      }}
                      onDragOver={(e) => {
                        if (!dragKey || dragKey === col.key) return;
                        e.preventDefault();
                        setDragOverKey(col.key);
                      }}
                      onDragLeave={() => setDragOverKey(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragKey && dragKey !== col.key) {
                          reorderField(dragKey, col.key);
                        }
                        setDragKey(null);
                        setDragOverKey(null);
                      }}
                      onDragEnd={() => {
                        setDragKey(null);
                        setDragOverKey(null);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                        checked
                          ? 'bg-white dark:bg-slate-900 border-blue-200 dark:border-blue-800 text-slate-900 dark:text-white font-semibold'
                          : 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-500'
                      } ${isDragging ? 'opacity-50' : ''} ${isDragOver ? 'ring-2 ring-blue-500' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleField(col.key)}
                        className="flex-1 flex items-center gap-2 min-w-0 text-left"
                      >
                        <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0 cursor-grab" />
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
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveField(col.key, 'up')}
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-blue-600 disabled:opacity-30"
                          title="Subir prioridad"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedFields.length - 1}
                          onClick={() => moveField(col.key, 'down')}
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-blue-600 disabled:opacity-30"
                          title="Bajar prioridad"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4. Gráficos Estadísticos */}
            {(format === 'pdf' || format === 'xlsx') && (
              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 cursor-pointer">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={incluirGraficos}
                    onChange={(e) => setIncluirGraficos(e.target.checked)}
                    className="rounded border-blue-400 text-blue-600 w-4 h-4"
                  />
                  <BarChart3 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
                    {format === 'pdf'
                      ? 'Incluir gráficos estadísticos y resumen visual en el PDF'
                      : 'Incluir hoja adicional de Resumen Estadístico en Excel'}
                  </span>
                </div>
              </label>
            )}

            {/* 5. Vista previa tabular para XLSX / CSV / JSON */}
            {showInlinePreview && format !== 'pdf' && (
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-950">
                <div className="px-3 py-2 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Vista Previa ({Math.min(rows.length, 15)} de {rows.length} registros · formato {format.toUpperCase()})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowInlinePreview(false)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Ocultar
                  </button>
                </div>
                {format === 'json' ? (
                  <pre className="p-3 text-[11px] font-mono overflow-x-auto max-h-56 text-slate-700 dark:text-slate-300">
                    {JSON.stringify(
                      rows.slice(0, 8).map((r) => {
                        const obj: Record<string, unknown> = {};
                        activeColumns.forEach((c) => { obj[c.label] = r[c.key] ?? ''; });
                        return obj;
                      }),
                      null,
                      2
                    )}
                  </pre>
                ) : (
                  <div className="overflow-x-auto max-h-56">
                    <table className="w-full text-left border-collapse text-[11px] no-card-stack">
                      <thead>
                        <tr className="bg-blue-900 text-white">
                          {activeColumns.map((c) => (
                            <th key={c.key} className="px-2.5 py-1.5 font-bold whitespace-nowrap border-r border-blue-800 last:border-r-0">
                              {c.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {rows.slice(0, 15).map((r, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-900">
                            {activeColumns.map((c) => (
                              <td key={c.key} className="px-2.5 py-1.5 text-slate-700 dark:text-slate-300 whitespace-nowrap max-w-[220px] truncate">
                                {String(r[c.key] ?? '-')}
                              </td>
                            ))}
                          </tr>
                        ))}
                        {rows.length === 0 && (
                          <tr>
                            <td colSpan={activeColumns.length} className="px-3 py-6 text-center text-slate-400 italic">
                              No hay registros para mostrar en la vista previa.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          {previewError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              {previewError}
            </div>
          )}

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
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
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-slate-800 hover:bg-slate-700 text-white transition-colors"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{format === 'pdf' ? 'Previsualizar PDF' : showInlinePreview ? 'Actualizar Vista Previa' : 'Vista Previa'}</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownload}
              className="flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>
                {isExporting
                  ? 'Generando...'
                  : `Descargar ${format === 'pdf' ? 'PDF' : format === 'xlsx' ? 'Excel' : format.toUpperCase()}`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {isPdfPreviewOpen && (
        <PdfPreviewModal
          isOpen={isPdfPreviewOpen}
          onClose={() => setIsPdfPreviewOpen(false)}
          title={title}
          pdfBlob={pdfPreviewBlob}
          filename={`${fullFilename}.pdf`}
          paperSize={paperSize}
          orientation={orientation}
          onChangeFormat={handleChangePreviewFormat}
        />
      )}
    </>
  );
};
