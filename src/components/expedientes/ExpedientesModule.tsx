import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  FileText,
  Plus,
  Search,
  Filter,
  Download,
  Layers,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileCheck,
  Eye,
  Trash2,
  Edit,
  ExternalLink,
  ShieldAlert,
  Merge,
  Inbox,
  AlertCircle,
  Copy,
  X,
  Calendar,
  UserCog,
  Cpu,
  Send,
  Printer,
  MoreVertical,
  PackageCheck,
  ClipboardCheck,
  Lock,
  FileCheck2
} from 'lucide-react';
import {
  Expediente,
  ElementoPeritado,
  DynamicCatalog,
  Personal,
  InstitutionalConfig,
  InformeTecnicoSerie
} from '../../types/sgp';
import { ExpedienteFormModal } from './ExpedienteFormModal';
import { RecepcionarOficioModal } from './RecepcionarOficioModal';
import { CombinarExpedientesModal } from './CombinarExpedientesModal';
import { LibroPdfOptionsModal } from './LibroPdfOptionsModal';
import {
  FechaPericiaModal,
  FechaRecepcionElementosModal,
  DesignarInformePersonalModal,
  AgregarElementosModal,
  ElevarInformeModal,
  ElementoResultadosModal,
  InformeEntregadoModal
} from './ExpedienteAccionesModals';
import { ExpedienteReciboPdfModal } from './ExpedienteReciboPdfModal';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import { AttachmentZoomModal } from '../common/AttachmentZoomModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { TableColumnDef, TableColumnsSelector, useTableColumns } from '../common/TableColumnsSelector';
import {
  useViewModePagination,
  ViewModeToolbar,
  PaginationFooter
} from '../common/ViewModePagination';
import { exportIndividualJson } from '../../utils/sgpBackupZip';
import { sgpManager } from '../../db/dexieDb';
import { usePermissions } from '../../context/PermissionsContext';
import { INFORME_TECNICO_SERIES, getInformeTecnicoSerie } from '../../utils/informeTecnicoHelper';
import {
  generateExpedienteCasoReportDoc,
  ExpedienteReciboFieldsConfig,
  DEFAULT_RECIBO_FIELDS_CONFIG,
  SgpPaperSize,
  SgpOrientation
} from '../../utils/sgpPdfGenerator';
import { getExpedienteDeadlineStatus } from '../../utils/deadlineHelper';

const EXPEDIENTES_COLUMNS: TableColumnDef[] = [
  { key: 'expediente', label: 'Expediente', defaultVisible: true },
  { key: 'ingreso', label: 'Ingreso / Carátula', defaultVisible: true },
  { key: 'requerimiento', label: 'Requerimiento & Pericia', defaultVisible: true },
  { key: 'juzgado', label: 'Juzgado Solicitante', defaultVisible: true },
  { key: 'semaforo', label: 'Semáforo Vencimiento', defaultVisible: true },
  { key: 'dependencia', label: 'Dependencia / Elevación', defaultVisible: false },
  { key: 'adjuntos', label: 'Adjuntos', defaultVisible: false }
];

interface ExpedientesModuleProps {
  expedientes: Expediente[];
  elementosPeritados?: ElementoPeritado[];
  catalogs: DynamicCatalog[];
  personalList: Personal[];
  institutionalConfig: InstitutionalConfig;
  onRefresh: () => void;
  canDelete?: boolean;
  delegacionId?: number;
  onNavigate?: (module: string) => void;
  mode?: 'all' | 'sin_oficio';
}

export const ExpedientesModule: React.FC<ExpedientesModuleProps> = ({
  expedientes,
  elementosPeritados = [],
  catalogs,
  personalList,
  institutionalConfig,
  onRefresh,
  canDelete = true,
  delegacionId,
  onNavigate,
  mode = 'all'
}) => {
  const isSinOficioModule = mode === 'sin_oficio';
  const perms = usePermissions();
  const effectiveCanDelete = canDelete && perms.canDelete;
  const colCfg = useTableColumns(isSinOficioModule ? 'sin_oficio' : 'expedientes', EXPEDIENTES_COLUMNS);

  // Navigation tab: 'all' | 'faltaOficio' | 'ppi'
  const [activeTab, setActiveTab] = useState<'all' | 'faltaOficio' | 'ppi'>('all');

  useEffect(() => {
    setActiveTab('all');
    setSelectedCaseIds([]);
  }, [mode]);

  // Search & Filters
  const [showFilters, setShowFilters] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterReq, setFilterReq] = useState('');
  const [filterJuzgado, setFilterJuzgado] = useState('');
  const [filterEstado, setFilterEstado] = useState('');
  const [filterAnio, setFilterAnio] = useState('');
  const [filterIncompletos, setFilterIncompletos] = useState<'ALL' | 'ONLY_INCOMPLETE' | 'ONLY_COMPLETE'>('ALL');
  const [filterPPI, setFilterPPI] = useState<'ALL' | 'ONLY_PPI' | 'NO_PPI'>('ALL');
  const [filterVencimiento, setFilterVencimiento] = useState<'ALL' | 'VENCIDO' | 'PROXIMO' | 'EN_TERMINO'>('ALL');

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingExpediente, setEditingExpediente] = useState<Expediente | null>(null);

  // Libro PDF Options Modal & Per-Case Document Preview
  const [isLibroModalOpen, setIsLibroModalOpen] = useState(false);
  const [reciboPdfTarget, setReciboPdfTarget] = useState<Expediente | null>(null);
  const [pdfPreviewBlob, setPdfPreviewBlob] = useState<{ blob: Blob; title: string; filename: string } | null>(null);
  const [casoPdfContext, setCasoPdfContext] = useState<{
    expediente: Expediente;
    linkedElementos: ElementoPeritado[];
    oficioImageDataUrl?: string;
    reciboImageDataUrl?: string;
    fieldsConfig: ExpedienteReciboFieldsConfig;
    paperSize: SgpPaperSize;
    orientation: SgpOrientation;
  } | null>(null);

  // Recepcionar Oficio Modal
  const [receivingExpediente, setReceivingExpediente] = useState<Expediente | null>(null);

  // Combinar Expedientes Modal & selection
  const [isCombineModalOpen, setIsCombineModalOpen] = useState(false);
  const [selectedCaseIds, setSelectedCaseIds] = useState<number[]>([]);

  // Zoom Attachment Viewer
  const [zoomAttachment, setZoomAttachment] = useState<{
    src: string;
    title: string;
    fileName?: string;
    mimeType?: string;
  } | null>(null);

  // Delete dialog
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);

  // Acciones workflow modals
  const [fechaRecepcionExp, setFechaRecepcionExp] = useState<Expediente | null>(null);
  const [fechaPericiaExp, setFechaPericiaExp] = useState<Expediente | null>(null);
  const [informePersonalExp, setInformePersonalExp] = useState<Expediente | null>(null);
  const [elementosExp, setElementosExp] = useState<Expediente | null>(null);
  const [elementoResultadosExp, setElementoResultadosExp] = useState<Expediente | null>(null);
  const [elevarExp, setElevarExp] = useState<Expediente | null>(null);
  const [informeEntregadoExp, setInformeEntregadoExp] = useState<Expediente | null>(null);

  // Right-click Context Menu State
  const [contextMenu, setContextMenu] = useState<{
    exp: Expediente;
    x: number;
    y: number;
  } | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(ev.target as Node)) {
        setContextMenu(null);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setContextMenu(null);
    };
    const handleScroll = () => setContextMenu(null);

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [contextMenu]);

  const openAccionesMenu = (clientX: number, clientY: number, exp: Expediente) => {
    const menuWidth = 288;
    const menuHeight = 440;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const x = Math.max(8, Math.min(clientX, vw - menuWidth - 12));
    const y = Math.max(8, Math.min(clientY, vh - menuHeight - 12));
    setContextMenu({ exp, x, y });
  };

  const handleRowContextMenu = (e: React.MouseEvent, exp: Expediente) => {
    e.preventDefault();
    openAccionesMenu(e.clientX, e.clientY, exp);
  };

  // Duplicate Expediente Modal State
  const [duplicatingExpediente, setDuplicatingExpediente] = useState<Expediente | null>(null);
  const [dupNroExpediente, setDupNroExpediente] = useState('');
  const [dupTipoOficio, setDupTipoOficio] = useState('');
  const [dupCustomTipoOficio, setDupCustomTipoOficio] = useState('');
  const [dupOficioOrigen, setDupOficioOrigen] = useState('');
  const [dupError, setDupError] = useState<string | null>(null);
  const [dupSaving, setDupSaving] = useState(false);

  const oficiosCatalog = useMemo(() => {
    const canonical = [
      'Oficio J',
      'Oficio V',
      'Nota',
      'Nota V',
      'Memorandum',
      'Dictamen',
      'Proveido'
    ];
    const fromCatalog = catalogs
      .filter((c) => c.category === 'Oficio')
      .map((c) => String(c.value ?? '').trim())
      .filter(Boolean);
    const combined = fromCatalog.length > 0 ? fromCatalog : canonical;
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const c of canonical) {
      const match = combined.find((x) => x.toLowerCase() === c.toLowerCase());
      if (match && !seen.has(match.toLowerCase())) {
        seen.add(match.toLowerCase());
        ordered.push(match);
      }
    }
    for (const item of combined) {
      if (!seen.has(item.toLowerCase())) {
        seen.add(item.toLowerCase());
        ordered.push(item);
      }
    }
    return ordered;
  }, [catalogs]);

  // Base list scoped to module mode (Causas sin Oficio strictly excludes any case that already has an oficio)
  const scopedExpedientes = useMemo(() => {
    if (!isSinOficioModule) return expedientes;
    return expedientes.filter((e) => {
      try {
        const c = e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {};
        return Boolean(c?.isFaltaOficio);
      } catch {
        return false;
      }
    });
  }, [expedientes, isSinOficioModule]);

  // Helper to determine if an expediente has missing/incomplete fields
  const checkIsIncomplete = (exp: Expediente): { isIncomplete: boolean; reason: string } => {
    let custom: any = {};
    try {
      custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
    } catch {
      // ignore
    }

    // Rule 2: Falta de Oficio requires Personal a Cargo, Tipo de Requerimiento, Dependencia, Fecha de Realización y Resumen
    if (custom.isFaltaOficio) {
      if (!String(custom.personalACargo ?? exp.personalAsignado ?? '').trim()) {
        return { isIncomplete: true, reason: 'Falta Personal a Cargo de la Instrucción' };
      }
      if (!String(exp.tipoRequerimiento ?? '').trim()) {
        return { isIncomplete: true, reason: 'Falta Tipo de Requerimiento' };
      }
      if (!String(exp.dependenciaSolicitante ?? custom.dependenciaSolicitante ?? '').trim()) {
        return { isIncomplete: true, reason: 'Falta Dependencia' };
      }
      if (!String(custom.fechaRealizacion ?? exp.fechaIngreso ?? '').trim()) {
        return { isIncomplete: true, reason: 'Falta Fecha de Realización' };
      }
      if (!String(custom.resumen ?? exp.caratula ?? '').trim()) {
        return { isIncomplete: true, reason: 'Falta Resumen' };
      }
    }

    // Rule 3: Regular expedientes need Juzgado and Caratula
    if (!custom.isFaltaOficio) {
      if (!String(exp.juzgado ?? '').trim()) {
        return { isIncomplete: true, reason: 'Falta Juzgado solicitante' };
      }
      if (!String(exp.caratula ?? '').trim()) {
        return { isIncomplete: true, reason: 'Falta Carátula o Descripción' };
      }
    }

    // Rule 4: Personal Policial Involucrado (PPI) must have Jerarquía, Plaza, and Apellido y Nombre
    if (custom.isPPI) {
      const officers =
        Array.isArray(custom.personalPolicialInvolucrado) && custom.personalPolicialInvolucrado.length > 0
          ? custom.personalPolicialInvolucrado
          : [{
              jerarquia: custom.ppiJerarquia,
              plaza: custom.ppiPlaza,
              apellidoNombre: custom.ppiApellidoNombre
            }];
      for (const officer of officers) {
        if (!String(officer.jerarquia ?? '').trim()) {
          return { isIncomplete: true, reason: 'PPI: Falta Jerarquía del efectivo' };
        }
        if (!String(officer.plaza ?? '').trim()) {
          return { isIncomplete: true, reason: 'PPI: Falta Plaza policial del efectivo' };
        }
        if (!String(officer.apellidoNombre ?? '').trim()) {
          return { isIncomplete: true, reason: 'PPI: Falta Apellido y Nombre del efectivo' };
        }
      }
    }

    return { isIncomplete: false, reason: '' };
  };

  // Count total incomplete records
  const totalIncompletosCount = useMemo(() => {
    return scopedExpedientes.filter((e) => checkIsIncomplete(e).isIncomplete).length;
  }, [scopedExpedientes]);

  // Count total PPI records
  const totalPpiCount = useMemo(() => {
    return scopedExpedientes.filter((e) => {
      try {
        return JSON.parse(e.customFieldsJson).isPPI;
      } catch {
        return false;
      }
    }).length;
  }, [scopedExpedientes]);

  // Extract unique filter options
  const requerimientos = useMemo(
    () => Array.from(new Set(scopedExpedientes.map((e) => e.tipoRequerimiento).filter(Boolean))),
    [scopedExpedientes]
  );
  const juzgados = useMemo(
    () => Array.from(new Set(scopedExpedientes.map((e) => e.juzgado).filter(Boolean))),
    [scopedExpedientes]
  );
  const aniosDisponibles = useMemo(
    () => Array.from(new Set(scopedExpedientes.map((e) => e.anio).filter(Boolean))).sort((a, b) => Number(b) - Number(a)),
    [scopedExpedientes]
  );

  const diasAlertaProximo = institutionalConfig?.diasAlertaProximo ?? 3;
  const diasParaInformeDefault = institutionalConfig?.diasParaInforme ?? 10;

  // Semaphoric deadline calculation derived globally from Configuración
  const getDeadlineStatus = (exp: Expediente): {
    kind: 'DONE' | 'NONE' | 'VENCIDO' | 'PROXIMO' | 'EN_TERMINO';
    label: string;
    badgeClass: string;
  } => {
    const info = getExpedienteDeadlineStatus(exp, diasParaInformeDefault, diasAlertaProximo);
    if (info.kind === 'completed') {
      return {
        kind: 'DONE',
        label: exp.estado || 'Completado',
        badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-200'
      };
    }
    if (info.kind === 'overdue') {
      return {
        kind: 'VENCIDO',
        label: info.label,
        badgeClass: 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300 border-red-300 dark:border-red-800 font-bold'
      };
    }
    if (info.kind === 'upcoming') {
      return {
        kind: 'PROXIMO',
        label: info.label,
        badgeClass: 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300 border-orange-300 dark:border-orange-800 font-bold'
      };
    }
    if (info.kind === 'ontime') {
      return {
        kind: 'EN_TERMINO',
        label: info.label,
        badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300'
      };
    }
    return {
      kind: 'NONE',
      label: 'Sin plazo fijo',
      badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200'
    };
  };

  const deadlineCounts = useMemo(() => {
    let vencidos = 0;
    let proximos = 0;
    scopedExpedientes.forEach((e) => {
      const st = getDeadlineStatus(e);
      if (st.kind === 'VENCIDO') vencidos++;
      else if (st.kind === 'PROXIMO') proximos++;
    });
    return { vencidos, proximos };
  }, [scopedExpedientes, diasParaInformeDefault, diasAlertaProximo]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchTerm.trim()) count++;
    if (filterReq) count++;
    if (filterJuzgado) count++;
    if (filterEstado) count++;
    if (filterAnio) count++;
    if (filterIncompletos !== 'ALL') count++;
    if (filterPPI !== 'ALL') count++;
    if (filterVencimiento !== 'ALL') count++;
    return count;
  }, [searchTerm, filterReq, filterJuzgado, filterEstado, filterAnio, filterIncompletos, filterPPI, filterVencimiento]);

  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterReq('');
    setFilterJuzgado('');
    setFilterEstado('');
    setFilterAnio('');
    setFilterIncompletos('ALL');
    setFilterPPI('ALL');
    setFilterVencimiento('ALL');
  };

  // Filtered lists
  const filteredExpedientes = useMemo(() => {
    return scopedExpedientes.filter((e) => {
      let custom: any = {};
      try {
        custom = e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {};
      } catch {
        // ignore
      }

      // Tab constraint
      if (!isSinOficioModule && activeTab === 'faltaOficio') {
        if (!custom.isFaltaOficio) return false;
      }
      if (activeTab === 'ppi') {
        if (!custom.isPPI) return false;
      }

      // PPI filter
      if (filterPPI === 'ONLY_PPI' && !custom.isPPI) return false;
      if (filterPPI === 'NO_PPI' && custom.isPPI) return false;

      // Vencimiento filter
      if (filterVencimiento !== 'ALL') {
        const dl = getDeadlineStatus(e);
        if (dl.kind !== filterVencimiento) return false;
      }

      // Incompleteness filter
      const status = checkIsIncomplete(e);
      if (filterIncompletos === 'ONLY_INCOMPLETE' && !status.isIncomplete) return false;
      if (filterIncompletos === 'ONLY_COMPLETE' && status.isIncomplete) return false;

      // Filter constraints
      if (filterReq && e.tipoRequerimiento !== filterReq) return false;
      if (filterJuzgado && e.juzgado !== filterJuzgado) return false;
      if (filterEstado && e.estado !== filterEstado) return false;
      if (filterAnio && String(e.anio ?? '') !== filterAnio) return false;

      // Text search
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim();
        const nroMatch = `${e.nroExpediente ?? ''}/${e.anio ?? ''}`.toLowerCase().includes(query);
        const caratulaMatch = String(e.caratula ?? '').toLowerCase().includes(query);
        const depMatch = String(e.dependenciaSolicitante ?? custom.dependenciaSolicitante ?? '').toLowerCase().includes(query);
        const oficioMatch = String(custom.oficioOrigen ?? e.tipoOficio ?? '').toLowerCase().includes(query);
        const obsMatch = String(e.observaciones ?? '').toLowerCase().includes(query);
        const personalMatch = String(custom.personalACargo ?? e.personalAsignado ?? '').toLowerCase().includes(query);
        const informeMatch = String(custom.informeTecnicoNro ?? '').toLowerCase().includes(query);
        const ppiOfficers: Array<{
          apellidoNombre?: string;
          plaza?: string;
          jerarquia?: string;
          dni?: string;
        }> = Array.isArray(custom.personalPolicialInvolucrado) && custom.personalPolicialInvolucrado.length > 0
          ? custom.personalPolicialInvolucrado
          : [{
              apellidoNombre: custom.ppiApellidoNombre,
              plaza: custom.ppiPlaza,
              jerarquia: custom.ppiJerarquia,
              dni: custom.ppiDni
            }];
        const ppiMatch =
          Boolean(custom.isPPI) &&
          ppiOfficers.some(
            (o) =>
              String(o.apellidoNombre ?? '').toLowerCase().includes(query) ||
              String(o.plaza ?? '').toLowerCase().includes(query) ||
              String(o.jerarquia ?? '').toLowerCase().includes(query) ||
              String(o.dni ?? '').includes(query)
          );

        return nroMatch || caratulaMatch || depMatch || oficioMatch || obsMatch || personalMatch || informeMatch || ppiMatch;
      }

      return true;
    });
  }, [scopedExpedientes, isSinOficioModule, activeTab, filterReq, filterJuzgado, filterEstado, filterAnio, filterIncompletos, filterPPI, filterVencimiento, searchTerm, diasParaInformeDefault, diasAlertaProximo]);

  const viewPager = useViewModePagination(
    isSinOficioModule ? 'sin_oficio' : 'expedientes',
    filteredExpedientes,
    { defaultViewMode: 'tabla', defaultPageSize: 20 }
  );

  // Selected cases for combination
  const selectedCasesForCombine = useMemo(() => {
    return scopedExpedientes.filter((e) => e.id && selectedCaseIds.includes(e.id));
  }, [scopedExpedientes, selectedCaseIds]);

  // Actions
  const handleSaveExpediente = async (expData: Expediente) => {
    if (expData.id ? !perms.canEdit : !perms.canCreate) {
      throw new Error('No tiene permisos para guardar este expediente.');
    }
    await sgpManager.saveExpediente(expData);
    await onRefresh();
  };

  const handleDeleteExpediente = async () => {
    if (!effectiveCanDelete) return;
    if (deleteTargetId) {
      await sgpManager.deleteExpediente(deleteTargetId);
      setDeleteTargetId(null);
      await onRefresh();
    }
  };

  const openDuplicateModal = (exp: Expediente) => {
    if (!perms.canCreate) return;
    setDuplicatingExpediente(exp);
    setDupNroExpediente('');
    setDupTipoOficio(oficiosCatalog[0] || '__CUSTOM__');
    setDupCustomTipoOficio('');
    setDupOficioOrigen('');
    setDupError(null);
    setDupSaving(false);
  };

  const handleConfirmDuplicate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duplicatingExpediente || !perms.canCreate) return;
    setDupError(null);

    const source = duplicatingExpediente;
    let sourceCustom: Record<string, any> = {};
    try {
      sourceCustom = source.customFieldsJson ? JSON.parse(source.customFieldsJson) : {};
    } catch {
      sourceCustom = {};
    }

    const newNro = dupNroExpediente.trim();
    const resolvedTipoOficio =
      dupTipoOficio === '__CUSTOM__' ? dupCustomTipoOficio.trim() : dupTipoOficio.trim();
    const newOficio = dupOficioOrigen.trim();

    if (!newNro || !resolvedTipoOficio || !newOficio) {
      setDupError('Debe completar el nuevo N° de Expediente, el Tipo de Oficio y el N° de Oficio.');
      return;
    }

    if (newNro.toLowerCase() === String(source.nroExpediente || '').trim().toLowerCase()) {
      setDupError('El nuevo N° de Expediente debe ser distinto al del expediente original.');
      return;
    }

    if (
      sourceCustom.oficioOrigen &&
      newOficio.toLowerCase() === String(sourceCustom.oficioOrigen).trim().toLowerCase()
    ) {
      setDupError('El nuevo N° de Oficio debe ser distinto al del expediente original.');
      return;
    }

    const alreadyExists = expedientes.some(
      (item) =>
        item.delegacionId === source.delegacionId &&
        String(item.anio) === String(source.anio) &&
        String(item.nroExpediente || '').trim().toLowerCase() === newNro.toLowerCase()
    );
    if (alreadyExists) {
      setDupError(`Ya existe el expediente N° ${newNro}/${source.anio} en esta delegación.`);
      return;
    }

    setDupSaving(true);
    try {
      const { id: _omittedId, ...sourceWithoutId } = source;
      const clonedCustom: Record<string, any> = {
        ...sourceCustom,
        oficioOrigen: newOficio
      };
      const duplicatedPayload: Omit<Expediente, 'id'> = {
        ...sourceWithoutId,
        nroExpediente: newNro,
        tipoOficio: resolvedTipoOficio,
        customFieldsJson: JSON.stringify(clonedCustom)
      };

      if (dupTipoOficio === '__CUSTOM__' && resolvedTipoOficio) {
        const existsInCatalog = oficiosCatalog.some((o) => o.toLowerCase() === resolvedTipoOficio.toLowerCase());
        if (!existsInCatalog) {
          await sgpManager.addDynamicCatalog({ category: 'Oficio', value: resolvedTipoOficio });
        }
      }
      await sgpManager.saveExpediente(duplicatedPayload as Expediente);

      setDuplicatingExpediente(null);
      await onRefresh();
    } catch (err: any) {
      setDupError(err?.message || 'No se pudo duplicar el expediente.');
    } finally {
      setDupSaving(false);
    }
  };

  const handleConfirmCombine = async (
    consolidatedCase: Omit<Expediente, 'id'>,
    sourceCaseIds: number[]
  ) => {
    if (!perms.canEdit || !effectiveCanDelete) return;
    await sgpManager.saveExpediente(consolidatedCase as Expediente);
    for (const id of sourceCaseIds) {
      await sgpManager.deleteExpediente(id);
    }
    setSelectedCaseIds([]);
    setIsCombineModalOpen(false);
    await onRefresh();
  };

  const resolveAttachmentDataUrl = async (uri?: string): Promise<string | undefined> => {
    if (!uri) return undefined;
    if (uri.startsWith('data:image')) return uri;
    if (uri.startsWith('app_attachment://')) {
      const dataUrl = await sgpManager.getAttachment(uri);
      return dataUrl && dataUrl.startsWith('data:image') ? dataUrl : undefined;
    }
    return undefined;
  };

  const handleOpenCasoReport = (exp: Expediente) => {
    setReciboPdfTarget(exp);
  };

  const handleGenerateCasoPdfWithOptions = async (
    exp: Expediente,
    fieldsConfig: ExpedienteReciboFieldsConfig = DEFAULT_RECIBO_FIELDS_CONFIG,
    paperSize: SgpPaperSize = 'a4',
    orientation: SgpOrientation = 'portrait'
  ) => {
    let custom: any = {};
    try {
      custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
    } catch {
      custom = {};
    }
    const linked = exp.id ? elementosPeritados.filter((el) => el.expedienteId === exp.id) : [];
    const [oficioImageDataUrl, reciboImageDataUrl] = await Promise.all([
      resolveAttachmentDataUrl(custom.imagenOficioUri),
      resolveAttachmentDataUrl(custom.imagenReciboUri)
    ]);

    const doc = generateExpedienteCasoReportDoc(institutionalConfig, exp, linked, {
      paperSize,
      orientation,
      oficioImageDataUrl,
      reciboImageDataUrl,
      fieldsConfig
    });
    const safeNro = String(exp.nroExpediente || 'Caso').replace(/[^a-zA-Z0-9_-]/g, '_');
    setReciboPdfTarget(null);
    setCasoPdfContext({
      expediente: exp,
      linkedElementos: linked,
      oficioImageDataUrl,
      reciboImageDataUrl,
      fieldsConfig,
      paperSize,
      orientation
    });
    setPdfPreviewBlob({
      blob: doc.output('blob'),
      title: `Recibo de Entrega / Reporte — Expte. N° ${exp.nroExpediente || 'S/N'}/${exp.anio || ''}`,
      filename: `SISDIF_Recibo_Pericia_${safeNro}_${exp.anio || ''}.pdf`
    });
  };

  const handleCasoPdfFormatChange = (paperSize: SgpPaperSize, orientation: SgpOrientation) => {
    if (!casoPdfContext) return;
    const doc = generateExpedienteCasoReportDoc(
      institutionalConfig,
      casoPdfContext.expediente,
      casoPdfContext.linkedElementos,
      {
        paperSize,
        orientation,
        oficioImageDataUrl: casoPdfContext.oficioImageDataUrl,
        reciboImageDataUrl: casoPdfContext.reciboImageDataUrl,
        fieldsConfig: casoPdfContext.fieldsConfig
      }
    );
    setCasoPdfContext({ ...casoPdfContext, paperSize, orientation });
    setPdfPreviewBlob((prev) => (prev ? { ...prev, blob: doc.output('blob') } : null));
  };

  const toggleSelectCase = (id: number) => {
    setSelectedCaseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllFiltered = () => {
    if (selectedCaseIds.length === filteredExpedientes.length) {
      setSelectedCaseIds([]);
    } else {
      setSelectedCaseIds(filteredExpedientes.map((e) => e.id!).filter(Boolean));
    }
  };

  const handleOpenNewSinOficio = () => {
    if (!perms.canCreate) return;
    const today = new Date();
    const todayDmy = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const vencDate = new Date(today);
    vencDate.setDate(vencDate.getDate() + diasParaInformeDefault);
    const vencDmy = `${String(vencDate.getDate()).padStart(2, '0')}/${String(vencDate.getMonth() + 1).padStart(2, '0')}/${vencDate.getFullYear()}`;

    setEditingExpediente({
      nroExpediente: '',
      anio: today.getFullYear().toString(),
      tipoOficio: '',
      estado: 'Iniciado',
      tipoRequerimiento: 'Pericia Informática',
      fechaIngreso: todayDmy,
      fechaVencimiento: vencDmy,
      plazoDias: diasParaInformeDefault,
      juzgado: '',
      dependenciaSolicitante: '',
      caratula: '',
      personalAsignado: '',
      observaciones: '',
      customFieldsJson: JSON.stringify({
        isFaltaOficio: true,
        hasDependencia: true,
        fechaRealizacion: todayDmy,
        isPPI: false,
        isTareaRealizadaEjecutada: false
      })
    } as unknown as Expediente);
    setIsFormOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Module vs Submodules Navigation Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl border border-slate-700 shadow-xs">
        <div className="flex items-center gap-2">
          <span
            className={`text-[10px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded border ${
              isSinOficioModule
                ? 'text-amber-300 bg-amber-950/80 border-amber-700'
                : 'text-blue-400 bg-blue-950/80 border-blue-800'
            }`}
          >
            {isSinOficioModule ? 'Módulo Operativo' : 'Módulo Principal'}
          </span>
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            {isSinOficioModule ? (
              <AlertTriangle className="w-4 h-4 text-amber-400" />
            ) : (
              <FileText className="w-4 h-4 text-blue-400" />
            )}
            <span>{isSinOficioModule ? 'Causas sin Oficio' : 'Expedientes & Evidencias'}</span>
          </span>
        </div>

        {onNavigate && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] text-slate-400 font-medium hidden md:inline">
              Módulos relacionados:
            </span>
            {isSinOficioModule ? (
              <button
                type="button"
                onClick={() => onNavigate('expedientes')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-blue-200 bg-blue-950/60 hover:bg-blue-600 hover:text-white border border-blue-800 transition-all shadow-xs"
                title="Ver todos los expedientes con oficio"
              >
                <FileText className="w-3.5 h-3.5 text-blue-400" />
                <span>Expedientes &amp; Evidencias</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('sin_oficio')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-amber-200 bg-amber-950/60 hover:bg-amber-600 hover:text-white border border-amber-800 transition-all shadow-xs"
                title="Abrir módulo dedicado de Causas sin Oficio"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                <span>Causas sin Oficio</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('elementos')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-cyan-200 bg-cyan-950/60 hover:bg-cyan-600 hover:text-white border border-cyan-800 transition-all shadow-xs"
              title="Abrir módulo de elementos informáticos peritados"
            >
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              <span>Elementos Peritados</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('informes_tecnicos')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-indigo-200 bg-indigo-950/60 hover:bg-indigo-600 hover:text-white border border-indigo-800 transition-all shadow-xs"
              title="Abrir módulo unificado de Informes Técnicos"
            >
              <FileCheck2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Informes Técnicos</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ppi')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-sky-200 bg-sky-950/60 hover:bg-sky-600 hover:text-white border border-sky-800 transition-all shadow-xs"
              title="Abrir submódulo de causas con personal policial involucrado"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-sky-400" />
              <span>Causas PPI (Policial)</span>
            </button>
          </div>
        )}
      </div>

      {/* Module Title & Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            {isSinOficioModule ? (
              <AlertTriangle className="w-6 h-6 text-amber-500" />
            ) : (
              <FileText className="w-6 h-6 text-blue-600" />
            )}
            <span>
              {isSinOficioModule
                ? 'Causas sin Oficio'
                : 'Gestión de Expedientes Judiciales y Evidencias'}
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isSinOficioModule
              ? 'Actuaciones preliminares sin oficio formal, con todas las acciones periciales. Al registrar el oficio y completar los datos faltantes pasan al módulo Expedientes.'
              : `Registro con/sin oficio, plazo de ${diasParaInformeDefault} días (alerta naranja ${diasAlertaProximo}d previos, rojo vencidos), pericias y reporte individual por caso.`}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Combinar Expedientes Registrados Button */}
          {perms.canEdit && effectiveCanDelete && (
            <button
              onClick={() => setIsCombineModalOpen(true)}
              disabled={selectedCaseIds.length < 2}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all shadow-sm ${
                selectedCaseIds.length >= 2
                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white active:scale-95'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed border border-slate-200 dark:border-slate-700'
              }`}
              title="Seleccione 2 o más expedientes para combinarlos en un único registro depurando los originales"
            >
              <Merge className="w-4 h-4" />
              <span>Combinar ({selectedCaseIds.length})</span>
            </button>
          )}

          {/* Libro PDF con modal de configuración y vista previa */}
          {perms.canExport && (
            <>
              <button
                onClick={() => setIsLibroModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 border border-slate-300 dark:border-slate-700 rounded-xl transition-colors shadow-xs"
                title="Configurar reporte oficial en PDF, Excel, CSV o JSON con gráficos, campos y vista previa"
              >
                <Download className="w-3.5 h-3.5 text-blue-600" />
                <span>Reportes (PDF / Excel)</span>
              </button>

              <button
                onClick={() =>
                  exportIndividualJson(isSinOficioModule ? 'Causas_Sin_Oficio' : 'Expedientes', scopedExpedientes)
                }
                className="flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 border border-slate-300 dark:border-slate-700 rounded-xl transition-colors shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar JSON</span>
              </button>
            </>
          )}

          {/* Botón directo para causas SIN OFICIO y Nuevo Expediente */}
          {perms.canCreate && (
            <>
              <button
                onClick={handleOpenNewSinOficio}
                className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-md transition-all active:scale-95"
                title="Registrar una nueva actuación operativa urgente sin oficio previo"
              >
                <AlertTriangle className="w-4 h-4" />
                <span>+ Nueva Causa Sin Oficio</span>
              </button>

              {!isSinOficioModule && (
                <button
                  onClick={() => {
                    setEditingExpediente(null);
                    setIsFormOpen(true);
                  }}
                  className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md transition-all active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Nuevo Expediente</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Tabs & Falta de Oficio Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 dark:border-slate-800 gap-3">
        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab('all')}
            className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'all'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
            }`}
          >
            {isSinOficioModule
              ? `Causas sin Oficio (${scopedExpedientes.length})`
              : `Todos los Expedientes (${scopedExpedientes.length})`}
          </button>

          {!isSinOficioModule && (
            <button
              onClick={() => setActiveTab('faltaOficio')}
              className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'faltaOficio'
                  ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              <span>Casos Falta de Oficio</span>
              <span className="text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-1.5 py-0.2 rounded-full font-mono">
                {expedientes.filter((e) => {
                  try {
                    return Boolean((e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {}).isFaltaOficio);
                  } catch {
                    return false;
                  }
                }).length}
              </span>
            </button>
          )}

          <button
            onClick={() => setActiveTab('ppi')}
            className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'ppi'
                ? 'border-sky-500 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-sky-500" />
            <span>{isSinOficioModule ? `PPI Sin Oficio (${totalPpiCount})` : `Causas PPI (${totalPpiCount})`}</span>
          </button>
        </div>

        {/* Deadline & Incomplete Quick Filter Pills */}
        <div className="flex items-center gap-1.5 pb-2 flex-wrap">
          <button
            onClick={() => setFilterVencimiento((prev) => (prev === 'VENCIDO' ? 'ALL' : 'VENCIDO'))}
            className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-lg transition-colors border ${
              filterVencimiento === 'VENCIDO'
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border-red-200 dark:border-red-800'
            }`}
            title="Filtrar expedientes vencidos (en rojo)"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Vencidos ({deadlineCounts.vencidos})</span>
          </button>

          <button
            onClick={() => setFilterVencimiento((prev) => (prev === 'PROXIMO' ? 'ALL' : 'PROXIMO'))}
            className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-lg transition-colors border ${
              filterVencimiento === 'PROXIMO'
                ? 'bg-orange-500 text-white border-orange-500'
                : 'bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300 border-orange-200 dark:border-orange-800'
            }`}
            title={`Filtrar expedientes próximos a vencer (<= ${diasAlertaProximo} días, en naranja)`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Próximos ({deadlineCounts.proximos})</span>
          </button>

          <span className="text-slate-300 dark:text-slate-700 mx-0.5">|</span>

          <button
            onClick={() => setFilterIncompletos('ALL')}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors ${
              filterIncompletos === 'ALL'
                ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            Todos
          </button>
          <button
            onClick={() => setFilterIncompletos('ONLY_INCOMPLETE')}
            className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-lg transition-colors ${
              filterIncompletos === 'ONLY_INCOMPLETE'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Incompletos ({totalIncompletosCount})</span>
          </button>
          <button
            onClick={() => setFilterIncompletos('ONLY_COMPLETE')}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors ${
              filterIncompletos === 'ONLY_COMPLETE'
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
            }`}
          >
            Completos
          </button>
        </div>
      </div>

      {/* Filter and Search Bar with Hide/Show toggle */}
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
            <div className="text-slate-400 text-xs">
              Mostrando <strong className="text-slate-700 dark:text-slate-200 font-mono">{filteredExpedientes.length}</strong> de <span className="font-mono">{scopedExpedientes.length}</span> {isSinOficioModule ? 'causas sin oficio' : 'expedientes'}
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
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs transition-all">
            <div className="relative sm:col-span-4">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por N°, carátula, informe técnico o juzgado..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="sm:col-span-3">
              <select
                value={filterReq}
                onChange={(e) => setFilterReq(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white"
              >
                <option value="">Todos los Requerimientos</option>
                {requerimientos.map((r, idx) => (
                  <option key={idx} value={r}>{r}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <select
                value={filterEstado}
                onChange={(e) => setFilterEstado(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white"
              >
                <option value="">Todos los Estados</option>
                <option value="Iniciado">Iniciado</option>
                <option value="En Trámite">En Trámite</option>
                <option value="Diligenciado">Diligenciado</option>
                <option value="Elevado">Elevado</option>
                <option value="Archivado">Archivado</option>
              </select>
            </div>

            <div className="sm:col-span-2">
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

            <div className="sm:col-span-1">
              <select
                value={filterAnio}
                onChange={(e) => setFilterAnio(e.target.value)}
                className="w-full px-2 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white font-mono"
              >
                <option value="">Año</option>
                {aniosDisponibles.map((a) => (
                  <option key={a} value={a.toString()}>{a}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* View Mode & Page Size Toolbar */}
      <ViewModeToolbar
        viewMode={viewPager.viewMode}
        onChangeViewMode={viewPager.setViewMode}
        pageSize={viewPager.pageSize}
        onChangePageSize={viewPager.setPageSize}
        totalItems={viewPager.totalItems}
        startIndex={viewPager.startIndex}
        endIndex={viewPager.endIndex}
      />

      {/* Main Expedientes Content (Table / List / Grid / Compact) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        {filteredExpedientes.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <FileText className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto" />
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              No se encontraron expedientes
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              {filterIncompletos === 'ONLY_INCOMPLETE'
                ? '¡Excelente! No hay expedientes con campos pendientes en este período.'
                : 'Intente ajustar los filtros de búsqueda o registre un nuevo expediente judicial.'}
            </p>
          </div>
        ) : viewPager.viewMode === 'tabla' ? (
          <div>
            <div className="px-4 py-2 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Clic derecho sobre cualquier expediente o use el botón <strong>Acciones</strong> para cargar recepción, fechas, elementos y recibos.</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {perms.canEdit && effectiveCanDelete && (
                      <th className="py-3 px-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={
                            filteredExpedientes.length > 0 &&
                            selectedCaseIds.length === filteredExpedientes.length
                          }
                          onChange={handleSelectAllFiltered}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                          title="Seleccionar todos para combinar"
                        />
                      </th>
                    )}
                    {colCfg.orderedVisibleColumns.map((col) => (
                      <th key={col.key} className="py-3 px-4 whitespace-nowrap">
                        {col.label}
                      </th>
                    ))}
                    <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  {viewPager.paginatedItems.map((exp) => {
                    let custom: any = {};
                    try {
                      custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
                    } catch {
                      // ignore
                    }

                    const deadline = getDeadlineStatus(exp);
                    const linkedElementos = exp.id
                      ? elementosPeritados.filter((el) => el.expedienteId === exp.id)
                      : [];
                    const incompleteStatus = checkIsIncomplete(exp);
                    const isSelected = exp.id ? selectedCaseIds.includes(exp.id) : false;

                    const renderCell = (colKey: string) => {
                      switch (colKey) {
                        case 'expediente':
                          return (
                            <td key={colKey} className="py-3 px-4 whitespace-nowrap">
                              <div className="flex flex-col">
                                <span className="font-bold text-slate-900 dark:text-white font-mono text-sm">
                                  {custom.isFaltaOficio ? (
                                    <span className="text-amber-600 dark:text-amber-400 font-bold">
                                      {exp.nroExpediente ? `FO-${exp.nroExpediente}` : 'SIN OFICIO'}
                                    </span>
                                  ) : (
                                    `N° ${exp.nroExpediente}/${exp.anio}`
                                  )}
                                </span>
                                <span className="text-[11px] text-slate-500 font-mono">
                                  {custom.isFaltaOficio
                                    ? `Sin N° Expte. · ${custom.fechaRealizacion || exp.fechaIngreso || '-'}`
                                    : (custom.oficioOrigen || exp.tipoOficio)}
                                </span>

                                <div className="flex items-center gap-1 mt-1 flex-wrap">
                                  {custom.isPPI && (() => {
                                    const ppiList: Array<{
                                      jerarquia?: string;
                                      apellidoNombre?: string;
                                      plaza?: string;
                                    }> =
                                      Array.isArray(custom.personalPolicialInvolucrado) && custom.personalPolicialInvolucrado.length > 0
                                        ? custom.personalPolicialInvolucrado
                                        : [{
                                            jerarquia: custom.ppiJerarquia || '',
                                            apellidoNombre: custom.ppiApellidoNombre || 'Sin asignar',
                                            plaza: custom.ppiPlaza || ''
                                          }];
                                    const primary = ppiList[0];
                                    const extraCount = ppiList.length - 1;
                                    const tooltipText = ppiList
                                      .map((p) => `${p.jerarquia || ''} ${p.apellidoNombre || 'Sin asignar'} (Plaza: ${p.plaza || 'S/P'})`.trim())
                                      .join(' | ');
                                    return (
                                      <span
                                        className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-800 dark:text-sky-300 bg-sky-100 dark:bg-sky-950/70 px-1.5 py-0.5 rounded border border-sky-300 dark:border-sky-700"
                                        title={`Personal Policial Involucrado: ${tooltipText}`}
                                      >
                                        <ShieldAlert className="w-3 h-3 text-sky-600 shrink-0" />
                                        <span>
                                          PPI: {primary.jerarquia ? `${primary.jerarquia} ` : ''}{primary.apellidoNombre || 'Sin asignar'}
                                          {primary.plaza ? ` (${primary.plaza})` : ''}
                                          {extraCount > 0 ? ` +${extraCount} más` : ''}
                                        </span>
                                      </span>
                                    );
                                  })()}

                                  {incompleteStatus.isIncomplete && (
                                    <span
                                      className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.2 rounded border border-amber-300"
                                      title={incompleteStatus.reason}
                                    >
                                      <AlertTriangle className="w-3 h-3 text-amber-600" />
                                      <span>Faltan Campos</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                          );
                        case 'ingreso':
                          return (
                            <td key={colKey} className="py-3 px-4 max-w-xs">
                              <div className="flex flex-col">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[11px] text-slate-400 font-mono whitespace-nowrap">
                                    Ingreso: {exp.fechaIngreso}
                                  </span>
                                  {custom.fechaRecepcionElementos ? (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-mono font-bold border border-amber-200 dark:border-amber-800 whitespace-nowrap">
                                      Recep. Elem.: {custom.fechaRecepcionElementos}
                                    </span>
                                  ) : custom.fechaRetiroElementos ? (
                                    <span
                                      className="text-[10px] px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 font-mono font-bold border border-orange-200 dark:border-orange-800 whitespace-nowrap"
                                      title={custom.retiroLugar ? `Retirar en: ${custom.retiroLugar}` : 'Elementos a retirar'}
                                    >
                                      Retiro Elem.: {custom.fechaRetiroElementos}
                                    </span>
                                  ) : null}
                                  {custom.fechaPericia && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-mono font-bold border border-blue-200 dark:border-blue-800 whitespace-nowrap">
                                      Pericia: {custom.fechaPericia}
                                    </span>
                                  )}
                                </div>
                                <span className="font-medium text-slate-900 dark:text-white line-clamp-2 mt-0.5">
                                  {exp.caratula}
                                </span>
                                {(custom.personalDiligenciamiento || exp.personalAsignado) && (
                                  <span className="text-[11px] text-slate-500">
                                    {custom.personalDiligenciamiento
                                      ? `Dilig.: ${custom.personalDiligenciamiento}`
                                      : `Resp.: ${exp.personalAsignado}`}
                                  </span>
                                )}
                                {incompleteStatus.isIncomplete && (
                                  <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold mt-0.5">
                                    ⚠️ {incompleteStatus.reason}
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        case 'requerimiento':
                          return (
                            <td key={colKey} className="py-3 px-4 max-w-xs">
                              <div className="flex flex-col gap-1">
                                <span className="font-semibold text-blue-700 dark:text-blue-400">
                                  {exp.tipoRequerimiento}
                                </span>
                                {custom.informeTecnicoNro && (() => {
                                  const sKey: InformeTecnicoSerie | null =
                                    custom.informeTecnicoSerie || getInformeTecnicoSerie(exp.tipoRequerimiento) || 'ESCALAMIENTO';
                                  const sMeta = sKey ? INFORME_TECNICO_SERIES[sKey] : null;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => onNavigate?.('informes_tecnicos')}
                                      className={`inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold hover:opacity-85 transition-opacity ${
                                        sMeta
                                          ? sMeta.badgeClass
                                          : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                                      }`}
                                      title={sMeta ? `Abrir Informes Técnicos · Serie: ${sMeta.label}` : 'Abrir módulo Informes Técnicos'}
                                    >
                                      Inf. Téc. N° {custom.informeTecnicoNro}/{exp.anio}
                                      {sMeta ? ` (${sMeta.shortLabel})` : ''}
                                    </button>
                                  );
                                })()}
                                {linkedElementos.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => (onNavigate ? onNavigate('elementos') : setElementosExp(exp))}
                                    className="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-md bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800 text-[10px] font-bold hover:bg-cyan-100 transition-colors"
                                    title="Ver elementos informáticos peritados"
                                  >
                                    <Cpu className="w-3 h-3" />
                                    <span>{linkedElementos.length} elem. peritado(s)</span>
                                  </button>
                                )}
                                {(custom.condicionElevacion === 'Entregado' || exp.estado === 'Elevado') ? (
                                  <span
                                    className="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-[10px] font-bold"
                                    title={
                                      exp.fechaElevacion || custom.personalRecibeAjeno
                                        ? `Entregado${exp.fechaElevacion ? ` el ${exp.fechaElevacion}` : ''}${custom.personalRecibeAjeno ? ` • Recibe: ${custom.personalRecibeAjeno}` : ''}`
                                        : 'Informe Entregado'
                                    }
                                  >
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                    <span>Informe Entregado{exp.fechaElevacion ? ` (${exp.fechaElevacion})` : ''}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center w-fit px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                                    {exp.estado || 'Iniciado'}
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        case 'juzgado':
                          return (
                            <td key={colKey} className="py-3 px-4 text-slate-700 dark:text-slate-300">
                              <div className="max-w-xs truncate" title={exp.juzgado}>
                                {exp.juzgado || <span className="text-slate-400 italic">Sin juzgado</span>}
                              </div>
                            </td>
                          );
                        case 'semaforo':
                          return (
                            <td key={colKey} className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-lg border ${deadline.badgeClass}`}
                              >
                                <Clock className="w-3 h-3" />
                                <span>{deadline.label}</span>
                              </span>
                            </td>
                          );
                        case 'dependencia':
                          return (
                            <td key={colKey} className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-xs">
                              {(exp.dependenciaSolicitante || custom.dependenciaSolicitante) ? (
                                <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                                  Dep.: {exp.dependenciaSolicitante || custom.dependenciaSolicitante}
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400">-</span>
                              )}
                              {exp.estado === 'Elevado' && (exp.fechaElevacion || custom.personalRecibeAjeno) && (
                                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 truncate mt-0.5">
                                  Elevado: {exp.fechaElevacion} {custom.horaElevacion || ''} • Recibe: {custom.personalRecibeAjeno || exp.personalRecibeAjeno || '-'}
                                </div>
                              )}
                            </td>
                          );
                        case 'adjuntos':
                          return (
                            <td key={colKey} className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {custom.imagenOficioUri ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setZoomAttachment({
                                        src: custom.imagenOficioUri,
                                        fileName: custom.archivoOficioNombre,
                                        mimeType: custom.archivoOficioMime,
                                        title: `Oficio Judicial - Expte N° ${exp.nroExpediente}/${exp.anio}`
                                      })
                                    }
                                    className="p-1.5 text-emerald-600 hover:text-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 rounded-lg transition-colors"
                                    title={custom.archivoOficioNombre ? `Ver Oficio: ${custom.archivoOficioNombre}` : 'Ver Archivo del Oficio'}
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-400">-</span>
                                )}

                                {custom.imagenReciboUri && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setZoomAttachment({
                                        src: custom.imagenReciboUri,
                                        fileName: custom.archivoReciboNombre,
                                        mimeType: custom.archivoReciboMime,
                                        title: `Recibo de Elevación - Expte N° ${exp.nroExpediente}/${exp.anio}`
                                      })
                                    }
                                    className="p-1.5 text-blue-600 hover:text-blue-800 bg-blue-50 dark:bg-blue-950/60 rounded-lg transition-colors"
                                    title={custom.archivoReciboNombre ? `Ver Recibo: ${custom.archivoReciboNombre}` : 'Ver Recibo de Elevación'}
                                  >
                                    <FileCheck className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        default:
                          return null;
                      }
                    };

                    return (
                      <tr
                        key={exp.id}
                        onContextMenu={(e) => handleRowContextMenu(e, exp)}
                        className={`transition-colors cursor-context-menu ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-blue-950/40'
                          : deadline.kind === 'VENCIDO'
                          ? 'bg-red-50/70 dark:bg-red-950/25 border-l-4 border-l-red-600 hover:bg-red-100/60 dark:hover:bg-red-950/40'
                          : deadline.kind === 'PROXIMO'
                          ? 'bg-orange-50/70 dark:bg-orange-950/25 border-l-4 border-l-orange-500 hover:bg-orange-100/60 dark:hover:bg-orange-950/40'
                          : custom.isPPI
                          ? 'bg-sky-50/60 dark:bg-sky-950/25 border-l-4 border-l-sky-500 hover:bg-sky-50 dark:hover:bg-sky-950/40'
                          : incompleteStatus.isIncomplete
                          ? 'bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      {/* Selection checkbox */}
                      {perms.canEdit && effectiveCanDelete && (
                        <td className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => exp.id && toggleSelectCase(exp.id)}
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                          />
                        </td>
                      )}

                      {colCfg.orderedVisibleColumns.map((col) => renderCell(col.key))}

                      {/* Acciones visibles (Registrar Oficio si aplica / Recepción Elem. / N° Inf. Téc. / Acciones / Editar / Eliminar) */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5 shrink-0">
                          {custom.isFaltaOficio && perms.canEdit && (
                            <button
                              type="button"
                              onClick={() => setReceivingExpediente(exp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 text-emerald-800 dark:text-emerald-200 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-700 rounded-lg transition-colors"
                              title="Registrar Oficio judicial y completar los datos faltantes"
                            >
                              <Inbox className="w-3.5 h-3.5 shrink-0" />
                              <span>Registrar Oficio</span>
                            </button>
                          )}
                          {perms.canEdit && (() => {
                            const isRetiro =
                              custom.modalidadRecepcionElementos === 'A_RETIRAR' ||
                              (!custom.fechaRecepcionElementos && Boolean(custom.fechaRetiroElementos));
                            return (
                              <button
                                type="button"
                                onClick={() => setFechaRecepcionExp(exp)}
                                className={`inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 rounded-lg border transition-colors ${
                                  isRetiro
                                    ? 'text-orange-800 dark:text-orange-300 bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/60 dark:hover:bg-orange-900/60 border-orange-200 dark:border-orange-800'
                                    : custom.fechaRecepcionElementos
                                    ? 'text-amber-800 dark:text-amber-300 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 border-amber-200 dark:border-amber-800'
                                    : 'text-amber-700 dark:text-amber-300 bg-amber-50/70 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/60 border-amber-200 dark:border-amber-800'
                                }`}
                                title={
                                  isRetiro
                                    ? `Elementos a Retirar — Fecha: ${custom.fechaRetiroElementos || 'Pendiente'}${custom.retiroLugar ? ` (${custom.retiroLugar})` : ''}`
                                    : custom.fechaRecepcionElementos
                                    ? `Recepción Elementos a Peritar: ${custom.fechaRecepcionElementos}`
                                    : 'Registrar Recepción o Retiro de Elementos a Peritar'
                                }
                              >
                                <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>{isRetiro ? 'Retiro Elem.' : 'Recep. Elem.'}</span>
                              </button>
                            );
                          })()}

                          {perms.canEdit && (
                            <button
                              type="button"
                              onClick={() => setInformePersonalExp(exp)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800 rounded-lg transition-colors"
                              title={
                                custom.informeTecnicoNro
                                  ? `Informe Técnico N° ${custom.informeTecnicoNro}/${exp.anio}`
                                  : 'Designar N° de Informe Técnico y Personal'
                              }
                            >
                              <UserCog className="w-3.5 h-3.5 shrink-0" />
                              <span>Inf. Téc.</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              openAccionesMenu(rect.right - 270, rect.bottom + 4, exp);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0 text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg transition-colors"
                            title="Cargar acciones del expediente"
                          >
                            <MoreVertical className="w-3.5 h-3.5 shrink-0" />
                            <span>Acciones</span>
                          </button>

                          {perms.canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExpediente(exp);
                                setIsFormOpen(true);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 text-blue-700 dark:text-blue-300 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-lg transition-colors"
                              title="Editar Expediente"
                            >
                              <Edit className="w-3.5 h-3.5 shrink-0" />
                              <span>Editar</span>
                            </button>
                          )}

                          {effectiveCanDelete && (
                            <button
                              type="button"
                              onClick={() => exp.id && setDeleteTargetId(exp.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 text-rose-700 dark:text-rose-300 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800 rounded-lg transition-colors"
                              title="Eliminar Expediente"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Eliminar</span>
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
        ) : viewPager.viewMode === 'lista' ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {viewPager.paginatedItems.map((exp) => {
              let custom: any = {};
              try { custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {}; } catch {}
              const deadline = getDeadlineStatus(exp);
              return (
                <div
                  key={exp.id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openAccionesMenu(e.clientX, e.clientY, exp);
                  }}
                  className="p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`font-mono font-black text-sm ${custom.isFaltaOficio ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
                        {custom.isFaltaOficio ? (exp.nroExpediente ? `FO-${exp.nroExpediente}` : 'SIN OFICIO') : `N° ${exp.nroExpediente}/${exp.anio}`}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300">
                        {exp.estado}
                      </span>
                      {custom.informeTecnicoNro && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-bold">
                          IT N° {custom.informeTecnicoNro}
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${deadline.badgeClass}`}>
                        {deadline.label}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {exp.caratula || custom.resumen || 'Sin carátula'}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-500">
                      <span>{exp.tipoRequerimiento || '—'}</span>
                      <span>{exp.dependencia || exp.juzgado || '—'}</span>
                      <span>{custom.isFaltaOficio ? (custom.fechaRealizacion || exp.fechaIngreso || '-') : (exp.fechaIngreso || '-')}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {perms.canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExpediente(exp);
                          setIsFormOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-lg"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        openAccionesMenu(rect.right - 270, rect.bottom + 4, exp);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                      <span>Acciones</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : viewPager.viewMode === 'cuadricula' ? (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {viewPager.paginatedItems.map((exp) => {
              let custom: any = {};
              try { custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {}; } catch {}
              const deadline = getDeadlineStatus(exp);
              return (
                <div
                  key={exp.id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openAccionesMenu(e.clientX, e.clientY, exp);
                  }}
                  className="bg-slate-50/60 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-blue-400 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`font-mono font-black text-sm ${custom.isFaltaOficio ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
                        {custom.isFaltaOficio ? (exp.nroExpediente ? `FO-${exp.nroExpediente}` : 'SIN OFICIO') : `N° ${exp.nroExpediente}/${exp.anio}`}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          openAccionesMenu(rect.right - 270, rect.bottom + 4, exp);
                        }}
                        className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 line-clamp-2 min-h-[2rem]">
                      {exp.caratula || custom.resumen || 'Sin carátula'}
                    </p>
                    <div className="text-[11px] text-slate-500 truncate">{exp.tipoRequerimiento || '—'}</div>
                    <div className="text-[11px] text-slate-500 truncate">{exp.dependencia || exp.juzgado || '—'}</div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${deadline.badgeClass}`}>{deadline.label}</span>
                    {perms.canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExpediente(exp);
                          setIsFormOpen(true);
                        }}
                        className="text-[11px] font-bold text-blue-600 hover:underline"
                      >
                        Editar
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {viewPager.paginatedItems.map((exp) => {
              let custom: any = {};
              try { custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {}; } catch {}
              const deadline = getDeadlineStatus(exp);
              return (
                <div
                  key={exp.id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openAccionesMenu(e.clientX, e.clientY, exp);
                  }}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className={`font-mono font-bold w-24 shrink-0 truncate ${custom.isFaltaOficio ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
                      {custom.isFaltaOficio ? 'SIN OFICIO' : `${exp.nroExpediente}/${exp.anio}`}
                    </span>
                    <span className="truncate text-slate-700 dark:text-slate-200 font-medium">
                      {exp.caratula || custom.resumen || '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${deadline.badgeClass}`}>{deadline.label}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        openAccionesMenu(rect.right - 270, rect.bottom + 4, exp);
                      }}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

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

      {/* Recepcionar Oficio Modal */}
      {receivingExpediente && (
        <RecepcionarOficioModal
          isOpen={true}
          expediente={receivingExpediente}
          existingExpedientes={expedientes}
          defaultDiasInforme={diasParaInformeDefault}
          onClose={() => setReceivingExpediente(null)}
          onSuccess={() => {
            setReceivingExpediente(null);
            onRefresh();
          }}
          catalogs={catalogs}
        />
      )}

      {/* Combinar Expedientes Modal */}
      {isCombineModalOpen && (
        <CombinarExpedientesModal
          isOpen={isCombineModalOpen}
          selectedCases={selectedCasesForCombine}
          onClose={() => setIsCombineModalOpen(false)}
          onConfirmCombine={handleConfirmCombine}
          catalogs={catalogs}
          personalList={personalList}
          institutionalConfig={institutionalConfig}
        />
      )}

      {/* Expediente Form Modal */}
      <ExpedienteFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingExpediente(null);
        }}
        onSave={handleSaveExpediente}
        initialData={editingExpediente}
        catalogs={catalogs}
        personalList={personalList}
        institutionalConfig={institutionalConfig}
        delegacionId={delegacionId}
        existingExpedientes={expedientes}
      />

      {/* Attachment Preview / Zoom Modal */}
      {zoomAttachment && (
        <AttachmentZoomModal
          isOpen={true}
          imageSrc={zoomAttachment.src}
          fileName={zoomAttachment.fileName}
          mimeType={zoomAttachment.mimeType}
          title={zoomAttachment.title}
          onClose={() => setZoomAttachment(null)}
        />
      )}

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        isOpen={deleteTargetId !== null}
        title="Eliminar Expediente Judicial"
        message="¿Está seguro que desea eliminar este expediente de la base de datos? Esta acción es irreversible."
        confirmText="Sí, Eliminar"
        danger={true}
        onConfirm={handleDeleteExpediente}
        onClose={() => setDeleteTargetId(null)}
      />

      {/* Libro PDF Options Modal */}
      {isLibroModalOpen && (
        <LibroPdfOptionsModal
          isOpen={isLibroModalOpen}
          expedientes={scopedExpedientes}
          config={institutionalConfig}
          onClose={() => setIsLibroModalOpen(false)}
        />
      )}

      {/* PDF Document Preview Modal */}
      {pdfPreviewBlob && (
        <PdfPreviewModal
          isOpen={true}
          pdfBlob={pdfPreviewBlob.blob}
          title={pdfPreviewBlob.title}
          filename={pdfPreviewBlob.filename}
          paperSize={casoPdfContext?.paperSize}
          orientation={casoPdfContext?.orientation}
          onChangeFormat={casoPdfContext ? handleCasoPdfFormatChange : undefined}
          onClose={() => {
            setPdfPreviewBlob(null);
            setCasoPdfContext(null);
          }}
        />
      )}

      {/* Duplicar Expediente Modal */}
      {duplicatingExpediente && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            noValidate
            onSubmit={handleConfirmDuplicate}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 my-6"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Copy className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Duplicar Expediente
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Origen: N° {duplicatingExpediente.nroExpediente}/{duplicatingExpediente.anio} • {duplicatingExpediente.tipoOficio}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDuplicatingExpediente(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
              <div className="font-bold text-slate-800 dark:text-slate-200">
                Datos que se conservarán iguales:
              </div>
              <div className="text-slate-600 dark:text-slate-300 line-clamp-2">
                <strong>Carátula:</strong> {duplicatingExpediente.caratula || 'Sin carátula'}
              </div>
              <div className="text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px]">
                <span><strong>Req.:</strong> {duplicatingExpediente.tipoRequerimiento}</span>
                <span><strong>Juzgado:</strong> {duplicatingExpediente.juzgado || '-'}</span>
                <span><strong>Ingreso:</strong> {duplicatingExpediente.fechaIngreso}</span>
              </div>
            </div>

            {dupError && (
              <div className="flex items-center gap-2 p-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl text-red-600 dark:text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{dupError}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nuevo N° de Expediente *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={dupNroExpediente}
                  onChange={(e) => setDupNroExpediente(e.target.value)}
                  placeholder={`Distinto a ${duplicatingExpediente.nroExpediente}`}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nuevo Tipo de Oficio *
                </label>
                <select
                  value={dupTipoOficio}
                  onChange={(e) => setDupTipoOficio(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {oficiosCatalog.map((o, i) => (
                    <option key={i} value={o}>{o}</option>
                  ))}
                  <option value="__CUSTOM__">Otro — especificar manualmente...</option>
                </select>
                {dupTipoOficio === '__CUSTOM__' && (
                  <input
                    type="text"
                    required
                    value={dupCustomTipoOficio}
                    onChange={(e) => setDupCustomTipoOficio(e.target.value)}
                    placeholder="Escriba el nuevo tipo de oficio..."
                    className="mt-2 w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nuevo N° de Oficio *
                </label>
                <input
                  type="text"
                  required
                  value={dupOficioOrigen}
                  onChange={(e) => setDupOficioOrigen(e.target.value)}
                  placeholder="ej. OF-345/26"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDuplicatingExpediente(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={dupSaving}
                className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl disabled:opacity-50 flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{dupSaving ? 'Duplicando...' : 'Duplicar Expediente'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 0. Modal Fecha de Recepción de Elementos a Peritar */}
      <FechaRecepcionElementosModal
        expediente={fechaRecepcionExp}
        onClose={() => setFechaRecepcionExp(null)}
        onSuccess={onRefresh}
      />

      {/* 1. Modal Fecha de Pericia */}
      <FechaPericiaModal
        expediente={fechaPericiaExp}
        elementosVinculados={
          fechaPericiaExp?.id
            ? elementosPeritados.filter((el) => el.expedienteId === fechaPericiaExp.id)
            : []
        }
        onClose={() => setFechaPericiaExp(null)}
        onSuccess={onRefresh}
      />

      {/* 2. Modal Designar N° Informe Técnico y Personal a Cargo */}
      <DesignarInformePersonalModal
        expediente={informePersonalExp}
        allExpedientes={expedientes}
        elementosVinculados={
          informePersonalExp?.id
            ? elementosPeritados.filter((el) => el.expedienteId === informePersonalExp.id)
            : []
        }
        personalList={personalList}
        onClose={() => setInformePersonalExp(null)}
        onSuccess={onRefresh}
      />

      {/* 3. Modal Agregar / Ver Elementos Informáticos */}
      <AgregarElementosModal
        expediente={elementosExp}
        elementosExistentes={
          elementosExp?.id
            ? elementosPeritados.filter((el) => el.expedienteId === elementosExp.id)
            : []
        }
        catalogs={catalogs}
        personalList={personalList}
        canEdit={perms.canEdit}
        canDelete={effectiveCanDelete}
        onClose={() => setElementosExp(null)}
        onSuccess={onRefresh}
        onNavigateToElementos={onNavigate ? () => onNavigate('elementos') : undefined}
        onOpenResultados={
          elementosExp
            ? () => {
                const target = elementosExp;
                setElementosExp(null);
                setElementoResultadosExp(target);
              }
            : undefined
        }
      />

      {/* 3B. Modal Elemento: Carga de Resultados y Observaciones */}
      <ElementoResultadosModal
        expediente={elementoResultadosExp}
        elementosVinculados={
          elementoResultadosExp?.id
            ? elementosPeritados.filter((el) => el.expedienteId === elementoResultadosExp.id)
            : []
        }
        catalogs={catalogs}
        personalList={personalList}
        onClose={() => setElementoResultadosExp(null)}
        onSuccess={onRefresh}
        onOpenAgregarElementos={
          elementoResultadosExp
            ? () => {
                const target = elementoResultadosExp;
                setElementoResultadosExp(null);
                setElementosExp(target);
              }
            : undefined
        }
      />

      {/* 4. Modal Elevar Informe */}
      <ElevarInformeModal
        expediente={elevarExp}
        onClose={() => setElevarExp(null)}
        onSuccess={onRefresh}
      />

      {/* 4B. Modal Especificar como Informe Entregado */}
      <InformeEntregadoModal
        expediente={informeEntregadoExp}
        onClose={() => setInformeEntregadoExp(null)}
        onSuccess={onRefresh}
      />

      {/* 5. Modal Configurador PDF — Recibo de Entrega para Pericia */}
      <ExpedienteReciboPdfModal
        expediente={reciboPdfTarget}
        elementosVinculados={
          reciboPdfTarget?.id
            ? elementosPeritados.filter((el) => el.expedienteId === reciboPdfTarget.id)
            : []
        }
        onClose={() => setReciboPdfTarget(null)}
        onGenerate={(fieldsConfig, paperSize, orientation) => {
          if (reciboPdfTarget) {
            handleGenerateCasoPdfWithOptions(reciboPdfTarget, fieldsConfig, paperSize, orientation);
          }
        }}
      />

      {/* Context Menu (Botón Derecho / Acciones sobre Expediente) */}
      {contextMenu && (() => {
        const exp = contextMenu.exp;
        let ctxCustom: any = {};
        try {
          ctxCustom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
        } catch {}
        const ctxLinked = exp.id
          ? elementosPeritados.filter((el) => el.expedienteId === exp.id)
          : [];
        const hasFechaRecepcion = Boolean(
          (ctxCustom.fechaRecepcionElementos && String(ctxCustom.fechaRecepcionElementos).trim()) ||
          (ctxCustom.fechaRetiroElementos && String(ctxCustom.fechaRetiroElementos).trim())
        );

        return (
          <div
            ref={contextMenuRef}
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
            className="fixed z-60 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl py-1.5 text-xs select-none"
          >
            <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold font-mono text-slate-900 dark:text-white truncate">
                  {ctxCustom.isFaltaOficio && !exp.nroExpediente
                    ? `Causa Sin Oficio${exp.id ? ` #${exp.id}` : ''}`
                    : `Expte. N° ${exp.nroExpediente}/${exp.anio}`}
                </p>
                <p className="text-[10px] text-slate-500">Cargar Acciones del Expediente</p>
              </div>
              <button
                type="button"
                onClick={() => setContextMenu(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="py-1 max-h-[68vh] overflow-y-auto">
              {ctxCustom.isFaltaOficio && perms.canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    setReceivingExpediente(exp);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
                >
                  <Inbox className="w-4 h-4 shrink-0" />
                  <span>Recepcionar Oficio Judicial</span>
                </button>
              )}

              {perms.canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    setFechaRecepcionExp(exp);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <PackageCheck className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="font-medium">Recepción / Retiro de Elementos</span>
                  </span>
                  {ctxCustom.fechaRecepcionElementos ? (
                    <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400 font-bold">
                      {ctxCustom.fechaRecepcionElementos}
                    </span>
                  ) : ctxCustom.fechaRetiroElementos ? (
                    <span className="text-[10px] font-mono text-orange-600 dark:text-orange-400 font-bold">
                      Retiro: {ctxCustom.fechaRetiroElementos}
                    </span>
                  ) : (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-bold">
                      Pendiente
                    </span>
                  )}
                </button>
              )}

              {perms.canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    setFechaPericiaExp(exp);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="font-medium">Fecha de Pericia</span>
                  </span>
                  {ctxCustom.fechaPericia && (
                    <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400 font-bold">
                      {ctxCustom.fechaPericia}
                    </span>
                  )}
                </button>
              )}

              {perms.canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    setInformePersonalExp(exp);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <UserCog className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span className="font-medium">Designar N° de Informe Técnico</span>
                  </span>
                  {ctxCustom.informeTecnicoNro && (
                    <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 font-bold">
                      #{ctxCustom.informeTecnicoNro}
                    </span>
                  )}
                </button>
              )}

              {onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onNavigate('informes_tecnicos');
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <FileCheck2 className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span className="font-medium">Abrir en Informes Técnicos</span>
                </button>
              )}

              {(perms.canCreate || perms.canEdit) && (
                <button
                  type="button"
                  disabled={!hasFechaRecepcion}
                  onClick={() => {
                    if (!hasFechaRecepcion) return;
                    setContextMenu(null);
                    setElementosExp(exp);
                  }}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                    hasFechaRecepcion
                      ? 'text-slate-700 dark:text-slate-200 hover:bg-cyan-50 dark:hover:bg-slate-800'
                      : 'text-slate-400 dark:text-slate-500 cursor-not-allowed bg-slate-50/50 dark:bg-slate-900/50'
                  }`}
                  title={
                    hasFechaRecepcion
                      ? 'Cargar o consultar elementos del expediente'
                      : 'Registre primero la Recepción o Fecha de Retiro de Elementos para habilitar'
                  }
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {hasFechaRecepcion ? (
                      <Cpu className="w-4 h-4 text-cyan-600 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className="font-medium truncate">Agregar / Ver Elementos</span>
                  </span>
                  {hasFechaRecepcion ? (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950 text-cyan-700 dark:text-cyan-300 font-bold tabular-nums shrink-0">
                      {ctxLinked.length}
                    </span>
                  ) : (
                    <span className="text-[9px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                      Req. fecha
                    </span>
                  )}
                </button>
              )}

              {(perms.canCreate || perms.canEdit) && (
                <button
                  type="button"
                  disabled={!hasFechaRecepcion}
                  onClick={() => {
                    if (!hasFechaRecepcion) return;
                    setContextMenu(null);
                    setElementoResultadosExp(exp);
                  }}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                    hasFechaRecepcion
                      ? 'text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800'
                      : 'text-slate-400 dark:text-slate-500 cursor-not-allowed bg-slate-50/50 dark:bg-slate-900/50'
                  }`}
                  title={
                    hasFechaRecepcion
                      ? 'Registrar resultados de la pericia y observaciones por cada elemento'
                      : 'Registre primero la Recepción o Fecha de Retiro de Elementos para habilitar'
                  }
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {hasFechaRecepcion ? (
                      <ClipboardCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className="font-medium truncate">Elemento — Resultados</span>
                  </span>
                  {hasFechaRecepcion && ctxLinked.length > 0 && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold tabular-nums shrink-0">
                      {ctxLinked.length}
                    </span>
                  )}
                </button>
              )}

              {perms.canEdit && (() => {
                const isEntregado = ctxCustom.condicionElevacion === 'Entregado' || exp.estado === 'Elevado';
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      setInformeEntregadoExp(exp);
                    }}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className={`w-4 h-4 shrink-0 ${isEntregado ? 'text-emerald-600' : 'text-emerald-500'}`} />
                      <span className="font-medium truncate">
                        {isEntregado ? 'Informe Entregado' : 'Marcar Informe Entregado'}
                      </span>
                    </span>
                    {isEntregado ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold shrink-0">
                        ✓ Entregado
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold shrink-0">
                        Pendiente
                      </span>
                    )}
                  </button>
                );
              })()}

              {perms.canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    setElevarExp(exp);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Send className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-medium">Elevar Informe y Recibo</span>
                </button>
              )}

              {perms.canExport && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handleOpenCasoReport(exp);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Printer className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="font-medium">Recibo de Entrega / PDF Caso</span>
                </button>
              )}

              {perms.canCreate && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    openDuplicateModal(exp);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Copy className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-medium">Duplicar Expediente</span>
                </button>
              )}

              {(perms.canEdit || effectiveCanDelete) && (
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              )}

              {perms.canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    setEditingExpediente(exp);
                    setIsFormOpen(true);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                >
                  <Edit className="w-4 h-4 shrink-0" />
                  <span>Editar Expediente</span>
                </button>
              )}

              {effectiveCanDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    if (exp.id) setDeleteTargetId(exp.id);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-rose-600 dark:text-rose-400 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Eliminar Expediente</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
