import React, { useState, useMemo } from 'react';
import {
  X,
  BookOpen,
  Search,
  Printer,
  FileSpreadsheet,
  Edit2,
  Trash2
} from 'lucide-react';
import { FolioRegistro, NumerarioSerie, InstitutionalConfig } from '../../types/sgp';
import { usePermissions } from '../../context/PermissionsContext';
import { TableColumnDef, TableColumnsSelector, useTableColumns } from '../common/TableColumnsSelector';
import { ConfigurableReportModal, ConfigurableReportField } from '../common/ConfigurableReportModal';
import { ConfirmDialog } from '../common/ConfirmDialog';

const LIBRO_FOLIOS_COLUMNS: TableColumnDef[] = [
  { key: 'numero', label: 'Folio', defaultVisible: true },
  { key: 'serie', label: 'Serie', defaultVisible: true },
  { key: 'caratula', label: 'Carátula / Código', defaultVisible: true },
  { key: 'tipoDocumento', label: 'Tipo Trámite', defaultVisible: true },
  { key: 'asunto', label: 'Asunto / Objeto', defaultVisible: true },
  { key: 'destinatario', label: 'Destinatario', defaultVisible: false },
  { key: 'solicitante', label: 'Iniciador', defaultVisible: false },
  { key: 'fecha', label: 'Fecha', defaultVisible: true }
];

interface LibroFoliosModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSerie: NumerarioSerie;
  allSeries: NumerarioSerie[];
  foliosActiveSerie: FolioRegistro[];
  allFolios: FolioRegistro[];
  config: InstitutionalConfig;
  canDelete?: boolean;
  onSelectFolio: (folio: FolioRegistro) => void;
  onDeleteFolio?: (id: number) => Promise<void>;
}

export const LibroFoliosModal: React.FC<LibroFoliosModalProps> = ({
  isOpen,
  onClose,
  activeSerie,
  allSeries,
  foliosActiveSerie,
  allFolios,
  config,
  canDelete = true,
  onSelectFolio,
  onDeleteFolio
}) => {
  const perms = usePermissions();
  const effectiveCanDelete = canDelete && perms.canDelete;
  const [viewScope, setViewScope] = useState<'ACTIVE' | 'ALL'>('ACTIVE');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTipo, setFilterTipo] = useState<string>('ALL');
  const [deleteTargetFolio, setDeleteTargetFolio] = useState<FolioRegistro | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);

  const colCfg = useTableColumns('libro_folios', LIBRO_FOLIOS_COLUMNS);

  const orderedDefs = useMemo(
    () => colCfg.orderedColumns.filter((c) => viewScope === 'ALL' || c.key !== 'serie'),
    [colCfg.orderedColumns, viewScope]
  );

  const activeVisibleColumns = useMemo(
    () => colCfg.orderedVisibleColumns.filter((c) => viewScope === 'ALL' || c.key !== 'serie'),
    [colCfg.orderedVisibleColumns, viewScope]
  );

  // Source list depending on scope
  const sourceFolios = viewScope === 'ACTIVE' ? foliosActiveSerie : allFolios;

  // Extract unique document types
  const docTypes = Array.from(new Set(sourceFolios.map(f => f.tipoDocumento).filter(Boolean)));

  // Filtered List
  const filtered = useMemo(() => {
    return sourceFolios.filter((f) => {
      if (filterTipo !== 'ALL' && f.tipoDocumento !== filterTipo) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const numMatch = f.numero.toString().includes(q);
        const caratulaMatch = (f.caratula || '').toLowerCase().includes(q);
        const asuntoMatch = (f.asunto || '').toLowerCase().includes(q);
        const destMatch = (f.destinatario || '').toLowerCase().includes(q);
        const solicMatch = (f.solicitante || '').toLowerCase().includes(q);
        return numMatch || caratulaMatch || asuntoMatch || destMatch || solicMatch;
      }
      return true;
    }).sort((a, b) => a.numero - b.numero);
  }, [sourceFolios, filterTipo, searchTerm]);

  const reportFields = useMemo<ConfigurableReportField[]>(() => {
    const base: ConfigurableReportField[] = [
      { key: 'numero', label: 'Folio N°', defaultVisible: true },
      ...(viewScope === 'ALL' ? [{ key: 'serie', label: 'Serie', defaultVisible: true }] : []),
      { key: 'caratula', label: 'Carátula / Código', defaultVisible: true },
      { key: 'tipoDocumento', label: 'Tipo Trámite', defaultVisible: true },
      { key: 'asunto', label: 'Asunto / Objeto', defaultVisible: true },
      { key: 'destinatario', label: 'Destinatario', defaultVisible: true },
      { key: 'solicitante', label: 'Iniciador', defaultVisible: false },
      { key: 'fecha', label: 'Fecha', defaultVisible: true },
      { key: 'observaciones', label: 'Observaciones', defaultVisible: false }
    ];
    return base;
  }, [viewScope]);

  const reportRows = useMemo(() => {
    return filtered.map((f) => {
      const serieObj = allSeries.find((s) => s.id === f.serieId);
      const serieName = serieObj ? `${serieObj.nombre} (${serieObj.prefijo})` : activeSerie.nombre;
      return {
        numero: `#${f.numero}`,
        serie: serieName,
        caratula: f.caratula || '-',
        tipoDocumento: f.tipoDocumento || '-',
        asunto: f.asunto || '-',
        destinatario: f.destinatario || '-',
        solicitante: f.solicitante || '-',
        fecha: f.fecha || '-',
        observaciones: f.observaciones || '-'
      };
    });
  }, [filtered, allSeries, activeSerie.nombre]);

  const reportChartSummary = useMemo(() => {
    const byTipo = new Map<string, number>();
    filtered.forEach((f) => {
      const t = f.tipoDocumento || 'Sin tipo';
      byTipo.set(t, (byTipo.get(t) || 0) + 1);
    });
    const sorted = Array.from(byTipo.entries()).sort((a, b) => b[1] - a[1]);
    return {
      donutTitle: 'Por Tipo de Trámite',
      donutCenterLabel: 'FOLIOS',
      donutItems: sorted.slice(0, 5).map(([label, value], i) => ({
        label,
        value,
        color: ['#2563EB', '#059669', '#D97706', '#7C3AED', '#0D9488'][i % 5]
      })),
      barsTitle: 'Distribución por Tipo',
      barsItems: sorted.slice(0, 6).map(([label, value]) => ({ label, value })),
      kpis: [
        { label: 'Folios Filtrados', value: filtered.length },
        { label: 'Tipos de Trámite', value: sorted.length }
      ]
    };
  }, [filtered]);

  if (!isOpen) return null;

  const handlePrint = () => {
    if (!perms.canExport) return;
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-5xl w-full p-6 shadow-2xl space-y-5 my-6 max-h-[92vh] flex flex-col">
        
        {/* Header - Hidden in Print */}
        <div className="print:hidden flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600/10 text-blue-600 rounded-xl">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Libro Oficial de Registro y Control de Folios
              </h3>
              <p className="text-xs text-slate-500">
                Planilla correlativa de trámites registrados, buscador y exportación oficial
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <TableColumnsSelector
              columns={orderedDefs}
              orderedColumns={orderedDefs}
              visibleKeys={colCfg.visibleKeys.filter((k) => viewScope === 'ALL' || k !== 'serie')}
              onToggle={colCfg.toggleColumn}
              onMoveColumn={colCfg.moveColumn}
              onReorderColumns={colCfg.reorderColumns}
              onResetPrincipales={colCfg.setPrincipales}
              onShowAll={colCfg.showAll}
              isUsingPrincipales={colCfg.isUsingPrincipales}
            />

            {perms.canExport && (
              <>
                <button
                  type="button"
                  onClick={() => setIsReportModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 rounded-xl transition-colors shadow-xs"
                  title="Configurar reporte en PDF, Excel, CSV o JSON con campos y vista previa"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Reportes (PDF / Excel)</span>
                </button>

                <button
                  onClick={handlePrint}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl transition-colors shadow-xs"
                  title="Imprimir libro de folios"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir</span>
                </button>
              </>
            )}

            <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scope Selector: Active Serie vs Unified - Hidden in Print */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Alcance:</span>
            <div className="flex items-center bg-white dark:bg-slate-900 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewScope('ACTIVE')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                  viewScope === 'ACTIVE'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Serie Actual: {activeSerie.nombre}
              </button>
              <button
                type="button"
                onClick={() => setViewScope('ALL')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                  viewScope === 'ALL'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Reporte General Unificado (Todas las Series)
              </button>
            </div>
          </div>

          {/* Search and Filter */}
          <div className="flex items-center gap-2 flex-1 max-w-md justify-end">
            <div className="relative w-full max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por N°, carátula, asunto..."
                className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>

            {docTypes.length > 0 && (
              <select
                value={filterTipo}
                onChange={(e) => setFilterTipo(e.target.value)}
                className="text-xs px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 font-medium"
              >
                <option value="ALL">Todos los Tipos</option>
                {docTypes.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Printable Official Header */}
        <div className="hidden print:block text-center border-b border-black pb-3 space-y-1">
          <h2 className="text-sm font-black uppercase tracking-wider">
            {config.policeForce || 'POLICÍA DE LA PROVINCIA DE FORMOSA'}
          </h2>
          <h3 className="text-xs font-bold uppercase">
            {config.subdivision || 'DIRECCIÓN GENERAL POLICÍA CIENTÍFICA'}
          </h3>
          <h4 className="text-sm font-bold text-blue-900 pt-1">
            LIBRO OFICIAL DE CONTROL DE NUMERARIO Y REGISTRO DE FOLIOS
          </h4>
          <p className="text-[10px] text-slate-600">
            {viewScope === 'ACTIVE' ? `Serie: ${activeSerie.nombre} (${activeSerie.prefijo})` : 'Reporte Unificado de Todas las Series'} • Total Folios Registrados: {filtered.length} • Emisión: {new Date().toLocaleDateString('es-AR')}
          </p>
        </div>

        {/* Records Table */}
        <div className="flex-1 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-2xl">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                {activeVisibleColumns.map((col) => (
                  <th
                    key={col.key}
                    className={`p-3 whitespace-nowrap ${
                      col.key === 'numero' ? 'w-16 text-center' : col.key === 'fecha' ? 'text-center' : ''
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
                <th className="p-3 text-right print:hidden whitespace-nowrap">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeVisibleColumns.length + 1}
                    className="p-8 text-center text-slate-400"
                  >
                    No se encontraron folios registrados bajo los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filtered.map((f) => {
                  const serieObj = allSeries.find(s => s.id === f.serieId);
                  const isRange = Boolean(f.rangoInicio && f.rangoFin && f.rangoInicio !== f.rangoFin);

                  return (
                    <tr
                      key={f.id}
                      onClick={() => onSelectFolio(f)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                    >
                      {activeVisibleColumns.map((col) => {
                        switch (col.key) {
                          case 'numero':
                            return (
                              <td key={col.key} className="p-3 font-mono font-black text-center text-blue-600 dark:text-blue-400 bg-blue-50/30 dark:bg-blue-950/20 tabular-nums whitespace-nowrap">
                                #{f.numero}
                              </td>
                            );
                          case 'serie':
                            return (
                              <td key={col.key} className="p-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                                  {serieObj?.prefijo || 'SERIE'}
                                </span>
                              </td>
                            );
                          case 'caratula':
                            return (
                              <td key={col.key} className="p-3 font-mono font-bold text-slate-900 dark:text-slate-200 whitespace-nowrap">
                                {f.caratula}
                                {isRange && (
                                  <span className="ml-1 text-[9px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 font-sans font-bold">
                                    Bloque
                                  </span>
                                )}
                              </td>
                            );
                          case 'tipoDocumento':
                            return (
                              <td key={col.key} className="p-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                {f.tipoDocumento}
                              </td>
                            );
                          case 'asunto':
                            return (
                              <td key={col.key} className="p-3 max-w-xs">
                                <div className="font-medium text-slate-900 dark:text-white line-clamp-2">
                                  {f.asunto}
                                </div>
                                {f.observaciones && (
                                  <div className="text-[10px] text-slate-400 italic line-clamp-1 mt-0.5">
                                    Obs: {f.observaciones}
                                  </div>
                                )}
                              </td>
                            );
                          case 'destinatario':
                            return (
                              <td key={col.key} className="p-3 font-medium text-slate-800 dark:text-slate-200 max-w-[140px] truncate" title={f.destinatario}>
                                {f.destinatario}
                              </td>
                            );
                          case 'solicitante':
                            return (
                              <td key={col.key} className="p-3 text-slate-600 dark:text-slate-400 max-w-[120px] truncate">
                                {f.solicitante || '-'}
                              </td>
                            );
                          case 'fecha':
                            return (
                              <td key={col.key} className="p-3 text-center whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-500">
                                {f.fecha}
                              </td>
                            );
                          default:
                            return null;
                        }
                      })}

                      <td className="p-3 text-right print:hidden whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {perms.canEdit && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectFolio(f);
                              }}
                              className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-lg transition-colors"
                              title="Ver / Modificar Folio"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {effectiveCanDelete && onDeleteFolio && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteTargetFolio(f);
                              }}
                              className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg transition-colors"
                              title="Eliminar / Liberar Folio"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Summary */}
        <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-200 dark:border-slate-800 print:hidden">
          <span>
            Mostrando <strong>{filtered.length}</strong> folios registrados.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl"
          >
            Cerrar
          </button>
        </div>

      </div>

      <ConfirmDialog
        isOpen={deleteTargetFolio !== null}
        title="Liberar / Eliminar Folio"
        message={
          deleteTargetFolio
            ? `¿Confirmar eliminación del registro del Folio N° ${deleteTargetFolio.numero} (${deleteTargetFolio.caratula})? El folio volverá a quedar libre.`
            : ''
        }
        confirmText="Sí, Liberar Folio"
        danger={true}
        onConfirm={async () => {
          if (deleteTargetFolio?.id && onDeleteFolio) {
            await onDeleteFolio(deleteTargetFolio.id);
          }
          setDeleteTargetFolio(null);
        }}
        onClose={() => setDeleteTargetFolio(null)}
      />

      <ConfigurableReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        title="Libro Oficial de Registro y Control de Folios"
        subtitle={`${viewScope === 'ACTIVE' ? `Serie ${activeSerie.nombre}` : 'Todas las Series'} • ${filtered.length} folios filtrados`}
        filenameBase="SISDIF_Libro_Folios"
        sheetName="Libro Folios"
        config={config}
        fields={reportFields}
        rows={reportRows}
        chartSummary={reportChartSummary}
      />
    </div>
  );
};
