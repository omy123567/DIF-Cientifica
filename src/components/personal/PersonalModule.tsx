import React, { useState, useMemo } from 'react';
import {
  Users,
  Plus,
  Search,
  Filter,
  Download,
  Edit,
  Trash2,
  FileText,
  Eye,
  X,
  FileCheck,
  Cake,
  Calendar,
  IdCard,
  ShieldAlert,
  FileSpreadsheet,
  PenTool
} from 'lucide-react';
import { Personal, DynamicCatalog, InstitutionalConfig, Expediente } from '../../types/sgp';
import { PersonalFormModal, formatCumpleanosFromFecha } from './PersonalFormModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PersonalNominaPdfModal } from './PersonalNominaPdfModal';
import { PersonalFichaPdfModal } from './PersonalFichaPdfModal';
import { ConfigurableReportModal, ConfigurableReportField } from '../common/ConfigurableReportModal';
import { exportPersonalAgrupadoTxt } from '../../utils/sgpBackupZip';
import { sgpManager } from '../../db/dexieDb';
import { usePermissions } from '../../context/PermissionsContext';
import { TableColumnDef, TableColumnsSelector, useTableColumns } from '../common/TableColumnsSelector';
import {
  useViewModePagination,
  ViewModeToolbar,
  PaginationFooter
} from '../common/ViewModePagination';

const PERSONAL_REPORT_FIELDS: ConfigurableReportField[] = [
  { key: 'jerarquia', label: 'Jerarquía', defaultVisible: true },
  { key: 'apellidoNombre', label: 'Apellido y Nombre', defaultVisible: true },
  { key: 'dni', label: 'D.N.I.', defaultVisible: true },
  { key: 'fechaNacimiento', label: 'Fecha de Nacimiento', defaultVisible: true },
  { key: 'cumpleanos', label: 'Cumpleaños', defaultVisible: true },
  { key: 'peritoFirmante', label: 'Perito Firmante', defaultVisible: true },
  { key: 'vinculosPpi', label: 'Causas PPI Vinculadas', defaultVisible: false }
];

const PERSONAL_COLUMNS: TableColumnDef[] = [
  { key: 'jerarquia', label: 'Jerarquía', defaultVisible: true },
  { key: 'apellidoNombre', label: 'Apellido y Nombre', defaultVisible: true },
  { key: 'dni', label: 'D.N.I.', defaultVisible: true },
  { key: 'cumpleanos', label: 'Cumpleaños', defaultVisible: true },
  { key: 'peritoFirmante', label: 'Perito Firmante', defaultVisible: true },
  { key: 'fechaNacimiento', label: 'Fecha de Nacimiento', defaultVisible: false },
  { key: 'vinculosPpi', label: 'Causas PPI', defaultVisible: false }
];

interface PersonalModuleProps {
  personalList: Personal[];
  expedientes?: Expediente[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  delegacionId?: number;
  onNavigate?: (module: string) => void;
  onRefresh: () => void;
  onNavigateToPpi?: () => void;
}

const MESES_OPCIONES = [
  { value: '1', label: 'Enero' },
  { value: '2', label: 'Febrero' },
  { value: '3', label: 'Marzo' },
  { value: '4', label: 'Abril' },
  { value: '5', label: 'Mayo' },
  { value: '6', label: 'Junio' },
  { value: '7', label: 'Julio' },
  { value: '8', label: 'Agosto' },
  { value: '9', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' }
];

function extractBirthDayMonth(person: Personal): { day: number; month: number } | null {
  const fn = (person.fechaNacimiento || '').trim();
  if (fn.includes('/')) {
    const parts = fn.split('/');
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) return { day: d, month: m };
  } else if (fn.includes('-')) {
    const parts = fn.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      if (d >= 1 && d <= 31 && m >= 1 && m <= 12) return { day: d, month: m };
    }
  }

  const c = (person.cumpleanos || '').trim();
  const match = c.match(/(\d{1,2})\s*[/\-]\s*(\d{1,2})/);
  if (match) {
    const d = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) return { day: d, month: m };
  }
  return null;
}

export const PersonalModule: React.FC<PersonalModuleProps> = ({
  personalList,
  expedientes = [],
  catalogs,
  institutionalConfig,
  delegacionId,
  onRefresh,
  onNavigateToPpi
}) => {
  const perms = usePermissions();
  const colCfg = useTableColumns('personal', PERSONAL_COLUMNS);

  // Search & Filter
  const [showFilters, setShowFilters] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterJerarquia, setFilterJerarquia] = useState('');
  const [filterMesCumple, setFilterMesCumple] = useState('');
  const [filterPeritoFirmante, setFilterPeritoFirmante] = useState<'' | 'SI' | 'NO'>('');

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Personal | null>(null);
  const [viewingPersonDetails, setViewingPersonDetails] = useState<Personal | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);

  // PDF & Configurable Export Modals
  const [isNominaModalOpen, setIsNominaModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [fichaModalTarget, setFichaModalTarget] = useState<{ person: Personal | null; mode: 'individual' | 'blank' } | null>(null);

  const jerarquias = catalogs.filter((c) => c.category === 'Jerarquias').map((c) => c.value);

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchTerm.trim()) count++;
    if (filterJerarquia) count++;
    if (filterMesCumple) count++;
    if (filterPeritoFirmante) count++;
    return count;
  }, [searchTerm, filterJerarquia, filterMesCumple, filterPeritoFirmante]);

  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterJerarquia('');
    setFilterMesCumple('');
    setFilterPeritoFirmante('');
  };

  const getDisplayCumpleanos = (p: Personal) =>
    p.cumpleanos?.trim() || formatCumpleanosFromFecha(p.fechaNacimiento || '') || 'No especificado';

  const birthdaysThisMonthCount = useMemo(() => {
    return personalList.filter((p) => {
      const dm = extractBirthDayMonth(p);
      return dm && dm.month === currentMonth;
    }).length;
  }, [personalList, currentMonth]);

  const peritosFirmantesCount = useMemo(() => {
    return personalList.filter((p) => Boolean(p.esPeritoFirmante)).length;
  }, [personalList]);

  // Filtered List
  const filteredPersonal = useMemo(() => {
    return personalList.filter((p) => {
      if (filterJerarquia && p.jerarquia !== filterJerarquia) return false;

      if (filterPeritoFirmante === 'SI' && !p.esPeritoFirmante) return false;
      if (filterPeritoFirmante === 'NO' && p.esPeritoFirmante) return false;

      if (filterMesCumple) {
        const dm = extractBirthDayMonth(p);
        const targetMonth = filterMesCumple === 'current' ? currentMonth : parseInt(filterMesCumple, 10);
        if (!dm || dm.month !== targetMonth) return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const nameMatch = String(p.apellidoNombre ?? '').toLowerCase().includes(q);
        const dniMatch = String(p.dni ?? '').includes(q);
        const jerMatch = String(p.jerarquia ?? '').toLowerCase().includes(q);
        const fnMatch = String(p.fechaNacimiento ?? '').toLowerCase().includes(q);
        const cumpleMatch = String(getDisplayCumpleanos(p) ?? '').toLowerCase().includes(q);
        const firmMatch = p.esPeritoFirmante && 'perito firmante'.includes(q);
        return nameMatch || dniMatch || jerMatch || fnMatch || cumpleMatch || firmMatch;
      }
      return true;
    });
  }, [personalList, filterJerarquia, filterMesCumple, filterPeritoFirmante, searchTerm, currentMonth]);

  const viewPager = useViewModePagination('personal', filteredPersonal, {
    defaultViewMode: 'cuadricula',
    defaultPageSize: 20
  });

  // Actions
  const handleSavePerson = async (person: Personal) => {
    if (person.id ? !perms.canEdit : !perms.canCreate) return;
    const personToSave: Personal = {
      ...person,
      delegacionId: person.delegacionId || delegacionId || 1
    };
    await sgpManager.savePersonal(personToSave);
    await onRefresh();
  };

  const handleTogglePeritoFirmante = async (person: Personal) => {
    if (!perms.canEdit || !person.id) return;
    const nextValue = !person.esPeritoFirmante;
    await sgpManager.savePersonal({
      ...person,
      esPeritoFirmante: nextValue,
      delegacionId: person.delegacionId || delegacionId || 1
    });
    if (viewingPersonDetails?.id === person.id) {
      setViewingPersonDetails({ ...person, esPeritoFirmante: nextValue });
    }
    await onRefresh();
  };

  const handleDeletePerson = async () => {
    if (!perms.canDelete) return;
    if (deleteTargetId) {
      await sgpManager.deletePersonal(deleteTargetId);
      setDeleteTargetId(null);
      await onRefresh();
    }
  };

  const getPpiCountForPerson = (person: Personal) => {
    if (!expedientes || expedientes.length === 0) return 0;
    return expedientes.filter((exp) => {
      try {
        const c = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
        if (!c.isPPI) return false;
        const ppiDniClean = String(c.ppiDni ?? '').replace(/\D/g, '');
        const personDniClean = String(person.dni ?? '').replace(/\D/g, '');
        const dniMatch = ppiDniClean && personDniClean && ppiDniClean === personDniClean;
        return Boolean(dniMatch);
      } catch {
        return false;
      }
    }).length;
  };

  const reportRows = useMemo(() => {
    return filteredPersonal.map((p) => {
      const ppiCount = getPpiCountForPerson(p);
      return {
        jerarquia: p.jerarquia || '-',
        apellidoNombre: p.apellidoNombre || '-',
        dni: p.dni || 'S/D',
        fechaNacimiento: p.fechaNacimiento || 'S/D',
        cumpleanos: getDisplayCumpleanos(p),
        peritoFirmante: p.esPeritoFirmante ? 'Sí' : 'No',
        vinculosPpi: ppiCount > 0 ? `${ppiCount} PPI` : 'Sin vínculos'
      };
    });
  }, [filteredPersonal, expedientes]);

  const reportChartSummary = useMemo(() => {
    const byJer = new Map<string, number>();
    filteredPersonal.forEach((p) => {
      const j = p.jerarquia || 'Sin jerarquía';
      byJer.set(j, (byJer.get(j) || 0) + 1);
    });
    const topBars = Array.from(byJer.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value]) => ({ label, value }));
    return {
      donutTitle: 'Cumpleaños del Mes',
      donutCenterLabel: 'PERS.',
      donutItems: [
        { label: 'Cumplen este mes', value: birthdaysThisMonthCount, color: '#D97706' },
        { label: 'Otros meses', value: Math.max(0, personalList.length - birthdaysThisMonthCount), color: '#2563EB' }
      ],
      barsTitle: 'Distribución por Jerarquía',
      barsItems: topBars,
      kpis: [
        { label: 'Efectivos Filtrados', value: filteredPersonal.length },
        { label: 'Total Nómina', value: personalList.length },
        { label: 'Cumpleaños este mes', value: birthdaysThisMonthCount }
      ]
    };
  }, [filteredPersonal, personalList.length, birthdaysThisMonthCount]);

  return (
    <div className="space-y-6">
      {/* Top Header & Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Personal & Legajo
            </h1>
            <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold">
              {personalList.length} Efectivos
            </span>
            {birthdaysThisMonthCount > 0 && (
              <button
                type="button"
                onClick={() => setFilterMesCumple(filterMesCumple === 'current' ? '' : 'current')}
                className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full font-bold border transition-colors ${
                  filterMesCumple === 'current'
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100'
                }`}
              >
                <Cake className="w-3.5 h-3.5" />
                <span>{birthdaysThisMonthCount} Cumpleaños este mes</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilterPeritoFirmante(filterPeritoFirmante === 'SI' ? '' : 'SI')}
              className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full font-bold border transition-colors ${
                filterPeritoFirmante === 'SI'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
              }`}
              title="Filtrar solo efectivos habilitados como Peritos Firmantes"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>{peritosFirmantesCount} Peritos Firmantes</span>
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Nómina de personal de la División Informática Forense: Jerarquía, Apellido y Nombre, Fecha de Nacimiento, DNI y Cumpleaños.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {perms.canCreate && (
            <button
              onClick={() => {
                setEditingPerson(null);
                setIsFormOpen(true);
              }}
              className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Efectivo</span>
            </button>
          )}

          {perms.canExport && (
            <>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded-xl transition-colors border border-emerald-200 dark:border-emerald-800"
                title="Configurar reporte en PDF, Excel, CSV o JSON con campos y vista previa"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Reportes (PDF / Excel)</span>
              </button>

              <button
                onClick={() => setIsNominaModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 rounded-xl transition-colors border border-blue-200 dark:border-blue-900"
                title="Generar Nómina Oficial PDF"
              >
                <Download className="w-4 h-4 text-blue-600" />
                <span>PDF Nómina</span>
              </button>

              <button
                onClick={() => setFichaModalTarget({ person: null, mode: 'blank' })}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 rounded-xl transition-colors border border-amber-200 dark:border-amber-900"
                title="Generar Formulario en Blanco"
              >
                <FileCheck className="w-4 h-4 text-amber-600" />
                <span>Formulario en Blanco</span>
              </button>

              <button
                onClick={() => exportPersonalAgrupadoTxt(personalList)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl transition-colors"
                title="Exportar TXT agrupado por Jerarquía"
              >
                <FileText className="w-4 h-4" />
                <span>TXT Agrupado</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs"
            >
              <Filter className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{showFilters ? 'Ocultar Filtros' : 'Mostrar Filtros'}</span>
              {activeFiltersCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] flex items-center justify-center font-mono">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-semibold underline underline-offset-2 ml-1"
              >
                Limpiar filtros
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
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs transition-all">
            <div className="relative sm:col-span-4">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por Apellido, Nombre, DNI, Jerarquía..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="sm:col-span-3">
              <select
                value={filterJerarquia}
                onChange={(e) => setFilterJerarquia(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white"
              >
                <option value="">Todas las Jerarquías</option>
                {jerarquias.map((j, i) => (
                  <option key={i} value={j}>
                    {j}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <select
                value={filterMesCumple}
                onChange={(e) => setFilterMesCumple(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white font-medium"
              >
                <option value="">Cumpleaños: Todos los meses</option>
                <option value="current">Mes Actual ({MESES_OPCIONES[currentMonth - 1]?.label})</option>
                {MESES_OPCIONES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <select
                value={filterPeritoFirmante}
                onChange={(e) => setFilterPeritoFirmante(e.target.value as '' | 'SI' | 'NO')}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white font-medium"
              >
                <option value="">Firmante: Todos</option>
                <option value="SI">Solo Peritos Firmantes</option>
                <option value="NO">No firmantes</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Main Content View */}
      {filteredPersonal.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-slate-500 text-xs">
          No se encontraron efectivos que coincidan con los filtros seleccionados.
        </div>
      ) : viewPager.viewMode === 'cuadricula' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {viewPager.paginatedItems.map((person) => {
            const cumpleText = getDisplayCumpleanos(person);
            const dm = extractBirthDayMonth(person);
            const isBirthdayToday = Boolean(dm && dm.month === currentMonth && dm.day === currentDay);
            const isBirthdayThisMonth = Boolean(dm && dm.month === currentMonth);
            const ppiCount = getPpiCountForPerson(person);

            return (
              <div
                key={person.id}
                className={`bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between space-y-4 ${
                  isBirthdayToday
                    ? 'border-amber-400 dark:border-amber-600 ring-1 ring-amber-300/60'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Bar Card */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wide block">
                        {person.jerarquia}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                        {person.apellidoNombre}
                      </h3>
                    </div>

                    {isBirthdayToday ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 shrink-0">
                        <Cake className="w-3 h-3" />
                        <span>¡Hoy!</span>
                      </span>
                    ) : isBirthdayThisMonth ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
                        <Cake className="w-3 h-3" />
                        <span>Este mes</span>
                      </span>
                    ) : null}
                  </div>

                  {/* 5 Core Fields Grid */}
                  <div className="grid grid-cols-2 gap-2.5 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 flex items-center gap-1">
                        <IdCard className="w-3 h-3" />
                        D.N.I.
                      </span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {person.dni || 'S/D'}
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        Fecha de Nacimiento
                      </span>
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {person.fechaNacimiento || 'S/D'}
                      </span>
                    </div>

                    <div className="col-span-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Cake className="w-3.5 h-3.5 text-amber-500" />
                        Cumpleaños:
                      </span>
                      <span className="font-bold text-amber-700 dark:text-amber-300 text-xs">
                        {cumpleText}
                      </span>
                    </div>

                    <div className="col-span-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between">
                      <label className={`flex items-center gap-2 text-[11px] font-bold ${perms.canEdit ? 'cursor-pointer' : 'opacity-80'} ${person.esPeritoFirmante ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}>
                        <input
                          type="checkbox"
                          checked={Boolean(person.esPeritoFirmante)}
                          disabled={!perms.canEdit}
                          onChange={() => handleTogglePeritoFirmante(person)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <PenTool className="w-3 h-3" />
                        <span>Perito Firmante</span>
                      </label>
                      {person.esPeritoFirmante && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300">
                          Habilitado
                        </span>
                      )}
                    </div>
                  </div>

                  {ppiCount > 0 && (
                    <div>
                      <span
                        onClick={() => onNavigateToPpi?.()}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-700 bg-purple-50 dark:bg-purple-950/60 px-2 py-0.5 rounded-md border border-purple-200 dark:border-purple-800 cursor-pointer hover:bg-purple-100 dark:hover:bg-purple-900/40"
                        title="Ver causas en el Módulo PPI"
                      >
                        <ShieldAlert className="w-3 h-3 text-purple-600" />
                        <span>{ppiCount} Causa(s) PPI vinculada(s)</span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Bottom Actions */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1 flex-wrap">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setViewingPersonDetails(person)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver Ficha</span>
                    </button>

                    {perms.canExport && (
                      <button
                        onClick={() => setFichaModalTarget({ person, mode: 'individual' })}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 rounded-lg transition-colors border border-blue-200 dark:border-blue-900"
                        title="Generar Ficha en PDF"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Ficha PDF</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {perms.canEdit && (
                      <button
                        onClick={() => {
                          setEditingPerson(person);
                          setIsFormOpen(true);
                        }}
                        className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors"
                        title="Editar Efectivo"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                    )}

                    {perms.canDelete && (
                      <button
                        onClick={() => setDeleteTargetId(person.id!)}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors"
                        title="Eliminar Efectivo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : viewPager.viewMode === 'lista' ? (
        <div className="space-y-2">
          {viewPager.paginatedItems.map((person) => {
            const cumpleText = getDisplayCumpleanos(person);
            const ppiCount = getPpiCountForPerson(person);
            return (
              <div
                key={person.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-blue-400 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-blue-600 dark:text-blue-400">{person.jerarquia}</span>
                    <span className="text-sm font-black text-slate-900 dark:text-white truncate">{person.apellidoNombre}</span>
                    {ppiCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 text-[10px] font-bold">
                        {ppiCount} PPI
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 items-center text-[11px] text-slate-500">
                    <span className="font-mono">DNI: {person.dni || '—'}</span>
                    {cumpleText && <span>Cumpleaños: {cumpleText}</span>}
                    <label className={`inline-flex items-center gap-1.5 font-semibold ${perms.canEdit ? 'cursor-pointer' : ''} ${person.esPeritoFirmante ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
                      <input
                        type="checkbox"
                        checked={Boolean(person.esPeritoFirmante)}
                        disabled={!perms.canEdit}
                        onChange={() => handleTogglePeritoFirmante(person)}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Perito Firmante</span>
                    </label>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => setViewingPersonDetails(person)}
                    className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950"
                    title="Ver Legajo"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  {perms.canEdit && (
                    <button
                      onClick={() => {
                        setEditingPerson(person);
                        setIsFormOpen(true);
                      }}
                      className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950 rounded-lg"
                      title="Editar"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                  )}
                  {perms.canDelete && (
                    <button
                      onClick={() => setDeleteTargetId(person.id!)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950 rounded-lg"
                      title="Eliminar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewPager.viewMode === 'compacta' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs divide-y divide-slate-100 dark:divide-slate-800">
          {viewPager.paginatedItems.map((person) => (
            <div
              key={person.id}
              className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="text-blue-600 dark:text-blue-400 font-bold w-28 shrink-0 truncate">{person.jerarquia}</span>
                <span className="font-bold text-slate-900 dark:text-white truncate">{person.apellidoNombre}</span>
                <span className="font-mono text-slate-500 hidden sm:inline">{person.dni}</span>
                {person.esPeritoFirmante && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 shrink-0">
                    <PenTool className="w-2.5 h-2.5" />
                    Firmante
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => setViewingPersonDetails(person)}
                  className="p-1 text-slate-500 hover:text-blue-600 rounded"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                {perms.canEdit && (
                  <button
                    onClick={() => {
                      setEditingPerson(person);
                      setIsFormOpen(true);
                    }}
                    className="p-1 text-blue-600 rounded"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Table View */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                <tr>
                  {colCfg.orderedVisibleColumns.map((col, colIdx) => (
                    <th
                      key={col.key}
                      className={`${colIdx === 0 ? 'px-4' : 'px-3'} py-3 whitespace-nowrap`}
                    >
                      {col.label}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-normal">
                {viewPager.paginatedItems.map((person) => {
                  const cumpleText = getDisplayCumpleanos(person);
                  const dm = extractBirthDayMonth(person);
                  const isBirthdayThisMonth = Boolean(dm && dm.month === currentMonth);
                  const ppiCount = getPpiCountForPerson(person);

                  return (
                    <tr key={person.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                      {colCfg.orderedVisibleColumns.map((col, colIdx) => {
                        const pad = colIdx === 0 ? 'px-4' : 'px-3';
                        switch (col.key) {
                          case 'jerarquia':
                            return (
                              <td key={col.key} className={`${pad} py-3 text-blue-600 dark:text-blue-400 font-bold whitespace-nowrap`}>
                                {person.jerarquia}
                              </td>
                            );
                          case 'apellidoNombre':
                            return (
                              <td key={col.key} className={`${pad} py-3 font-bold text-slate-900 dark:text-white`}>
                                {person.apellidoNombre}
                              </td>
                            );
                          case 'dni':
                            return (
                              <td key={col.key} className={`${pad} py-3 font-mono tabular-nums whitespace-nowrap`}>
                                {person.dni}
                              </td>
                            );
                          case 'fechaNacimiento':
                            return (
                              <td key={col.key} className={`${pad} py-3 font-mono tabular-nums whitespace-nowrap`}>
                                {person.fechaNacimiento || 'S/D'}
                              </td>
                            );
                          case 'cumpleanos':
                            return (
                              <td key={col.key} className={`${pad} py-3 whitespace-nowrap`}>
                                <span
                                  className={`inline-flex items-center gap-1.5 font-semibold ${
                                    isBirthdayThisMonth
                                      ? 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-lg'
                                      : 'text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  <Cake className="w-3.5 h-3.5 text-amber-500" />
                                  <span>{cumpleText}</span>
                                </span>
                              </td>
                            );
                          case 'peritoFirmante':
                            return (
                              <td key={col.key} className={`${pad} py-3 whitespace-nowrap`}>
                                <label className={`inline-flex items-center gap-1.5 ${perms.canEdit ? 'cursor-pointer' : 'opacity-80'}`}>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(person.esPeritoFirmante)}
                                    disabled={!perms.canEdit}
                                    onChange={() => handleTogglePeritoFirmante(person)}
                                    className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                  />
                                  <span
                                    className={`text-[11px] font-bold ${
                                      person.esPeritoFirmante
                                        ? 'text-emerald-700 dark:text-emerald-300'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {person.esPeritoFirmante ? 'Firmante' : 'No'}
                                  </span>
                                </label>
                              </td>
                            );
                          case 'vinculosPpi':
                            return (
                              <td key={col.key} className={`${pad} py-3 whitespace-nowrap`}>
                                {ppiCount > 0 ? (
                                  <span
                                    onClick={() => onNavigateToPpi?.()}
                                    className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-700 bg-purple-50 dark:bg-purple-950/60 px-2 py-0.5 rounded-md border border-purple-200 dark:border-purple-800 cursor-pointer hover:bg-purple-100"
                                  >
                                    <ShieldAlert className="w-3 h-3 text-purple-600" />
                                    <span>{ppiCount} PPI</span>
                                  </span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                            );
                          default:
                            return null;
                        }
                      })}
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setViewingPersonDetails(person)}
                            className="p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
                            title="Ver Ficha"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {perms.canExport && (
                            <button
                              onClick={() => setFichaModalTarget({ person, mode: 'individual' })}
                              className="p-1 text-blue-700 dark:text-blue-400 hover:bg-blue-50 rounded"
                              title="Ficha PDF"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {perms.canEdit && (
                            <button
                              onClick={() => {
                                setEditingPerson(person);
                                setIsFormOpen(true);
                              }}
                              className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                              title="Editar"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {perms.canDelete && (
                            <button
                              onClick={() => setDeleteTargetId(person.id!)}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                              title="Eliminar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      {/* Details Modal */}
      {viewingPersonDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative space-y-5">
            <button
              onClick={() => setViewingPersonDetails(null)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="p-3 bg-blue-600/10 text-blue-600 rounded-xl">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-blue-600 uppercase">
                  {viewingPersonDetails.jerarquia}
                </span>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {viewingPersonDetails.apellidoNombre}
                </h2>
                <div className="text-xs text-slate-500 font-mono">
                  D.N.I.: {viewingPersonDetails.dni}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px]">Jerarquía</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {viewingPersonDetails.jerarquia}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block text-[10px]">Apellido y Nombre</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {viewingPersonDetails.apellidoNombre}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block text-[10px]">D.N.I.</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  {viewingPersonDetails.dni || 'S/D'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block text-[10px]">Fecha de Nacimiento</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {viewingPersonDetails.fechaNacimiento || 'S/D'}
                </span>
              </div>

              <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-semibold">
                  <Cake className="w-4 h-4 text-amber-500" />
                  Cumpleaños
                </span>
                <span className="font-bold text-amber-700 dark:text-amber-300">
                  {getDisplayCumpleanos(viewingPersonDetails)}
                </span>
              </div>

              <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <label className={`inline-flex items-center gap-2 font-semibold ${perms.canEdit ? 'cursor-pointer' : ''} ${viewingPersonDetails.esPeritoFirmante ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(viewingPersonDetails.esPeritoFirmante)}
                    disabled={!perms.canEdit}
                    onChange={() => handleTogglePeritoFirmante(viewingPersonDetails)}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <PenTool className="w-4 h-4" />
                  <span>Perito Firmante</span>
                </label>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${viewingPersonDetails.esPeritoFirmante ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>
                  {viewingPersonDetails.esPeritoFirmante ? 'Habilitado' : 'No habilitado'}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center">
              <div>
                {perms.canExport && (
                  <button
                    type="button"
                    onClick={() => setFichaModalTarget({ person: viewingPersonDetails, mode: 'individual' })}
                    className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all active:scale-95"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Generar Ficha PDF</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setViewingPersonDetails(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Form Modal */}
      <PersonalFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingPerson(null);
        }}
        onSave={handleSavePerson}
        initialData={editingPerson}
        catalogs={catalogs}
        delegacionId={delegacionId}
      />

      {/* Nomina PDF Modal */}
      <PersonalNominaPdfModal
        isOpen={isNominaModalOpen}
        onClose={() => setIsNominaModalOpen(false)}
        personalList={filteredPersonal}
        config={institutionalConfig}
      />

      {/* Ficha PDF Modal */}
      <PersonalFichaPdfModal
        isOpen={Boolean(fichaModalTarget)}
        onClose={() => setFichaModalTarget(null)}
        config={institutionalConfig}
        personal={fichaModalTarget?.person}
        mode={fichaModalTarget?.mode}
      />

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={deleteTargetId !== null}
        title="Eliminar Efectivo"
        message="¿Está seguro que desea eliminar este registro de Personal? Esta acción no se puede deshacer."
        confirmText="Eliminar"
        onConfirm={handleDeletePerson}
        onClose={() => setDeleteTargetId(null)}
      />

      <ConfigurableReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        title="Nómina de Personal y Legajos"
        subtitle={`${filteredPersonal.length} efectivos incluidos`}
        filenameBase="SISDIF_Personal"
        sheetName="Personal"
        config={institutionalConfig}
        fields={PERSONAL_REPORT_FIELDS}
        rows={reportRows}
        chartSummary={reportChartSummary}
      />
    </div>
  );
};
