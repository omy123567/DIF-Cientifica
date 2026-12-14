import React, { useState, useRef, useMemo } from 'react';
import {
  Archive,
  Download,
  Upload,
  Database,
  FileJson,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  HardDrive,
  Trash2,
  Calendar,
  Layers,
  CheckSquare,
  Square,
  ShieldCheck,
  AlertCircle,
  X,
  Lock
} from 'lucide-react';
import { SgpBackupData } from '../../types/sgp';
import {
  exportSgpCopiaCompletaZip,
  importSgpCopiaCompletaZip,
  exportIndividualJson
} from '../../utils/sgpBackupZip';
import { saveAs } from 'file-saver';
import { sgpManager, db, apiFetch } from '../../db/dexieDb';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { usePermissions } from '../../context/PermissionsContext';
import {
  PeriodType,
  calculatePeriodRange,
  countRecordsInPeriod,
  extractPeriodBackup,
  EntitySelection,
  DEFAULT_ENTITY_SELECTION,
  toInputDateFormat
} from '../../utils/periodFilter';

interface BackupModuleProps {
  backupData: SgpBackupData;
  onRefresh: () => void;
}

type TabType = 'general' | 'vaciar_todo' | 'eliminar_periodo' | 'restaurar_periodo' | 'exportar_periodo' | 'gestion_tablas';

interface ClearAllOptions {
  clearExpedientes: boolean;
  clearElementos: boolean;
  clearPersonal: boolean;
  clearFolios: boolean;
  clearPersonas: boolean;
  clearLicencias: boolean;
  clearSeriesNumerario: boolean;
  clearDynamicCatalogs: boolean;
  clearDynamicFields: boolean;
  clearNavModulesConfig: boolean;
}

const DEFAULT_CLEAR_OPTIONS: ClearAllOptions = {
  clearExpedientes: true,
  clearElementos: true,
  clearPersonal: true,
  clearFolios: true,
  clearPersonas: true,
  clearLicencias: true,
  clearSeriesNumerario: false,
  clearDynamicCatalogs: false,
  clearDynamicFields: false,
  clearNavModulesConfig: false
};

export const BackupModule: React.FC<BackupModuleProps> = ({ backupData, onRefresh }) => {
  const perms = usePermissions();
  const canImport = perms.canCreate || perms.canEdit;
  const canDestructiveReset = perms.canResetCounters || perms.canDelete;

  const [activeTab, setActiveTab] = useState<TabType>('general');
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isPurging, setIsPurging] = useState(false);
  const [isRestoringPeriod, setIsRestoringPeriod] = useState(false);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ success: boolean; message: string } | null>(null);
  const [isConfirmResetOpen, setIsConfirmResetOpen] = useState(false);
  const [isConfirmRestorePeriodOpen, setIsConfirmRestorePeriodOpen] = useState(false);

  // File Inputs
  const fileInputZipRef = useRef<HTMLInputElement>(null);
  const fileInputJsonRef = useRef<HTMLInputElement>(null);
  const fileInputRestorePeriodRef = useRef<HTMLInputElement>(null);
  const singleTableInputRef = useRef<HTMLInputElement>(null);
  const [singleTableImportTarget, setSingleTableImportTarget] = useState<string | null>(null);
  const [singleTableClearTarget, setSingleTableClearTarget] = useState<{ id: string; name: string } | null>(null);
  const [singleTableClearPassword, setSingleTableClearPassword] = useState('');
  const [singleTableClearError, setSingleTableClearError] = useState<string | null>(null);
  const [isClearingSingleTable, setIsClearingSingleTable] = useState(false);

  // -------------------------------------------------------------
  // State for "Vaciar Todo (Iniciar Sistema Limpio)"
  // -------------------------------------------------------------
  const [showClearAllModal, setShowClearAllModal] = useState(false);
  const [clearAllConfirmText, setClearAllConfirmText] = useState('');
  const [clearAllPassword, setClearAllPassword] = useState('');
  const [clearAllError, setClearAllError] = useState<string | null>(null);
  const [autoBackupBeforeClear, setAutoBackupBeforeClear] = useState(true);
  const [clearOptions, setClearOptions] = useState<ClearAllOptions>({ ...DEFAULT_CLEAR_OPTIONS });

  const totalOperationalRecords = useMemo(() => {
    return (
      (backupData.expedientes?.length || 0) +
      (backupData.elementosPeritados?.length || 0) +
      (backupData.personal?.length || 0) +
      (backupData.foliosNumerario?.length || 0)
    );
  }, [backupData]);

  const selectedClearCount = useMemo(() => {
    let count = 0;
    if (clearOptions.clearExpedientes) count += backupData.expedientes?.length || 0;
    if (clearOptions.clearElementos) count += backupData.elementosPeritados?.length || 0;
    if (clearOptions.clearPersonal) count += backupData.personal?.length || 0;
    if (clearOptions.clearFolios) count += backupData.foliosNumerario?.length || 0;
    if (clearOptions.clearDynamicCatalogs) count += backupData.dynamicCatalogs?.length || 0;
    if (clearOptions.clearDynamicFields) count += backupData.dynamicFields?.length || 0;
    return count;
  }, [backupData, clearOptions]);

  // -------------------------------------------------------------
  // State for "Eliminar por Período"
  // -------------------------------------------------------------
  const [purgePeriod, setPurgePeriod] = useState<PeriodType>('mes');
  const [purgeCustomStart, setPurgeCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toInputDateFormat(d);
  });
  const [purgeCustomEnd, setPurgeCustomEnd] = useState<string>(() => toInputDateFormat(new Date()));
  const [purgeEntities, setPurgeEntities] = useState<EntitySelection>({ ...DEFAULT_ENTITY_SELECTION });
  const [autoBackupBeforePurge, setAutoBackupBeforePurge] = useState(true);
  const [showPurgeConfirmModal, setShowPurgeConfirmModal] = useState(false);
  const [purgeConfirmationText, setPurgeConfirmationText] = useState('');
  const [purgePassword, setPurgePassword] = useState('');
  const [purgeError, setPurgeError] = useState<string | null>(null);

  const purgeRange = useMemo(() => {
    return calculatePeriodRange(purgePeriod, purgeCustomStart, purgeCustomEnd);
  }, [purgePeriod, purgeCustomStart, purgeCustomEnd]);

  const purgeCounts = useMemo(() => {
    return countRecordsInPeriod(backupData, purgeRange, purgeEntities);
  }, [backupData, purgeRange, purgeEntities]);

  // -------------------------------------------------------------
  // State for "Restaurar por Período"
  // -------------------------------------------------------------
  const [restoreFileParsed, setRestoreFileParsed] = useState<Partial<SgpBackupData> | null>(null);
  const [restoreFileName, setRestoreFileName] = useState<string>('');
  const [restorePeriodType, setRestorePeriodType] = useState<PeriodType | 'todo'>('mes');
  const [restoreCustomStart, setRestoreCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toInputDateFormat(d);
  });
  const [restoreCustomEnd, setRestoreCustomEnd] = useState<string>(() => toInputDateFormat(new Date()));
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoreEntities] = useState<EntitySelection>({ ...DEFAULT_ENTITY_SELECTION });

  const restoreRange = useMemo(() => {
    if (restorePeriodType === 'todo') {
      return {
        type: 'personalizado' as PeriodType,
        startDate: new Date(1970, 0, 1),
        endDate: new Date(2100, 11, 31),
        startStr: '1970-01-01',
        endStr: '2100-12-31',
        label: 'Todos los Registros del Archivo'
      };
    }
    return calculatePeriodRange(restorePeriodType, restoreCustomStart, restoreCustomEnd);
  }, [restorePeriodType, restoreCustomStart, restoreCustomEnd]);

  const restoreCounts = useMemo(() => {
    if (!restoreFileParsed) return null;
    return countRecordsInPeriod(restoreFileParsed, restoreRange, restoreEntities);
  }, [restoreFileParsed, restoreRange, restoreEntities]);

  // -------------------------------------------------------------
  // State for "Exportar por Período"
  // -------------------------------------------------------------
  const [exportPeriodType, setExportPeriodType] = useState<PeriodType>('mes');
  const [exportCustomStart, setExportCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toInputDateFormat(d);
  });
  const [exportCustomEnd, setExportCustomEnd] = useState<string>(() => toInputDateFormat(new Date()));
  const [exportEntities] = useState<EntitySelection>({ ...DEFAULT_ENTITY_SELECTION });

  const exportRange = useMemo(() => {
    return calculatePeriodRange(exportPeriodType, exportCustomStart, exportCustomEnd);
  }, [exportPeriodType, exportCustomStart, exportCustomEnd]);

  const exportCounts = useMemo(() => {
    return countRecordsInPeriod(backupData, exportRange, exportEntities);
  }, [backupData, exportRange, exportEntities]);

  // -------------------------------------------------------------
  // Handlers for General Tab
  // -------------------------------------------------------------
  const handleExportZip = async () => {
    if (!perms.canExport) return;
    setIsExportingZip(true);
    try {
      await exportSgpCopiaCompletaZip();
      setStatusMessage({ success: true, message: 'Copia Completa SISDIF_CopiaCompleta.zip generada exitosamente.' });
    } catch (err: any) {
      setStatusMessage({ success: false, message: `Error al generar ZIP: ${err.message}` });
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleExportSingleJson = () => {
    if (!perms.canExport) return;
    const jsonStr = JSON.stringify(backupData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const filename = `sisdif_backup_completo_${new Date().toISOString().slice(0, 10)}.json`;
    saveAs(blob, filename);
    setStatusMessage({ success: true, message: `Archivo ${filename} descargado exitosamente.` });
  };

  const handleFileZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canImport) return;
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setStatusMessage(null);
    const result = await importSgpCopiaCompletaZip(file);
    setIsImporting(false);
    setStatusMessage(result);
    if (result.success) {
      onRefresh();
    }
    if (fileInputZipRef.current) fileInputZipRef.current.value = '';
  };

  const handleFileJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canImport) return;
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed: SgpBackupData = JSON.parse(text);
      if (!Array.isArray(parsed.personal) || !Array.isArray(parsed.expedientes)) {
        throw new Error('Estructura de JSON inválida. Debe contener tablas de personal y expedientes.');
      }
      await sgpManager.restoreBackupData(parsed);
      setStatusMessage({
        success: true,
        message: 'Base de datos "backup_data.json" restaurada exitosamente.'
      });
      onRefresh();
    } catch (err: any) {
      setStatusMessage({
        success: false,
        message: `Error al restaurar JSON: ${err.message}`
      });
    } finally {
      setIsImporting(false);
      if (fileInputJsonRef.current) fileInputJsonRef.current.value = '';
    }
  };

  const handleFactoryReset = async () => {
    if (!canDestructiveReset) return;
    await sgpManager.seedInitial();
    onRefresh();
    setStatusMessage({
      success: true,
      message: 'Base de datos restablecida a los valores iniciales de prueba.'
    });
  };

  // -------------------------------------------------------------
  // Handlers for "Vaciar Todo (Iniciar Sistema Limpio)"
  // -------------------------------------------------------------
  const toggleClearOption = (key: keyof ClearAllOptions) => {
    setClearOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllClearOptions = (val: boolean) => {
    setClearOptions({
      clearExpedientes: val,
      clearElementos: val,
      clearPersonal: val,
      clearFolios: val,
      clearPersonas: val,
      clearLicencias: val,
      clearSeriesNumerario: val,
      clearDynamicCatalogs: val,
      clearDynamicFields: val,
      clearNavModulesConfig: val
    });
  };

  const handleInitiateClearAll = () => {
    if (!canDestructiveReset) return;
    if (selectedClearCount === 0) {
      setStatusMessage({ success: false, message: 'No hay módulos seleccionados o los registros ya están en 0.' });
      return;
    }
    setClearAllConfirmText('');
    setClearAllPassword('');
    setClearAllError(null);
    setShowClearAllModal(true);
  };

  const handleExecuteClearAll = async () => {
    if (!canDestructiveReset) return;
    setClearAllError(null);
    if (clearAllConfirmText.trim().toUpperCase() !== 'ELIMINAR TODO') {
      setClearAllError('Debe escribir exactamente "ELIMINAR TODO" para confirmar el vaciado del sistema.');
      return;
    }
    if (!clearAllPassword.trim()) {
      setClearAllError('Debe ingresar su contraseña actual para autorizar esta operación crítica.');
      return;
    }

    setIsClearingAll(true);
    setStatusMessage(null);

    try {
      if (autoBackupBeforeClear) {
        const jsonStr = JSON.stringify(backupData, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const dateStr = new Date().toISOString().slice(0, 10);
        saveAs(blob, `sisdif_copia_seguridad_completa_previa_vaciado_${dateStr}.json`);
      }

      await sgpManager.clearAllData(clearOptions, clearAllPassword);

      setShowClearAllModal(false);
      setClearAllPassword('');
      setStatusMessage({
        success: true,
        message: `Base de datos vaciada con éxito (${selectedClearCount} registros eliminados). El sistema está completamente limpio para cargar sus propios datos reales.`
      });

      onRefresh();
    } catch (err: any) {
      setClearAllError(err.message || 'Error al vaciar los datos.');
    } finally {
      setIsClearingAll(false);
    }
  };

  // -------------------------------------------------------------
  // Handlers for "Eliminar por Período"
  // -------------------------------------------------------------
  const togglePurgeEntity = (key: keyof EntitySelection) => {
    setPurgeEntities((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllPurgeEntities = (value: boolean) => {
    setPurgeEntities({
      expedientes: value,
      elementosPeritados: value,
      foliosNumerario: value
    });
  };

  const handleInitiatePurge = () => {
    if (!canDestructiveReset) return;
    if (purgeCounts.total === 0) {
      setStatusMessage({ success: false, message: 'No hay registros coincidentes para el período y módulos seleccionados.' });
      return;
    }
    setPurgeConfirmationText('');
    setPurgePassword('');
    setPurgeError(null);
    setShowPurgeConfirmModal(true);
  };

  const handleExecutePurge = async () => {
    if (!canDestructiveReset) return;
    setPurgeError(null);
    if (purgeConfirmationText.trim().toUpperCase() !== 'CONFIRMAR') {
      setPurgeError('Debe escribir exactamente "CONFIRMAR" para ejecutar la depuración.');
      return;
    }
    if (!purgePassword.trim()) {
      setPurgeError('Debe ingresar su contraseña actual para confirmar la depuración.');
      return;
    }

    setIsPurging(true);
    setStatusMessage(null);

    try {
      if (autoBackupBeforePurge) {
        const safetyBackup = extractPeriodBackup(backupData, purgeRange, purgeEntities);
        const jsonStr = JSON.stringify(safetyBackup, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const dateStr = new Date().toISOString().slice(0, 10);
        saveAs(blob, `resguardo_seguridad_previo_purga_${purgePeriod}_${dateStr}.json`);
      }

      const result = await sgpManager.purgeDataByPeriod(purgeRange, purgeEntities, backupData.delegacionId, purgePassword);

      setShowPurgeConfirmModal(false);
      setPurgePassword('');
      setStatusMessage({
        success: true,
        message: `Depuración completada con éxito. Se eliminaron ${result.total} registros correspondientes a: ${purgeRange.label}.`
      });

      onRefresh();
    } catch (err: any) {
      setPurgeError(err.message || 'Error al depurar registros del período.');
    } finally {
      setIsPurging(false);
    }
  };

  // -------------------------------------------------------------
  // Handlers for "Restaurar por Período"
  // -------------------------------------------------------------
  const handleFileForPeriodRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canImport) return;
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('El archivo no contiene un JSON válido.');
      }
      setRestoreFileParsed(parsed);
      setRestoreFileName(file.name);
      setStatusMessage({
        success: true,
        message: `Archivo "${file.name}" cargado. Seleccione el período y módulos para restaurar.`
      });
    } catch (err: any) {
      setStatusMessage({
        success: false,
        message: `Error al leer archivo de respaldo: ${err.message}`
      });
    }
  };

  const handleExecuteRestorePeriod = () => {
    if (!canImport) return;
    if (!restoreFileParsed) {
      setStatusMessage({ success: false, message: 'Debe cargar primero un archivo de respaldo JSON.' });
      return;
    }

    if (!restoreCounts || restoreCounts.total === 0) {
      setStatusMessage({ success: false, message: 'No se encontraron registros en el archivo para el período seleccionado.' });
      return;
    }

    setIsConfirmRestorePeriodOpen(true);
  };

  const executeConfirmedRestorePeriod = async () => {
    if (!canImport || !restoreFileParsed || !restoreCounts) return;
    setIsRestoringPeriod(true);
    setStatusMessage(null);

    try {
      const result = await sgpManager.restoreDataByPeriod(
        restoreFileParsed,
        restoreRange,
        restoreEntities,
        restoreMode,
        backupData.delegacionId
      );

      setStatusMessage({
        success: true,
        message: `Restauración por período finalizada. Se incorporaron ${result.total} registros para el período ${restoreRange.label}.`
      });

      onRefresh();
    } catch (err: any) {
      setStatusMessage({
        success: false,
        message: `Error durante la restauración: ${err.message}`
      });
    } finally {
      setIsRestoringPeriod(false);
    }
  };

  // -------------------------------------------------------------
  // Handlers for "Exportar por Período"
  // -------------------------------------------------------------
  const handleExecuteExportPeriod = () => {
    if (!perms.canExport) return;
    if (exportCounts.total === 0) {
      setStatusMessage({ success: false, message: 'No hay registros coincidentes para el período seleccionado.' });
      return;
    }

    const periodData = extractPeriodBackup(backupData, exportRange, exportEntities);
    const jsonStr = JSON.stringify(periodData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const filename = `sisdif_respaldo_${exportPeriodType}_${exportRange.startStr}_al_${exportRange.endStr}.json`;
    saveAs(blob, filename);

    setStatusMessage({
      success: true,
      message: `Copia liviana descargada: ${filename} (${exportCounts.total} registros).`
    });
  };

  // -------------------------------------------------------------
  // Handler for single-table wipe (Tab 6) with password verification
  // -------------------------------------------------------------
  const handleExecuteSingleTableClear = async () => {
    if (!canDestructiveReset || !singleTableClearTarget) return;
    setSingleTableClearError(null);
    if (!singleTableClearPassword.trim()) {
      setSingleTableClearError('Debe ingresar su contraseña actual para confirmar el vaciado de la tabla.');
      return;
    }

    setIsClearingSingleTable(true);
    try {
      const tblId = singleTableClearTarget.id;
      const res = await apiFetch('/api/maintenance/clear-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmPassword: singleTableClearPassword,
          clearExpedientes: tblId === 'expedientes',
          clearElementos: tblId === 'elementosPeritados',
          clearPersonal: tblId === 'personal',
          clearFolios: tblId === 'foliosNumerario',
          clearPersonas: tblId === 'personas',
          clearLicencias: tblId === 'licencias',
          clearSeriesNumerario: tblId === 'seriesNumerario',
          clearDynamicCatalogs: tblId === 'dynamicCatalogs',
          clearDynamicFields: tblId === 'dynamicFields'
        })
      });
      const resBody = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(resBody.error || 'No se pudo vaciar la tabla en el servidor.');
      }

      const table = (db as any)[tblId];
      if (table) await table.clear();
      sgpManager.notify();
      onRefresh();
      setStatusMessage({
        success: true,
        message: `Tabla "${singleTableClearTarget.name}" vaciada con éxito.`
      });
      setSingleTableClearTarget(null);
      setSingleTableClearPassword('');
    } catch (err: any) {
      setSingleTableClearError(err.message || 'Error al vaciar tabla.');
    } finally {
      setIsClearingSingleTable(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Archive className="w-6 h-6 text-blue-600 shrink-0" />
            <span>Configuración: Centro de Respaldos y Gestión de Datos</span>
          </h1>
          <p className="text-xs text-slate-500">
            Administración completa de datos S.I.S.D.I.F.: respaldos completos (ZIP/JSON), depuración por períodos y vaciado total para iniciar con datos reales propios.
          </p>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          onClick={() => setActiveTab('general')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'general'
              ? 'bg-blue-600 text-white shadow-xs shadow-blue-500/30'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>Respaldos Globales (ZIP / JSON)</span>
        </button>

        {canDestructiveReset && (
          <button
            onClick={() => setActiveTab('vaciar_todo')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'vaciar_todo'
                ? 'bg-red-600 text-white shadow-xs shadow-red-500/30 ring-2 ring-red-500/20'
                : 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 bg-red-50/50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40'
            }`}
          >
            <Trash2 className="w-4 h-4 text-red-500" />
            <span>Vaciar Todo (Iniciar Sistema Limpio)</span>
          </button>
        )}

        {canDestructiveReset && (
          <button
            onClick={() => setActiveTab('eliminar_periodo')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'eliminar_periodo'
                ? 'bg-rose-600 text-white shadow-xs shadow-rose-500/30'
                : 'text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Eliminar por Período</span>
          </button>
        )}

        {canImport && (
          <button
            onClick={() => setActiveTab('restaurar_periodo')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'restaurar_periodo'
                ? 'bg-emerald-600 text-white shadow-xs shadow-emerald-500/30'
                : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
            }`}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Restaurar Datos por Período</span>
          </button>
        )}

        {perms.canExport && (
          <button
            onClick={() => setActiveTab('exportar_periodo')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'exportar_periodo'
                ? 'bg-indigo-600 text-white shadow-xs shadow-indigo-500/30'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>Exportar Respaldo Parcial</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab('gestion_tablas')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'gestion_tablas'
              ? 'bg-purple-600 text-white shadow-xs shadow-purple-500/30'
              : 'text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Gestión Granular de Tablas</span>
        </button>
      </div>

      {/* Global Status Banner */}
      {statusMessage && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-center justify-between gap-3 animate-fadeIn ${
            statusMessage.success
              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200'
              : 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.success ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertTriangle className="w-5 h-5 shrink-0" />}
            <span className="font-medium">{statusMessage.message}</span>
          </div>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-xs font-bold underline opacity-70 hover:opacity-100"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB: VACIAR TODO (INICIAR SISTEMA LIMPIO) */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'vaciar_todo' && canDestructiveReset && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border-2 border-red-200 dark:border-red-900/50 shadow-xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-red-100 dark:border-red-900/30 pb-5">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-950/80 flex items-center justify-center text-red-600 shrink-0 ring-4 ring-red-50 dark:ring-red-950/40">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Vaciar Todo el Sistema (Iniciar con Datos Reales Propios)</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Elimina todos los datos de prueba y registros precargados dejando los contadores en 0 para ingresar expedientes, elementos peritados y legajos institucionales.
                  </p>
                </div>
              </div>

              <div className="px-4 py-2 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl text-right">
                <span className="text-[10px] uppercase font-bold text-red-600 dark:text-red-400 block">Registros Actuales Cargados</span>
                <span className="text-xl font-black font-mono text-red-700 dark:text-red-300">{totalOperationalRecords}</span>
              </div>
            </div>

            {/* Step 1: Respaldo Preventivo */}
            <div className="p-5 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-2xl space-y-3">
              <div className="flex items-center gap-2 text-blue-900 dark:text-blue-300 font-bold text-sm">
                <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>Paso 1: Copia de Seguridad Preventiva (Recomendado)</span>
              </div>
              <p className="text-xs text-blue-800 dark:text-blue-300/80 leading-relaxed">
                Antes de vaciar el sistema, le recomendamos descargar una copia de seguridad completa con todos los datos actuales. Podrá restaurarla en cualquier momento si lo necesita.
              </p>

              {perms.canExport && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleExportSingleJson}
                    className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-50 text-xs font-bold rounded-xl transition-all shadow-xs"
                  >
                    <Download className="w-4 h-4 text-emerald-600" />
                    <span>Descargar Copia Completa (JSON)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportZip}
                    disabled={isExportingZip}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all shadow-xs disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>{isExportingZip ? 'Generando ZIP...' : 'Descargar ZIP con Adjuntos'}</span>
                  </button>
                </div>
              )}

              <div className="pt-2 border-t border-blue-200/60 dark:border-blue-900/40">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoBackupBeforeClear}
                    onChange={(e) => setAutoBackupBeforeClear(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded-sm"
                  />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Generar y descargar automáticamente copia de seguridad completa antes de vaciar la base de datos
                  </span>
                </label>
              </div>
            </div>

            {/* Step 2: Selección de Módulos a Vaciar */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  Paso 2: Módulos a Vaciar (Seleccione los datos que desea poner a cero):
                </label>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setAllClearOptions(true)}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    Seleccionar Todos
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">•</span>
                  <button
                    onClick={() => setAllClearOptions(false)}
                    className="text-[11px] font-bold text-slate-500 hover:underline"
                  >
                    Deseleccionar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { key: 'clearExpedientes' as const, label: 'Expedientes & Evidencias', count: backupData.expedientes?.length || 0, desc: 'Causas judiciales, informes técnicos y elevaciones' },
                  { key: 'clearElementos' as const, label: 'Elementos Peritados', count: backupData.elementosPeritados?.length || 0, desc: 'Dispositivos informáticos, IMEI, serie y pericias' },
                  { key: 'clearPersonal' as const, label: 'Personal & Legajos', count: backupData.personal?.length || 0, desc: 'Efectivos policiales registrados' },
                  { key: 'clearFolios' as const, label: 'Numerario & Folios', count: backupData.foliosNumerario?.length || 0, desc: 'Folios y asignaciones de numerario' },
                  { key: 'clearSeriesNumerario' as const, label: 'Series de Numerario (Tipos de Folios)', count: 5, desc: 'Reiniciar series creadas a valores por defecto' },
                  { key: 'clearDynamicCatalogs' as const, label: 'Catálogos Dinámicos', count: backupData.dynamicCatalogs?.length || 0, desc: 'Requerimientos, marcas, elementos y juzgados' },
                  { key: 'clearDynamicFields' as const, label: 'Campos Dinámicos Personalizados', count: backupData.dynamicFields?.length || 0, desc: 'Metadatos agregados por usuario' },
                  { key: 'clearNavModulesConfig' as const, label: 'Estructura de Módulos & Carpetas', count: 1, desc: 'Restablecer orden y carpetas de navegación' }
                ].map((item) => {
                  const isChecked = clearOptions[item.key];
                  return (
                    <div
                      key={item.key}
                      onClick={() => toggleClearOption(item.key)}
                      className={`p-3.5 rounded-2xl border cursor-pointer select-none transition-all flex items-start justify-between gap-3 ${
                        isChecked
                          ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 text-slate-900 dark:text-white ring-1 ring-red-400/20'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-slate-400'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="mt-0.5">
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-red-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                        </div>
                        <div>
                          <span className="text-xs font-bold block">{item.label}</span>
                          <span className="text-[10px] text-slate-500 block">{item.desc}</span>
                        </div>
                      </div>
                      <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-md shrink-0 ${
                        item.count > 0 ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}>
                        {item.count}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 bg-slate-100 dark:bg-slate-800/80 rounded-xl text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Nota de Seguridad:</strong> Su usuario administrador, contraseñas, roles de acceso y categorías de catálogos base se mantendrán intactos para que pueda seguir administrando el sistema.
                </span>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-slate-950 text-white rounded-2xl border border-slate-800">
              <div>
                <span className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                  Total a Vaciar:
                </span>
                <span className="text-base font-black font-mono text-red-400">
                  {selectedClearCount} registros seleccionados para eliminar
                </span>
              </div>

              <button
                type="button"
                onClick={handleInitiateClearAll}
                disabled={isClearingAll || selectedClearCount === 0}
                className="flex items-center justify-center gap-2 px-6 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-black text-xs shadow-lg shadow-red-950/60 transition-all active:scale-95 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isClearingAll ? 'Vaciando Base de Datos...' : `Vaciar Todos los Datos (${selectedClearCount} registros)`}</span>
              </button>
            </div>
          </div>

          {/* Modal de Confirmación de Vaciado */}
          {showClearAllModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-fadeIn">
              <div className="bg-white dark:bg-slate-900 border-2 border-red-500 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-5">
                <div className="flex items-center gap-3 text-red-600">
                  <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-950/80 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-6 h-6 text-red-600" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      Confirmar Vaciado Total de la Base de Datos
                    </h3>
                    <span className="text-xs text-red-600 font-bold uppercase tracking-wider">
                      Acción irreversible de puesta a cero
                    </span>
                  </div>
                </div>

                <div className="p-4 bg-red-50/80 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-2xl text-xs text-red-950 dark:text-red-200 space-y-2">
                  <p>
                    Está a punto de eliminar <strong>{selectedClearCount} registros cargados</strong> del sistema (expedientes, elementos peritados, personal, folios, etc.) para comenzar desde cero con sus propios datos reales.
                  </p>
                  {autoBackupBeforeClear && (
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold pt-1">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Se generará y descargará automáticamente un archivo JSON con la copia completa antes de vaciar.</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Escriba exactamente <span className="font-mono text-red-600 font-black">ELIMINAR TODO</span> para confirmar:
                  </label>
                  <input
                    type="text"
                    value={clearAllConfirmText}
                    onChange={(e) => setClearAllConfirmText(e.target.value)}
                    placeholder="ELIMINAR TODO"
                    className="w-full px-4 py-2.5 text-sm font-mono uppercase bg-slate-100 dark:bg-slate-800 border-2 border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:border-red-500 focus:outline-hidden"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-red-500" />
                    <span>Confirme con su contraseña actual:</span>
                  </label>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={clearAllPassword}
                    onChange={(e) => setClearAllPassword(e.target.value)}
                    placeholder="Ingrese su contraseña actual"
                    className="w-full px-4 py-2.5 text-sm bg-slate-100 dark:bg-slate-800 border-2 border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:border-red-500 focus:outline-hidden"
                  />
                </div>

                {clearAllError && (
                  <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{clearAllError}</span>
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => setShowClearAllModal(false)}
                    disabled={isClearingAll}
                    className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleExecuteClearAll}
                    disabled={isClearingAll || clearAllConfirmText.trim().toUpperCase() !== 'ELIMINAR TODO' || !clearAllPassword.trim()}
                    className="px-6 py-2.5 text-xs font-black text-white bg-red-600 hover:bg-red-700 rounded-xl disabled:opacity-40 transition-colors shadow-lg shadow-red-950/40"
                  >
                    {isClearingAll ? 'Verificando...' : 'Vaciar Todo Ahora'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: RESPALDOS GENERALES */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'general' && (
        <div className="space-y-6">
          {canDestructiveReset && (
            <div className="p-5 bg-gradient-to-r from-red-950/30 via-slate-900 to-slate-900 rounded-2xl border-2 border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <span>¿Desea vaciar todos los datos precargados para ingresar los suyos?</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/30 font-bold">
                      {totalOperationalRecords} registros
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Elimine los expedientes, elementos peritados, legajos y numerario de prueba con resguardo preventivo automático antes de vaciar.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('vaciar_todo')}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md transition-all active:scale-95 shrink-0"
              >
                Vaciar Todo y Empezar Limpio
              </button>
            </div>
          )}

          {/* Database Entity Status Grid */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <HardDrive className="w-5 h-5 text-blue-600" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Estado Actual de Registros en Base de Datos (SQLite Central & IndexedDB)
                </h2>
              </div>
              <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Compresión & Sincronización Activa
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Personal', count: backupData.personal?.length || 0 },
                { label: 'Expedientes', count: backupData.expedientes?.length || 0 },
                { label: 'Elementos Peritados', count: backupData.elementosPeritados?.length || 0 },
                { label: 'Folios Numerario', count: backupData.foliosNumerario?.length || 0 }
              ].map((entity, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-center space-y-1"
                >
                  <span className="text-[10px] uppercase font-bold text-slate-500">{entity.label}</span>
                  <p className="text-xl font-black font-mono text-slate-900 dark:text-white">{entity.count}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Main Import/Export Panels */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Archive className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    SISDIF_CopiaCompleta.zip (Con Adjuntos)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Archivo ZIP con backup_data.json y carpeta attachments con oficios y recibos periciales
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Este paquete permite respaldar o restaurar la totalidad del sistema S.I.S.D.I.F. incluyendo imágenes de oficios y recibos de elevación oficial.
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                {perms.canExport && (
                  <button
                    onClick={handleExportZip}
                    disabled={isExportingZip}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-all active:scale-95 disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>{isExportingZip ? 'Comprimiendo ZIP...' : 'Exportar Copia Completa (.zip)'}</span>
                  </button>
                )}

                {canImport && (
                  <>
                    <input
                      type="file"
                      accept=".zip"
                      ref={fileInputZipRef}
                      onChange={handleFileZipUpload}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputZipRef.current?.click()}
                      disabled={isImporting}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl transition-all active:scale-95 disabled:opacity-50"
                    >
                      <Upload className="w-4 h-4 text-blue-600" />
                      <span>{isImporting ? 'Extrayendo...' : 'Importar Copia ZIP'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <FileJson className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    backup_data.json (Estructura Raíz Unificada)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Archivo de texto JSON con las entidades completas y metadatos
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Exporta o restaura directamente el archivo raíz <code className="font-mono text-blue-600">backup_data.json</code> sin comprimir. Ideal para migraciones rápidas de datos tabulares.
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                {perms.canExport && (
                  <button
                    onClick={handleExportSingleJson}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 rounded-xl shadow-xs transition-all active:scale-95"
                  >
                    <Download className="w-4 h-4 text-emerald-600" />
                    <span>Exportar backup_data.json</span>
                  </button>
                )}

                {canImport && (
                  <>
                    <input
                      type="file"
                      accept=".json"
                      ref={fileInputJsonRef}
                      onChange={handleFileJsonUpload}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputJsonRef.current?.click()}
                      disabled={isImporting}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl transition-all active:scale-95 disabled:opacity-50"
                    >
                      <Upload className="w-4 h-4 text-emerald-600" />
                      <span>Importar backup_data.json</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Individual Exports Section */}
          {perms.canExport && (
            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Exportaciones Individuales por Módulo
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Personal (JSON)', fn: () => exportIndividualJson('Personal', backupData.personal) },
                  { label: 'Expedientes (JSON)', fn: () => exportIndividualJson('Expedientes', backupData.expedientes) },
                  { label: 'Elementos Peritados (JSON)', fn: () => exportIndividualJson('ElementosPeritados', backupData.elementosPeritados || []) },
                  { label: 'Folios Numerario (JSON)', fn: () => exportIndividualJson('FoliosNumerario', backupData.foliosNumerario || []) }
                ].map((item, idx) => (
                  <button
                    key={idx}
                    onClick={item.fn}
                    className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <span className="truncate">{item.label}</span>
                    <Download className="w-3.5 h-3.5 text-blue-600 shrink-0 ml-1" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Dangerous Zone / Factory Reset */}
          {canDestructiveReset && (
            <div className="p-5 bg-slate-100 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase">
                  Restablecer a Valores Iniciales de Fábrica (Datos Demo)
                </h4>
                <p className="text-xs text-slate-500">
                  Reinicia la base de datos con los datos institucionales iniciales de la División Informática Forense (D.I.F.).
                </p>
              </div>

              <button
                onClick={() => setIsConfirmResetOpen(true)}
                className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl border border-slate-300 dark:border-slate-600 transition-colors shrink-0"
              >
                Restablecer Valores Demo
              </button>
            </div>
          )}

          <ConfirmDialog
            isOpen={isConfirmResetOpen}
            onClose={() => setIsConfirmResetOpen(false)}
            onConfirm={handleFactoryReset}
            title="Restablecer a Valores de Fábrica"
            message="¿Está seguro de que desea reiniciar la base de datos? Se cargarán los datos predeterminados de prueba y se sobreescribirán los registros locales."
            confirmText="Restablecer"
            danger={true}
          />
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 2: ELIMINAR DATOS POR PERÍODO */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'eliminar_periodo' && canDestructiveReset && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-rose-200 dark:border-rose-900/40 shadow-xs space-y-6">
            <div className="flex items-center gap-3 border-b border-rose-100 dark:border-rose-900/30 pb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/80 flex items-center justify-center text-rose-600 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  Depuración y Eliminación Selectiva por Período
                </h2>
                <p className="text-xs text-slate-500">
                  Permite purgar registros transaccionales u operativos correspondientes a una semana, mes, año o rango de fechas específico.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                1. Seleccionar Período a Depurar:
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { id: 'semana', label: 'Semana Actual', desc: 'Últimos 7 días' },
                  { id: 'mes', label: 'Mes Actual', desc: 'Mes en curso' },
                  { id: 'anio', label: 'Año Actual', desc: 'Año calendario en curso' },
                  { id: 'personalizado', label: 'Personalizado', desc: 'Rango de fechas específico' }
                ].map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setPurgePeriod(item.id as PeriodType)}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      purgePeriod === item.id
                        ? 'border-rose-600 bg-rose-50/80 dark:bg-rose-950/50 text-rose-950 dark:text-rose-200 shadow-xs ring-2 ring-rose-500/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    <span className="block text-xs font-bold">{item.label}</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">{item.desc}</span>
                  </button>
                ))}
              </div>

              {purgePeriod === 'personalizado' && (
                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fadeIn">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Fecha Desde (Inicio):
                    </label>
                    <input
                      type="date"
                      value={purgeCustomStart}
                      onChange={(e) => setPurgeCustomStart(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Fecha Hasta (Fin):
                    </label>
                    <input
                      type="date"
                      value={purgeCustomEnd}
                      onChange={(e) => setPurgeCustomEnd(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-800 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 p-2.5 rounded-lg border border-blue-200 dark:border-blue-900/40">
                <Calendar className="w-4 h-4 shrink-0" />
                <span>Rango Activo: {purgeRange.label} (Desde {purgeRange.startStr} hasta {purgeRange.endStr})</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  2. Módulos y Tablas a Incluir en la Depuración:
                </label>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setAllPurgeEntities(true)}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    Seleccionar Todos
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">•</span>
                  <button
                    onClick={() => setAllPurgeEntities(false)}
                    className="text-[11px] font-bold text-slate-500 hover:underline"
                  >
                    Deseleccionar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { key: 'expedientes' as const, label: 'Expedientes & Pericias', count: purgeCounts.expedientes },
                  { key: 'elementosPeritados' as const, label: 'Elementos Peritados', count: purgeCounts.elementosPeritados },
                  { key: 'foliosNumerario' as const, label: 'Folios de Numerario', count: purgeCounts.foliosNumerario }
                ].map((item) => {
                  const isChecked = purgeEntities[item.key];
                  return (
                    <div
                      key={item.key}
                      onClick={() => togglePurgeEntity(item.key)}
                      className={`p-3 rounded-xl border cursor-pointer select-none transition-all flex items-center justify-between ${
                        isChecked
                          ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-slate-400'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="text-xs font-semibold">{item.label}</span>
                      </div>
                      <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-md ${
                        item.count > 0 ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}>
                        {item.count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-4 bg-slate-900 text-white rounded-xl border border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Resumen de Registros Afectados en este Período:
                </span>
                <span className="text-sm font-black font-mono text-rose-400">
                  {purgeCounts.total} registros identificados para eliminar
                </span>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoBackupBeforePurge}
                    onChange={(e) => setAutoBackupBeforePurge(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded-sm"
                  />
                  <span className="text-xs text-slate-200 font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    Descargar automáticamente copia de seguridad preventiva antes de eliminar (Recomendado)
                  </span>
                </label>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={handleInitiatePurge}
                disabled={isPurging || purgeCounts.total === 0}
                className="flex items-center gap-2 px-6 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-lg shadow-rose-950/40 transition-all active:scale-95 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isPurging ? 'Eliminando Registros...' : `Eliminar ${purgeCounts.total} Registros de este Período`}</span>
              </button>
            </div>
          </div>

          {showPurgeConfirmModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-fadeIn">
              <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-900 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
                <div className="flex items-center gap-3 text-rose-600">
                  <AlertCircle className="w-7 h-7 shrink-0" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Confirmación de Seguridad Policial
                  </h3>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Está a punto de eliminar de forma irreversible <strong className="text-rose-600">{purgeCounts.total} registros</strong> correspondientes al período:
                  <br />
                  <strong className="text-slate-900 dark:text-white font-mono mt-1 block">«{purgeRange.label}»</strong>
                </p>

                {autoBackupBeforePurge && (
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Se descargará automáticamente un archivo JSON con el resguardo de estos {purgeCounts.total} registros antes de purgar.</span>
                  </div>
                )}

                <div className="space-y-1.5 pt-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Escriba <span className="font-mono text-rose-600 font-black">CONFIRMAR</span> para proceder:
                  </label>
                  <input
                    type="text"
                    value={purgeConfirmationText}
                    onChange={(e) => setPurgeConfirmationText(e.target.value)}
                    placeholder="CONFIRMAR"
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-rose-500" />
                    <span>Confirme con su contraseña actual:</span>
                  </label>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={purgePassword}
                    onChange={(e) => setPurgePassword(e.target.value)}
                    placeholder="Ingrese su contraseña actual"
                    className="w-full px-3 py-2 text-sm bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>

                {purgeError && (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{purgeError}</span>
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => setShowPurgeConfirmModal(false)}
                    disabled={isPurging}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 rounded-xl"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleExecutePurge}
                    disabled={isPurging || purgeConfirmationText.trim().toUpperCase() !== 'CONFIRMAR' || !purgePassword.trim()}
                    className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl disabled:opacity-40 transition-colors"
                  >
                    {isPurging ? 'Verificando...' : 'Ejecutar Depuración'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 3: RESTAURAR DATOS POR PERÍODO */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'restaurar_periodo' && canImport && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-emerald-200 dark:border-emerald-900/40 shadow-xs space-y-6">
            <div className="flex items-center gap-3 border-b border-emerald-100 dark:border-emerald-900/30 pb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 flex items-center justify-center text-emerald-600 shrink-0">
                <RefreshCw className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  Restauración Selectiva de Datos por Período
                </h2>
                <p className="text-xs text-slate-500">
                  Cargue un archivo de respaldo previo (JSON) y restaure únicamente los registros correspondientes a la semana, mes, año o rango de fechas seleccionado sin alterar otros datos.
                </p>
              </div>
            </div>

            <div className="p-5 border-2 border-dashed border-emerald-300 dark:border-emerald-800/80 rounded-2xl bg-emerald-50/30 dark:bg-emerald-950/20 text-center space-y-3">
              <FileJson className="w-8 h-8 text-emerald-600 mx-auto" />
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">
                  {restoreFileName ? `Archivo Cargado: ${restoreFileName}` : 'Seleccione o arrastre el archivo de respaldo (JSON)'}
                </span>
                <span className="text-[11px] text-slate-500">
                  Puede ser un backup_data.json completo o un resguardo previo de depuración
                </span>
              </div>

              <input
                type="file"
                accept=".json"
                ref={fileInputRestorePeriodRef}
                onChange={handleFileForPeriodRestore}
                className="hidden"
              />

              <button
                onClick={() => fileInputRestorePeriodRef.current?.click()}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors"
              >
                {restoreFileName ? 'Cambiar Archivo' : 'Cargar Archivo JSON'}
              </button>
            </div>

            {restoreFileParsed && (
              <div className="space-y-6 pt-2 animate-fadeIn">
                <div className="space-y-3">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    1. Período a Extraer y Restaurar desde el Archivo:
                  </label>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                      { id: 'semana', label: 'Semana Actual', desc: 'Últimos 7 días' },
                      { id: 'mes', label: 'Mes Actual', desc: 'Mes en curso' },
                      { id: 'anio', label: 'Año Actual', desc: 'Año en curso' },
                      { id: 'personalizado', label: 'Personalizado', desc: 'Rango fecha' },
                      { id: 'todo', label: 'Todo el Archivo', desc: 'Sin filtro fecha' }
                    ].map((item) => (
                      <button
                        key={item.id}
                        onClick={() => setRestorePeriodType(item.id as any)}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          restorePeriodType === item.id
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-200 shadow-xs ring-2 ring-emerald-500/20'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                        }`}
                      >
                        <span className="block text-xs font-bold">{item.label}</span>
                        <span className="text-[10px] text-slate-500">{item.desc}</span>
                      </button>
                    ))}
                  </div>

                  {restorePeriodType === 'personalizado' && (
                    <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fadeIn">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Fecha Desde:
                        </label>
                        <input
                          type="date"
                          value={restoreCustomStart}
                          onChange={(e) => setRestoreCustomStart(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Fecha Hasta:
                        </label>
                        <input
                          type="date"
                          value={restoreCustomEnd}
                          onChange={(e) => setRestoreCustomEnd(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    2. Modo de Incorporación:
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className={`p-4 rounded-xl border cursor-pointer transition-all flex items-start gap-3 ${
                      restoreMode === 'merge'
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}>
                      <input
                        type="radio"
                        name="restoreMode"
                        checked={restoreMode === 'merge'}
                        onChange={() => setRestoreMode('merge')}
                        className="mt-1"
                      />
                      <div>
                        <span className="block text-xs font-bold text-slate-900 dark:text-white">
                          Fusión Inteligente (Conservar registros existentes)
                        </span>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Agrega o actualiza los registros del período sin eliminar datos existentes de otras fechas ni crear duplicados.
                        </p>
                      </div>
                    </label>

                    <label className={`p-4 rounded-xl border cursor-pointer transition-all flex items-start gap-3 ${
                      restoreMode === 'replace'
                        ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/40'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}>
                      <input
                        type="radio"
                        name="restoreMode"
                        checked={restoreMode === 'replace'}
                        onChange={() => setRestoreMode('replace')}
                        className="mt-1"
                      />
                      <div>
                        <span className="block text-xs font-bold text-slate-900 dark:text-white">
                          Sobrescribir únicamente el período seleccionado
                        </span>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Limpia los registros actuales pertenecientes a este rango y los reemplaza fielmente con los del archivo.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                {restoreCounts && (
                  <div className="p-4 bg-slate-900 text-white rounded-xl border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <span className="text-xs font-bold text-slate-300 uppercase">
                        Registros Detectados en el Archivo para este Período:
                      </span>
                      <span className="text-sm font-black font-mono text-emerald-400">
                        {restoreCounts.total} registros listos
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono">
                      <div className="bg-slate-800/60 p-2 rounded-lg">Expedientes: {restoreCounts.expedientes}</div>
                      <div className="bg-slate-800/60 p-2 rounded-lg">Elementos: {restoreCounts.elementosPeritados}</div>
                      <div className="bg-slate-800/60 p-2 rounded-lg">Folios: {restoreCounts.foliosNumerario}</div>
                    </div>
                  </div>
                )}

                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleExecuteRestorePeriod}
                    disabled={isRestoringPeriod || !restoreCounts || restoreCounts.total === 0}
                    className="flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-lg shadow-emerald-950/40 transition-all active:scale-95 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${isRestoringPeriod ? 'animate-spin' : ''}`} />
                    <span>{isRestoringPeriod ? 'Restaurando...' : `Restaurar ${restoreCounts?.total || 0} Registros del Período`}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 4: EXPORTAR RESPALDO PARCIAL */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'exportar_periodo' && perms.canExport && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-indigo-200 dark:border-indigo-900/40 shadow-xs space-y-6">
            <div className="flex items-center gap-3 border-b border-indigo-100 dark:border-indigo-900/30 pb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/80 flex items-center justify-center text-indigo-600 shrink-0">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  Exportación Parcial y Copia Liviana por Período
                </h2>
                <p className="text-xs text-slate-500">
                  Genere un archivo JSON liviano que contenga exclusivamente los registros correspondientes al período seleccionado (ideal para auditorías, transferencias rápidas y archivo histórico).
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Seleccionar Período a Exportar:
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { id: 'semana', label: 'Semana Actual', desc: 'Últimos 7 días' },
                  { id: 'mes', label: 'Mes Actual', desc: 'Mes en curso' },
                  { id: 'anio', label: 'Año Actual', desc: 'Año calendario en curso' },
                  { id: 'personalizado', label: 'Personalizado', desc: 'Rango de fechas' }
                ].map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setExportPeriodType(item.id as PeriodType)}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      exportPeriodType === item.id
                        ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-950 dark:text-indigo-200 shadow-xs ring-2 ring-indigo-500/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    <span className="block text-xs font-bold">{item.label}</span>
                    <span className="text-[10px] text-slate-500">{item.desc}</span>
                  </button>
                ))}
              </div>

              {exportPeriodType === 'personalizado' && (
                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fadeIn">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Fecha Desde:
                    </label>
                    <input
                      type="date"
                      value={exportCustomStart}
                      onChange={(e) => setExportCustomStart(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Fecha Hasta:
                    </label>
                    <input
                      type="date"
                      value={exportCustomEnd}
                      onChange={(e) => setExportCustomEnd(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-900 text-white rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-slate-300 block">
                  Período: {exportRange.label}
                </span>
                <span className="text-[11px] text-slate-400">
                  Total de registros a empaquetar: <strong className="text-indigo-400 font-mono font-bold">{exportCounts.total}</strong>
                </span>
              </div>

              <button
                onClick={handleExecuteExportPeriod}
                disabled={exportCounts.total === 0}
                className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition-all active:scale-95 disabled:opacity-50 shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Descargar Copia Liviana ({exportCounts.total})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 6: GESTIÓN GRANULAR DE TABLAS Y DATOS */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'gestion_tablas' && (
        <div className="space-y-6">
          <input
            type="file"
            accept=".json"
            ref={singleTableInputRef}
            onChange={async (e) => {
              if (!canImport) return;
              const file = e.target.files?.[0];
              if (!file || !singleTableImportTarget) return;
              try {
                const text = await file.text();
                const parsed = JSON.parse(text);
                const items = Array.isArray(parsed) ? parsed : (parsed.data || parsed.items || []);
                if (!Array.isArray(items)) {
                  throw new Error('El archivo debe contener un arreglo JSON con los registros.');
                }
                const table = (db as any)[singleTableImportTarget];
                if (!table) throw new Error(`Tabla ${singleTableImportTarget} no reconocida.`);
                await table.bulkPut(items);
                sgpManager.notify();
                onRefresh();
                setStatusMessage({
                  success: true,
                  message: `Se importaron ${items.length} registros exitosamente en la tabla "${singleTableImportTarget}".`
                });
              } catch (err: any) {
                setStatusMessage({
                  success: false,
                  message: `Error al importar tabla: ${err.message}`
                });
              } finally {
                setSingleTableImportTarget(null);
                if (singleTableInputRef.current) singleTableInputRef.current.value = '';
              }
            }}
            className="hidden"
          />

          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
            <div className="flex items-center gap-2 text-purple-600">
              <Layers className="w-5 h-5" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Gestión y Control Granular por Tabla de Base de Datos
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Administración independiente de cada tabla: exporte una copia en JSON, importe registros nuevos desde un archivo, o depure/vacíe una tabla específica de manera aislada sin tocar el resto de la base de datos.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                id: 'expedientes',
                name: 'Expedientes & Evidencias',
                desc: 'Causas judiciales, informes técnicos, pericias y elevaciones',
                count: backupData.expedientes?.length || 0,
                data: backupData.expedientes
              },
              {
                id: 'elementosPeritados',
                name: 'Elementos Peritados',
                desc: 'Equipos informáticos, celulares, notebooks, USB, IMEI y tareas periciales',
                count: backupData.elementosPeritados?.length || 0,
                data: backupData.elementosPeritados || []
              },
              {
                id: 'foliosNumerario',
                name: 'Numerario & Folios',
                desc: 'Folios y oficios asignados en las series oficiales',
                count: backupData.foliosNumerario?.length || 0,
                data: backupData.foliosNumerario || []
              },
              {
                id: 'seriesNumerario',
                name: 'Series de Numerario',
                desc: 'Tipos de trámites (OF-JEF, OF-VIC, MEMO, CIRC, etc.)',
                count: backupData.seriesNumerario?.length || 5,
                data: backupData.seriesNumerario || []
              },
              {
                id: 'personal',
                name: 'Personal & Legajos',
                desc: 'Efectivos policiales, jerarquías, DNI, fecha de nacimiento y cumpleaños',
                count: backupData.personal?.length || 0,
                data: backupData.personal
              },
              {
                id: 'dynamicCatalogs',
                name: 'Catálogos Dinámicos',
                desc: 'Tipos de requerimiento, elementos, marcas, juzgados y listas',
                count: backupData.dynamicCatalogs?.length || 0,
                data: backupData.dynamicCatalogs
              },
              {
                id: 'dynamicFields',
                name: 'Campos Dinámicos',
                desc: 'Definiciones de campos personalizados por entidad',
                count: backupData.dynamicFields?.length || 0,
                data: backupData.dynamicFields
              }
            ].map((tbl) => (
              <div
                key={tbl.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4 flex flex-col justify-between hover:border-purple-400 dark:hover:border-purple-700 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                      {tbl.name}
                    </h4>
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-900">
                      {tbl.count} reg.
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {tbl.desc}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  {perms.canExport && (
                    <button
                      onClick={() => {
                        exportIndividualJson(tbl.name, tbl.data);
                      }}
                      className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors"
                      title="Exportar archivo JSON de esta tabla"
                    >
                      <Download className="w-3.5 h-3.5 text-blue-500" />
                      <span>Exportar</span>
                    </button>
                  )}

                  {canImport && (
                    <button
                      onClick={() => {
                        setSingleTableImportTarget(tbl.id);
                        singleTableInputRef.current?.click();
                      }}
                      className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 rounded-xl transition-colors border border-purple-200 dark:border-purple-900/60"
                      title="Importar registros JSON a esta tabla"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Importar</span>
                    </button>
                  )}

                  {canDestructiveReset && (
                    <button
                      onClick={() => {
                        setSingleTableClearTarget({ id: tbl.id, name: tbl.name });
                        setSingleTableClearPassword('');
                        setSingleTableClearError(null);
                      }}
                      className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl transition-colors"
                      title="Vaciar únicamente esta tabla"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Restore Period */}
      <ConfirmDialog
        isOpen={isConfirmRestorePeriodOpen}
        onClose={() => setIsConfirmRestorePeriodOpen(false)}
        onConfirm={executeConfirmedRestorePeriod}
        title={restoreMode === 'replace' ? 'Sobrescribir Período Seleccionado' : 'Restaurar / Fusionar Período'}
        message={
          restoreMode === 'replace'
            ? `ATENCIÓN: Modo Sobrescribir activado. Se eliminarán los registros actuales correspondientes al período "${restoreRange.label}" y se reemplazarán con ${restoreCounts?.total || 0} registros del archivo.`
            : `¿Confirma la restauración / fusión de ${restoreCounts?.total || 0} registros del período "${restoreRange.label}"?`
        }
        confirmText="Confirmar Restauración"
        danger={restoreMode === 'replace'}
      />

      {/* Password Re-authentication Modal for Single Table Clear */}
      {singleTableClearTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-900 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-rose-600">
                <AlertTriangle className="w-6 h-6 shrink-0" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Vaciar Tabla: {singleTableClearTarget.name}
                </h3>
              </div>
              <button
                onClick={() => setSingleTableClearTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Los datos eliminados de <strong>{singleTableClearTarget.name}</strong> no se podrán recuperar a menos que tenga un respaldo previo.
            </p>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-rose-500" />
                <span>Ingrese su contraseña actual para autorizar:</span>
              </label>
              <input
                type="password"
                autoComplete="current-password"
                value={singleTableClearPassword}
                onChange={(e) => setSingleTableClearPassword(e.target.value)}
                placeholder="Ingrese su contraseña actual"
                className="w-full px-3 py-2 text-sm bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            {singleTableClearError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{singleTableClearError}</span>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setSingleTableClearTarget(null)}
                disabled={isClearingSingleTable}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 rounded-xl"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteSingleTableClear}
                disabled={isClearingSingleTable || !singleTableClearPassword.trim()}
                className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl disabled:opacity-40 transition-colors"
              >
                {isClearingSingleTable ? 'Vaciando...' : 'Vaciar Tabla'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
