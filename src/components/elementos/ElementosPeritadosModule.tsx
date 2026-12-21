import React, { useState, useMemo } from 'react';
import {
  Cpu,
  Plus,
  Search,
  Filter,
  X,
  Edit,
  Trash2,
  Printer,
  FileSpreadsheet,
  FileJson,
  Eye,
  Calendar,
  Smartphone,
  CheckCircle2,
  Clock,
  PackageCheck,
  AlertTriangle,
  ExternalLink,
  ClipboardCheck,
  FileCheck2
} from 'lucide-react';
import {
  ElementoPeritado,
  EstadoElementoPericia,
  Expediente,
  Personal,
  DynamicCatalog,
  InstitutionalConfig,
  ExpedienteCustomFields,
  SisPolUser
} from '../../types/sgp';
import { sgpManager } from '../../db/dexieDb';
import { usePermissions } from '../../context/PermissionsContext';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import { TableColumnDef, TableColumnsSelector, useTableColumns } from '../common/TableColumnsSelector';
import { ConfigurableReportModal, ConfigurableReportField } from '../common/ConfigurableReportModal';
import { SearchableCatalogSelect } from '../common/SearchableCatalogSelect';
import {
  useViewModePagination,
  ViewModeToolbar,
  PaginationFooter
} from '../common/ViewModePagination';
import {
  generateElementosPeritadosReportDoc,
  SgpPaperSize,
  SgpOrientation
} from '../../utils/sgpPdfGenerator';
import { exportIndividualJson } from '../../utils/sgpBackupZip';
import {
  getElementFieldProfile,
  splitLegacyColorEstado,
  formatColorEstadoDisplay
} from '../../utils/elementoFieldProfile';
import {
  getCustodiaMeta,
  normalizeCustodiaEstado
} from '../../utils/custodiaHelper';

const ELEMENTOS_REPORT_FIELDS: ConfigurableReportField[] = [
  { key: 'expediente', label: 'Expediente / Año', defaultVisible: true },
  { key: 'stant', label: 'Stand', defaultVisible: true },
  { key: 'informeTecnicoNro', label: 'N° Informe Técnico', defaultVisible: true },
  { key: 'elemento', label: 'Tipo de Elemento', defaultVisible: true },
  { key: 'marca', label: 'Marca', defaultVisible: true },
  { key: 'modelo', label: 'Modelo', defaultVisible: true },
  { key: 'serie', label: 'N° de Serie', defaultVisible: true },
  { key: 'imei', label: 'IMEI', defaultVisible: true },
  { key: 'capacidad', label: 'Capacidad', defaultVisible: false },
  { key: 'colorEstado', label: 'Color / Estado Físico', defaultVisible: false },
  { key: 'tareaRealizada', label: 'Tarea Realizada', defaultVisible: true },
  { key: 'estadoPericia', label: 'Estado Pericia', defaultVisible: true },
  { key: 'custodiaEstado', label: 'Estado de Custodia', defaultVisible: true },
  { key: 'custodiaResponsable', label: 'Custodio / Depósito', defaultVisible: true },
  { key: 'fechaPericia', label: 'Fecha de Pericia', defaultVisible: false },
  { key: 'personalDiligenciamiento', label: 'Personal a Cargo', defaultVisible: true },
  { key: 'peritoFirmante', label: 'Perito Firmante', defaultVisible: true },
  { key: 'operador', label: 'Operador', defaultVisible: false },
  { key: 'caratula', label: 'Carátula', defaultVisible: false },
  { key: 'resultadoDetalle', label: 'Resultado Detallado', defaultVisible: false },
  { key: 'observaciones', label: 'Observaciones', defaultVisible: false }
];

const ELEMENTOS_COLUMNS: TableColumnDef[] = [
  { key: 'expediente', label: 'Expediente / Inf. Técnico', defaultVisible: true },
  { key: 'stant', label: 'Stand', defaultVisible: true },
  { key: 'elemento', label: 'Elemento', defaultVisible: true },
  { key: 'marcaModelo', label: 'Marca / Modelo', defaultVisible: true },
  { key: 'identificacion', label: 'Identificación Técnica', defaultVisible: true },
  { key: 'tarea', label: 'Tarea Realizada', defaultVisible: false },
  { key: 'pericia', label: 'Pericia / Responsable', defaultVisible: false },
  { key: 'custodia', label: 'Custodia / Seguimiento', defaultVisible: true },
  { key: 'estado', label: 'Estado Pericia', defaultVisible: true }
];

interface ElementosPeritadosModuleProps {
  elementos: ElementoPeritado[];
  expedientes: Expediente[];
  personalList: Personal[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  currentUser?: SisPolUser;
  delegacionId?: number;
  onRefresh: () => void;
  onNavigate?: (module: string) => void;
}

const DEFAULT_TIPOS = ['Celular', 'Notebook', 'PC de Escritorio', 'USB / Pendrive', 'Disco Rígido / SSD', 'Tablet', 'DVR / NVR', 'Tarjeta de Memoria SD', 'Router / Módem'];
const DEFAULT_MARCAS = ['Samsung', 'Motorola', 'Apple / iPhone / Mac', 'Xiaomi', 'LG', 'Lenovo', 'HP', 'Dell', 'Kingston', 'SanDisk', 'Huawei', 'Genérico / Sin Marca'];
const DEFAULT_TAREAS = [
  'Extracción Forense Completa',
  'Adquisición de Imagen Forense Bit a Bit',
  'Análisis de Mensajería y Redes Sociales',
  'Recuperación de Archivos Eliminados',
  'Extracción de Datos y Contactos',
  'Descarga y Preservación de Material Fílmico',
  'Resguardo de Evidencia Digital',
  'Verificación de IMEI y Titularidad'
];

const ESTADOS_PERICIA: EstadoElementoPericia[] = ['Pendiente', 'En Proceso', 'Peritado', 'Exitoso', 'Fallido', 'Entregado'];

function isoToDmy(iso: string): string {
  if (!iso || !iso.includes('-')) return iso;
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

function dmyToIso(dmy?: string): string {
  if (!dmy || !dmy.includes('/')) return '';
  const parts = dmy.split('/');
  if (parts.length !== 3) return '';
  return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
}

export const ElementosPeritadosModule: React.FC<ElementosPeritadosModuleProps> = ({
  elementos = [],
  expedientes = [],
  personalList = [],
  catalogs = [],
  institutionalConfig,
  currentUser,
  delegacionId = 1,
  onRefresh,
  onNavigate
}) => {
  const perms = usePermissions();
  const colCfg = useTableColumns('elementos', ELEMENTOS_COLUMNS);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTipo, setFilterTipo] = useState('');
  const [filterMarca, setFilterMarca] = useState('');
  const [filterTarea, setFilterTarea] = useState('');
  const [filterEstado, setFilterEstado] = useState('');
  const [filterCustodia, setFilterCustodia] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [showFilters, setShowFilters] = useState(true);

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingElemento, setEditingElemento] = useState<ElementoPeritado | null>(null);
  const [viewingElemento, setViewingElemento] = useState<ElementoPeritado | null>(null);
  const [resultTarget, setResultTarget] = useState<ElementoPeritado | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ElementoPeritado | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);

  // PDF preview
  const [pdfPreview, setPdfPreview] = useState<{ blob: Blob; title: string; filename: string } | null>(null);
  const [pdfFormat, setPdfFormat] = useState<{ paperSize: SgpPaperSize; orientation: SgpOrientation }>({
    paperSize: 'a4',
    orientation: 'landscape'
  });

  // Registration / Edit Form states (hardware identification only)
  const [formExpedienteId, setFormExpedienteId] = useState<string>('');
  const [formElemento, setFormElemento] = useState('Celular');
  const [showAddTipo, setShowAddTipo] = useState(false);
  const [newTipoInput, setNewTipoInput] = useState('');
  const [localAddedTipos, setLocalAddedTipos] = useState<string[]>([]);

  const [formMarca, setFormMarca] = useState('Samsung');
  const [showAddMarca, setShowAddMarca] = useState(false);
  const [newMarcaInput, setNewMarcaInput] = useState('');
  const [localAddedMarcas, setLocalAddedMarcas] = useState<string[]>([]);

  const [formStant, setFormStant] = useState('');
  const [formModelo, setFormModelo] = useState('');
  const [formSerie, setFormSerie] = useState('');
  const [formImei, setFormImei] = useState('');
  const [formCapacidad, setFormCapacidad] = useState('');
  const [formColor, setFormColor] = useState('');
  const [formEstadoFisico, setFormEstadoFisico] = useState('');
  const [formClaveAcceso, setFormClaveAcceso] = useState('');
  const [preservedResultMeta, setPreservedResultMeta] = useState<{
    tareaRealizada: string;
    estadoPericia: EstadoElementoPericia;
    fechaPericia: string;
    personalDiligenciamiento: string;
    peritoFirmante: string;
    operador: string;
    resultadoDetalle: string;
    observaciones: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Result Modal states (pericial results only)
  const [resEstadoPericia, setResEstadoPericia] = useState<EstadoElementoPericia>('Exitoso');
  const [resFechaPericia, setResFechaPericia] = useState('');
  const [resPersonalDiligenciamiento, setResPersonalDiligenciamiento] = useState('');
  const [resPeritoFirmante, setResPeritoFirmante] = useState('');
  const [resOperador, setResOperador] = useState('');
  const [resTarea, setResTarea] = useState(DEFAULT_TAREAS[0]);
  const [showAddResTarea, setShowAddResTarea] = useState(false);
  const [newResTareaInput, setNewResTareaInput] = useState('');
  const [localAddedTareas, setLocalAddedTareas] = useState<string[]>([]);
  const [resClaveAcceso, setResClaveAcceso] = useState('');
  const [resResultadoDetalle, setResResultadoDetalle] = useState('');
  const [resObservaciones, setResObservaciones] = useState('');
  const [resError, setResError] = useState<string | null>(null);
  const [isSavingResult, setIsSavingResult] = useState(false);

  const fieldProfile = useMemo(() => getElementFieldProfile(formElemento), [formElemento]);
  const resultFieldProfile = useMemo(
    () => getElementFieldProfile(resultTarget?.elemento || ''),
    [resultTarget?.elemento]
  );

  // Catalog options merged with custom values
  const tiposOptions = useMemo(() => {
    const fromCat = catalogs.filter((c) => c.category === 'ElementoTipo').map((c) => String(c.value ?? '').trim()).filter(Boolean);
    const merged = [...(fromCat.length > 0 ? fromCat : DEFAULT_TIPOS), ...localAddedTipos];
    if (formElemento && formElemento !== '__ADD_NEW__') merged.push(formElemento);
    return Array.from(new Set(merged));
  }, [catalogs, localAddedTipos, formElemento]);

  const marcasOptions = useMemo(() => {
    const fromCat = catalogs.filter((c) => c.category === 'MarcaElemento').map((c) => String(c.value ?? '').trim()).filter(Boolean);
    const merged = [...(fromCat.length > 0 ? fromCat : DEFAULT_MARCAS), ...localAddedMarcas];
    if (formMarca && formMarca !== '__ADD_NEW__') merged.push(formMarca);
    return Array.from(new Set(merged));
  }, [catalogs, localAddedMarcas, formMarca]);

  const tareasOptions = useMemo(() => {
    const fromCat = catalogs.filter((c) => c.category === 'TareaPericial').map((c) => String(c.value ?? '').trim()).filter(Boolean);
    const merged = [...(fromCat.length > 0 ? fromCat : DEFAULT_TAREAS), ...localAddedTareas];
    if (resTarea && resTarea !== '__ADD_NEW__') merged.push(resTarea);
    return Array.from(new Set(merged));
  }, [catalogs, localAddedTareas, resTarea]);

  const standOptions = useMemo(() => {
    const fromCat = catalogs.filter((c) => c.category === 'SalaStand').map((c) => String(c.value ?? '').trim()).filter(Boolean);
    const base = fromCat.length > 0 ? fromCat : ['Stand 1', 'Stand 2', 'Stand 3'];
    return Array.from(new Set([...base, ...(formStant.trim() ? [formStant.trim()] : [])])).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [catalogs, formStant]);

  const peritosFirmantesList = useMemo(
    () => personalList.filter((p) => Boolean(p.esPeritoFirmante)),
    [personalList]
  );

  const yearsOptions = useMemo(() => {
    const yrs = new Set<string>();
    elementos.forEach((e) => {
      if (e.anio) yrs.add(String(e.anio));
    });
    expedientes.forEach((e) => {
      if (e.anio) yrs.add(String(e.anio));
    });
    return Array.from(yrs).sort().reverse();
  }, [elementos, expedientes]);

  // Base filtered elements (all filters except custodia — drives legend counts)
  const baseFilteredElementos = useMemo(() => {
    return elementos.filter((el) => {
      if (filterTipo && el.elemento !== filterTipo) return false;
      if (filterMarca && el.marca !== filterMarca) return false;
      if (filterTarea && el.tareaRealizada !== filterTarea) return false;
      if (filterEstado && (el.estadoPericia || 'Pendiente') !== filterEstado) return false;
      if (filterYear && String(el.anio || '') !== filterYear) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const hay = [
          el.stant,
          el.elemento,
          el.marca,
          el.modelo,
          el.serie,
          el.imei,
          el.tareaRealizada,
          el.expedienteNro,
          el.anio,
          el.caratula,
          el.informeTecnicoNro,
          el.personalDiligenciamiento,
          el.peritoFirmante,
          el.operador,
          el.capacidad,
          el.color,
          el.estadoFisico,
          el.colorEstado,
          el.observaciones,
          el.custodiaUsuarioNombre,
          el.custodiaPendienteParaNombre,
          el.custodiaDepositoUbicacion
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [elementos, filterTipo, filterMarca, filterTarea, filterEstado, filterYear, searchTerm]);

  // Filtered elements
  const filteredElementos = useMemo(() => {
    if (!filterCustodia) return baseFilteredElementos;
    return baseFilteredElementos.filter((el) => normalizeCustodiaEstado(el.custodiaEstado) === filterCustodia);
  }, [baseFilteredElementos, filterCustodia]);

  const viewPager = useViewModePagination('elementos', filteredElementos, {
    defaultViewMode: 'tabla',
    defaultPageSize: 20
  });

  // KPI Metrics
  const stats = useMemo(() => {
    const total = filteredElementos.length;
    const pendientes = filteredElementos.filter((e) => !e.estadoPericia || e.estadoPericia === 'Pendiente' || e.estadoPericia === 'En Proceso').length;
    const peritados = filteredElementos.filter((e) => e.estadoPericia === 'Peritado').length;
    const exitosos = filteredElementos.filter((e) => e.estadoPericia === 'Exitoso').length;
    const fallidos = filteredElementos.filter((e) => e.estadoPericia === 'Fallido').length;
    const entregados = filteredElementos.filter((e) => e.estadoPericia === 'Entregado').length;
    const cantidadPeritados = peritados + exitosos + fallidos + entregados;
    return { total, pendientes, peritados, exitosos, fallidos, entregados, cantidadPeritados };
  }, [filteredElementos]);

  // Helper to match non-axis filters so summary rows remain clickable
  const matchesExcept = (el: ElementoPeritado, skip: 'year' | 'tipo') => {
    if (skip !== 'tipo' && filterTipo && el.elemento !== filterTipo) return false;
    if (filterMarca && el.marca !== filterMarca) return false;
    if (filterTarea && el.tareaRealizada !== filterTarea) return false;
    if (filterEstado && (el.estadoPericia || 'Pendiente') !== filterEstado) return false;
    if (skip !== 'year' && filterYear && String(el.anio || '') !== filterYear) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      const hay = [
        el.stant,
        el.elemento,
        el.marca,
        el.modelo,
        el.serie,
        el.imei,
        el.tareaRealizada,
        el.expedienteNro,
        el.anio,
        el.caratula,
        el.informeTecnicoNro,
        el.personalDiligenciamiento,
        el.peritoFirmante,
        el.capacidad,
        el.color,
        el.estadoFisico,
        el.colorEstado,
        el.resultadoDetalle,
        el.observaciones
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    }
    return true;
  };

  // Breakdown Por Año
  const breakdownByYear = useMemo(() => {
    const map = new Map<string, { anio: string; total: number; peritados: number; exitosos: number; fallidos: number; pendientes: number }>();
    elementos.forEach((el) => {
      if (!matchesExcept(el, 'year')) return;
      const anio = String(el.anio || 'S/A');
      const est = el.estadoPericia || 'Pendiente';
      const isPerit = est === 'Peritado' || est === 'Exitoso' || est === 'Fallido' || est === 'Entregado';
      const cur = map.get(anio) || { anio, total: 0, peritados: 0, exitosos: 0, fallidos: 0, pendientes: 0 };
      cur.total++;
      if (isPerit) cur.peritados++;
      else cur.pendientes++;
      if (est === 'Exitoso') cur.exitosos++;
      if (est === 'Fallido') cur.fallidos++;
      map.set(anio, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.anio.localeCompare(a.anio));
  }, [elementos, filterTipo, filterMarca, filterTarea, filterEstado, searchTerm]);

  // Breakdown Por Elemento
  const breakdownByElemento = useMemo(() => {
    const map = new Map<string, { tipo: string; total: number; peritados: number; exitosos: number; fallidos: number; pendientes: number }>();
    elementos.forEach((el) => {
      if (!matchesExcept(el, 'tipo')) return;
      const tipo = (el.elemento || 'Otro').trim() || 'Otro';
      const est = el.estadoPericia || 'Pendiente';
      const isPerit = est === 'Peritado' || est === 'Exitoso' || est === 'Fallido' || est === 'Entregado';
      const cur = map.get(tipo) || { tipo, total: 0, peritados: 0, exitosos: 0, fallidos: 0, pendientes: 0 };
      cur.total++;
      if (isPerit) cur.peritados++;
      else cur.pendientes++;
      if (est === 'Exitoso') cur.exitosos++;
      if (est === 'Fallido') cur.fallidos++;
      map.set(tipo, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [elementos, filterMarca, filterTarea, filterEstado, filterYear, searchTerm]);

  const activeFiltersCount = useMemo(() => {
    let c = 0;
    if (searchTerm.trim()) c++;
    if (filterTipo) c++;
    if (filterMarca) c++;
    if (filterTarea) c++;
    if (filterEstado) c++;
    if (filterCustodia) c++;
    if (filterYear) c++;
    return c;
  }, [searchTerm, filterTipo, filterMarca, filterTarea, filterEstado, filterCustodia, filterYear]);

  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterTipo('');
    setFilterMarca('');
    setFilterTarea('');
    setFilterEstado('');
    setFilterCustodia('');
    setFilterYear('');
  };

  // Helper to get parent expediente metadata
  const getExpedienteMeta = (expIdNum: number) => {
    const exp = expedientes.find((x) => Number(x.id) === Number(expIdNum));
    if (!exp) return null;
    let custom: ExpedienteCustomFields = {};
    try {
      custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
    } catch {
      custom = {};
    }
    return { exp, custom };
  };

  const handleOpenNew = () => {
    if (!perms.canCreate) return;
    setEditingElemento(null);
    setPreservedResultMeta(null);
    setFormError(null);
    setShowAddTipo(false);
    setShowAddMarca(false);
    setNewTipoInput('');
    setNewMarcaInput('');

    const firstExp = expedientes[0];
    setFormExpedienteId(firstExp?.id ? String(firstExp.id) : '');
    setFormElemento(tiposOptions[0] || 'Celular');
    setFormMarca(marcasOptions[0] || 'Samsung');
    setFormStant('');
    setFormModelo('');
    setFormSerie('');
    setFormImei('');
    setFormCapacidad('');
    setFormColor('');
    setFormEstadoFisico('');
    setFormClaveAcceso('');
    setIsFormOpen(true);
  };

  const handleOpenEdit = (el: ElementoPeritado) => {
    if (!perms.canEdit) return;
    setEditingElemento(el);
    setFormError(null);
    setShowAddTipo(false);
    setShowAddMarca(false);
    setNewTipoInput('');
    setNewMarcaInput('');

    const { color, estadoFisico } = splitLegacyColorEstado(el);
    setFormExpedienteId(el.expedienteId ? String(el.expedienteId) : '');
    setFormElemento(el.elemento || 'Celular');
    setFormMarca(el.marca || 'Samsung');
    setFormStant(el.stant || '');
    setFormModelo(el.modelo || '');
    setFormSerie(el.serie || '');
    setFormImei(el.imei || '');
    setFormCapacidad(el.capacidad || '');
    setFormColor(color);
    setFormEstadoFisico(estadoFisico);
    setFormClaveAcceso(el.claveAcceso || '');
    setPreservedResultMeta({
      tareaRealizada: el.tareaRealizada || '',
      estadoPericia: el.estadoPericia || 'Pendiente',
      fechaPericia: el.fechaPericia || '',
      personalDiligenciamiento: el.personalDiligenciamiento || '',
      peritoFirmante: el.peritoFirmante || '',
      operador: el.operador || '',
      resultadoDetalle: el.resultadoDetalle || '',
      observaciones: el.observaciones || ''
    });
    setIsFormOpen(true);
  };

  const handleOpenResultados = (el: ElementoPeritado) => {
    if (!perms.canEdit) return;
    setResultTarget(el);
    setResError(null);
    setShowAddResTarea(false);
    setNewResTareaInput('');
    const meta = el.expedienteId ? getExpedienteMeta(el.expedienteId) : null;
    setResEstadoPericia(el.estadoPericia || 'Exitoso');
    setResFechaPericia(el.fechaPericia || meta?.custom.fechaPericia || '');
    setResPersonalDiligenciamiento(
      el.personalDiligenciamiento || meta?.custom.personalDiligenciamiento || meta?.exp.personalAsignado || ''
    );
    setResPeritoFirmante(el.peritoFirmante || '');
    setResOperador(el.operador || '');
    setResTarea(el.tareaRealizada || tareasOptions[0] || DEFAULT_TAREAS[0]);
    setResClaveAcceso(el.claveAcceso || '');
    setResResultadoDetalle(el.resultadoDetalle || '');
    setResObservaciones(el.observaciones || '');
  };

  const handleSelectExpediente = (nextExpId: string) => {
    setFormExpedienteId(nextExpId);
  };

  const persistCatalogValue = async (
    category: 'ElementoTipo' | 'MarcaElemento' | 'TareaPericial',
    raw: string,
    existing: string[],
    setLocalAdded: React.Dispatch<React.SetStateAction<string[]>>
  ): Promise<string> => {
    const clean = raw.trim();
    if (!clean) return '';
    const found = existing.find((x) => x.toLowerCase() === clean.toLowerCase());
    if (found) return found;
    await sgpManager.addDynamicCatalog({ category, value: clean });
    setLocalAdded((prev) => (prev.some((x) => x.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]));
    return clean;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingElemento?.id ? !perms.canEdit : !perms.canCreate) return;
    setFormError(null);

    const expIdNum = parseInt(formExpedienteId, 10);
    if (!expIdNum || isNaN(expIdNum)) {
      setFormError('Debe seleccionar el Expediente al cual corresponde este elemento.');
      return;
    }

    setIsSaving(true);
    try {
      let resolvedElemento = formElemento;
      if (showAddTipo && newTipoInput.trim()) {
        resolvedElemento = await persistCatalogValue('ElementoTipo', newTipoInput, tiposOptions, setLocalAddedTipos);
        setShowAddTipo(false);
        setNewTipoInput('');
      }
      if (!resolvedElemento || resolvedElemento === '__ADD_NEW__') {
        setFormError('Debe seleccionar o agregar el Tipo de Elemento.');
        return;
      }

      let resolvedMarca = formMarca;
      if (showAddMarca && newMarcaInput.trim()) {
        resolvedMarca = await persistCatalogValue('MarcaElemento', newMarcaInput, marcasOptions, setLocalAddedMarcas);
        setShowAddMarca(false);
        setNewMarcaInput('');
      }
      if (!resolvedMarca || resolvedMarca === '__ADD_NEW__') {
        setFormError('Debe seleccionar o agregar la Marca del elemento.');
        return;
      }

      const activeProfile = getElementFieldProfile(resolvedElemento);
      const meta = getExpedienteMeta(expIdNum);
      const nowIso = new Date().toISOString();
      const cleanColor = activeProfile.showColor ? formColor.trim() : '';
      const cleanEstadoFisico = activeProfile.showEstadoFisico ? formEstadoFisico.trim() : '';

      const payload: ElementoPeritado = {
        id: editingElemento?.id,
        expedienteId: expIdNum,
        expedienteNro: meta?.exp.nroExpediente || editingElemento?.expedienteNro || '',
        anio: meta?.exp.anio || editingElemento?.anio || new Date().getFullYear().toString(),
        caratula: meta?.exp.caratula || editingElemento?.caratula || '',
        fechaIngreso: meta?.exp.fechaIngreso || editingElemento?.fechaIngreso || '',
        fechaPericia: preservedResultMeta?.fechaPericia || meta?.custom.fechaPericia || '',
        informeTecnicoNro: meta?.custom.informeTecnicoNro || editingElemento?.informeTecnicoNro || '',
        personalDiligenciamiento:
          preservedResultMeta?.personalDiligenciamiento || meta?.custom.personalDiligenciamiento || meta?.exp.personalAsignado || '',
        peritoFirmante: preservedResultMeta?.peritoFirmante || '',
        operador: preservedResultMeta?.operador || '',
        stant: formStant.trim(),
        elemento: resolvedElemento,
        marca: resolvedMarca,
        modelo: activeProfile.showModelo ? formModelo.trim() : '',
        serie: activeProfile.showSerie ? formSerie.trim() : '',
        imei: activeProfile.showImei ? formImei.trim() : '',
        capacidad: activeProfile.showCapacidad ? formCapacidad.trim() : '',
        color: cleanColor,
        estadoFisico: cleanEstadoFisico,
        colorEstado: formatColorEstadoDisplay({ color: cleanColor, estadoFisico: cleanEstadoFisico }),
        precinto: '',
        claveAcceso: activeProfile.showClaveAcceso ? formClaveAcceso.trim() : '',
        tareaRealizada: preservedResultMeta?.tareaRealizada || '',
        estadoPericia: preservedResultMeta?.estadoPericia || 'Pendiente',
        resultadoDetalle: preservedResultMeta?.resultadoDetalle || '',
        observaciones: preservedResultMeta?.observaciones || '',
        createdAt: editingElemento?.createdAt || nowIso,
        updatedAt: nowIso,
        delegacionId: editingElemento?.delegacionId || delegacionId || 1
      };

      await sgpManager.saveElemento(payload);
      await onRefresh();
      setIsFormOpen(false);
      setEditingElemento(null);
      setPreservedResultMeta(null);
    } catch (err: any) {
      setFormError(err?.message || 'Error al guardar el elemento.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveResultados = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resultTarget || !perms.canEdit) return;
    setResError(null);

    setIsSavingResult(true);
    try {
      let resolvedTarea = resTarea;
      if (showAddResTarea && newResTareaInput.trim()) {
        resolvedTarea = await persistCatalogValue('TareaPericial', newResTareaInput, tareasOptions, setLocalAddedTareas);
        setShowAddResTarea(false);
        setNewResTareaInput('');
      }
      if (!resolvedTarea || resolvedTarea === '__ADD_NEW__') {
        setResError('Debe seleccionar o especificar la Tarea Realizada.');
        return;
      }

      const updated: ElementoPeritado = {
        ...resultTarget,
        estadoPericia: resEstadoPericia,
        fechaPericia: resFechaPericia.trim(),
        personalDiligenciamiento: resPersonalDiligenciamiento.trim(),
        peritoFirmante: resPeritoFirmante.trim(),
        operador: resOperador.trim(),
        tareaRealizada: resolvedTarea,
        claveAcceso: resultFieldProfile.showClaveAcceso ? resClaveAcceso.trim() : resultTarget.claveAcceso || '',
        resultadoDetalle: resResultadoDetalle.trim(),
        observaciones: resObservaciones.trim(),
        updatedAt: new Date().toISOString()
      };
      await sgpManager.saveElemento(updated);
      await onRefresh();
      setResultTarget(null);
    } catch (err: any) {
      setResError(err?.message || 'Error al guardar los resultados del elemento.');
    } finally {
      setIsSavingResult(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete?.id || !perms.canDelete) return;
    try {
      await sgpManager.deleteElemento(confirmDelete.id);
      await onRefresh();
    } finally {
      setConfirmDelete(null);
    }
  };

  // Exports
  const buildReportBlob = (size: SgpPaperSize, orient: SgpOrientation) => {
    const doc = generateElementosPeritadosReportDoc(
      institutionalConfig,
      filteredElementos,
      `Registro Oficial de Elementos Informáticos Peritados (${filteredElementos.length})`,
      { paperSize: size, orientation: orient }
    );
    return doc.output('blob');
  };

  const handleOpenPdf = () => {
    if (!perms.canExport) return;
    const blob = buildReportBlob(pdfFormat.paperSize, pdfFormat.orientation);
    setPdfPreview({
      blob,
      title: 'Registro Oficial de Elementos Peritados - D.I.F.',
      filename: `SISDIF_Elementos_Peritados_${new Date().toISOString().slice(0, 10)}.pdf`
    });
  };

  const handlePdfFormatChange = (size: SgpPaperSize, orient: SgpOrientation) => {
    setPdfFormat({ paperSize: size, orientation: orient });
    const blob = buildReportBlob(size, orient);
    setPdfPreview((prev) => (prev ? { ...prev, blob } : null));
  };

  const reportRows = useMemo(() => {
    return filteredElementos.map((el) => {
      const cState = normalizeCustodiaEstado(el.custodiaEstado);
      const cMeta = getCustodiaMeta(cState);
      const responsable =
        cState === 'EN_DEPOSITO'
          ? `Depósito: ${el.custodiaDepositoUbicacion || 'Sin ubicación'}`
          : cState === 'EN_ESPERA_RECEPCION' || cState === 'TRANSFERIDO_PENDIENTE'
          ? `Pendiente: ${el.custodiaPendienteParaNombre || '-'}`
          : el.custodiaUsuarioNombre || '-';
      return {
        expediente: `${el.expedienteNro || '-'}/${el.anio || '-'}`,
        stant: el.stant || '-',
        informeTecnicoNro: el.informeTecnicoNro || '-',
        elemento: el.elemento || '-',
        marca: el.marca || '-',
        modelo: el.modelo || '-',
        serie: el.serie || '-',
        imei: el.imei || '-',
        capacidad: el.capacidad || '-',
        colorEstado: formatColorEstadoDisplay(el) || '-',
        tareaRealizada: el.tareaRealizada || '-',
        estadoPericia: el.estadoPericia || 'Pendiente',
        custodiaEstado: cMeta.label,
        custodiaResponsable: responsable,
        fechaPericia: el.fechaPericia || '-',
        personalDiligenciamiento: el.personalDiligenciamiento || '-',
        peritoFirmante: el.peritoFirmante || '-',
        operador: el.operador || '-',
        caratula: el.caratula || '-',
        resultadoDetalle: el.resultadoDetalle || '-',
        observaciones: el.observaciones || '-'
      };
    });
  }, [filteredElementos]);

  const reportChartSummary = useMemo(() => ({
    donutTitle: 'Resultados Periciales',
    donutCenterLabel: 'ELEM.',
    donutItems: [
      { label: 'Exitosos', value: stats.exitosos, color: '#059669' },
      { label: 'Peritados / Entreg.', value: stats.peritados + stats.entregados, color: '#2563EB' },
      { label: 'Fallidos', value: stats.fallidos, color: '#DC2626' },
      { label: 'Pendientes / Proc.', value: stats.pendientes, color: '#D97706' }
    ],
    barsTitle: 'Por Tipo de Elemento',
    barsItems: breakdownByElemento.slice(0, 6).map((b) => ({ label: b.tipo, value: b.total })),
    kpis: [
      { label: 'Total Elementos', value: stats.total },
      { label: 'Cantidad Peritados', value: stats.cantidadPeritados },
      { label: 'Exitosos', value: stats.exitosos },
      { label: 'Fallidos', value: stats.fallidos }
    ]
  }), [stats, breakdownByElemento]);

  const getEstadoBadge = (estado?: EstadoElementoPericia) => {
    switch (estado) {
      case 'Exitoso':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800';
      case 'Fallido':
        return 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-300 dark:border-rose-800';
      case 'Peritado':
        return 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300 border-teal-200 dark:border-teal-800';
      case 'Entregado':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300 border-blue-200 dark:border-blue-800';
      case 'En Proceso':
        return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800';
      default:
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 bg-blue-600/10 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
            <Cpu className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 tracking-wider uppercase">
              {institutionalConfig.systemName || 'S.I.S.D.I.F.'} • {institutionalConfig.division || 'División Informática Forense'}
            </span>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              Elementos Peritados &amp; Evidencia Informática
            </h1>
            <p className="text-xs text-slate-500">
              Inventario técnico de celulares, notebooks, soportes USB y dispositivos sometidos a pericia forense, vinculados a su expediente e informe técnico.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('informes_tecnicos')}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800 rounded-xl transition-colors"
              title="Abrir módulo unificado de Informes Técnicos"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Informes Técnicos</span>
            </button>
          )}
          {perms.canExport && (
            <>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800 rounded-xl transition-colors shadow-xs"
                title="Configurar reporte en PDF, Excel, CSV o JSON con campos, gráficos y vista previa"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Reportes (PDF / Excel)</span>
              </button>

              <button
                type="button"
                onClick={handleOpenPdf}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 rounded-xl transition-colors shadow-xs"
                title="Vista rápida del PDF pericial estándar"
              >
                <Printer className="w-3.5 h-3.5 text-blue-600" />
                <span>PDF Oficial</span>
              </button>

              <button
                type="button"
                onClick={() => exportIndividualJson('ElementosPeritados', filteredElementos)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors"
                title="Exportar respaldo JSON de elementos"
              >
                <FileJson className="w-3.5 h-3.5 text-indigo-600" />
                <span>JSON</span>
              </button>
            </>
          )}

          {perms.canCreate && (
            <button
              type="button"
              onClick={handleOpenNew}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>+ Nuevo Elemento</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Total Elementos</span>
            <Cpu className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {stats.total}
          </div>
          <span className="text-[11px] text-slate-500">Dispositivos registrados</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Cantidad de Peritados</span>
            <PackageCheck className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-teal-600 dark:text-teal-400 mt-1">
            {stats.cantidadPeritados}
          </div>
          <span className="text-[11px] text-slate-500">
            {stats.peritados} Perit. • {stats.entregados} Entreg.
          </span>
        </div>

        <button
          type="button"
          onClick={() => setFilterEstado((prev) => (prev === 'Exitoso' ? '' : 'Exitoso'))}
          className={`text-left p-4 rounded-2xl border transition-all shadow-xs ${
            filterEstado === 'Exitoso'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-2 ring-emerald-500/30'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-300'
          }`}
          title="Clic para filtrar por Exitosos"
        >
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Exitosos</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {stats.exitosos}
          </div>
          <span className="text-[11px] text-slate-500">Pericias con resultado exitoso</span>
        </button>

        <button
          type="button"
          onClick={() => setFilterEstado((prev) => (prev === 'Fallido' ? '' : 'Fallido'))}
          className={`text-left p-4 rounded-2xl border transition-all shadow-xs ${
            filterEstado === 'Fallido'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-500 ring-2 ring-rose-500/30'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-rose-300'
          }`}
          title="Clic para filtrar por Fallidos"
        >
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">Fallidos</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
            {stats.fallidos}
          </div>
          <span className="text-[11px] text-slate-500">Pericias sin extracción / fallidas</span>
        </button>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Pendientes / Proceso</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {stats.pendientes}
          </div>
          <span className="text-[11px] text-slate-500">En labor o espera</span>
        </div>
      </div>

      {/* Breakdowns: Por Año & Por Elemento */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Por Año */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/40">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Elementos Peritados por Año
              </h3>
            </div>
            {filterYear && (
              <button
                type="button"
                onClick={() => setFilterYear('')}
                className="text-[11px] font-bold text-blue-600 hover:underline"
              >
                Ver todos los años
              </button>
            )}
          </div>
          <div className="overflow-x-auto max-h-56">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 px-3">Año</th>
                  <th className="py-2 px-3 text-center">Total</th>
                  <th className="py-2 px-3 text-center">Cant. Peritados</th>
                  <th className="py-2 px-3 text-center text-emerald-700 dark:text-emerald-400">Exitosos</th>
                  <th className="py-2 px-3 text-center text-rose-700 dark:text-rose-400">Fallidos</th>
                  <th className="py-2 px-3 text-center">Pend./Proc.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {breakdownByYear.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-5 text-center text-slate-400 text-xs">
                      Sin datos para mostrar
                    </td>
                  </tr>
                ) : (
                  breakdownByYear.map((row) => {
                    const active = filterYear === row.anio;
                    return (
                      <tr
                        key={row.anio}
                        onClick={() => setFilterYear((prev) => (prev === row.anio ? '' : row.anio))}
                        className={`cursor-pointer transition-colors ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-950/40 font-bold'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                        title="Clic para filtrar por este año"
                      >
                        <td className="py-2 px-3 font-mono font-bold text-slate-900 dark:text-white">{row.anio}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold">{row.total}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-teal-600 dark:text-teal-400">{row.peritados}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">{row.exitosos}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-rose-600 dark:text-rose-400">{row.fallidos}</td>
                        <td className="py-2 px-3 text-center font-mono text-amber-600 dark:text-amber-400">{row.pendientes}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Por Elemento */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/40">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-indigo-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Desglose por Tipo de Elemento
              </h3>
            </div>
            {filterTipo && (
              <button
                type="button"
                onClick={() => setFilterTipo('')}
                className="text-[11px] font-bold text-blue-600 hover:underline"
              >
                Ver todos los elementos
              </button>
            )}
          </div>
          <div className="overflow-x-auto max-h-56">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 px-3">Elemento</th>
                  <th className="py-2 px-3 text-center">Total</th>
                  <th className="py-2 px-3 text-center">Cant. Peritados</th>
                  <th className="py-2 px-3 text-center text-emerald-700 dark:text-emerald-400">Exitosos</th>
                  <th className="py-2 px-3 text-center text-rose-700 dark:text-rose-400">Fallidos</th>
                  <th className="py-2 px-3 text-center">Pend./Proc.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {breakdownByElemento.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-5 text-center text-slate-400 text-xs">
                      Sin datos para mostrar
                    </td>
                  </tr>
                ) : (
                  breakdownByElemento.map((row) => {
                    const active = filterTipo === row.tipo;
                    return (
                      <tr
                        key={row.tipo}
                        onClick={() => setFilterTipo((prev) => (prev === row.tipo ? '' : row.tipo))}
                        className={`cursor-pointer transition-colors ${
                          active
                            ? 'bg-indigo-50 dark:bg-indigo-950/40 font-bold'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                        title="Clic para filtrar por este elemento"
                      >
                        <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white truncate max-w-[160px]" title={row.tipo}>
                          {row.tipo}
                        </td>
                        <td className="py-2 px-3 text-center font-mono font-bold">{row.total}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-teal-600 dark:text-teal-400">{row.peritados}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">{row.exitosos}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-rose-600 dark:text-rose-400">{row.fallidos}</td>
                        <td className="py-2 px-3 text-center font-mono text-amber-600 dark:text-amber-400">{row.pendientes}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                showFilters
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>{showFilters ? 'Ocultar Filtros' : 'Mostrar Filtros'}</span>
              {activeFiltersCount > 0 && (
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] flex items-center justify-center font-black">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="text-xs text-slate-500">
              Mostrando <strong className="text-slate-900 dark:text-white">{filteredElementos.length}</strong> de{' '}
              <strong className="text-slate-900 dark:text-white">{elementos.length}</strong> elementos
            </div>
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

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por modelo, serie, IMEI, expediente, Inf. Téc..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={filterTipo}
              onChange={(e) => setFilterTipo(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Todos los Elementos</option>
              {tiposOptions.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>

            <select
              value={filterMarca}
              onChange={(e) => setFilterMarca(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Todas las Marcas</option>
              {marcasOptions.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            <select
              value={filterEstado}
              onChange={(e) => setFilterEstado(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Todos los Estados</option>
              {ESTADOS_PERICIA.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>

            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Todos los Años</option>
              {yearsOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* View Mode & Pagination Toolbar */}
      <ViewModeToolbar
        viewMode={viewPager.viewMode}
        onChangeViewMode={viewPager.setViewMode}
        pageSize={viewPager.pageSize}
        onChangePageSize={viewPager.setPageSize}
        totalItems={viewPager.totalItems}
        startIndex={viewPager.startIndex}
        endIndex={viewPager.endIndex}
      />

      {/* Empty State */}
      {viewPager.paginatedItems.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 py-12 px-4 text-center text-slate-400">
          <Cpu className="w-9 h-9 mx-auto mb-2 text-slate-300 dark:text-slate-700" />
          <p className="font-bold text-sm text-slate-600 dark:text-slate-300">
            No hay elementos peritados registrados bajo los filtros actuales
          </p>
          <p className="text-xs mt-1">
            Puede agregar elementos desde el botón &quot;+ Nuevo Elemento&quot; o directamente desde las Acciones de un Expediente.
          </p>
        </div>
      ) : viewPager.viewMode === 'cuadricula' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {viewPager.paginatedItems.map((el) => {
            const cState = normalizeCustodiaEstado(el.custodiaEstado);
            const cMeta = getCustodiaMeta(cState);
            return (
              <div
                key={el.id}
                className={`${cMeta.borderLeftClass} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-3`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1.5 font-bold text-sm text-slate-900 dark:text-white">
                        <Smartphone className="w-4 h-4 text-blue-500 shrink-0" />
                        <span className="truncate">{el.elemento}</span>
                      </div>
                      <div className="text-xs text-slate-500 font-semibold truncate">
                        {el.marca || '-'} {el.modelo || ''}
                      </div>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${getEstadoBadge(el.estadoPericia)}`}>
                      {el.estadoPericia || 'Pendiente'}
                    </span>
                  </div>

                  <div className="text-[11px] font-mono text-blue-700 dark:text-blue-400 font-bold">
                    Expte. N° {el.expedienteNro || '-'}/{el.anio || '-'}
                    {el.informeTecnicoNro && (
                      <span className="ml-2 text-indigo-600 dark:text-indigo-300">
                        • Inf. {el.informeTecnicoNro}
                      </span>
                    )}
                  </div>

                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 space-y-0.5">
                    {el.serie && <div>S/N: {el.serie}</div>}
                    {el.imei && <div>IMEI: {el.imei}</div>}
                    {el.capacidad && <div>Cap.: {el.capacidad}</div>}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${cMeta.badgeClass}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${cMeta.dotClass}`} />
                      {cMeta.shortLabel}
                    </span>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('informes_tecnicos')}
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        Gestionar custodia →
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setViewingElemento(el)}
                    className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg"
                    title="Ver Ficha Técnica"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  {perms.canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenResultados(el)}
                        className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-lg"
                        title="Cargar Resultado"
                      >
                        <ClipboardCheck className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(el)}
                        className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50 rounded-lg"
                        title="Editar"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  {perms.canDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(el)}
                      className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg"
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
      ) : viewPager.viewMode === 'lista' ? (
        <div className="space-y-2">
          {viewPager.paginatedItems.map((el) => {
            const cState = normalizeCustodiaEstado(el.custodiaEstado);
            const cMeta = getCustodiaMeta(cState);
            return (
              <div
                key={el.id}
                className={`${cMeta.borderLeftClass} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      {el.elemento} — {el.marca || '-'} {el.modelo || ''}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getEstadoBadge(el.estadoPericia)}`}>
                      {el.estadoPericia || 'Pendiente'}
                    </span>
                    <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${cMeta.badgeClass}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${cMeta.dotClass}`} />
                      {cMeta.shortLabel}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
                    <span className="text-blue-700 dark:text-blue-400 font-bold">
                      Expte. {el.expedienteNro || '-'}/{el.anio || '-'}
                    </span>
                    {el.informeTecnicoNro && <span>Inf. {el.informeTecnicoNro}</span>}
                    {el.serie && <span>S/N: {el.serie}</span>}
                    {el.imei && <span>IMEI: {el.imei}</span>}
                    {el.personalDiligenciamiento && <span className="font-sans">{el.personalDiligenciamiento}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={() => setViewingElemento(el)} className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg" title="Ver Ficha">
                    <Eye className="w-4 h-4" />
                  </button>
                  {perms.canEdit && (
                    <>
                      <button type="button" onClick={() => handleOpenResultados(el)} className="p-1.5 text-emerald-600 rounded-lg" title="Resultado">
                        <ClipboardCheck className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => handleOpenEdit(el)} className="p-1.5 text-slate-500 hover:text-amber-600 rounded-lg" title="Editar">
                        <Edit className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  {perms.canDelete && (
                    <button type="button" onClick={() => setConfirmDelete(el)} className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg" title="Eliminar">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
      /* Table & Compact Table */
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className={`w-full text-left border-collapse ${viewPager.viewMode === 'compacta' ? 'text-[11px]' : 'text-xs'}`}>
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                {colCfg.orderedVisibleColumns.map((col) => (
                  <th key={col.key} className={`${viewPager.viewMode === 'compacta' ? 'py-2 px-2.5' : 'py-3 px-4'} whitespace-nowrap`}>
                    {col.label}
                  </th>
                ))}
                <th className={`${viewPager.viewMode === 'compacta' ? 'py-2 px-2.5' : 'py-3 px-4'} text-right whitespace-nowrap`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {viewPager.paginatedItems.map((el) => {
                  const cState = normalizeCustodiaEstado(el.custodiaEstado);
                  const cMeta = getCustodiaMeta(cState);
                  const cellPad = viewPager.viewMode === 'compacta' ? 'py-1.5 px-2.5' : 'py-3 px-4';

                  const renderCell = (colKey: string) => {
                    switch (colKey) {
                      case 'expediente':
                        return (
                          <td key={colKey} className={cellPad}>
                            <div className="font-mono font-bold text-blue-700 dark:text-blue-400">
                              Expte. N° {el.expedienteNro || '-'}/{el.anio || '-'}
                            </div>
                            {el.informeTecnicoNro && (
                              <button
                                type="button"
                                onClick={() => onNavigate?.('informes_tecnicos')}
                                className="text-[10px] font-mono font-semibold text-indigo-700 dark:text-indigo-300 hover:underline text-left"
                                title="Ver en módulo Informes Técnicos"
                              >
                                Inf. Téc. N° {el.informeTecnicoNro}
                              </button>
                            )}
                            {viewPager.viewMode !== 'compacta' && el.caratula && (
                              <div className="text-[10px] text-slate-500 max-w-[190px] truncate" title={el.caratula}>
                                {el.caratula}
                              </div>
                            )}
                          </td>
                        );
                      case 'stant':
                        return (
                          <td key={colKey} className={cellPad}>
                            {el.stant ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700 font-mono font-bold text-[11px] whitespace-nowrap">
                                Stant {el.stant}
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400">Sin Stant</span>
                            )}
                          </td>
                        );
                      case 'elemento':
                        return (
                          <td key={colKey} className={cellPad}>
                            <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                              <Smartphone className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                              <span>{el.elemento}</span>
                            </span>
                            {el.capacidad && (
                              <div className="text-[10px] text-slate-500 font-mono">{el.capacidad}</div>
                            )}
                          </td>
                        );
                      case 'marcaModelo':
                        return (
                          <td key={colKey} className={cellPad}>
                            <div className="font-bold text-slate-800 dark:text-slate-200">{el.marca || '-'}</div>
                            <div className="text-[11px] text-slate-500">{el.modelo || 'Sin modelo'}</div>
                          </td>
                        );
                      case 'identificacion':
                        return (
                          <td key={colKey} className={`${cellPad} font-mono text-[11px]`}>
                            {el.serie && (
                              <div>
                                <span className="text-slate-400">S/N:</span>{' '}
                                <span className="font-semibold text-slate-800 dark:text-slate-200">{el.serie}</span>
                              </div>
                            )}
                            {el.imei && (
                              <div>
                                <span className="text-slate-400">IMEI:</span>{' '}
                                <span className="font-semibold text-blue-700 dark:text-blue-400">{el.imei}</span>
                              </div>
                            )}
                            {viewPager.viewMode !== 'compacta' && formatColorEstadoDisplay(el) && (
                              <div className="text-[10px] text-slate-500 font-sans">
                                {formatColorEstadoDisplay(el)}
                              </div>
                            )}
                            {!el.serie && !el.imei && !formatColorEstadoDisplay(el) && (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                        );
                      case 'tarea':
                        return (
                          <td key={colKey} className={`${cellPad} max-w-[220px]`}>
                            <div className="font-semibold text-slate-800 dark:text-slate-200 line-clamp-2" title={el.tareaRealizada}>
                              {el.tareaRealizada || 'Pendiente de resultado'}
                            </div>
                            {viewPager.viewMode !== 'compacta' && el.observaciones && (
                              <div className="text-[10px] text-slate-500 truncate mt-0.5" title={el.observaciones}>
                                {el.observaciones}
                              </div>
                            )}
                          </td>
                        );
                      case 'pericia':
                        return (
                          <td key={colKey} className={cellPad}>
                            <div className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                              {el.fechaPericia ? el.fechaPericia : 'Sin fecha'}
                            </div>
                            <div className="text-[11px] text-slate-500 max-w-[170px] truncate" title={el.personalDiligenciamiento}>
                              {el.personalDiligenciamiento || 'Sin asignar'}
                            </div>
                            {el.peritoFirmante && (
                              <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold max-w-[170px] truncate" title={`Perito Firmante: ${el.peritoFirmante}`}>
                                Firm.: {el.peritoFirmante}
                              </div>
                            )}
                            {el.operador && (
                              <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold max-w-[170px] truncate" title={`Operador: ${el.operador}`}>
                                Op.: {el.operador}
                              </div>
                            )}
                          </td>
                        );
                      case 'custodia':
                        return (
                          <td key={colKey} className={cellPad}>
                            <div className="flex flex-col items-start gap-1">
                              <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${cMeta.badgeClass}`}>
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cMeta.dotClass}`} />
                                {cMeta.shortLabel}
                              </span>
                              {cState === 'EN_DEPOSITO' && (
                                <span className="text-[10px] text-emerald-800 dark:text-emerald-300 max-w-[180px] truncate" title={el.custodiaDepositoUbicacion}>
                                  {el.custodiaDepositoUbicacion || 'Depósito de Secuestro'}
                                </span>
                              )}
                              {(cState === 'EN_ESPERA_RECEPCION' || cState === 'TRANSFERIDO_PENDIENTE') && el.custodiaPendienteParaNombre && (
                                <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-300 max-w-[180px] truncate" title={`Para: ${el.custodiaPendienteParaNombre}`}>
                                  Para: {el.custodiaPendienteParaNombre}
                                </span>
                              )}
                              {cState === 'EN_PODER_PERITO' && el.custodiaUsuarioNombre && (
                                <span className="text-[10px] font-semibold text-blue-800 dark:text-blue-300 max-w-[180px] truncate" title={`Custodio: ${el.custodiaUsuarioNombre}`}>
                                  {el.custodiaUsuarioNombre}
                                </span>
                              )}
                              {onNavigate && viewPager.viewMode !== 'compacta' && (
                                <button
                                  type="button"
                                  onClick={() => onNavigate('informes_tecnicos')}
                                  className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                                  title="La gestión de custodia se realiza desde Informes Técnicos"
                                >
                                  Ver en Informes Técnicos
                                </button>
                              )}
                            </div>
                          </td>
                        );
                      case 'estado':
                        return (
                          <td key={colKey} className={cellPad}>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${getEstadoBadge(el.estadoPericia)}`}>
                              {el.estadoPericia || 'Pendiente'}
                            </span>
                          </td>
                        );
                      default:
                        return null;
                    }
                  };

                  return (
                  <tr
                    key={el.id}
                    className={`${cMeta.borderLeftClass} hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors`}
                  >
                    {colCfg.orderedVisibleColumns.map((col) => renderCell(col.key))}

                    <td className={`${cellPad} text-right whitespace-nowrap`}>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingElemento(el)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors"
                          title="Ver Ficha Técnica del Elemento"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {perms.canEdit && (
                          <button
                            type="button"
                            onClick={() => handleOpenResultados(el)}
                            className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-lg transition-colors"
                            title="Cargar Resultado de Pericia"
                          >
                            <ClipboardCheck className="w-4 h-4" />
                          </button>
                        )}
                        {perms.canEdit && (
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(el)}
                            className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50 rounded-lg transition-colors"
                            title="Editar Datos del Elemento"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                        )}
                        {perms.canDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(el)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors"
                            title="Eliminar Elemento"
                          >
                            <Trash2 className="w-4 h-4" />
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

      {/* Create / Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full my-6 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-600/10 text-blue-600 dark:text-blue-400 rounded-lg">
                  <Cpu className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {editingElemento ? 'Editar Elemento Peritado' : 'Registrar Elemento Informático a Peritar'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    S.I.S.D.I.F. • División Informática Forense
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form noValidate onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-4">
              {/* Expediente selector + Stant N° */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Expediente Vinculado <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <SearchableCatalogSelect
                    value={formExpedienteId}
                    onChange={handleSelectExpediente}
                    options={expedientes.map((exp) => ({
                      value: String(exp.id),
                      label: `Expte. N° ${exp.nroExpediente}/${exp.anio} — ${(exp.caratula || '').slice(0, 70)}`,
                      hint: exp.dependencia || ''
                    }))}
                    placeholder="Buscar y seleccionar Expediente..."
                    searchPlaceholder="Escriba N° de expediente, año o carátula..."
                    allowClear={false}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Stand (Sala de Secuestros)
                  </label>
                  <SearchableCatalogSelect
                    value={formStant}
                    onChange={setFormStant}
                    options={standOptions}
                    placeholder="Seleccionar Stand..."
                    searchPlaceholder="Buscar Stand..."
                    allowClear={true}
                  />
                </div>
              </div>

              {/* Elemento + Marca */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Elemento <span className="text-rose-500 font-bold">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddTipo((v) => !v);
                        setNewTipoInput('');
                      }}
                      className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{showAddTipo ? 'Cerrar' : 'Agregar otro'}</span>
                    </button>
                  </div>
                  <SearchableCatalogSelect
                    value={formElemento}
                    onChange={(val) => {
                      setShowAddTipo(false);
                      setFormElemento(val);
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
                          const res = await persistCatalogValue('ElementoTipo', newTipoInput, tiposOptions, setLocalAddedTipos);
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
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Marca <span className="text-rose-500 font-bold">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddMarca((v) => !v);
                        setNewMarcaInput('');
                      }}
                      className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{showAddMarca ? 'Cerrar' : 'Agregar otra'}</span>
                    </button>
                  </div>
                  <SearchableCatalogSelect
                    value={formMarca}
                    onChange={(val) => {
                      setShowAddMarca(false);
                      setFormMarca(val);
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
                          const res = await persistCatalogValue('MarcaElemento', newMarcaInput, marcasOptions, setLocalAddedMarcas);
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

              {/* Campos técnicos dinámicos según Tipo de Elemento */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/70 rounded-xl space-y-3">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {fieldProfile.helperHint}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {fieldProfile.showModelo && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Modelo
                      </label>
                      <input
                        type="text"
                        value={formModelo}
                        onChange={(e) => setFormModelo(e.target.value)}
                        placeholder="Ej. Galaxy A54 / DataTraveler"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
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
                        placeholder="Ej. 32 GB / 128 GB / 1 TB"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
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
                        placeholder="S/N del dispositivo"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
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
                        placeholder="15 dígitos"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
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
                        placeholder="Ej. Negro / Azul / Plateado"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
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
                        placeholder="Ej. Bueno / Pantalla trizada"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  {fieldProfile.showClaveAcceso && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Clave / Patrón
                      </label>
                      <input
                        type="text"
                        value={formClaveAcceso}
                        onChange={(e) => setFormClaveAcceso(e.target.value)}
                        placeholder="PIN / Patrón / S/D"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 text-[11px] text-blue-800 dark:text-blue-300">
                La tarea pericial, fecha de pericia, perito responsable, estado y resultado detallado se cargan desde el botón <span className="font-bold">Cargar Resultado</span> en la tabla.
              </div>

              {formError && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md disabled:opacity-50"
                >
                  {isSaving ? 'Guardando...' : editingElemento ? 'Guardar Cambios' : 'Registrar Elemento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cargar Resultado Modal */}
      {resultTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full my-6 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 rounded-lg">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Resultados y Diligencia Pericial
                  </h2>
                  <p className="text-xs text-slate-500">
                    {resultTarget.elemento} • {resultTarget.marca} {resultTarget.modelo} • Expte. N° {resultTarget.expedienteNro || '-'}/{resultTarget.anio || '-'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResultTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form noValidate onSubmit={handleSaveResultados} className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Estado Pericia <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <select
                    value={resEstadoPericia}
                    onChange={(e) => setResEstadoPericia(e.target.value as EstadoElementoPericia)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {ESTADOS_PERICIA.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha de Pericia
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={resFechaPericia}
                      onChange={(e) => setResFechaPericia(e.target.value)}
                      placeholder="DD/MM/AAAA"
                      className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                    />
                    <input
                      type="date"
                      value={dmyToIso(resFechaPericia)}
                      onChange={(e) => setResFechaPericia(isoToDmy(e.target.value))}
                      className="w-9 px-1 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      title="Elegir fecha"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Perito / Responsable
                  </label>
                  <select
                    value={resPersonalDiligenciamiento}
                    onChange={(e) => setResPersonalDiligenciamiento(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="">Seleccionar personal...</option>
                    {personalList.map((p) => {
                      const label = `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim();
                      return (
                        <option key={p.id || label} value={label}>
                          {label}
                        </option>
                      );
                    })}
                    {resPersonalDiligenciamiento &&
                      !personalList.some(
                        (p) => `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim() === resPersonalDiligenciamiento
                      ) && (
                        <option value={resPersonalDiligenciamiento}>
                          {resPersonalDiligenciamiento}
                        </option>
                      )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Operador
                  </label>
                  <select
                    value={resOperador}
                    onChange={(e) => setResOperador(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="">Seleccionar operador...</option>
                    {personalList.map((p) => {
                      const label = `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim();
                      return (
                        <option key={`res-op-${p.id || label}`} value={label}>
                          {label}
                        </option>
                      );
                    })}
                    {resOperador &&
                      !personalList.some(
                        (p) => `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim() === resOperador
                      ) && (
                        <option value={resOperador}>
                          {resOperador}
                        </option>
                      )}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Perito Firmante
                  </label>
                  <select
                    value={resPeritoFirmante}
                    onChange={(e) => setResPeritoFirmante(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="">Seleccionar Perito Firmante...</option>
                    {peritosFirmantesList.map((p) => {
                      const label = `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim();
                      return (
                        <option key={`res-firm-${p.id || label}`} value={label}>
                          {label}
                        </option>
                      );
                    })}
                    {resPeritoFirmante &&
                      !peritosFirmantesList.some(
                        (p) => `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim() === resPeritoFirmante
                      ) && (
                        <option value={resPeritoFirmante}>
                          {resPeritoFirmante} (no marcado actualmente)
                        </option>
                      )}
                  </select>
                  {peritosFirmantesList.length === 0 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                      No hay efectivos marcados como Perito Firmante.{' '}
                      {onNavigate && (
                        <button
                          type="button"
                          onClick={() => {
                            setResultTarget(null);
                            onNavigate('personal');
                          }}
                          className="font-bold underline hover:text-amber-800 dark:hover:text-amber-200"
                        >
                          Habilitarlos en Personal &amp; Legajo
                        </button>
                      )}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Tarea Realizada / Diligencia Pericial <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddResTarea((v) => !v);
                      setNewResTareaInput('');
                    }}
                    className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{showAddResTarea ? 'Cerrar' : 'Agregar otra'}</span>
                  </button>
                </div>
                <SearchableCatalogSelect
                  value={resTarea}
                  onChange={(val) => {
                    setShowAddResTarea(false);
                    setResTarea(val);
                  }}
                  options={tareasOptions}
                  placeholder="Buscar tarea pericial..."
                  searchPlaceholder="Escriba para buscar en catálogo..."
                  addNewLabel="Agregar otra tarea pericial"
                  onRequestAddNew={(typed) => {
                    setShowAddResTarea(true);
                    setNewResTareaInput(typed || '');
                  }}
                />
                {showAddResTarea && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={newResTareaInput}
                      onChange={(e) => setNewResTareaInput(e.target.value)}
                      placeholder="Describir nueva tarea pericial..."
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await persistCatalogValue('TareaPericial', newResTareaInput, tareasOptions, setLocalAddedTareas);
                        if (res) {
                          setResTarea(res);
                          setShowAddResTarea(false);
                          setNewResTareaInput('');
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg"
                    >
                      Agregar
                    </button>
                  </div>
                )}
              </div>

              {resultFieldProfile.showClaveAcceso && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Clave / Patrón Utilizado
                  </label>
                  <input
                    type="text"
                    value={resClaveAcceso}
                    onChange={(e) => setResClaveAcceso(e.target.value)}
                    placeholder="PIN / Patrón / S/D"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Resultado / Conclusión Detallada de la Pericia
                </label>
                <textarea
                  rows={3}
                  value={resResultadoDetalle}
                  onChange={(e) => setResResultadoDetalle(e.target.value)}
                  placeholder="Detalle técnico del resultado obtenido: extracción completa, dispositivo bloqueado, datos relevantes o motivo de falla..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observaciones Técnicas / Hash / Hallazgos
                </label>
                <textarea
                  rows={2}
                  value={resObservaciones}
                  onChange={(e) => setResObservaciones(e.target.value)}
                  placeholder="Suma hash SHA-256, chip/SIM presente, estado de batería, cadena de custodia..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white resize-none"
                />
              </div>

              {resError && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{resError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setResultTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingResult}
                  className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md disabled:opacity-50"
                >
                  {isSavingResult ? 'Guardando...' : 'Guardar Resultados'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {viewingElemento && (() => {
        const { color, estadoFisico } = splitLegacyColorEstado(viewingElemento);
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-600/10 text-blue-600 rounded-xl">
                  <Cpu className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {viewingElemento.elemento} — {viewingElemento.marca} {viewingElemento.modelo}
                  </h3>
                  <p className="text-xs font-mono text-blue-600 dark:text-blue-400">
                    Expte. N° {viewingElemento.expedienteNro || '-'}/{viewingElemento.anio || '-'}
                    {viewingElemento.informeTecnicoNro ? ` • Inf. Téc. N° ${viewingElemento.informeTecnicoNro}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingElemento(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">N° de Serie</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{viewingElemento.serie || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">IMEI</span>
                <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{viewingElemento.imei || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Capacidad</span>
                <span className="font-semibold">{viewingElemento.capacidad || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Color</span>
                <span className="font-semibold">{color || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Estado Físico</span>
                <span className="font-semibold">{estadoFisico || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Clave / Patrón</span>
                <span className="font-mono font-semibold">{viewingElemento.claveAcceso || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Fecha de Pericia</span>
                <span className="font-mono font-semibold">{viewingElemento.fechaPericia || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Personal a Cargo</span>
                <span className="font-semibold">{viewingElemento.personalDiligenciamiento || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Operador</span>
                <span className="font-semibold">{viewingElemento.operador || '-'}</span>
              </div>
              <div className="col-span-2">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Perito Firmante</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">{viewingElemento.peritoFirmante || '-'}</span>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Tarea Realizada</span>
                <div className="p-3 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-xl font-semibold text-blue-900 dark:text-blue-200">
                  {viewingElemento.tareaRealizada || 'Sin tarea pericial registrada aún'}
                </div>
              </div>
              {viewingElemento.resultadoDetalle && (
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Resultado / Conclusión Pericial</span>
                  <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-xl whitespace-pre-wrap text-emerald-900 dark:text-emerald-200">
                    {viewingElemento.resultadoDetalle}
                  </div>
                </div>
              )}
              {viewingElemento.observaciones && (
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Observaciones</span>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl whitespace-pre-wrap">
                    {viewingElemento.observaciones}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              {onNavigate ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setViewingElemento(null);
                      onNavigate('expedientes');
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-xl border border-blue-200 dark:border-blue-900"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Ir a Expedientes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewingElemento(null);
                      onNavigate('informes_tecnicos');
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-xl border border-indigo-200 dark:border-indigo-900"
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>Ir a Informes Técnicos</span>
                  </button>
                </div>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setViewingElemento(null)}
                className="px-4 py-2 text-xs font-bold text-white bg-slate-800 hover:bg-slate-700 rounded-xl"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Confirm Delete */}
      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Eliminar Elemento Peritado"
        message={`¿Confirma eliminar el elemento "${confirmDelete?.elemento} ${confirmDelete?.marca} ${confirmDelete?.modelo}" vinculado al Expediente N° ${confirmDelete?.expedienteNro}/${confirmDelete?.anio}?`}
        confirmText="Eliminar"
        danger={true}
      />

      {/* Configurable Multi-Format Report Modal */}
      <ConfigurableReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        title="Registro de Elementos Peritados"
        subtitle={`Inventario técnico de ${filteredElementos.length} elementos informáticos`}
        filenameBase="SISDIF_Elementos_Peritados"
        sheetName="Elementos"
        config={institutionalConfig}
        fields={ELEMENTOS_REPORT_FIELDS}
        rows={reportRows}
        chartSummary={reportChartSummary}
      />

      {/* PDF Preview Modal */}
      {pdfPreview && (
        <PdfPreviewModal
          isOpen={true}
          pdfBlob={pdfPreview.blob}
          title={pdfPreview.title}
          filename={pdfPreview.filename}
          paperSize={pdfFormat.paperSize}
          orientation={pdfFormat.orientation}
          onChangeFormat={handlePdfFormatChange}
          onClose={() => setPdfPreview(null)}
        />
      )}
    </div>
  );
};
