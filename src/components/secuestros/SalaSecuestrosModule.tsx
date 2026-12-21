import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  PackageCheck,
  Plus,
  Search,
  Filter,
  X,
  Edit,
  Trash2,
  Eye,
  FileSpreadsheet,
  History,
  Copy,
  Check,
  MapPin,
  Cpu,
  Smartphone,
  ExternalLink,
  AlertTriangle,
  FileCheck2,
  FolderOpen,
  Tag,
  Settings,
  Scale,
  Microscope,
  Layers,
  ChevronDown,
  ChevronRight,
  ListChecks
} from 'lucide-react';
import {
  ElementoPeritado,
  EstadoElementoPericia,
  Expediente,
  DynamicCatalog,
  InstitutionalConfig,
  ExpedienteCustomFields,
  SisPolUser
} from '../../types/sgp';
import { sgpManager } from '../../db/dexieDb';
import { usePermissions } from '../../context/PermissionsContext';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { SearchableCatalogSelect } from '../common/SearchableCatalogSelect';
import {
  TableColumnDef,
  TableColumnsSelector,
  useTableColumns
} from '../common/TableColumnsSelector';
import {
  ConfigurableReportModal,
  ConfigurableReportField
} from '../common/ConfigurableReportModal';
import {
  useViewModePagination,
  ViewModeToolbar,
  PaginationFooter
} from '../common/ViewModePagination';
import {
  getElementFieldProfile,
  splitLegacyColorEstado,
  formatColorEstadoDisplay
} from '../../utils/elementoFieldProfile';
import {
  CUSTODIA_ORDER,
  CUSTODIA_META,
  getCustodiaMeta,
  normalizeCustodiaEstado
} from '../../utils/custodiaHelper';
import { CustodiaHistorialModal } from '../custodia/CustodiaModals';

interface SalaSecuestrosModuleProps {
  elementos: ElementoPeritado[];
  expedientes: Expediente[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  currentUser?: SisPolUser;
  delegacionId?: number;
  onRefresh: () => void;
  onNavigate?: (module: string) => void;
}

type SalaSectionTab = 'sala' | 'pericia' | 'juzgado' | 'todos';

const DEFAULT_STANDS = ['Stand 1', 'Stand 2', 'Stand 3'];

const DEFAULT_TIPOS = [
  'Celular',
  'Notebook',
  'PC de Escritorio',
  'USB / Pendrive',
  'Disco Rígido / SSD',
  'Tablet',
  'DVR / NVR',
  'Tarjeta de Memoria SD',
  'Router / Módem'
];

const DEFAULT_MARCAS = [
  'Samsung',
  'Motorola',
  'Apple / iPhone / Mac',
  'Xiaomi',
  'LG',
  'Lenovo',
  'HP',
  'Dell',
  'Kingston',
  'SanDisk',
  'Huawei',
  'Genérico / Sin Marca'
];

const SECUESTROS_COLUMNS: TableColumnDef[] = [
  { key: 'stant', label: 'Stand', defaultVisible: true },
  { key: 'expediente', label: 'Expediente / Inf. Técnico', defaultVisible: true },
  { key: 'elemento', label: 'Elemento a Peritar', defaultVisible: true },
  { key: 'marcaModelo', label: 'Marca / Modelo', defaultVisible: true },
  { key: 'identificacion', label: 'Identificación Técnica', defaultVisible: true },
  { key: 'custodia', label: 'Seguimiento / Custodia', defaultVisible: true },
  { key: 'estado', label: 'Estado Pericia', defaultVisible: true }
];

const SECUESTROS_REPORT_FIELDS: ConfigurableReportField[] = [
  { key: 'ubicacionApartado', label: 'Apartado / Situación', defaultVisible: true },
  { key: 'stant', label: 'Stand', defaultVisible: true },
  { key: 'expediente', label: 'Expediente / Año', defaultVisible: true },
  { key: 'informeTecnicoNro', label: 'N° Informe Técnico', defaultVisible: true },
  { key: 'elemento', label: 'Tipo de Elemento', defaultVisible: true },
  { key: 'marca', label: 'Marca', defaultVisible: true },
  { key: 'modelo', label: 'Modelo', defaultVisible: true },
  { key: 'serie', label: 'N° de Serie', defaultVisible: true },
  { key: 'imei', label: 'IMEI', defaultVisible: true },
  { key: 'capacidad', label: 'Capacidad', defaultVisible: false },
  { key: 'colorEstado', label: 'Color / Estado Físico', defaultVisible: false },
  { key: 'custodiaEstado', label: 'Estado de Seguimiento / Custodia', defaultVisible: true },
  { key: 'custodiaResponsable', label: 'Custodio / Ubicación / Destino', defaultVisible: true },
  { key: 'estadoPericia', label: 'Estado Pericia', defaultVisible: true },
  { key: 'fechaIngreso', label: 'Fecha Ingreso', defaultVisible: false },
  { key: 'caratula', label: 'Carátula', defaultVisible: false },
  { key: 'observaciones', label: 'Observaciones', defaultVisible: false }
];

const normalizeSearch = (str: string): string =>
  String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const naturalSort = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/**
 * Classifies where a seized item is physically/administratively located:
 * - 'juzgado': Elevated and/or delivered/returned to the Juzgado/Dependencia
 * - 'pericia': Currently undergoing expertise or delivered/assigned to an expert
 * - 'sala': Stored inside Sala de Secuestros (assigned to Stand 1, Stand 2, Stand 3, etc.)
 */
function classifySecuestroApartado(el: ElementoPeritado): Exclude<SalaSectionTab, 'todos'> {
  const st = normalizeCustodiaEstado(el.custodiaEstado);
  if (
    st === 'ELEVADO_JUZGADO' ||
    st === 'DEVUELTO_SIN_PERITAR' ||
    el.estadoPericia === 'Entregado'
  ) {
    return 'juzgado';
  }
  if (
    st === 'EN_PODER_PERITO' ||
    st === 'EN_ESPERA_RECEPCION' ||
    st === 'TRANSFERIDO_PENDIENTE' ||
    st === 'RECHAZADO' ||
    el.estadoPericia === 'En Proceso'
  ) {
    return 'pericia';
  }
  return 'sala';
}

const getApartadoMeta = (apartado: Exclude<SalaSectionTab, 'todos'>) => {
  switch (apartado) {
    case 'juzgado':
      return {
        label: 'Elevado / Juzgado',
        badgeClass:
          'bg-teal-100 text-teal-900 border-teal-300 dark:bg-teal-950/70 dark:text-teal-200 dark:border-teal-700'
      };
    case 'pericia':
      return {
        label: 'En Pericia / Con Perito',
        badgeClass:
          'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950/70 dark:text-blue-200 dark:border-blue-700'
      };
    default:
      return {
        label: 'En Sala de Secuestros',
        badgeClass:
          'bg-indigo-100 text-indigo-900 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-200 dark:border-indigo-700'
      };
  }
};

const getEstadoPericiaBadge = (estado?: EstadoElementoPericia) => {
  switch (estado) {
    case 'Exitoso':
    case 'Peritado':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800';
    case 'En Proceso':
      return 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800';
    case 'Fallido':
      return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800';
    case 'Entregado':
      return 'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800';
    default:
      return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800';
  }
};

const getCustodiaResponsableText = (el: ElementoPeritado): string => {
  const st = normalizeCustodiaEstado(el.custodiaEstado);
  if (st === 'EN_DEPOSITO') {
    return el.custodiaDepositoUbicacion
      ? `Depósito: ${el.custodiaDepositoUbicacion}`
      : 'Depósito de Secuestro';
  }
  if (st === 'ELEVADO_JUZGADO') {
    return el.custodiaDestinoExterno
      ? `Elevado a: ${el.custodiaDestinoExterno}`
      : 'Elevado a Juzgado / Dependencia';
  }
  if (st === 'DEVUELTO_SIN_PERITAR') {
    return el.custodiaDestinoExterno
      ? `Devuelto a: ${el.custodiaDestinoExterno}`
      : 'Devuelto sin peritar';
  }
  if (st === 'EN_ESPERA_RECEPCION' || st === 'TRANSFERIDO_PENDIENTE') {
    return el.custodiaPendienteParaNombre
      ? `Pendiente: ${el.custodiaPendienteParaNombre}`
      : 'Pendiente de aceptación';
  }
  if (st === 'EN_PODER_PERITO') {
    return el.custodiaUsuarioNombre || el.personalDiligenciamiento || 'En poder de perito';
  }
  if (st === 'RECHAZADO') {
    return el.custodiaPendienteParaNombre
      ? `Rechazó: ${el.custodiaPendienteParaNombre}`
      : 'Recepción rechazada';
  }
  if (el.estadoPericia === 'En Proceso' && el.personalDiligenciamiento) {
    return `Perito: ${el.personalDiligenciamiento}`;
  }
  return el.custodiaUsuarioNombre || 'En Sala de Secuestros';
};

export const SalaSecuestrosModule: React.FC<SalaSecuestrosModuleProps> = ({
  elementos = [],
  expedientes = [],
  catalogs = [],
  institutionalConfig,
  delegacionId = 1,
  onRefresh,
  onNavigate
}) => {
  const perms = usePermissions();
  const colCfg = useTableColumns('sala_secuestros', SECUESTROS_COLUMNS);

  // Active apartado tab
  const [activeTab, setActiveTab] = useState<SalaSectionTab>('sala');
  // Inside 'sala', allow viewing grouped by Stand (default) or flat paginated list
  const [groupByStand, setGroupByStand] = useState<boolean>(true);
  const [collapsedStands, setCollapsedStands] = useState<Record<string, boolean>>({});

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStand, setFilterStand] = useState('');
  const [filterTipo, setFilterTipo] = useState('');
  const [filterCustodia, setFilterCustodia] = useState('');
  const [filterEstado, setFilterEstado] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Modals & UI feedback
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingElemento, setEditingElemento] = useState<ElementoPeritado | null>(null);
  const [viewingElemento, setViewingElemento] = useState<ElementoPeritado | null>(null);
  const [standTarget, setStandTarget] = useState<ElementoPeritado | null>(null);
  const [quickStandValue, setQuickStandValue] = useState('');
  const [showAddQuickStand, setShowAddQuickStand] = useState(false);
  const [newQuickStandInput, setNewQuickStandInput] = useState('');
  const [savingQuickStand, setSavingQuickStand] = useState(false);
  const [quickStandError, setQuickStandError] = useState<string | null>(null);

  const [isManageStandsOpen, setIsManageStandsOpen] = useState(false);
  const [newStandName, setNewStandName] = useState('');
  const [manageStandError, setManageStandError] = useState<string | null>(null);
  const [manageStandSaving, setManageStandSaving] = useState(false);
  const [confirmDeleteStand, setConfirmDeleteStand] = useState<{ id: number; value: string } | null>(null);

  const [localAddedStands, setLocalAddedStands] = useState<string[]>([]);
  const [historialTarget, setHistorialTarget] = useState<ElementoPeritado | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ElementoPeritado | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);

  // Context menu (right-click)
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    elemento: ElementoPeritado;
  } | null>(null);

  // Registration / Edit form states
  const [formExpedienteId, setFormExpedienteId] = useState('');
  const [formStand, setFormStand] = useState('');
  const [showAddStand, setShowAddStand] = useState(false);
  const [newStandFormInput, setNewStandFormInput] = useState('');

  const [formElemento, setFormElemento] = useState('Celular');
  const [showAddTipo, setShowAddTipo] = useState(false);
  const [newTipoInput, setNewTipoInput] = useState('');
  const [localAddedTipos, setLocalAddedTipos] = useState<string[]>([]);

  const [formMarca, setFormMarca] = useState('Samsung');
  const [showAddMarca, setShowAddMarca] = useState(false);
  const [newMarcaInput, setNewMarcaInput] = useState('');
  const [localAddedMarcas, setLocalAddedMarcas] = useState<string[]>([]);

  const [formModelo, setFormModelo] = useState('');
  const [formSerie, setFormSerie] = useState('');
  const [formImei, setFormImei] = useState('');
  const [formCapacidad, setFormCapacidad] = useState('');
  const [formColor, setFormColor] = useState('');
  const [formEstadoFisico, setFormEstadoFisico] = useState('');
  const [formClaveAcceso, setFormClaveAcceso] = useState('');
  const [formObservaciones, setFormObservaciones] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const showToast = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setToastMsg({ text, type });
    window.setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  }, []);

  // Dismiss context menu on outside click, scroll, resize, or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const handleOpenContextMenu = (e: React.MouseEvent, el: ElementoPeritado) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 268;
    const menuHeight = 365;
    const maxX = Math.max(8, window.innerWidth - menuWidth - 10);
    const maxY = Math.max(8, window.innerHeight - menuHeight - 10);
    setContextMenu({
      x: Math.min(Math.max(8, e.clientX), maxX),
      y: Math.min(Math.max(8, e.clientY), maxY),
      elemento: el
    });
  };

  const fieldProfile = useMemo(() => getElementFieldProfile(formElemento), [formElemento]);

  const expedientesMap = useMemo(() => {
    const map: Record<number, Expediente> = {};
    expedientes.forEach((exp) => {
      if (exp.id) map[Number(exp.id)] = exp;
    });
    return map;
  }, [expedientes]);

  const elementosMap = useMemo(() => {
    const map: Record<number, ElementoPeritado> = {};
    elementos.forEach((el) => {
      if (el.id) map[Number(el.id)] = el;
    });
    return map;
  }, [elementos]);

  // Catalog rows strictly from SQLite for deletion/management
  const standCatalogRows = useMemo(
    () =>
      catalogs
        .filter((c) => c.category === 'SalaStand')
        .sort((a, b) => naturalSort(String(a.value || ''), String(b.value || ''))),
    [catalogs]
  );

  // Merged Stand options for dropdowns (defaults Stand 1, Stand 2, Stand 3 if catalog empty)
  const standOptions = useMemo(() => {
    const fromCat = standCatalogRows.map((c) => String(c.value ?? '').trim()).filter(Boolean);
    const base = fromCat.length > 0 ? fromCat : DEFAULT_STANDS;
    const merged = [...base, ...localAddedStands];
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const s of merged) {
      const clean = s.trim();
      if (!clean) continue;
      const k = clean.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      unique.push(clean);
    }
    return unique.sort(naturalSort);
  }, [standCatalogRows, localAddedStands]);

  const expedienteOptions = useMemo(
    () =>
      expedientes
        .filter((e) => e.id !== undefined)
        .map((e) => {
          let infNro = '';
          try {
            const custom: ExpedienteCustomFields = e.customFieldsJson
              ? JSON.parse(e.customFieldsJson)
              : {};
            infNro = custom.informeTecnicoNro || '';
          } catch {
            infNro = '';
          }
          return {
            value: String(e.id),
            label: `Expte. N° ${e.nroExpediente}/${e.anio} — ${(e.caratula || 'Sin carátula').slice(0, 75)}`,
            hint: [infNro ? `Inf. Téc.: ${infNro}` : '', e.dependencia || ''].filter(Boolean).join(' • ')
          };
        }),
    [expedientes]
  );

  const tiposOptions = useMemo(() => {
    const fromCat = catalogs
      .filter((c) => c.category === 'ElementoTipo')
      .map((c) => String(c.value ?? '').trim())
      .filter(Boolean);
    const merged = [...(fromCat.length > 0 ? fromCat : DEFAULT_TIPOS), ...localAddedTipos];
    if (formElemento) merged.push(formElemento);
    return Array.from(new Set(merged));
  }, [catalogs, localAddedTipos, formElemento]);

  const marcasOptions = useMemo(() => {
    const fromCat = catalogs
      .filter((c) => c.category === 'MarcaElemento')
      .map((c) => String(c.value ?? '').trim())
      .filter(Boolean);
    const merged = [...(fromCat.length > 0 ? fromCat : DEFAULT_MARCAS), ...localAddedMarcas];
    if (formMarca) merged.push(formMarca);
    return Array.from(new Set(merged));
  }, [catalogs, localAddedMarcas, formMarca]);

  const yearsOptions = useMemo(() => {
    const yrs = new Set<string>();
    elementos.forEach((el) => {
      if (el.anio) yrs.add(String(el.anio));
    });
    return Array.from(yrs).sort((a, b) => b.localeCompare(a));
  }, [elementos]);

  // Split all elements into the 3 apartados
  const partitioned = useMemo(() => {
    const sala: ElementoPeritado[] = [];
    const pericia: ElementoPeritado[] = [];
    const juzgado: ElementoPeritado[] = [];
    for (const el of elementos) {
      const dest = classifySecuestroApartado(el);
      if (dest === 'juzgado') juzgado.push(el);
      else if (dest === 'pericia') pericia.push(el);
      else sala.push(el);
    }
    return { sala, pericia, juzgado };
  }, [elementos]);

  // Count how many elements reference each Stand (both total and currently in Sala)
  const standCounts = useMemo(() => {
    const inSala = new Map<string, number>();
    const total = new Map<string, number>();
    let sinStandEnSala = 0;

    for (const el of elementos) {
      const s = String(el.stant ?? '').trim();
      const key = s.toLowerCase();
      const inSalaFlag = classifySecuestroApartado(el) === 'sala';
      if (s) {
        total.set(key, (total.get(key) || 0) + 1);
        if (inSalaFlag) {
          inSala.set(key, (inSala.get(key) || 0) + 1);
        }
      } else if (inSalaFlag) {
        sinStandEnSala += 1;
      }
    }
    return { inSala, total, sinStandEnSala };
  }, [elementos]);

  // All Stand labels to display as cards/groups in Sala (configured + any legacy value present in Sala)
  const salaStandKeys = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of standOptions) {
      map.set(s.toLowerCase(), s);
    }
    for (const el of partitioned.sala) {
      const raw = String(el.stant ?? '').trim();
      if (raw && !map.has(raw.toLowerCase())) {
        map.set(raw.toLowerCase(), raw);
      }
    }
    return Array.from(map.values()).sort(naturalSort);
  }, [standOptions, partitioned.sala]);

  // Base list according to active apartado tab
  const tabBaseList = useMemo(() => {
    if (activeTab === 'sala') return partitioned.sala;
    if (activeTab === 'pericia') return partitioned.pericia;
    if (activeTab === 'juzgado') return partitioned.juzgado;
    return elementos;
  }, [activeTab, partitioned, elementos]);

  // Apply search & dropdown filters
  const filteredElementos = useMemo(() => {
    const q = normalizeSearch(searchTerm);
    return tabBaseList.filter((el) => {
      const rawStand = String(el.stant ?? '').trim();
      if (filterStand === '__SIN_STANT__' && rawStand) return false;
      if (
        filterStand &&
        filterStand !== '__SIN_STANT__' &&
        rawStand.toLowerCase() !== filterStand.toLowerCase()
      ) {
        return false;
      }
      if (filterTipo && el.elemento !== filterTipo) return false;
      if (filterEstado && (el.estadoPericia || 'Pendiente') !== filterEstado) return false;
      if (filterYear && String(el.anio || '') !== filterYear) return false;
      if (filterCustodia && normalizeCustodiaEstado(el.custodiaEstado) !== filterCustodia) {
        return false;
      }
      if (q) {
        const exp = expedientesMap[Number(el.expedienteId)];
        const meta = getCustodiaMeta(el.custodiaEstado);
        const apartado = getApartadoMeta(classifySecuestroApartado(el)).label;
        const hay = [
          rawStand,
          rawStand ? `stand ${rawStand} stant ${rawStand}` : 'sin stand sin stant',
          apartado,
          el.expedienteNro,
          el.anio,
          `${el.expedienteNro}/${el.anio}`,
          el.caratula,
          exp?.caratula,
          el.informeTecnicoNro,
          el.elemento,
          el.marca,
          el.modelo,
          el.serie,
          el.imei,
          el.capacidad,
          el.color,
          el.estadoFisico,
          el.estadoPericia,
          meta.label,
          el.custodiaUsuarioNombre,
          el.custodiaPendienteParaNombre,
          el.custodiaDepositoUbicacion,
          el.custodiaDestinoExterno,
          el.custodiaNotaOficio,
          el.custodiaUltimoMotivo,
          el.personalDiligenciamiento,
          el.peritoFirmante,
          el.observaciones
        ]
          .filter(Boolean)
          .join(' ');
        if (!normalizeSearch(hay).includes(q)) return false;
      }
      return true;
    });
  }, [
    tabBaseList,
    expedientesMap,
    searchTerm,
    filterStand,
    filterTipo,
    filterCustodia,
    filterEstado,
    filterYear
  ]);

  // Grouped elements per Stand (for Sala tab when groupByStand === true)
  const groupedByStand = useMemo(() => {
    const groups: { key: string; label: string; items: ElementoPeritado[]; isUnassigned?: boolean }[] = [];
    const byKey = new Map<string, ElementoPeritado[]>();
    const unassigned: ElementoPeritado[] = [];

    for (const el of filteredElementos) {
      const raw = String(el.stant ?? '').trim();
      if (!raw) {
        unassigned.push(el);
        continue;
      }
      const k = raw.toLowerCase();
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k)!.push(el);
    }

    const keysToShow =
      filterStand && filterStand !== '__SIN_STANT__'
        ? salaStandKeys.filter((s) => s.toLowerCase() === filterStand.toLowerCase())
        : filterStand === '__SIN_STANT__'
        ? []
        : salaStandKeys;

    for (const label of keysToShow) {
      const items = byKey.get(label.toLowerCase()) || [];
      // Hide empty configured stands only if actively searching
      if (searchTerm.trim() && items.length === 0) continue;
      groups.push({ key: label.toLowerCase(), label, items });
    }

    // Include unassigned only if present (or explicitly filtered)
    if (unassigned.length > 0 || filterStand === '__SIN_STANT__') {
      groups.push({
        key: '__sin_stand__',
        label: 'Sin Stand Asignado',
        items: unassigned,
        isUnassigned: true
      });
    }

    return groups;
  }, [filteredElementos, salaStandKeys, filterStand, searchTerm]);

  const pagination = useViewModePagination(`sala_secuestros_${activeTab}`, filteredElementos, {
    defaultViewMode: 'tabla',
    defaultPageSize: 20
  });

  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterStand('');
    setFilterTipo('');
    setFilterCustodia('');
    setFilterEstado('');
    setFilterYear('');
  };

  const getExpedienteMeta = (expIdNum: number) => {
    const exp = expedientesMap[expIdNum];
    if (!exp) return null;
    let custom: ExpedienteCustomFields = {};
    try {
      custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
    } catch {
      custom = {};
    }
    return { exp, custom };
  };

  const persistCatalogValue = async (
    category: 'ElementoTipo' | 'MarcaElemento' | 'SalaStand',
    raw: string,
    existing: string[],
    setLocalAdded: React.Dispatch<React.SetStateAction<string[]>>
  ): Promise<string> => {
    const clean = raw.trim().replace(/\s+/g, ' ');
    if (!clean) return '';
    const found = existing.find((x) => x.toLowerCase() === clean.toLowerCase());
    if (found) return found;
    await sgpManager.addDynamicCatalog({ category, value: clean });
    setLocalAdded((prev) =>
      prev.some((x) => x.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
    return clean;
  };

  // Ensure default Stand 1, 2, 3 exist in DB before opening "Gestionar Stands" or deleting
  const handleAddStandFromManager = async (e: React.FormEvent) => {
    e.preventDefault();
    setManageStandError(null);
    const clean = newStandName.trim().replace(/\s+/g, ' ');
    if (!clean) {
      setManageStandError('Ingrese el nombre o número del Stand (ej. Stand 4).');
      return;
    }
    const dup = standOptions.find((s) => s.toLowerCase() === clean.toLowerCase());
    if (dup) {
      setManageStandError(`El "${dup}" ya existe en la lista de Stands.`);
      return;
    }
    setManageStandSaving(true);
    try {
      // Seed defaults if catalog had none yet so Stand 1, 2, 3 aren't lost
      if (standCatalogRows.length === 0) {
        for (const def of DEFAULT_STANDS) {
          if (def.toLowerCase() !== clean.toLowerCase()) {
            await sgpManager.addDynamicCatalog({ category: 'SalaStand', value: def });
          }
        }
      }
      await sgpManager.addDynamicCatalog({ category: 'SalaStand', value: clean });
      setLocalAddedStands((prev) =>
        prev.some((x) => x.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
      );
      setNewStandName('');
      await onRefresh();
      showToast(`"${clean}" agregado a Sala de Secuestros.`);
    } catch (err: any) {
      setManageStandError(err?.message || 'No se pudo agregar el Stand.');
    } finally {
      setManageStandSaving(false);
    }
  };

  const handleConfirmDeleteStand = async () => {
    if (!confirmDeleteStand) return;
    try {
      await sgpManager.deleteDynamicCatalog(confirmDeleteStand.id);
      setLocalAddedStands((prev) =>
        prev.filter((s) => s.toLowerCase() !== confirmDeleteStand.value.toLowerCase())
      );
      if (filterStand.toLowerCase() === confirmDeleteStand.value.toLowerCase()) {
        setFilterStand('');
      }
      await onRefresh();
      showToast(`"${confirmDeleteStand.value}" eliminado.`);
    } catch (err: any) {
      setManageStandError(err?.message || 'Error al eliminar el Stand.');
    } finally {
      setConfirmDeleteStand(null);
    }
  };

  const handleOpenNew = (presetStand?: string) => {
    if (!perms.canCreate) return;
    setEditingElemento(null);
    setFormError(null);
    setShowAddStand(false);
    setNewStandFormInput('');
    setShowAddTipo(false);
    setShowAddMarca(false);
    setNewTipoInput('');
    setNewMarcaInput('');
    setFormExpedienteId(expedientes[0]?.id ? String(expedientes[0].id) : '');
    setFormStand(presetStand || (filterStand && filterStand !== '__SIN_STANT__' ? filterStand : ''));
    setFormElemento(tiposOptions[0] || 'Celular');
    setFormMarca(marcasOptions[0] || 'Samsung');
    setFormModelo('');
    setFormSerie('');
    setFormImei('');
    setFormCapacidad('');
    setFormColor('');
    setFormEstadoFisico('');
    setFormClaveAcceso('');
    setFormObservaciones('');
    setIsFormOpen(true);
  };

  const handleOpenEdit = (el: ElementoPeritado) => {
    if (!perms.canEdit) return;
    setEditingElemento(el);
    setFormError(null);
    setShowAddStand(false);
    setNewStandFormInput('');
    setShowAddTipo(false);
    setShowAddMarca(false);
    setNewTipoInput('');
    setNewMarcaInput('');
    const { color, estadoFisico } = splitLegacyColorEstado(el);
    setFormExpedienteId(el.expedienteId ? String(el.expedienteId) : '');
    setFormStand(el.stant || '');
    setFormElemento(el.elemento || 'Celular');
    setFormMarca(el.marca || 'Samsung');
    setFormModelo(el.modelo || '');
    setFormSerie(el.serie || '');
    setFormImei(el.imei || '');
    setFormCapacidad(el.capacidad || '');
    setFormColor(color);
    setFormEstadoFisico(estadoFisico);
    setFormClaveAcceso(el.claveAcceso || '');
    setFormObservaciones(el.observaciones || '');
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingElemento?.id ? !perms.canEdit : !perms.canCreate) return;
    setFormError(null);

    const expIdNum = parseInt(formExpedienteId, 10);
    if (!expIdNum || isNaN(expIdNum)) {
      setFormError('Debe seleccionar el Expediente vinculado al secuestro.');
      return;
    }

    setIsSaving(true);
    try {
      let resolvedStand = formStand.trim();
      if (showAddStand && newStandFormInput.trim()) {
        if (standCatalogRows.length === 0) {
          for (const def of DEFAULT_STANDS) {
            await sgpManager.addDynamicCatalog({ category: 'SalaStand', value: def });
          }
        }
        resolvedStand = await persistCatalogValue(
          'SalaStand',
          newStandFormInput,
          standOptions,
          setLocalAddedStands
        );
        setShowAddStand(false);
        setNewStandFormInput('');
      }
      if (!resolvedStand) {
        setFormError('Debe seleccionar un Stand (ej. Stand 1, Stand 2, Stand 3) para guardar el secuestro.');
        return;
      }

      let resolvedElemento = formElemento;
      if (showAddTipo && newTipoInput.trim()) {
        resolvedElemento = await persistCatalogValue(
          'ElementoTipo',
          newTipoInput,
          tiposOptions,
          setLocalAddedTipos
        );
        setShowAddTipo(false);
        setNewTipoInput('');
      }
      if (!resolvedElemento) {
        setFormError('Debe seleccionar o agregar el Tipo de Elemento.');
        return;
      }

      let resolvedMarca = formMarca;
      if (showAddMarca && newMarcaInput.trim()) {
        resolvedMarca = await persistCatalogValue(
          'MarcaElemento',
          newMarcaInput,
          marcasOptions,
          setLocalAddedMarcas
        );
        setShowAddMarca(false);
        setNewMarcaInput('');
      }
      if (!resolvedMarca) {
        setFormError('Debe seleccionar o agregar la Marca del elemento.');
        return;
      }

      const activeProfile = getElementFieldProfile(resolvedElemento);
      const meta = getExpedienteMeta(expIdNum);
      const nowIso = new Date().toISOString();
      const cleanColor = activeProfile.showColor ? formColor.trim() : '';
      const cleanEstadoFisico = activeProfile.showEstadoFisico ? formEstadoFisico.trim() : '';

      const payload: ElementoPeritado = {
        ...(editingElemento || {}),
        id: editingElemento?.id,
        expedienteId: expIdNum,
        expedienteNro: meta?.exp.nroExpediente || editingElemento?.expedienteNro || '',
        anio: meta?.exp.anio || editingElemento?.anio || new Date().getFullYear().toString(),
        caratula: meta?.exp.caratula || editingElemento?.caratula || '',
        fechaIngreso: meta?.exp.fechaIngreso || editingElemento?.fechaIngreso || '',
        fechaPericia: editingElemento?.fechaPericia || meta?.custom.fechaPericia || '',
        informeTecnicoNro:
          meta?.custom.informeTecnicoNro || editingElemento?.informeTecnicoNro || '',
        personalDiligenciamiento:
          editingElemento?.personalDiligenciamiento ||
          meta?.custom.personalDiligenciamiento ||
          meta?.exp.personalAsignado ||
          '',
        peritoFirmante: editingElemento?.peritoFirmante || '',
        operador: editingElemento?.operador || '',
        stant: resolvedStand,
        elemento: resolvedElemento,
        marca: resolvedMarca,
        modelo: activeProfile.showModelo ? formModelo.trim() : '',
        serie: activeProfile.showSerie ? formSerie.trim() : '',
        imei: activeProfile.showImei ? formImei.trim() : '',
        capacidad: activeProfile.showCapacidad ? formCapacidad.trim() : '',
        color: cleanColor,
        estadoFisico: cleanEstadoFisico,
        colorEstado: formatColorEstadoDisplay({
          color: cleanColor,
          estadoFisico: cleanEstadoFisico
        }),
        precinto: editingElemento?.precinto || '',
        claveAcceso: activeProfile.showClaveAcceso ? formClaveAcceso.trim() : '',
        tareaRealizada: editingElemento?.tareaRealizada || '',
        estadoPericia: editingElemento?.estadoPericia || 'Pendiente',
        resultadoDetalle: editingElemento?.resultadoDetalle || '',
        observaciones: formObservaciones.trim(),
        createdAt: editingElemento?.createdAt || nowIso,
        updatedAt: nowIso,
        delegacionId: editingElemento?.delegacionId || delegacionId || 1
      };

      await sgpManager.saveElemento(payload);
      await onRefresh();
      setIsFormOpen(false);
      setEditingElemento(null);
      showToast(
        editingElemento
          ? `Secuestro actualizado en ${resolvedStand}.`
          : `Secuestro registrado en ${resolvedStand}.`
      );
    } catch (err: any) {
      setFormError(err?.message || 'Error al guardar el secuestro.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenQuickStand = (el: ElementoPeritado) => {
    if (!perms.canEdit) return;
    setStandTarget(el);
    setQuickStandValue(el.stant || '');
    setShowAddQuickStand(false);
    setNewQuickStandInput('');
    setQuickStandError(null);
  };

  const handleSaveQuickStand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!standTarget || !perms.canEdit) return;
    setSavingQuickStand(true);
    setQuickStandError(null);
    try {
      let resolved = quickStandValue.trim();
      if (showAddQuickStand && newQuickStandInput.trim()) {
        if (standCatalogRows.length === 0) {
          for (const def of DEFAULT_STANDS) {
            await sgpManager.addDynamicCatalog({ category: 'SalaStand', value: def });
          }
        }
        resolved = await persistCatalogValue(
          'SalaStand',
          newQuickStandInput,
          standOptions,
          setLocalAddedStands
        );
      }
      if (!resolved) {
        setQuickStandError('Debe seleccionar un Stand para asignar el elemento.');
        return;
      }
      await sgpManager.saveElemento({
        ...standTarget,
        stant: resolved,
        updatedAt: new Date().toISOString()
      });
      await onRefresh();
      showToast(`Elemento ubicado en "${resolved}".`);
      setStandTarget(null);
    } catch (err: any) {
      setQuickStandError(err?.message || 'Error al actualizar el Stand.');
    } finally {
      setSavingQuickStand(false);
    }
  };

  const handleCopyInfo = async (el: ElementoPeritado) => {
    const apartado = getApartadoMeta(classifySecuestroApartado(el)).label;
    const parts = [
      apartado,
      el.stant ? `Stand: ${el.stant}` : 'Sin Stand',
      `${el.elemento} ${el.marca} ${el.modelo || ''}`.trim(),
      el.serie ? `Serie: ${el.serie}` : '',
      el.imei ? `IMEI: ${el.imei}` : '',
      `Expte: ${el.expedienteNro}/${el.anio}`,
      `Custodia: ${getCustodiaMeta(el.custodiaEstado).label}`
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(parts.join(' | '));
      showToast('Identificación y ubicación copiadas al portapapeles.');
    } catch {
      showToast('No se pudo copiar automáticamente.', 'err');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete?.id || !perms.canDelete) return;
    try {
      await sgpManager.deleteElemento(confirmDelete.id);
      await onRefresh();
      showToast('Secuestro eliminado.');
    } catch (err: any) {
      showToast(err?.message || 'Error al eliminar el secuestro.', 'err');
    } finally {
      setConfirmDelete(null);
    }
  };

  // Report rows & charts
  const reportRows = useMemo(
    () =>
      filteredElementos.map((el) => ({
        ubicacionApartado: getApartadoMeta(classifySecuestroApartado(el)).label,
        stant: el.stant || 'Sin Stand',
        expediente: `${el.expedienteNro || 'S/N'}/${el.anio || ''}`,
        informeTecnicoNro: el.informeTecnicoNro || '-',
        elemento: el.elemento || '',
        marca: el.marca || '',
        modelo: el.modelo || '-',
        serie: el.serie || '-',
        imei: el.imei || '-',
        capacidad: el.capacidad || '-',
        colorEstado: formatColorEstadoDisplay(el) || '-',
        custodiaEstado: getCustodiaMeta(el.custodiaEstado).label,
        custodiaResponsable: getCustodiaResponsableText(el),
        estadoPericia: el.estadoPericia || 'Pendiente',
        fechaIngreso: el.fechaIngreso || '-',
        caratula: el.caratula || '-',
        observaciones: el.observaciones || '-'
      })),
    [filteredElementos]
  );

  const reportChartSummary = useMemo(() => {
    const byApartado = new Map<string, number>();
    const byStand = new Map<string, number>();
    filteredElementos.forEach((el) => {
      const apLabel = getApartadoMeta(classifySecuestroApartado(el)).label;
      byApartado.set(apLabel, (byApartado.get(apLabel) || 0) + 1);
      const stLabel = el.stant || 'Sin Stand';
      byStand.set(stLabel, (byStand.get(stLabel) || 0) + 1);
    });
    const palette = ['#4f46e5', '#2563eb', '#0d9488', '#10b981', '#f59e0b', '#7c3aed', '#e11d48'];
    return {
      donutTitle: 'Por Apartado',
      donutCenterLabel: 'Secuestros',
      donutItems: Array.from(byApartado.entries()).map(([label, value], i) => ({
        label,
        value,
        color: palette[i % palette.length]
      })),
      barsTitle: 'Distribución por Stand',
      barsItems: Array.from(byStand.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([label, value], i) => ({
          label,
          value,
          color: palette[i % palette.length]
        })),
      kpis: [
        { label: 'En Sala', value: partitioned.sala.length },
        { label: 'En Pericia', value: partitioned.pericia.length },
        { label: 'Elevados / Juzgado', value: partitioned.juzgado.length }
      ]
    };
  }, [filteredElementos, partitioned]);

  const activeFiltersCount = [
    searchTerm,
    filterStand,
    filterTipo,
    filterCustodia,
    filterEstado,
    filterYear
  ].filter(Boolean).length;

  const renderStandBadge = (el: ElementoPeritado) => {
    const clean = String(el.stant ?? '').trim();
    if (clean) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (perms.canEdit) handleOpenQuickStand(el);
            else setFilterStand(clean);
          }}
          title={perms.canEdit ? 'Clic para cambiar de Stand' : 'Filtrar por este Stand'}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700 font-bold text-xs hover:bg-indigo-200 dark:hover:bg-indigo-900/70 transition-colors whitespace-nowrap"
        >
          <Tag className="w-3 h-3 shrink-0" />
          <span>{clean}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (perms.canEdit) handleOpenQuickStand(el);
        }}
        disabled={!perms.canEdit}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-dashed border-amber-300 dark:border-amber-700 text-[10px] font-bold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors disabled:opacity-60 whitespace-nowrap"
      >
        <MapPin className="w-3 h-3 shrink-0" />
        <span>{perms.canEdit ? 'Asignar Stand' : 'Sin Stand'}</span>
      </button>
    );
  };

  /** Reusable renderer for any collection of elements in the active viewMode */
  const renderItemsCollection = (items: ElementoPeritado[]) => {
    if (items.length === 0) {
      return (
        <div className="px-4 py-6 text-center text-xs text-slate-400">
          Sin elementos en esta ubicación.
        </div>
      );
    }

    if (pagination.viewMode === 'tabla') {
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {colCfg.orderedVisibleColumns.map((col) => (
                  <th key={col.key} className="px-3.5 py-2.5 whitespace-nowrap">
                    {col.label}
                  </th>
                ))}
                <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {items.map((el) => {
                const meta = getCustodiaMeta(el.custodiaEstado);
                return (
                  <tr
                    key={el.id}
                    onContextMenu={(e) => handleOpenContextMenu(e, el)}
                    onDoubleClick={() => setViewingElemento(el)}
                    title="Clic derecho para ver acciones y seguimiento"
                    className={`${meta.borderLeftClass} ${meta.rowClass} cursor-context-menu transition-colors`}
                  >
                    {colCfg.orderedVisibleColumns.map((col) => {
                      switch (col.key) {
                        case 'stant':
                          return (
                            <td key={col.key} className="px-3.5 py-2.5 whitespace-nowrap">
                              {renderStandBadge(el)}
                            </td>
                          );
                        case 'expediente':
                          return (
                            <td key={col.key} className="px-3.5 py-2.5">
                              <div className="font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                                {el.expedienteNro || 'S/N'}/{el.anio || ''}
                              </div>
                              {el.informeTecnicoNro && (
                                <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">
                                  Inf: {el.informeTecnicoNro}
                                </div>
                              )}
                              <div className="text-[10px] text-slate-500 truncate max-w-[200px]">
                                {el.caratula || ''}
                              </div>
                            </td>
                          );
                        case 'elemento':
                          return (
                            <td
                              key={col.key}
                              className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap"
                            >
                              {el.elemento}
                            </td>
                          );
                        case 'marcaModelo':
                          return (
                            <td key={col.key} className="px-3.5 py-2.5">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {el.marca || '-'}
                              </div>
                              {el.modelo && (
                                <div className="text-[10px] text-slate-500">{el.modelo}</div>
                              )}
                            </td>
                          );
                        case 'identificacion':
                          return (
                            <td
                              key={col.key}
                              className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300"
                            >
                              {el.imei && <div>IMEI: {el.imei}</div>}
                              {el.serie && <div>S/N: {el.serie}</div>}
                              {el.capacidad && <div>Cap: {el.capacidad}</div>}
                              {!el.imei && !el.serie && !el.capacidad && (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          );
                        case 'custodia':
                          return (
                            <td key={col.key} className="px-3.5 py-2.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${meta.badgeClass}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                                {meta.shortLabel}
                              </span>
                              <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5 truncate max-w-[190px]">
                                {getCustodiaResponsableText(el)}
                              </div>
                            </td>
                          );
                        case 'estado':
                          return (
                            <td key={col.key} className="px-3.5 py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-bold ${getEstadoPericiaBadge(
                                  el.estadoPericia
                                )}`}
                              >
                                {el.estadoPericia || 'Pendiente'}
                              </span>
                            </td>
                          );
                        default:
                          return null;
                      }
                    })}
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingElemento(el)}
                          title="Ver Ficha y Seguimiento"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistorialTarget(el)}
                          title="Historial de Custodia / Seguimiento"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        {perms.canEdit && (
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(el)}
                            title="Editar Secuestro"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {perms.canDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(el)}
                            title="Eliminar Secuestro"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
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
      );
    }

    if (pagination.viewMode === 'lista') {
      return (
        <div className="p-3 space-y-2">
          {items.map((el) => {
            const meta = getCustodiaMeta(el.custodiaEstado);
            return (
              <div
                key={el.id}
                onContextMenu={(e) => handleOpenContextMenu(e, el)}
                onDoubleClick={() => setViewingElemento(el)}
                className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 ${meta.borderLeftClass} flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-context-menu hover:border-indigo-400/60 transition-colors`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="shrink-0 pt-0.5">{renderStandBadge(el)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {el.elemento} {el.marca} {el.modelo || ''}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-slate-500">
                        Expte. {el.expedienteNro}/{el.anio}
                      </span>
                      {el.informeTecnicoNro && (
                        <span className="text-[10px] font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          Inf: {el.informeTecnicoNro}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {el.caratula || 'Sin carátula'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[10px] font-mono text-slate-600 dark:text-slate-400">
                      {el.imei && <span>IMEI: {el.imei}</span>}
                      {el.serie && <span>S/N: {el.serie}</span>}
                      <span className={`px-2 py-0.5 rounded border font-sans font-bold ${meta.badgeClass}`}>
                        {meta.shortLabel}
                      </span>
                      <span className="font-sans text-slate-500">
                        {getCustodiaResponsableText(el)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${getEstadoPericiaBadge(
                      el.estadoPericia
                    )}`}
                  >
                    {el.estadoPericia || 'Pendiente'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewingElemento(el)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Ver ficha"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistorialTarget(el)}
                    className="p-1.5 rounded-lg text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                    title="Historial de custodia"
                  >
                    <History className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    if (pagination.viewMode === 'cuadricula') {
      return (
        <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {items.map((el) => {
            const meta = getCustodiaMeta(el.custodiaEstado);
            return (
              <div
                key={el.id}
                onContextMenu={(e) => handleOpenContextMenu(e, el)}
                onDoubleClick={() => setViewingElemento(el)}
                className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 ${meta.borderLeftClass} flex flex-col justify-between gap-3 cursor-context-menu hover:shadow-md transition-all`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    {renderStandBadge(el)}
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${getEstadoPericiaBadge(
                        el.estadoPericia
                      )}`}
                    >
                      {el.estadoPericia || 'Pendiente'}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
                      {el.elemento.toLowerCase().includes('celular') ? (
                        <Smartphone className="w-4 h-4 text-blue-500 shrink-0" />
                      ) : (
                        <Cpu className="w-4 h-4 text-indigo-500 shrink-0" />
                      )}
                      <span className="truncate">{el.elemento}</span>
                    </div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                      {el.marca} {el.modelo || ''}
                    </p>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 space-y-0.5">
                    <div>
                      Expte:{' '}
                      <strong className="text-slate-700 dark:text-slate-200">
                        {el.expedienteNro}/{el.anio}
                      </strong>
                    </div>
                    {el.informeTecnicoNro && <div>Inf. Téc.: {el.informeTecnicoNro}</div>}
                    {el.imei && <div className="truncate">IMEI: {el.imei}</div>}
                    {el.serie && <div className="truncate">S/N: {el.serie}</div>}
                  </div>
                </div>
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                      {meta.shortLabel}
                    </span>
                    <div className="text-[10px] text-slate-500 truncate mt-1">
                      {getCustodiaResponsableText(el)}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setViewingElemento(el)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Ver ficha"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistorialTarget(el)}
                      className="p-1.5 rounded-lg text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                      title="Historial de seguimiento"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                    {perms.canEdit && (
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(el)}
                        className="p-1.5 rounded-lg text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/50"
                        title="Editar"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    // Compacta
    return (
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {items.map((el) => {
          const meta = getCustodiaMeta(el.custodiaEstado);
          return (
            <div
              key={el.id}
              onContextMenu={(e) => handleOpenContextMenu(e, el)}
              onDoubleClick={() => setViewingElemento(el)}
              className={`${meta.borderLeftClass} px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs cursor-context-menu hover:bg-slate-50 dark:hover:bg-slate-800/50`}
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                {renderStandBadge(el)}
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                  {el.expedienteNro}/{el.anio}
                </span>
                <span className="font-bold text-slate-900 dark:text-white truncate">
                  {el.elemento} {el.marca} {el.modelo || ''}
                </span>
                {(el.imei || el.serie) && (
                  <span className="font-mono text-[10px] text-slate-500 truncate">
                    {el.imei ? `IMEI ${el.imei}` : `S/N ${el.serie}`}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${meta.badgeClass}`}
                >
                  {meta.shortLabel}
                </span>
                <span className="text-[10px] text-slate-500 hidden sm:inline truncate max-w-[160px]">
                  {getCustodiaResponsableText(el)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const tabOptions: {
    id: SalaSectionTab;
    label: string;
    desc: string;
    count: number;
    Icon: React.FC<{ className?: string }>;
    activeClass: string;
  }[] = [
    {
      id: 'sala',
      label: 'En Sala (Por Stand)',
      desc: 'Elementos alojados en Stands',
      count: partitioned.sala.length,
      Icon: PackageCheck,
      activeClass: 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
    },
    {
      id: 'pericia',
      label: 'En Pericia / Con Perito',
      desc: 'En proceso o entregados al perito',
      count: partitioned.pericia.length,
      Icon: Microscope,
      activeClass: 'bg-blue-600 text-white border-blue-600 shadow-sm'
    },
    {
      id: 'juzgado',
      label: 'Elevados / Entregados al Juzgado',
      desc: 'Remitidos o devueltos al Juzgado',
      count: partitioned.juzgado.length,
      Icon: Scale,
      activeClass: 'bg-teal-600 text-white border-teal-600 shadow-sm'
    },
    {
      id: 'todos',
      label: 'Todos los Secuestros',
      desc: 'Vista unificada de seguimiento',
      count: elementos.length,
      Icon: ListChecks,
      activeClass: 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-sm'
    }
  ];

  return (
    <div className="space-y-4 pb-8">
      {/* Toast feedback */}
      {toastMsg && (
        <div
          className={`fixed bottom-5 right-5 z-[120] flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-2xl border text-xs font-bold ${
            toastMsg.type === 'err'
              ? 'bg-rose-600 text-white border-rose-500'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toastMsg.type === 'err' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
              <PackageCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Sala de Secuestros
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Organización obligatoria por <strong className="text-slate-700 dark:text-slate-200">Stand</strong> (Stand 1, Stand 2, Stand 3 o personalizados), con apartados separados para elementos <strong className="text-slate-700 dark:text-slate-200">en pericia</strong> y <strong className="text-slate-700 dark:text-slate-200">elevados / entregados al Juzgado</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(perms.canCreate || perms.canDelete) && (
              <button
                type="button"
                onClick={() => {
                  setManageStandError(null);
                  setNewStandName('');
                  setIsManageStandsOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-bold transition-colors"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Gestionar Stands</span>
              </button>
            )}
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('informes_tecnicos')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold transition-colors"
              >
                <FileCheck2 className="w-3.5 h-3.5 text-teal-500" />
                <span>Informes Técnicos</span>
              </button>
            )}
            {perms.canExport && (
              <button
                type="button"
                onClick={() => setIsReportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-bold transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Reportes</span>
              </button>
            )}
            {perms.canCreate && (
              <button
                type="button"
                onClick={() => handleOpenNew()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Registrar Secuestro</span>
              </button>
            )}
          </div>
        </div>

        {/* Apartados Tabs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {tabOptions.map(({ id, label, desc, count, Icon, activeClass }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setFilterStand('');
                }}
                className={`text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                  active
                    ? activeClass
                    : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400/70'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">{label}</div>
                    <div
                      className={`text-[10px] truncate ${
                        active ? 'opacity-85' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {desc}
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-lg font-mono font-black text-xs tabular-nums shrink-0 ${
                    active
                      ? 'bg-white/20 text-white dark:text-inherit'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Stand Selector Cards inside "En Sala (Por Stand)" */}
        {activeTab === 'sala' && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Stands en Sala (clic para ver solo ese Stand):
              </span>
              <button
                type="button"
                onClick={() => setGroupByStand((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <Layers className="w-3.5 h-3.5 text-indigo-500" />
                <span>{groupByStand ? 'Agrupado por Stand' : 'Vista plana paginada'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              <button
                type="button"
                onClick={() => setFilterStand('')}
                className={`text-left p-2.5 rounded-xl border transition-all ${
                  !filterStand
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 ring-2 ring-indigo-500/30'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 hover:border-indigo-400'
                }`}
              >
                <div className="text-[10px] font-bold uppercase text-slate-500">Todos</div>
                <div className="text-lg font-black font-mono text-slate-900 dark:text-white tabular-nums">
                  {partitioned.sala.length}
                </div>
              </button>

              {salaStandKeys.map((standLabel) => {
                const count = standCounts.inSala.get(standLabel.toLowerCase()) || 0;
                const active = filterStand.toLowerCase() === standLabel.toLowerCase();
                return (
                  <button
                    key={standLabel}
                    type="button"
                    onClick={() => setFilterStand(active ? '' : standLabel)}
                    className={`text-left p-2.5 rounded-xl border transition-all ${
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-1 text-[11px] font-bold truncate ${
                        active ? 'text-indigo-100' : 'text-indigo-700 dark:text-indigo-300'
                      }`}
                    >
                      <Tag className="w-3 h-3 shrink-0" />
                      <span className="truncate">{standLabel}</span>
                    </div>
                    <div
                      className={`text-lg font-black font-mono tabular-nums mt-0.5 ${
                        active ? 'text-white' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {count}
                    </div>
                  </button>
                );
              })}

              {standCounts.sinStandEnSala > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setFilterStand((prev) => (prev === '__SIN_STANT__' ? '' : '__SIN_STANT__'))
                  }
                  className={`text-left p-2.5 rounded-xl border transition-all ${
                    filterStand === '__SIN_STANT__'
                      ? 'border-amber-500 bg-amber-100 dark:bg-amber-950/60 ring-2 ring-amber-400/40'
                      : 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 hover:border-amber-500'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                    Sin Stand
                  </div>
                  <div className="text-lg font-black font-mono text-amber-800 dark:text-amber-200 tabular-nums">
                    {standCounts.sinStandEnSala}
                  </div>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Filters & Search */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por Stand, expediente, informe técnico, marca, modelo, serie, IMEI o custodio..."
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filtros</span>
            {activeFiltersCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] leading-none">
                {activeFiltersCount}
              </span>
            )}
          </button>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <X className="w-3.5 h-3.5" />
              <span>Limpiar</span>
            </button>
          )}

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

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Stand
              </label>
              <select
                value={filterStand}
                onChange={(e) => setFilterStand(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">Todos los Stands</option>
                <option value="__SIN_STANT__">Sin Stand asignado</option>
                {standOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Tipo de Elemento
              </label>
              <SearchableCatalogSelect
                value={filterTipo}
                onChange={setFilterTipo}
                options={tiposOptions}
                placeholder="Todos los tipos"
                searchPlaceholder="Buscar tipo..."
                buttonClassName="text-xs py-1.5"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Seguimiento / Custodia
              </label>
              <select
                value={filterCustodia}
                onChange={(e) => setFilterCustodia(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">Todos los estados</option>
                {CUSTODIA_ORDER.map((est) => (
                  <option key={est} value={est}>
                    {CUSTODIA_META[est].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Estado Pericia
              </label>
              <select
                value={filterEstado}
                onChange={(e) => setFilterEstado(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">Todos</option>
                {['Pendiente', 'En Proceso', 'Peritado', 'Exitoso', 'Fallido', 'Entregado'].map(
                  (est) => (
                    <option key={est} value={est}>
                      {est}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Año
              </label>
              <select
                value={filterYear}
                onChange={(e) => setFilterYear(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">Todos los años</option>
                {yearsOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* View mode toolbar */}
      <ViewModeToolbar
        viewMode={pagination.viewMode}
        onChangeViewMode={pagination.setViewMode}
        pageSize={pagination.pageSize}
        onChangePageSize={pagination.setPageSize}
        totalItems={pagination.totalItems}
        startIndex={pagination.startIndex}
        endIndex={pagination.endIndex}
      />

      {/* Content */}
      {activeTab === 'sala' && groupByStand ? (
        /* ================= AGRUPADO POR STAND ================= */
        <div className="space-y-3">
          {groupedByStand.map((group) => {
            const isCollapsed = Boolean(collapsedStands[group.key]);
            return (
              <div
                key={group.key}
                className={`bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden shadow-xs ${
                  group.isUnassigned
                    ? 'border-amber-300 dark:border-amber-800'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedStands((prev) => ({
                        ...prev,
                        [group.key]: !prev[group.key]
                      }))
                    }
                    className="flex items-center gap-2 text-left"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                    <span
                      className={`p-1.5 rounded-lg ${
                        group.isUnassigned
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                      }`}
                    >
                      <Tag className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {group.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {group.items.length} {group.items.length === 1 ? 'elemento' : 'elementos'}
                    </span>
                  </button>

                  {!group.isUnassigned && perms.canCreate && (
                    <button
                      type="button"
                      onClick={() => handleOpenNew(group.label)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Cargar en {group.label}</span>
                    </button>
                  )}
                </div>

                {!isCollapsed && renderItemsCollection(group.items)}
              </div>
            );
          })}
        </div>
      ) : filteredElementos.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
          <PackageCheck className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No se encontraron elementos en este apartado
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {activeTab === 'juzgado'
              ? 'Los secuestros elevados o entregados al Juzgado desde Informes Técnicos aparecerán aquí.'
              : activeTab === 'pericia'
              ? 'Los elementos en proceso o entregados al perito encargado aparecerán aquí.'
              : 'Registre un nuevo elemento a peritar o ajuste los filtros de búsqueda.'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          {renderItemsCollection(pagination.paginatedItems)}
        </div>
      )}

      {/* Pagination Footer (only in flat/tabbed paginated views) */}
      {!(activeTab === 'sala' && groupByStand) && (
        <PaginationFooter
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          startIndex={pagination.startIndex}
          endIndex={pagination.endIndex}
          pageSize={pagination.pageSize}
          onPageChange={pagination.setCurrentPage}
          onPageSizeChange={pagination.setPageSize}
        />
      )}

      {/* Right-click Context Menu */}
      {contextMenu && (
        <div
          className="fixed z-[110] w-68 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl py-1.5 text-xs overflow-hidden"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="font-bold text-slate-900 dark:text-white truncate">
              {contextMenu.elemento.elemento} {contextMenu.elemento.marca}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              {contextMenu.elemento.stant ? contextMenu.elemento.stant : 'Sin Stand'} • Expte.{' '}
              {contextMenu.elemento.expedienteNro}/{contextMenu.elemento.anio}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setViewingElemento(contextMenu.elemento);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/50"
          >
            <Eye className="w-3.5 h-3.5 text-blue-500" />
            <span>Ver Ficha y Seguimiento</span>
          </button>

          {perms.canEdit && (
            <button
              type="button"
              onClick={() => {
                handleOpenQuickStand(contextMenu.elemento);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 font-semibold"
            >
              <Tag className="w-3.5 h-3.5 text-indigo-500" />
              <span>{contextMenu.elemento.stant ? 'Cambiar de Stand' : 'Asignar Stand'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setHistorialTarget(contextMenu.elemento);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
          >
            <History className="w-3.5 h-3.5 text-violet-500" />
            <span>Historial de Seguimiento / Custodia</span>
          </button>

          {perms.canEdit && (
            <button
              type="button"
              onClick={() => {
                handleOpenEdit(contextMenu.elemento);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/50"
            >
              <Edit className="w-3.5 h-3.5 text-amber-500" />
              <span>Editar Secuestro</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void handleCopyInfo(contextMenu.elemento);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Copy className="w-3.5 h-3.5 text-slate-400" />
            <span>Copiar Stand / Identificación</span>
          </button>

          {onNavigate && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  onNavigate('informes_tecnicos');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-teal-950/50"
              >
                <FileCheck2 className="w-3.5 h-3.5 text-teal-500" />
                <span>Ir a Informes Técnicos (Custodia)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  onNavigate('elementos');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/50"
              >
                <Cpu className="w-3.5 h-3.5 text-blue-500" />
                <span>Ir a Elementos Peritados</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  onNavigate('expedientes');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                <span>Ir a Expedientes</span>
              </button>
            </>
          )}

          {perms.canDelete && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(contextMenu.elemento);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar Secuestro</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <PackageCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {editingElemento
                      ? 'Editar Secuestro en Sala'
                      : 'Registrar Elemento en Sala de Secuestros'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Debe seleccionar un Stand obligatorio para guardar el secuestro.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form noValidate onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Stand obligatorio */}
              <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                    Stand en Sala de Secuestros <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddStand((v) => !v);
                      setNewStandFormInput('');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:underline"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{showAddStand ? 'Cerrar' : 'Agregar otro Stand'}</span>
                  </button>
                </div>

                <SearchableCatalogSelect
                  value={formStand}
                  onChange={(val) => {
                    setFormStand(val);
                    setShowAddStand(false);
                  }}
                  options={standOptions}
                  placeholder="Seleccione un Stand (obligatorio)..."
                  searchPlaceholder="Buscar Stand..."
                  allowClear={false}
                  highlightError={Boolean(formError && !formStand)}
                  addNewLabel="Agregar otro Stand"
                  onRequestAddNew={(typed) => {
                    setShowAddStand(true);
                    setNewStandFormInput(typed || '');
                  }}
                />

                {showAddStand && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={newStandFormInput}
                      onChange={(e) => setNewStandFormInput(e.target.value)}
                      placeholder="Ej. Stand 4, Estante A..."
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!newStandFormInput.trim()) return;
                        if (standCatalogRows.length === 0) {
                          for (const def of DEFAULT_STANDS) {
                            await sgpManager.addDynamicCatalog({ category: 'SalaStand', value: def });
                          }
                        }
                        const res = await persistCatalogValue(
                          'SalaStand',
                          newStandFormInput,
                          standOptions,
                          setLocalAddedStands
                        );
                        if (res) {
                          setFormStand(res);
                          setShowAddStand(false);
                          setNewStandFormInput('');
                          await onRefresh();
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-bold bg-indigo-600 text-white rounded-lg"
                    >
                      Agregar
                    </button>
                  </div>
                )}
              </div>

              {/* Expediente Vinculado (searchable) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Expediente Vinculado <span className="text-rose-500">*</span>
                </label>
                <SearchableCatalogSelect
                  value={formExpedienteId}
                  onChange={setFormExpedienteId}
                  options={expedienteOptions}
                  placeholder="Buscar y seleccionar Expediente..."
                  searchPlaceholder="Escriba N° de expediente, año o carátula..."
                  allowClear={false}
                />
              </div>

              {/* Elemento & Marca (searchable) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Elemento <span className="text-rose-500">*</span>
                  </label>
                  <SearchableCatalogSelect
                    value={formElemento}
                    onChange={(val) => {
                      setFormElemento(val);
                      setShowAddTipo(false);
                    }}
                    options={tiposOptions}
                    placeholder="Buscar tipo de elemento..."
                    searchPlaceholder="Escriba ej. Celular, Notebook..."
                    addNewLabel="Agregar otro elemento"
                    onRequestAddNew={(typed) => {
                      setShowAddTipo(true);
                      setNewTipoInput(typed || '');
                    }}
                  />
                  {showAddTipo && (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="text"
                        value={newTipoInput}
                        onChange={(e) => setNewTipoInput(e.target.value)}
                        placeholder="Ej. Consola, Smartwatch..."
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await persistCatalogValue(
                            'ElementoTipo',
                            newTipoInput,
                            tiposOptions,
                            setLocalAddedTipos
                          );
                          if (res) {
                            setFormElemento(res);
                            setShowAddTipo(false);
                            setNewTipoInput('');
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg"
                      >
                        Agregar
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Marca <span className="text-rose-500">*</span>
                  </label>
                  <SearchableCatalogSelect
                    value={formMarca}
                    onChange={(val) => {
                      setFormMarca(val);
                      setShowAddMarca(false);
                    }}
                    options={marcasOptions}
                    placeholder="Buscar marca..."
                    searchPlaceholder="Escriba ej. Samsung, Apple..."
                    addNewLabel="Agregar otra marca"
                    onRequestAddNew={(typed) => {
                      setShowAddMarca(true);
                      setNewMarcaInput(typed || '');
                    }}
                  />
                  {showAddMarca && (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="text"
                        value={newMarcaInput}
                        onChange={(e) => setNewMarcaInput(e.target.value)}
                        placeholder="Ej. Asus, Realme, WD..."
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await persistCatalogValue(
                            'MarcaElemento',
                            newMarcaInput,
                            marcasOptions,
                            setLocalAddedMarcas
                          );
                          if (res) {
                            setFormMarca(res);
                            setShowAddMarca(false);
                            setNewMarcaInput('');
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg"
                      >
                        Agregar
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
                {fieldProfile.helperHint}
              </p>

              {/* Dynamic hardware fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {fieldProfile.showModelo && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Modelo
                    </label>
                    <input
                      type="text"
                      value={formModelo}
                      onChange={(e) => setFormModelo(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
                {fieldProfile.showSerie && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      N° de Serie
                    </label>
                    <input
                      type="text"
                      value={formSerie}
                      onChange={(e) => setFormSerie(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
                {fieldProfile.showImei && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      IMEI
                    </label>
                    <input
                      type="text"
                      value={formImei}
                      onChange={(e) => setFormImei(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
                {fieldProfile.showCapacidad && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Capacidad
                    </label>
                    <input
                      type="text"
                      value={formCapacidad}
                      onChange={(e) => setFormCapacidad(e.target.value)}
                      placeholder="Ej. 128 GB, 1 TB..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
                {fieldProfile.showColor && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Color
                    </label>
                    <input
                      type="text"
                      value={formColor}
                      onChange={(e) => setFormColor(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
                {fieldProfile.showEstadoFisico && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Estado Físico
                    </label>
                    <input
                      type="text"
                      value={formEstadoFisico}
                      onChange={(e) => setFormEstadoFisico(e.target.value)}
                      placeholder="Ej. Pantalla astillada, Buen estado..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
                {fieldProfile.showClaveAcceso && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Clave / Patrón de Desbloqueo (si fue aportado)
                    </label>
                    <input
                      type="text"
                      value={formClaveAcceso}
                      onChange={(e) => setFormClaveAcceso(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observaciones de Sala de Secuestros
                </label>
                <textarea
                  rows={2}
                  value={formObservaciones}
                  onChange={(e) => setFormObservaciones(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  placeholder="Detalles del embalaje, estado de ingreso, faja o aclaraciones..."
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-60"
                >
                  {isSaving
                    ? 'Guardando...'
                    : editingElemento
                    ? 'Guardar Cambios'
                    : 'Registrar Secuestro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Gestionar Stands Modal */}
      {isManageStandsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-indigo-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Gestionar Stands de la Sala
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsManageStandsOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {perms.canCreate && (
                <form onSubmit={handleAddStandFromManager} className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                    Agregar nuevo Stand
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newStandName}
                      onChange={(e) => {
                        setNewStandName(e.target.value);
                        setManageStandError(null);
                      }}
                      placeholder="Ej. Stand 4, Armario Norte..."
                      className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="submit"
                      disabled={manageStandSaving}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-60"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar</span>
                    </button>
                  </div>
                </form>
              )}

              {manageStandError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{manageStandError}</span>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Stands configurados ({standOptions.length})
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {standOptions.map((stLabel) => {
                    const catRow = standCatalogRows.find(
                      (r) => String(r.value).toLowerCase() === stLabel.toLowerCase()
                    );
                    const totalAssigned = standCounts.total.get(stLabel.toLowerCase()) || 0;
                    const inSalaCount = standCounts.inSala.get(stLabel.toLowerCase()) || 0;
                    return (
                      <div
                        key={stLabel}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white dark:bg-slate-900"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <Tag className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            <span className="truncate">{stLabel}</span>
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {inSalaCount} en sala • {totalAssigned} total histórico
                          </div>
                        </div>
                        {perms.canDelete && catRow?.id && (
                          <button
                            type="button"
                            onClick={() => {
                              if (totalAssigned > 0) {
                                setManageStandError(
                                  `No se puede quitar "${stLabel}" porque tiene ${totalAssigned} elemento(s) asignado(s). Reasígnelos a otro Stand primero.`
                                );
                                return;
                              }
                              setManageStandError(null);
                              setConfirmDeleteStand({ id: catRow.id!, value: stLabel });
                            }}
                            title={
                              totalAssigned > 0
                                ? 'Reasigne los elementos antes de quitar este Stand'
                                : 'Quitar Stand'
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end">
              <button
                type="button"
                onClick={() => setIsManageStandsOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Stand Change Modal */}
      {standTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-indigo-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Asignar / Cambiar Stand
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStandTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveQuickStand} className="p-5 space-y-4">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <p className="font-bold text-slate-900 dark:text-white">
                  {standTarget.elemento} {standTarget.marca} {standTarget.modelo || ''}
                </p>
                <p className="font-mono text-[11px] text-slate-500">
                  Expte. {standTarget.expedienteNro}/{standTarget.anio}
                </p>
              </div>

              {quickStandError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                  {quickStandError}
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Seleccionar Stand <span className="text-rose-500">*</span>
                </label>
                <SearchableCatalogSelect
                  value={quickStandValue}
                  onChange={(val) => {
                    setQuickStandValue(val);
                    setShowAddQuickStand(false);
                  }}
                  options={standOptions}
                  placeholder="Seleccione un Stand..."
                  searchPlaceholder="Buscar Stand..."
                  allowClear={false}
                  addNewLabel="Agregar otro Stand"
                  onRequestAddNew={(typed) => {
                    setShowAddQuickStand(true);
                    setNewQuickStandInput(typed || '');
                  }}
                />
                {showAddQuickStand && (
                  <input
                    type="text"
                    value={newQuickStandInput}
                    onChange={(e) => setNewQuickStandInput(e.target.value)}
                    placeholder="Nombre del nuevo Stand (ej. Stand 4)"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-950"
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStandTarget(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingQuickStand}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-60"
                >
                  {savingQuickStand ? 'Guardando...' : 'Guardar Stand'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail & Seguimiento Modal */}
      {viewingElemento && (() => {
        const meta = getCustodiaMeta(viewingElemento.custodiaEstado);
        const apartado = getApartadoMeta(classifySecuestroApartado(viewingElemento));
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Ficha de Secuestro y Seguimiento
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500">
                    Expte. {viewingElemento.expedienteNro}/{viewingElemento.anio}
                    {viewingElemento.informeTecnicoNro
                      ? ` • Inf. ${viewingElemento.informeTecnicoNro}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingElemento(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
                  <div className="space-y-1">
                    <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-bold ${apartado.badgeClass}`}>
                      {apartado.label}
                    </span>
                    <div className="text-lg font-black text-indigo-900 dark:text-indigo-200">
                      {viewingElemento.stant || 'SIN STAND ASIGNADO'}
                    </div>
                  </div>
                  {perms.canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingElemento;
                        setViewingElemento(null);
                        handleOpenQuickStand(target);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
                    >
                      Cambiar Stand
                    </button>
                  )}
                </div>

                {/* Estado de custodia / seguimiento */}
                <div
                  className={`p-3.5 rounded-xl border ${meta.borderLeftClass} bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 space-y-1.5`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase text-slate-500">
                      Seguimiento / Cadena de Custodia
                    </span>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {getCustodiaResponsableText(viewingElemento)}
                  </p>
                  {viewingElemento.custodiaNotaOficio && (
                    <p className="text-[11px] text-slate-500">
                      Nota / Oficio: <strong>{viewingElemento.custodiaNotaOficio}</strong>
                    </p>
                  )}
                  {viewingElemento.custodiaUltimoMotivo && (
                    <p className="text-[11px] text-slate-500">
                      Último motivo: {viewingElemento.custodiaUltimoMotivo}
                    </p>
                  )}
                  <div className="pt-1 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setHistorialTarget(viewingElemento)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Ver Historial Completo</span>
                    </button>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => {
                          setViewingElemento(null);
                          onNavigate('informes_tecnicos');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-teal-300 dark:border-teal-700 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-[11px] font-bold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Gestionar en Informes Técnicos</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Datos técnicos */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Elemento</span>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {viewingElemento.elemento}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      Marca / Modelo
                    </span>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {viewingElemento.marca} {viewingElemento.modelo || ''}
                    </div>
                  </div>
                  {viewingElemento.imei && (
                    <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] font-bold uppercase text-slate-400">IMEI</span>
                      <div className="font-mono font-bold mt-0.5">{viewingElemento.imei}</div>
                    </div>
                  )}
                  {viewingElemento.serie && (
                    <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] font-bold uppercase text-slate-400">Serie</span>
                      <div className="font-mono font-bold mt-0.5">{viewingElemento.serie}</div>
                    </div>
                  )}
                  {viewingElemento.capacidad && (
                    <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] font-bold uppercase text-slate-400">
                        Capacidad
                      </span>
                      <div className="font-bold mt-0.5">{viewingElemento.capacidad}</div>
                    </div>
                  )}
                  {formatColorEstadoDisplay(viewingElemento) && (
                    <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] font-bold uppercase text-slate-400">
                        Color / Estado
                      </span>
                      <div className="font-bold mt-0.5">
                        {formatColorEstadoDisplay(viewingElemento)}
                      </div>
                    </div>
                  )}
                </div>

                {viewingElemento.caratula && (
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Carátula</span>
                    <div className="mt-0.5 text-slate-700 dark:text-slate-200">
                      {viewingElemento.caratula}
                    </div>
                  </div>
                )}

                {viewingElemento.observaciones && (
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      Observaciones
                    </span>
                    <div className="mt-0.5 text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                      {viewingElemento.observaciones}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setViewingElemento(null)}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Historial de Custodia Modal */}
      <CustodiaHistorialModal
        isOpen={Boolean(historialTarget)}
        title={
          historialTarget
            ? `${historialTarget.elemento} ${historialTarget.marca}${
                historialTarget.stant ? ` • ${historialTarget.stant}` : ''
              } • Expte. ${historialTarget.expedienteNro}/${historialTarget.anio}`
            : ''
        }
        elementoId={historialTarget?.id}
        elementosMap={elementosMap}
        onClose={() => setHistorialTarget(null)}
      />

      {/* Configurable Report Modal */}
      <ConfigurableReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        title="Inventario y Seguimiento — Sala de Secuestros"
        subtitle={`Apartado: ${tabOptions.find((t) => t.id === activeTab)?.label || 'Todos'} • Total: ${filteredElementos.length}`}
        filenameBase="sala_de_secuestros"
        sheetName="SalaSecuestros"
        config={institutionalConfig}
        fields={SECUESTROS_REPORT_FIELDS}
        rows={reportRows}
        defaultOrientation="landscape"
        chartSummary={reportChartSummary}
      />

      {/* Confirm Delete Secuestro */}
      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Eliminar secuestro"
        message={
          confirmDelete
            ? `¿Confirma eliminar el elemento "${confirmDelete.elemento} ${confirmDelete.marca}"${
                confirmDelete.stant ? ` (${confirmDelete.stant})` : ''
              } del expediente ${confirmDelete.expedienteNro}/${confirmDelete.anio}?`
            : ''
        }
        confirmText="Eliminar"
        onConfirm={handleDeleteConfirm}
        onClose={() => setConfirmDelete(null)}
      />

      {/* Confirm Delete Stand */}
      <ConfirmDialog
        isOpen={Boolean(confirmDeleteStand)}
        title="Quitar Stand"
        message={
          confirmDeleteStand
            ? `¿Confirma quitar "${confirmDeleteStand.value}" de la lista de Stands de Sala de Secuestros?`
            : ''
        }
        confirmText="Quitar Stand"
        onConfirm={handleConfirmDeleteStand}
        onClose={() => setConfirmDeleteStand(null)}
      />
    </div>
  );
};
