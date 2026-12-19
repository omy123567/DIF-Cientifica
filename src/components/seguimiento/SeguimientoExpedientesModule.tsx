import React, { useState, useMemo, useEffect } from 'react';
import {
  Route,
  Search,
  Filter,
  X,
  Eye,
  FileText,
  AlertTriangle,
  FileCheck2,
  Cpu,
  Calendar,
  Clock,
  CheckCircle2,
  Archive,
  ShieldCheck,
  User,
  Building2,
  Download,
  ExternalLink,
  History,
  ArrowRight,
  Package,
  Scale,
  Inbox,
  Bell,
  BellOff,
  MessageSquarePlus,
  Edit3,
  ClipboardList,
  Flag
} from 'lucide-react';
import {
  Expediente,
  ElementoPeritado,
  Personal,
  DynamicCatalog,
  InstitutionalConfig,
  ExpedienteCustomFields,
  CustodiaMovimiento,
  EstadoCustodiaElemento
} from '../../types/sgp';
import { usePermissions } from '../../context/PermissionsContext';
import { sgpManager } from '../../db/dexieDb';
import { getExpedienteDeadlineStatus } from '../../utils/deadlineHelper';
import { getInformeTecnicoSerie, parseCustomFieldsSafe } from '../../utils/informeTecnicoHelper';
import {
  CUSTODIA_META,
  CUSTODIA_ORDER,
  EVENTO_CUSTODIA_META,
  summarizeGroupCustodia,
  GroupCustodiaSummary,
  getCustodiaMeta
} from '../../utils/custodiaHelper';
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

interface SeguimientoExpedientesModuleProps {
  expedientes: Expediente[];
  elementosPeritados: ElementoPeritado[];
  personalList: Personal[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  onNavigate: (module: string) => void;
  onRefresh?: () => Promise<void> | void;
}

type EtapaSeguimiento =
  | 'SIN_OFICIO'
  | 'INGRESADO'
  | 'PENDIENTE_ELEMENTOS'
  | 'INFORME_DESIGNADO'
  | 'EN_CUSTODIA'
  | 'EN_PERICIA'
  | 'ELEVADO_ENTREGADO'
  | 'ARCHIVADO';

interface EtapaMeta {
  id: EtapaSeguimiento;
  label: string;
  shortLabel: string;
  stepIndex: number;
  badgeClass: string;
  dotClass: string;
  borderClass: string;
}

const ETAPA_META: Record<EtapaSeguimiento, EtapaMeta> = {
  SIN_OFICIO: {
    id: 'SIN_OFICIO',
    label: 'Causa sin Oficio',
    shortLabel: 'Sin Oficio',
    stepIndex: 0,
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700',
    dotClass: 'bg-amber-500',
    borderClass: 'border-l-amber-500'
  },
  INGRESADO: {
    id: 'INGRESADO',
    label: 'Ingresado con Oficio',
    shortLabel: 'Ingresado',
    stepIndex: 1,
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    dotClass: 'bg-slate-500',
    borderClass: 'border-l-slate-400'
  },
  PENDIENTE_ELEMENTOS: {
    id: 'PENDIENTE_ELEMENTOS',
    label: 'Pendiente de Elementos / Recepción',
    shortLabel: 'Pend. Elementos',
    stepIndex: 2,
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/70 dark:text-sky-200 dark:border-sky-700',
    dotClass: 'bg-sky-500',
    borderClass: 'border-l-sky-500'
  },
  INFORME_DESIGNADO: {
    id: 'INFORME_DESIGNADO',
    label: 'Informe Técnico Designado',
    shortLabel: 'Inf. Designado',
    stepIndex: 3,
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-200 dark:border-indigo-700',
    dotClass: 'bg-indigo-500',
    borderClass: 'border-l-indigo-500'
  },
  EN_CUSTODIA: {
    id: 'EN_CUSTODIA',
    label: 'En Custodia / Depósito',
    shortLabel: 'En Custodia',
    stepIndex: 4,
    badgeClass: 'bg-cyan-100 text-cyan-900 border-cyan-300 dark:bg-cyan-950/70 dark:text-cyan-200 dark:border-cyan-700',
    dotClass: 'bg-cyan-500',
    borderClass: 'border-l-cyan-500'
  },
  EN_PERICIA: {
    id: 'EN_PERICIA',
    label: 'En Pericia / Diligenciado',
    shortLabel: 'En Pericia',
    stepIndex: 5,
    badgeClass: 'bg-violet-100 text-violet-900 border-violet-300 dark:bg-violet-950/70 dark:text-violet-200 dark:border-violet-700',
    dotClass: 'bg-violet-500',
    borderClass: 'border-l-violet-500'
  },
  ELEVADO_ENTREGADO: {
    id: 'ELEVADO_ENTREGADO',
    label: 'Elevado / Entregado',
    shortLabel: 'Elevado',
    stepIndex: 6,
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700',
    dotClass: 'bg-emerald-500',
    borderClass: 'border-l-emerald-500'
  },
  ARCHIVADO: {
    id: 'ARCHIVADO',
    label: 'Archivado',
    shortLabel: 'Archivado',
    stepIndex: 7,
    badgeClass: 'bg-zinc-200 text-zinc-800 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700',
    dotClass: 'bg-zinc-500',
    borderClass: 'border-l-zinc-500'
  }
};

const ETAPA_ORDER: EtapaSeguimiento[] = [
  'SIN_OFICIO',
  'INGRESADO',
  'PENDIENTE_ELEMENTOS',
  'INFORME_DESIGNADO',
  'EN_CUSTODIA',
  'EN_PERICIA',
  'ELEVADO_ENTREGADO',
  'ARCHIVADO'
];

interface SeguimientoRow {
  expediente: Expediente;
  custom: ExpedienteCustomFields;
  isSinOficio: boolean;
  requiresInforme: boolean;
  elementos: ElementoPeritado[];
  custodia: GroupCustodiaSummary;
  etapa: EtapaSeguimiento;
  etapaMeta: EtapaMeta;
  plazo: ReturnType<typeof getExpedienteDeadlineStatus>;
  responsablePrincipal: string;
  dependenciaLabel: string;
  displayNro: string;
  progresoPct: number;
  ultimoEventoTexto: string;
}

const SEGUIMIENTO_COLUMNS: TableColumnDef[] = [
  { key: 'nro', label: 'N° Expte / Oficio', defaultVisible: true },
  { key: 'etapa', label: 'Etapa Actual', defaultVisible: true },
  { key: 'caratula', label: 'Carátula / Resumen', defaultVisible: true },
  { key: 'dependencia', label: 'Dependencia / Juzgado', defaultVisible: true },
  { key: 'requerimiento', label: 'Requerimiento', defaultVisible: true },
  { key: 'informe', label: 'Informe Técnico', defaultVisible: true },
  { key: 'elementos', label: 'Elementos', defaultVisible: true },
  { key: 'custodia', label: 'Estado de Custodia', defaultVisible: true },
  { key: 'responsable', label: 'Responsable', defaultVisible: true },
  { key: 'plazo', label: 'Plazo / Vencimiento', defaultVisible: true },
  { key: 'estado', label: 'Estado Gral.', defaultVisible: false },
  { key: 'fechaIngreso', label: 'Fecha Ingreso', defaultVisible: false },
  { key: 'fechaRealizacion', label: 'Fecha Realización', defaultVisible: false },
  { key: 'fechaElevacion', label: 'Fecha Elevación', defaultVisible: false }
];

function computeEtapa(
  exp: Expediente,
  custom: ExpedienteCustomFields,
  elementos: ElementoPeritado[]
): EtapaSeguimiento {
  if (custom.isFaltaOficio) return 'SIN_OFICIO';
  if (exp.estado === 'Archivado') return 'ARCHIVADO';
  if (exp.estado === 'Elevado' || custom.condicionElevacion === 'Entregado') {
    return 'ELEVADO_ENTREGADO';
  }

  const hasPericiaAvanzada =
    exp.estado === 'Diligenciado' ||
    elementos.some((el) =>
      ['En Proceso', 'Peritado', 'Exitoso', 'Fallido', 'Entregado'].includes(el.estadoPericia || '')
    );
  if (hasPericiaAvanzada) return 'EN_PERICIA';

  const hasActiveCustodia = elementos.some((el) =>
    ['EN_PODER_PERITO', 'EN_DEPOSITO', 'TRANSFERIDO_PENDIENTE', 'RECHAZADO', 'DEVUELTO_SIN_PERITAR'].includes(
      el.custodiaEstado || ''
    )
  );
  if (hasActiveCustodia) return 'EN_CUSTODIA';

  const hasInformeDesignado = Boolean(
    custom.informeTecnicoNro || custom.informeTecnicoSerie || custom.personalDiligenciamiento
  );
  if (hasInformeDesignado) return 'INFORME_DESIGNADO';

  const hasPendingElements =
    custom.modalidadRecepcionElementos === 'A_RETIRAR' ||
    elementos.some(
      (el) =>
        (el.estadoPericia || 'Pendiente') === 'Pendiente' ||
        el.custodiaEstado === 'EN_ESPERA_RECEPCION'
    );
  if (hasPendingElements) return 'PENDIENTE_ELEMENTOS';

  return 'INGRESADO';
}

function getEtapaProgressPct(etapa: EtapaSeguimiento): number {
  switch (etapa) {
    case 'SIN_OFICIO':
      return 12;
    case 'INGRESADO':
      return 28;
    case 'PENDIENTE_ELEMENTOS':
      return 42;
    case 'INFORME_DESIGNADO':
      return 56;
    case 'EN_CUSTODIA':
      return 68;
    case 'EN_PERICIA':
      return 84;
    case 'ELEVADO_ENTREGADO':
      return 100;
    case 'ARCHIVADO':
      return 100;
    default:
      return 15;
  }
}

export const SeguimientoExpedientesModule: React.FC<SeguimientoExpedientesModuleProps> = ({
  expedientes,
  elementosPeritados,
  personalList,
  catalogs,
  institutionalConfig,
  onNavigate,
  onRefresh
}) => {
  const perms = usePermissions();
  const canManageSeguimiento =
    perms.isSuperuser || (!perms.readOnly && perms.canManageSeguimientoExpedientes);

  const colCfg = useTableColumns('seguimiento_expedientes', SEGUIMIENTO_COLUMNS);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterTipoOficio, setFilterTipoOficio] = useState<'ALL' | 'CON_OFICIO' | 'SIN_OFICIO'>('ALL');
  const [filterEtapa, setFilterEtapa] = useState<string>('');
  const [filterEstado, setFilterEstado] = useState<string>('');
  const [filterCustodia, setFilterCustodia] = useState<string>('');
  const [filterYear, setFilterYear] = useState<string>('');
  const [filterDependencia, setFilterDependencia] = useState<string>('');
  const [filterPersonal, setFilterPersonal] = useState<string>('');
  const [showFilters, setShowFilters] = useState<boolean>(true);

  const [selectedRow, setSelectedRow] = useState<SeguimientoRow | null>(null);
  const [custodiaHistorial, setCustodiaHistorial] = useState<CustodiaMovimiento[]>([]);
  const [loadingHistorial, setLoadingHistorial] = useState<boolean>(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);

  // Right-click context menu for Encargado de Seguimiento
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    row: SeguimientoRow;
  } | null>(null);
  const contextMenuRef = React.useRef<HTMLDivElement | null>(null);
  const [segModal, setSegModal] = useState<{
    accion: 'ACTUALIZAR_ESTADO' | 'REGISTRAR_NOVEDAD' | 'ASIGNAR_CONTROL' | 'TOGGLE_ALERTA';
    row: SeguimientoRow;
  } | null>(null);
  const [segEstado, setSegEstado] = useState('En Trámite');
  const [segPrioridad, setSegPrioridad] = useState('Normal');
  const [segResponsable, setSegResponsable] = useState('');
  const [segProximoPaso, setSegProximoPaso] = useState('');
  const [segFechaControl, setSegFechaControl] = useState('');
  const [segAlerta, setSegAlerta] = useState(false);
  const [segNota, setSegNota] = useState('');
  const [segNotify, setSegNotify] = useState(true);
  const [segSaving, setSegSaving] = useState(false);
  const [segError, setSegError] = useState<string | null>(null);

  const openContextMenu = (clientX: number, clientY: number, row: SeguimientoRow) => {
    const menuW = 300;
    const menuH = canManageSeguimiento ? 340 : 180;
    const x = Math.min(Math.max(8, clientX), Math.max(8, window.innerWidth - menuW - 12));
    const y = Math.min(Math.max(8, clientY), Math.max(8, window.innerHeight - menuH - 12));
    setContextMenu({ x, y, row });
  };

  const openSegActionModal = (
    accion: 'ACTUALIZAR_ESTADO' | 'REGISTRAR_NOVEDAD' | 'ASIGNAR_CONTROL' | 'TOGGLE_ALERTA',
    row: SeguimientoRow
  ) => {
    setContextMenu(null);
    setSegEstado(row.expediente.estado || 'En Trámite');
    setSegPrioridad(row.expediente.prioridad || 'Normal');
    setSegResponsable(row.custom.seguimientoResponsable || row.responsablePrincipal || '');
    setSegProximoPaso(row.custom.seguimientoProximoPaso || '');
    setSegFechaControl(row.custom.seguimientoFechaProximoControl || '');
    setSegAlerta(
      accion === 'TOGGLE_ALERTA'
        ? !Boolean(row.custom.seguimientoAlerta)
        : Boolean(row.custom.seguimientoAlerta)
    );
    setSegNota('');
    setSegNotify(true);
    setSegError(null);
    setSegModal({ accion, row });
  };

  const handleSubmitSegAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!segModal?.row.expediente.id) return;
    if (segModal.accion === 'REGISTRAR_NOVEDAD' && !segNota.trim()) {
      setSegError('Debe ingresar el detalle de la novedad de seguimiento.');
      return;
    }
    setSegSaving(true);
    setSegError(null);
    try {
      await sgpManager.executeSeguimientoAccion({
        expedienteId: Number(segModal.row.expediente.id),
        accion: segModal.accion,
        estado: segModal.accion === 'ACTUALIZAR_ESTADO' ? segEstado : undefined,
        prioridad:
          segModal.accion === 'ACTUALIZAR_ESTADO' || segModal.accion === 'ASIGNAR_CONTROL'
            ? segPrioridad
            : undefined,
        nota: segNota.trim() || undefined,
        seguimientoResponsable: segModal.accion === 'ASIGNAR_CONTROL' ? segResponsable.trim() : undefined,
        seguimientoProximoPaso: segModal.accion === 'ASIGNAR_CONTROL' ? segProximoPaso.trim() : undefined,
        seguimientoFechaProximoControl:
          segModal.accion === 'ASIGNAR_CONTROL' ? segFechaControl.trim() : undefined,
        seguimientoAlerta:
          segModal.accion === 'TOGGLE_ALERTA' || segModal.accion === 'ASIGNAR_CONTROL'
            ? segAlerta
            : undefined,
        notifyResponsable: segNotify
      });
      setSegModal(null);
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      setSegError(err?.message || 'No se pudo actualizar el seguimiento del expediente.');
    } finally {
      setSegSaving(false);
    }
  };

  useEffect(() => {
    if (!contextMenu) return;
    const onDown = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const diasParaInf = institutionalConfig?.diasParaInforme ?? 10;
  const diasAlerta = institutionalConfig?.diasAlertaProximo ?? 3;

  // Group elementos by expedienteId
  const elementosByExpId = useMemo(() => {
    const map = new Map<number, ElementoPeritado[]>();
    for (const el of elementosPeritados || []) {
      const id = Number(el.expedienteId);
      if (!id) continue;
      const list = map.get(id) || [];
      list.push(el);
      map.set(id, list);
    }
    return map;
  }, [elementosPeritados]);

  // Build unified tracking rows for ALL expedientes
  const allRows: SeguimientoRow[] = useMemo(() => {
    return (expedientes || []).map((exp) => {
      const custom = parseCustomFieldsSafe(exp.customFieldsJson);
      const isSinOficio = Boolean(custom.isFaltaOficio);
      const requiresInforme = Boolean(
        custom.informeTecnicoNro ||
          custom.informeTecnicoSerie ||
          getInformeTecnicoSerie(exp.tipoRequerimiento)
      );
      const elems = exp.id ? elementosByExpId.get(Number(exp.id)) || [] : [];
      const custodia = summarizeGroupCustodia(elems);
      const etapa = computeEtapa(exp, custom, elems);
      const etapaMeta = ETAPA_META[etapa];
      const plazo = isSinOficio
        ? { kind: 'none' as const, label: 'Sin oficio', diffDays: null, fechaVencimiento: '' }
        : getExpedienteDeadlineStatus(exp, diasParaInf, diasAlerta);
      const responsablePrincipal =
        custom.personalDiligenciamiento ||
        exp.personalAsignado ||
        custom.personalACargo ||
        'Sin asignar';
      const dependenciaLabel =
        exp.dependencia || exp.dependenciaSolicitante || custom.dependenciaSolicitante || '—';
      const displayNro = isSinOficio
        ? 'Sin Oficio'
        : `${exp.nroExpediente || 'S/N'}${exp.anio ? `/${exp.anio}` : ''}`;

      let ultimoEventoTexto = 'Registro creado';
      if (exp.estado === 'Archivado') {
        ultimoEventoTexto = 'Causa archivada';
      } else if (exp.fechaElevacion) {
        ultimoEventoTexto = `Elevado el ${exp.fechaElevacion}`;
      } else if (custom.fechaPericia) {
        ultimoEventoTexto = `Pericia registrada: ${custom.fechaPericia}`;
      } else if (custom.informeTecnicoNro) {
        ultimoEventoTexto = `Informe Técnico N° ${custom.informeTecnicoNro}`;
      } else if (custom.fechaRecepcionElementos) {
        ultimoEventoTexto = `Elementos recibidos: ${custom.fechaRecepcionElementos}`;
      } else if (exp.fechaIngreso) {
        ultimoEventoTexto = `Ingresado el ${exp.fechaIngreso}`;
      } else if (custom.fechaRealizacion) {
        ultimoEventoTexto = `Realización: ${custom.fechaRealizacion}`;
      }

      return {
        expediente: exp,
        custom,
        isSinOficio,
        requiresInforme,
        elementos: elems,
        custodia,
        etapa,
        etapaMeta,
        plazo,
        responsablePrincipal,
        dependenciaLabel,
        displayNro,
        progresoPct: getEtapaProgressPct(etapa),
        ultimoEventoTexto
      };
    });
  }, [expedientes, elementosByExpId, diasParaInf, diasAlerta]);

  // Available filter options
  const yearOptions = useMemo(() => {
    const s = new Set<string>();
    allRows.forEach((r) => {
      if (r.expediente.anio) s.add(String(r.expediente.anio));
    });
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [allRows]);

  const dependenciaOptions = useMemo(() => {
    const s = new Set<string>();
    catalogs
      .filter((c) => c.category?.toLowerCase() === 'dependencia' && c.value?.trim())
      .forEach((c) => s.add(c.value.trim()));
    allRows.forEach((r) => {
      if (r.dependenciaLabel && r.dependenciaLabel !== '—') s.add(r.dependenciaLabel);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'es'));
  }, [allRows, catalogs]);

  const personalOptions = useMemo(() => {
    const s = new Set<string>();
    (personalList || []).forEach((p) => {
      const label = `${p.jerarquia ? `${p.jerarquia} ` : ''}${p.apellidoNombre || ''}`.trim();
      if (label) s.add(label);
    });
    allRows.forEach((r) => {
      if (r.responsablePrincipal && r.responsablePrincipal !== 'Sin asignar') {
        s.add(r.responsablePrincipal);
      }
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'es'));
  }, [allRows, personalList]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return allRows
      .filter((r) => {
        if (filterTipoOficio === 'CON_OFICIO' && r.isSinOficio) return false;
        if (filterTipoOficio === 'SIN_OFICIO' && !r.isSinOficio) return false;
        if (filterEtapa && r.etapa !== filterEtapa) return false;
        if (filterEstado && r.expediente.estado !== filterEstado) return false;
        if (filterYear && String(r.expediente.anio || '') !== filterYear) return false;
        if (filterDependencia && r.dependenciaLabel !== filterDependencia) return false;
        if (filterPersonal) {
          const persons = [
            r.responsablePrincipal,
            r.expediente.personalAsignado,
            r.custom.personalACargo,
            r.custom.personalDiligenciamiento
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!persons.includes(filterPersonal.toLowerCase())) return false;
        }
        if (filterCustodia) {
          if (filterCustodia === 'PENDIENTE_ALERTA') {
            const hasAlert =
              r.custodia.byEstado.EN_ESPERA_RECEPCION > 0 ||
              r.custodia.byEstado.TRANSFERIDO_PENDIENTE > 0 ||
              r.custodia.byEstado.RECHAZADO > 0;
            if (!hasAlert) return false;
          } else if (r.elementos.length === 0) {
            return false;
          } else if (r.custodia.estado !== filterCustodia && !r.custodia.byEstado[filterCustodia as EstadoCustodiaElemento]) {
            return false;
          }
        }
        if (q) {
          const hay = [
            r.displayNro,
            r.expediente.nroExpediente,
            r.expediente.anio,
            r.expediente.caratula,
            r.custom.resumen,
            r.expediente.juzgado,
            r.dependenciaLabel,
            r.expediente.tipoRequerimiento,
            r.expediente.tipoOficio,
            r.custom.informeTecnicoNro,
            r.responsablePrincipal,
            r.expediente.observaciones,
            r.expediente.nroNotaElevacion,
            r.elementos.map((el) => `${el.elemento} ${el.marca} ${el.modelo} ${el.serie} ${el.imei}`).join(' ')
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Put latest / highest id first
        return (Number(b.expediente.id) || 0) - (Number(a.expediente.id) || 0);
      });
  }, [
    allRows,
    searchTerm,
    filterTipoOficio,
    filterEtapa,
    filterEstado,
    filterCustodia,
    filterYear,
    filterDependencia,
    filterPersonal
  ]);

  const viewPager = useViewModePagination('seguimiento_expedientes', filteredRows, {
    defaultViewMode: 'tabla',
    defaultPageSize: 20
  });

  // KPI metrics (over ALL expedientes for executive overview)
  const kpis = useMemo(() => {
    const total = allRows.length;
    const sinOficio = allRows.filter((r) => r.isSinOficio).length;
    const enTramitePericia = allRows.filter((r) =>
      ['INGRESADO', 'PENDIENTE_ELEMENTOS', 'INFORME_DESIGNADO', 'EN_CUSTODIA', 'EN_PERICIA'].includes(
        r.etapa
      )
    ).length;
    const custodiaAlerta = allRows.filter(
      (r) =>
        r.custodia.byEstado.EN_ESPERA_RECEPCION > 0 ||
        r.custodia.byEstado.TRANSFERIDO_PENDIENTE > 0 ||
        r.custodia.byEstado.RECHAZADO > 0
    ).length;
    const elevados = allRows.filter((r) => r.etapa === 'ELEVADO_ENTREGADO').length;
    const archivados = allRows.filter((r) => r.etapa === 'ARCHIVADO').length;
    const vencidos = allRows.filter((r) => r.plazo.kind === 'overdue').length;
    return { total, sinOficio, enTramitePericia, custodiaAlerta, elevados, archivados, vencidos };
  }, [allRows]);

  const activeFiltersCount = useMemo(() => {
    let c = 0;
    if (searchTerm.trim()) c++;
    if (filterTipoOficio !== 'ALL') c++;
    if (filterEtapa) c++;
    if (filterEstado) c++;
    if (filterCustodia) c++;
    if (filterYear) c++;
    if (filterDependencia) c++;
    if (filterPersonal) c++;
    return c;
  }, [
    searchTerm,
    filterTipoOficio,
    filterEtapa,
    filterEstado,
    filterCustodia,
    filterYear,
    filterDependencia,
    filterPersonal
  ]);

  const clearFilters = () => {
    setSearchTerm('');
    setFilterTipoOficio('ALL');
    setFilterEtapa('');
    setFilterEstado('');
    setFilterCustodia('');
    setFilterYear('');
    setFilterDependencia('');
    setFilterPersonal('');
  };

  // Load read-only custody movement history when opening detail modal
  useEffect(() => {
    if (!selectedRow?.expediente.id) {
      setCustodiaHistorial([]);
      return;
    }
    let cancelled = false;
    setLoadingHistorial(true);
    sgpManager
      .getCustodiaMovimientos({ expedienteId: Number(selectedRow.expediente.id) })
      .then((list) => {
        if (!cancelled) setCustodiaHistorial(list);
      })
      .catch(() => {
        if (!cancelled) setCustodiaHistorial([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingHistorial(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRow?.expediente.id]);

  // Configurable Report Spec
  const reportFields: ConfigurableReportField[] = useMemo(
    () => [
      { key: 'nro', label: 'N° Expte / Oficio', defaultVisible: true },
      { key: 'etapa', label: 'Etapa de Seguimiento', defaultVisible: true },
      { key: 'tipoRegistro', label: 'Modalidad', defaultVisible: true },
      { key: 'estado', label: 'Estado General', defaultVisible: true },
      { key: 'caratula', label: 'Carátula / Resumen', defaultVisible: true },
      { key: 'dependencia', label: 'Dependencia', defaultVisible: true },
      { key: 'juzgado', label: 'Juzgado', defaultVisible: false },
      { key: 'requerimiento', label: 'Tipo de Requerimiento', defaultVisible: true },
      { key: 'informe', label: 'N° Informe Técnico', defaultVisible: true },
      { key: 'elementosCount', label: 'Cant. Elementos', defaultVisible: true },
      { key: 'custodia', label: 'Estado Custodia', defaultVisible: true },
      { key: 'responsable', label: 'Responsable', defaultVisible: true },
      { key: 'plazo', label: 'Plazo / Vencimiento', defaultVisible: true },
      { key: 'fechaRealizacion', label: 'Fecha Realización', defaultVisible: false },
      { key: 'fechaIngreso', label: 'Fecha Ingreso', defaultVisible: false },
      { key: 'fechaPericia', label: 'Fecha Pericia', defaultVisible: false },
      { key: 'fechaElevacion', label: 'Fecha Elevación', defaultVisible: false },
      { key: 'nroNotaElevacion', label: 'Nota de Elevación', defaultVisible: false }
    ],
    []
  );

  const reportRows = useMemo(
    () =>
      filteredRows.map((r) => ({
        nro: r.displayNro,
        etapa: r.etapaMeta.label,
        tipoRegistro: r.isSinOficio ? 'Sin Oficio' : 'Con Oficio',
        estado: r.expediente.estado,
        caratula: r.expediente.caratula || r.custom.resumen || '—',
        dependencia: r.dependenciaLabel,
        juzgado: r.expediente.juzgado || '—',
        requerimiento: r.expediente.tipoRequerimiento || '—',
        informe: r.custom.informeTecnicoNro || (r.requiresInforme ? 'Pendiente N°' : 'N/A'),
        elementosCount: r.elementos.length,
        custodia: r.elementos.length > 0 ? r.custodia.meta.label : 'Sin elementos',
        responsable: r.responsablePrincipal,
        plazo: r.plazo.label,
        fechaRealizacion: r.custom.fechaRealizacion || '—',
        fechaIngreso: r.expediente.fechaIngreso || '—',
        fechaPericia: r.custom.fechaPericia || '—',
        fechaElevacion: r.expediente.fechaElevacion || '—',
        nroNotaElevacion: r.expediente.nroNotaElevacion || '—'
      })),
    [filteredRows]
  );

  const chartSummary = useMemo(() => {
    const etapaCounts = ETAPA_ORDER.map((id) => ({
      label: ETAPA_META[id].shortLabel,
      value: filteredRows.filter((r) => r.etapa === id).length
    })).filter((x) => x.value > 0);

    const estadoMap = new Map<string, number>();
    filteredRows.forEach((r) => {
      const st = r.expediente.estado || 'Iniciado';
      estadoMap.set(st, (estadoMap.get(st) || 0) + 1);
    });

    return {
      donutTitle: 'Distribución por Etapa de Seguimiento',
      donutCenterLabel: 'Causas',
      donutItems: etapaCounts,
      barsTitle: 'Expedientes por Estado Administrativo',
      barsItems: Array.from(estadoMap.entries()).map(([label, value]) => ({ label, value })),
      kpis: [
        { label: 'Total Listado', value: String(filteredRows.length) },
        { label: 'Sin Oficio', value: String(filteredRows.filter((r) => r.isSinOficio).length) },
        {
          label: 'En Trámite / Pericia',
          value: String(
            filteredRows.filter((r) =>
              ['INGRESADO', 'PENDIENTE_ELEMENTOS', 'INFORME_DESIGNADO', 'EN_CUSTODIA', 'EN_PERICIA'].includes(
                r.etapa
              )
            ).length
          )
        },
        {
          label: 'Elevados / Entregados',
          value: String(filteredRows.filter((r) => r.etapa === 'ELEVADO_ENTREGADO').length)
        }
      ]
    };
  }, [filteredRows]);

  // Render helpers for table cells
  const renderTableCell = (row: SeguimientoRow, key: string) => {
    switch (key) {
      case 'nro':
        return (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${row.etapaMeta.dotClass}`}
                title={row.etapaMeta.label}
              />
              <span
                className={`font-mono font-bold text-xs ${
                  row.isSinOficio
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {row.displayNro}
              </span>
              {row.custom.seguimientoAlerta && (
                <span
                  title="Alerta de seguimiento activa"
                  className="inline-flex items-center p-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400"
                >
                  <Flag className="w-3 h-3" />
                </span>
              )}
            </div>
            {!row.isSinOficio && row.expediente.tipoOficio && (
              <div className="text-[10px] text-slate-500 truncate max-w-[140px]">
                {row.expediente.tipoOficio}
              </div>
            )}
          </div>
        );
      case 'etapa':
        return (
          <div className="space-y-1 min-w-[130px]">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${row.etapaMeta.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${row.etapaMeta.dotClass}`} />
              {row.etapaMeta.shortLabel}
            </span>
            <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${row.etapaMeta.dotClass}`}
                style={{ width: `${row.progresoPct}%` }}
              />
            </div>
          </div>
        );
      case 'caratula':
        return (
          <div className="max-w-[240px]">
            <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
              {row.expediente.caratula || row.custom.resumen || 'Sin carátula / resumen'}
            </p>
            {row.expediente.caratula && row.custom.resumen && (
              <p className="text-[10px] text-slate-500 truncate mt-0.5">{row.custom.resumen}</p>
            )}
          </div>
        );
      case 'dependencia':
        return (
          <div className="max-w-[180px]">
            <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
              {row.dependenciaLabel}
            </div>
            {row.expediente.juzgado && (
              <div className="text-[10px] text-slate-500 truncate">{row.expediente.juzgado}</div>
            )}
          </div>
        );
      case 'requerimiento':
        return (
          <span className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2 max-w-[160px]">
            {row.expediente.tipoRequerimiento || '—'}
          </span>
        );
      case 'informe':
        return row.custom.informeTecnicoNro ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-[11px] whitespace-nowrap">
            <FileCheck2 className="w-3 h-3" />
            {row.custom.informeTecnicoNro}
          </span>
        ) : row.requiresInforme ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
            Pendiente N°
          </span>
        ) : (
          <span className="text-[11px] text-slate-400">No requiere</span>
        );
      case 'elementos':
        return row.elementos.length > 0 ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono font-bold text-[11px]">
            <Cpu className="w-3 h-3 text-cyan-600" />
            {row.elementos.length}
          </span>
        ) : (
          <span className="text-[11px] text-slate-400">0</span>
        );
      case 'custodia':
        if (row.elementos.length === 0) {
          return <span className="text-[11px] text-slate-400">Sin elementos</span>;
        }
        return (
          <div className="space-y-0.5">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${row.custodia.meta.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${row.custodia.meta.dotClass}`} />
              {row.custodia.meta.shortLabel}
            </span>
            {row.custodia.holderNames.length > 0 && (
              <div className="text-[10px] text-slate-500 truncate max-w-[140px]">
                {row.custodia.holderNames[0]}
              </div>
            )}
            {row.custodia.depositoLocations.length > 0 && (
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 truncate max-w-[140px]">
                {row.custodia.depositoLocations[0]}
              </div>
            )}
          </div>
        );
      case 'responsable':
        return (
          <span className="text-xs text-slate-700 dark:text-slate-300 truncate block max-w-[160px]">
            {row.responsablePrincipal}
          </span>
        );
      case 'plazo':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
              row.plazo.kind === 'overdue'
                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                : row.plazo.kind === 'upcoming'
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                : row.plazo.kind === 'completed'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                : row.plazo.kind === 'ontime'
                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {row.plazo.label}
          </span>
        );
      case 'estado':
        return (
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {row.expediente.estado}
          </span>
        );
      case 'fechaIngreso':
        return (
          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
            {row.expediente.fechaIngreso || '—'}
          </span>
        );
      case 'fechaRealizacion':
        return (
          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
            {row.custom.fechaRealizacion || '—'}
          </span>
        );
      case 'fechaElevacion':
        return (
          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
            {row.expediente.fechaElevacion || '—'}
          </span>
        );
      default:
        return '—';
    }
  };

  // Build timeline milestones for Detail Modal
  const buildTimeline = (row: SeguimientoRow) => {
    const exp = row.expediente;
    const c = row.custom;
    const steps: {
      title: string;
      subtitle: string;
      date?: string;
      status: 'done' | 'active' | 'pending' | 'warning';
      targetModule?: string;
      targetLabel?: string;
    }[] = [];

    steps.push({
      title: row.isSinOficio ? 'Causa iniciada sin Oficio' : 'Oficio y N° de Expediente registrados',
      subtitle: row.isSinOficio
        ? 'Pendiente de registro de oficio para asignar N° definitivo.'
        : `N° ${row.displayNro}${exp.tipoOficio ? ` • ${exp.tipoOficio}` : ''}${exp.juzgado ? ` • ${exp.juzgado}` : ''}`,
      date: row.isSinOficio ? c.fechaRealizacion : exp.fechaIngreso || c.fechaRealizacion,
      status: row.isSinOficio ? 'warning' : 'done',
      targetModule: row.isSinOficio ? 'sin_oficio' : 'expedientes',
      targetLabel: row.isSinOficio ? 'Ir a Causas sin Oficio' : 'Ir a Expedientes'
    });

    const hasElementos = row.elementos.length > 0;
    steps.push({
      title: 'Elementos Secuestrados / Peritados',
      subtitle: hasElementos
        ? `${row.elementos.length} elemento(s) vinculado(s)${c.modalidadRecepcionElementos === 'A_RETIRAR' ? ` • Retiro programado${c.retiroLugar ? ` en ${c.retiroLugar}` : ''}` : ''}`
        : c.modalidadRecepcionElementos === 'A_RETIRAR'
        ? `A retirar${c.retiroLugar ? ` en ${c.retiroLugar}` : ''}`
        : 'Sin elementos registrados aún.',
      date: c.fechaRecepcionElementos || c.fechaRetiroElementos,
      status: hasElementos ? 'done' : c.modalidadRecepcionElementos === 'A_RETIRAR' ? 'active' : 'pending',
      targetModule: 'elementos',
      targetLabel: 'Ver en Elementos Peritados'
    });

    steps.push({
      title: 'Informe Técnico & Designación',
      subtitle: c.informeTecnicoNro
        ? `Informe Técnico N° ${c.informeTecnicoNro} • Responsable: ${c.personalDiligenciamiento || exp.personalAsignado || 'Sin asignar'}`
        : row.requiresInforme
        ? `Requiere Informe Técnico • ${c.personalDiligenciamiento || exp.personalAsignado || 'Sin designar'}`
        : 'Este tipo de requerimiento no exige informe técnico.',
      date: c.fechaPericia,
      status: c.informeTecnicoNro
        ? 'done'
        : row.requiresInforme
        ? 'active'
        : 'pending',
      targetModule: 'informes_tecnicos',
      targetLabel: 'Gestionar en Informes Técnicos'
    });

    if (hasElementos) {
      steps.push({
        title: 'Cadena de Custodia (Solo lectura)',
        subtitle: `Estado actual: ${row.custodia.meta.label}${row.custodia.holderNames.length > 0 ? ` • En poder de: ${row.custodia.holderNames.join(', ')}` : ''}${row.custodia.depositoLocations.length > 0 ? ` • Depósito: ${row.custodia.depositoLocations.join(', ')}` : ''}`,
        status:
          row.custodia.estado === 'RECHAZADO'
            ? 'warning'
            : row.custodia.estado === 'EN_ESPERA_RECEPCION' || row.custodia.estado === 'TRANSFERIDO_PENDIENTE'
            ? 'active'
            : row.custodia.estado === 'EN_PODER_PERITO' || row.custodia.estado === 'EN_DEPOSITO'
            ? 'done'
            : 'pending',
        targetModule: 'informes_tecnicos',
        targetLabel: 'Gestionar custodia en Informes'
      });
    }

    steps.push({
      title: 'Pericia / Diligenciamiento',
      subtitle:
        exp.estado === 'Diligenciado' || exp.estado === 'Elevado' || exp.estado === 'Archivado'
          ? `Estado actual: ${exp.estado}`
          : row.plazo.kind !== 'none'
          ? `Plazo: ${row.plazo.label}${row.plazo.fechaVencimiento ? ` (Vto. ${row.plazo.fechaVencimiento})` : ''}`
          : `Estado: ${exp.estado}`,
      date: c.fechaPericia,
      status:
        exp.estado === 'Diligenciado' || exp.estado === 'Elevado' || exp.estado === 'Archivado'
          ? 'done'
          : row.plazo.kind === 'overdue'
          ? 'warning'
          : 'active',
      targetModule: 'calendario',
      targetLabel: 'Ver en Calendario'
    });

    steps.push({
      title: exp.estado === 'Archivado' ? 'Elevación y Archivo Final' : 'Elevación / Entrega',
      subtitle:
        exp.estado === 'Elevado' || c.condicionElevacion === 'Entregado' || exp.estado === 'Archivado'
          ? `${exp.nroNotaElevacion ? `Nota: ${exp.nroNotaElevacion}` : 'Entregado'}${exp.personalRecibeAjeno ? ` • Recibió: ${exp.personalRecibeAjeno}` : ''}`
          : 'Aún pendiente de elevación o entrega.',
      date: exp.fechaElevacion || undefined,
      status:
        exp.estado === 'Elevado' || c.condicionElevacion === 'Entregado' || exp.estado === 'Archivado'
          ? 'done'
          : 'pending'
    });

    return steps;
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="p-3 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-md shrink-0">
            <Route className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Seguimiento de Expedientes
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Vista integral de trazabilidad de <strong>todas las causas</strong> (con oficio y sin oficio, con o sin informe técnico), sus etapas, plazos y estado de custodia.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TableColumnsSelector
            columns={SEGUIMIENTO_COLUMNS}
            orderedColumns={colCfg.orderedColumns}
            visibleKeys={colCfg.visibleKeys}
            onToggle={colCfg.toggleColumn}
            onMoveColumn={colCfg.moveColumn}
            onReorderColumns={colCfg.reorderColumns}
            onResetPrincipales={colCfg.setPrincipales}
            onShowAll={colCfg.showAll}
            isUsingPrincipales={colCfg.isUsingPrincipales}
          />
          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Reporte / Exportar</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={clearFilters}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 hover:border-blue-400 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total Causas
            </span>
            <Scale className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {kpis.total}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterTipoOficio('SIN_OFICIO');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 rounded-2xl p-3.5 hover:border-amber-400 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Sin Oficio
            </span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1 tabular-nums">
            {kpis.sinOficio}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterEtapa('EN_PERICIA');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/60 rounded-2xl p-3.5 hover:border-indigo-400 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              En Trámite / Pericia
            </span>
            <Clock className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-indigo-700 dark:text-indigo-300 mt-1 tabular-nums">
            {kpis.enTramitePericia}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterCustodia('PENDIENTE_ALERTA');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-3.5 hover:border-rose-400 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Custodia Pendiente
            </span>
            <ShieldCheck className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black text-rose-700 dark:text-rose-300 mt-1 tabular-nums">
            {kpis.custodiaAlerta}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterEtapa('ELEVADO_ENTREGADO');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-3.5 hover:border-emerald-400 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Elevados / Entreg.
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1 tabular-nums">
            {kpis.elevados}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterEtapa('ARCHIVADO');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 hover:border-slate-400 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Archivados
            </span>
            <Archive className="w-4 h-4 text-slate-500" />
          </div>
          <div className="text-2xl font-black text-slate-700 dark:text-slate-300 mt-1 tabular-nums">
            {kpis.archivados}
          </div>
        </button>
      </div>

      {/* Filters Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <Filter className="w-4 h-4 text-blue-600" />
              <span>Filtros de Seguimiento</span>
              {activeFiltersCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-mono">
                  {activeFiltersCount}
                </span>
              )}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 text-[11px] font-bold">
              {(
                [
                  { id: 'ALL', label: 'Todos' },
                  { id: 'CON_OFICIO', label: 'Con Oficio' },
                  { id: 'SIN_OFICIO', label: 'Sin Oficio' }
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterTipoOficio(opt.id)}
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    filterTipoOficio === opt.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 px-2 py-1"
              >
                <X className="w-3.5 h-3.5" />
                Limpiar
              </button>
            )}
          </div>
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por N° expediente, carátula, resumen, informe, elemento, IMEI..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={filterEtapa}
              onChange={(e) => setFilterEtapa(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Todas las etapas</option>
              {ETAPA_ORDER.map((id) => (
                <option key={id} value={id}>
                  {ETAPA_META[id].label}
                </option>
              ))}
            </select>

            <select
              value={filterEstado}
              onChange={(e) => setFilterEstado(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Todos los estados</option>
              <option value="Iniciado">Iniciado</option>
              <option value="En Trámite">En Trámite</option>
              <option value="Diligenciado">Diligenciado</option>
              <option value="Elevado">Elevado</option>
              <option value="Archivado">Archivado</option>
            </select>

            <select
              value={filterCustodia}
              onChange={(e) => setFilterCustodia(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Cualquier custodia</option>
              <option value="PENDIENTE_ALERTA">Con pendientes o rechazo</option>
              {CUSTODIA_ORDER.map((st) => (
                <option key={st} value={st}>
                  {CUSTODIA_META[st].label}
                </option>
              ))}
            </select>

            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Todos los años</option>
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              value={filterDependencia}
              onChange={(e) => setFilterDependencia(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Todas las dependencias</option>
              {dependenciaOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={filterPersonal}
              onChange={(e) => setFilterPersonal(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Todo el personal</option>
              {personalOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Info Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-900 dark:text-blue-200">
        <span className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>
            {canManageSeguimiento ? (
              <>
                Tenés permisos de <strong>Encargado de Seguimiento</strong>: hacé <strong>clic derecho</strong> sobre cualquier expediente para cambiar estado, registrar novedades, programar controles o activar alertas. Las acciones de custodia de elementos se gestionan en <strong>Informes Técnicos</strong>.
              </>
            ) : (
              <>
                Este módulo muestra el seguimiento completo en modo lectura. Para administrarlo se requiere el rol <strong>Encargado de Seguimiento</strong>. La custodia de elementos se gestiona únicamente desde <strong>Informes Técnicos</strong>.
              </>
            )}
          </span>
        </span>
        <button
          type="button"
          onClick={() => onNavigate('informes_tecnicos')}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0"
        >
          <span>Ir a Informes Técnicos</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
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

      {/* Empty State */}
      {viewPager.paginatedItems.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-2">
          <Inbox className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No se encontraron expedientes con los filtros actuales
          </div>
          <p className="text-xs text-slate-500">
            Ajuste los criterios de búsqueda o limpie los filtros para ver todas las causas.
          </p>
        </div>
      ) : viewPager.viewMode === 'tabla' ? (
        /* TABLE VIEW */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {colCfg.orderedVisibleColumns.map((col) => (
                    <th key={col.key} className="px-3 py-2.5 whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {viewPager.paginatedItems.map((row) => (
                  <tr
                    key={row.expediente.id || row.displayNro}
                    onClick={() => setSelectedRow(row)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openContextMenu(e.clientX, e.clientY, row);
                    }}
                    title="Clic derecho para opciones de seguimiento"
                    className={`cursor-pointer transition-colors hover:bg-blue-50/50 dark:hover:bg-slate-800/60 border-l-4 ${row.etapaMeta.borderClass}`}
                  >
                    {colCfg.orderedVisibleColumns.map((col) => (
                      <td key={col.key} className="px-3 py-2.5 align-middle">
                        {renderTableCell(row, col.key)}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRow(row);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-600 hover:text-white dark:bg-slate-800 dark:hover:bg-blue-600 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Ver seguimiento</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : viewPager.viewMode === 'lista' ? (
        /* LIST VIEW */
        <div className="space-y-2.5">
          {viewPager.paginatedItems.map((row) => (
            <div
              key={row.expediente.id || row.displayNro}
              onClick={() => setSelectedRow(row)}
              onContextMenu={(e) => {
                e.preventDefault();
                openContextMenu(e.clientX, e.clientY, row);
              }}
              title="Clic derecho para opciones de seguimiento"
              className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-l-4 ${row.etapaMeta.borderClass} rounded-2xl p-4 cursor-pointer hover:border-blue-400 transition-all shadow-xs`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-mono font-black text-sm ${
                        row.isSinOficio
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {row.displayNro}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${row.etapaMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${row.etapaMeta.dotClass}`} />
                      {row.etapaMeta.label}
                    </span>
                    {row.custom.informeTecnicoNro && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-bold">
                        IT N° {row.custom.informeTecnicoNro}
                      </span>
                    )}
                    {row.elementos.length > 0 && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${row.custodia.meta.badgeClass}`}
                      >
                        <Cpu className="w-3 h-3" />
                        {row.elementos.length} • {row.custodia.meta.shortLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 line-clamp-1">
                    {row.expediente.caratula || row.custom.resumen || 'Sin carátula / resumen'}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="w-3 h-3" />
                      {row.dependenciaLabel}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3 h-3" />
                      {row.responsablePrincipal}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {row.ultimoEventoTexto}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="w-28 hidden sm:block">
                    <div className="flex justify-between text-[10px] font-bold text-slate-400 mb-1">
                      <span>Avance</span>
                      <span>{row.progresoPct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${row.etapaMeta.dotClass}`}
                        style={{ width: `${row.progresoPct}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedRow(row);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Detalle</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : viewPager.viewMode === 'cuadricula' ? (
        /* GRID VIEW */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {viewPager.paginatedItems.map((row) => (
            <div
              key={row.expediente.id || row.displayNro}
              onClick={() => setSelectedRow(row)}
              onContextMenu={(e) => {
                e.preventDefault();
                openContextMenu(e.clientX, e.clientY, row);
              }}
              title="Clic derecho para opciones de seguimiento"
              className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-4 ${row.etapaMeta.borderClass.replace('border-l-', 'border-t-')} rounded-2xl p-4 cursor-pointer hover:border-blue-400 transition-all shadow-xs flex flex-col justify-between gap-3`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`font-mono font-black text-sm ${
                      row.isSinOficio
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {row.displayNro}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[9px] font-bold shrink-0 ${row.etapaMeta.badgeClass}`}
                  >
                    {row.etapaMeta.shortLabel}
                  </span>
                </div>

                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 line-clamp-2 min-h-[2rem]">
                  {row.expediente.caratula || row.custom.resumen || 'Sin carátula / resumen'}
                </p>

                <div className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="truncate flex items-center gap-1.5">
                    <Building2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{row.dependenciaLabel}</span>
                  </div>
                  <div className="truncate flex items-center gap-1.5">
                    <User className="w-3 h-3 shrink-0" />
                    <span className="truncate">{row.responsablePrincipal}</span>
                  </div>
                  <div className="truncate flex items-center gap-1.5">
                    <FileText className="w-3 h-3 shrink-0" />
                    <span className="truncate">{row.expediente.tipoRequerimiento || '—'}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold text-slate-500">
                    {row.elementos.length} elem.
                  </span>
                  {row.elementos.length > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded border font-bold ${row.custodia.meta.badgeClass}`}
                    >
                      {row.custodia.meta.shortLabel}
                    </span>
                  )}
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${row.etapaMeta.dotClass}`}
                    style={{ width: `${row.progresoPct}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* COMPACT VIEW */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 shadow-xs">
          {viewPager.paginatedItems.map((row) => (
            <div
              key={row.expediente.id || row.displayNro}
              onClick={() => setSelectedRow(row)}
              onContextMenu={(e) => {
                e.preventDefault();
                openContextMenu(e.clientX, e.clientY, row);
              }}
              title="Clic derecho para opciones de seguimiento"
              className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-800/60 border-l-4 ${row.etapaMeta.borderClass} text-xs`}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="font-mono font-bold text-slate-900 dark:text-white shrink-0 w-24 truncate">
                  {row.displayNro}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${row.etapaMeta.badgeClass}`}
                >
                  {row.etapaMeta.shortLabel}
                </span>
                <span className="truncate text-slate-700 dark:text-slate-200 font-medium">
                  {row.expediente.caratula || row.custom.resumen || '—'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-[10px] text-slate-500">
                <span className="hidden md:inline truncate max-w-[140px]">
                  {row.dependenciaLabel}
                </span>
                <span className="font-mono">{row.elementos.length} el.</span>
                {row.elementos.length > 0 && (
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${row.custodia.meta.dotClass}`}
                    title={`Custodia: ${row.custodia.meta.label}`}
                  />
                )}
                <Eye className="w-3.5 h-3.5 text-blue-600" />
              </div>
            </div>
          ))}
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

      {/* Detail Timeline Modal */}
      {selectedRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-4">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-black text-lg text-slate-900 dark:text-white">
                    {selectedRow.displayNro}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${selectedRow.etapaMeta.badgeClass}`}
                  >
                    {selectedRow.etapaMeta.label}
                  </span>
                  {selectedRow.custom.informeTecnicoNro && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200 text-[11px] font-mono font-bold">
                      IT N° {selectedRow.custom.informeTecnicoNro}
                    </span>
                  )}
                </div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {selectedRow.expediente.caratula || selectedRow.custom.resumen || 'Sin carátula / resumen'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-6 flex-1">
              {/* Quick navigation links */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedRow.isSinOficio ? 'sin_oficio' : 'expedientes';
                    setSelectedRow(null);
                    onNavigate(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{selectedRow.isSinOficio ? 'Causas sin Oficio' : 'Expedientes'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRow(null);
                    onNavigate('informes_tecnicos');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Informes Técnicos (Custodia)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRow(null);
                    onNavigate('elementos');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800 text-xs font-bold"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>Elementos Peritados</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRow(null);
                    onNavigate('calendario');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-bold"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Calendario</span>
                </button>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Dependencia</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {selectedRow.dependenciaLabel}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Juzgado</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {selectedRow.expediente.juzgado || '—'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Requerimiento</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {selectedRow.expediente.tipoRequerimiento || '—'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Responsable</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {selectedRow.responsablePrincipal}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Estado General</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {selectedRow.expediente.estado} • {selectedRow.expediente.prioridad}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Plazo / Vto.</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {selectedRow.plazo.label}
                    {selectedRow.plazo.fechaVencimiento
                      ? ` (${selectedRow.plazo.fechaVencimiento})`
                      : ''}
                  </div>
                </div>
              </div>

              {/* Timeline Stepper */}
              <div className="space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Route className="w-4 h-4 text-blue-600" />
                  <span>Línea de Tiempo y Etapas del Expediente</span>
                </h3>
                <div className="space-y-2.5">
                  {buildTimeline(selectedRow).map((step, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-3 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                    >
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 mt-0.5 ${
                          step.status === 'done'
                            ? 'bg-emerald-500 text-white'
                            : step.status === 'warning'
                            ? 'bg-amber-500 text-white'
                            : step.status === 'active'
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {idx + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {step.title}
                          </span>
                          {step.date && (
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {step.date}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {step.subtitle}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Linked Elements */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-cyan-600" />
                  <span>Elementos Secuestrados / Peritados ({selectedRow.elementos.length})</span>
                </h3>
                {selectedRow.elementos.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    No hay elementos registrados para este expediente.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedRow.elementos.map((el) => {
                      const cm = getCustodiaMeta(el.custodiaEstado);
                      return (
                        <div
                          key={el.id}
                          className={`p-3 rounded-xl border border-slate-200 dark:border-slate-800 ${cm.borderLeftClass} bg-slate-50/70 dark:bg-slate-800/40 text-xs space-y-1`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white truncate">
                              {el.elemento} {el.marca} {el.modelo}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${cm.badgeClass}`}>
                              {cm.shortLabel}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
                            {el.serie && <span>S/N: {el.serie}</span>}
                            {el.imei && <span>IMEI: {el.imei}</span>}
                            <span>Pericia: {el.estadoPericia || 'Pendiente'}</span>
                          </div>
                          {(el.custodiaUsuarioNombre || el.custodiaDepositoUbicacion) && (
                            <div className="text-[10px] text-slate-600 dark:text-slate-300">
                              {el.custodiaUsuarioNombre && `Custodio: ${el.custodiaUsuarioNombre}`}
                              {el.custodiaDepositoUbicacion && ` • Depósito: ${el.custodiaDepositoUbicacion}`}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Read-only Custody Movement History */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <History className="w-4 h-4 text-violet-600" />
                    <span>Historial de Cadena de Custodia (Solo lectura)</span>
                  </h3>
                </div>
                {loadingHistorial ? (
                  <p className="text-xs text-slate-400">Cargando movimientos…</p>
                ) : custodiaHistorial.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    Aún no se registraron movimientos de custodia para este expediente.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {custodiaHistorial.map((mov) => {
                      const evMeta = EVENTO_CUSTODIA_META[mov.tipoEvento] || {
                        label: mov.tipoEvento,
                        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300'
                      };
                      return (
                        <div
                          key={mov.id}
                          className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-[11px] flex flex-col gap-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${evMeta.badgeClass}`}
                            >
                              {evMeta.label}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {new Date(mov.createdAt).toLocaleString('es-AR')}
                            </span>
                          </div>
                          <div className="text-slate-700 dark:text-slate-200">
                            {mov.deUsuarioNombre && <span>De: <strong>{mov.deUsuarioNombre}</strong> → </span>}
                            {mov.aUsuarioNombre && <span>A: <strong>{mov.aUsuarioNombre}</strong></span>}
                            {mov.ubicacionDeposito && <span> • Depósito: <strong>{mov.ubicacionDeposito}</strong></span>}
                          </div>
                          {mov.observaciones && (
                            <div className="text-slate-500 italic">"{mov.observaciones}"</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Tracking Control & Notes History */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4 text-sky-600" />
                    <span>Novedades y Control de Seguimiento</span>
                  </h3>
                  {canManageSeguimiento && (
                    <button
                      type="button"
                      onClick={() => openSegActionModal('REGISTRAR_NOVEDAD', selectedRow)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>Nueva Novedad</span>
                    </button>
                  )}
                </div>

                {(selectedRow.custom.seguimientoResponsable ||
                  selectedRow.custom.seguimientoProximoPaso ||
                  selectedRow.custom.seguimientoFechaProximoControl ||
                  selectedRow.custom.seguimientoAlerta) && (
                  <div className="p-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 text-xs space-y-1">
                    {selectedRow.custom.seguimientoAlerta && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200 text-[10px] font-bold">
                        <Bell className="w-3 h-3" />
                        Alerta de seguimiento activa
                      </span>
                    )}
                    {selectedRow.custom.seguimientoResponsable && (
                      <div>Responsable de control: <strong>{selectedRow.custom.seguimientoResponsable}</strong></div>
                    )}
                    {selectedRow.custom.seguimientoProximoPaso && (
                      <div>Próximo paso: <strong>{selectedRow.custom.seguimientoProximoPaso}</strong></div>
                    )}
                    {selectedRow.custom.seguimientoFechaProximoControl && (
                      <div className="font-mono">Fecha próximo control: <strong>{selectedRow.custom.seguimientoFechaProximoControl}</strong></div>
                    )}
                  </div>
                )}

                {Array.isArray(selectedRow.custom.seguimientoNotas) && selectedRow.custom.seguimientoNotas.length > 0 ? (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {selectedRow.custom.seguimientoNotas.map((nota) => (
                      <div
                        key={nota.id}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-[11px] space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-200 text-[10px] font-bold">
                            {nota.tipo}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">{nota.fecha}</span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-200">{nota.texto}</p>
                        <div className="text-[10px] text-slate-400">Por: {nota.autor}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">
                    Sin novedades de seguimiento registradas todavía.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Configurable Report Modal */}
      <ConfigurableReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        title="Reporte de Seguimiento de Expedientes"
        subtitle={`Total de causas incluidas: ${filteredRows.length}`}
        filenameBase="seguimiento_expedientes"
        sheetName="Seguimiento"
        config={institutionalConfig}
        fields={reportFields}
        rows={reportRows}
        chartSummary={chartSummary}
      />
      {/* Context Menu (Botón Derecho: Administración de Seguimiento) */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="fixed z-60 w-[300px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl py-1.5 text-xs select-none"
        >
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold font-mono text-slate-900 dark:text-white truncate">
                {contextMenu.row.displayNro}
              </p>
              <p className="text-[10px] text-slate-500 truncate">{contextMenu.row.etapaMeta.label}</p>
            </div>
            <button type="button" onClick={() => setContextMenu(null)} className="p-1 text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {canManageSeguimiento && (
            <div className="py-1 border-b border-slate-100 dark:border-slate-800">
              <div className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                Administrar Seguimiento
              </div>
              <button
                type="button"
                onClick={() => openSegActionModal('REGISTRAR_NOVEDAD', contextMenu.row)}
                className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/40"
              >
                <MessageSquarePlus className="w-4 h-4 text-sky-600 shrink-0" />
                <span>Registrar Novedad de Seguimiento</span>
              </button>
              <button
                type="button"
                onClick={() => openSegActionModal('ACTUALIZAR_ESTADO', contextMenu.row)}
                className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
              >
                <Edit3 className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Cambiar Estado / Prioridad</span>
              </button>
              <button
                type="button"
                onClick={() => openSegActionModal('ASIGNAR_CONTROL', contextMenu.row)}
                className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40"
              >
                <ClipboardList className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Programar Próximo Control / Resp.</span>
              </button>
              <button
                type="button"
                onClick={() => openSegActionModal('TOGGLE_ALERTA', contextMenu.row)}
                className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                {contextMenu.row.custom.seguimientoAlerta ? (
                  <>
                    <BellOff className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Desactivar Alerta de Seguimiento</span>
                  </>
                ) : (
                  <>
                    <Bell className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Activar Alerta de Seguimiento</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="py-1">
            <button
              type="button"
              onClick={() => {
                const r = contextMenu.row;
                setContextMenu(null);
                setSelectedRow(r);
              }}
              className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Eye className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Ver Línea de Tiempo Completa</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                onNavigate('informes_tecnicos');
              }}
              className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Ir a Informes Técnicos (Custodia)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const target = contextMenu.row.isSinOficio ? 'sin_oficio' : 'expedientes';
                setContextMenu(null);
                onNavigate(target);
              }}
              className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ExternalLink className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>{contextMenu.row.isSinOficio ? 'Ir a Causas sin Oficio' : 'Ir a Expedientes'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Seguimiento Action Modal */}
      {segModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            noValidate
            onSubmit={handleSubmitSegAction}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4 my-6"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {segModal.accion === 'REGISTRAR_NOVEDAD'
                    ? 'Registrar Novedad de Seguimiento'
                    : segModal.accion === 'ACTUALIZAR_ESTADO'
                    ? 'Cambiar Estado y Prioridad'
                    : segModal.accion === 'ASIGNAR_CONTROL'
                    ? 'Programar Control de Seguimiento'
                    : segAlerta
                    ? 'Activar Alerta de Seguimiento'
                    : 'Desactivar Alerta de Seguimiento'}
                </h3>
                <p className="text-[11px] font-mono text-sky-600 dark:text-sky-400 mt-0.5">
                  {segModal.row.displayNro} — {segModal.row.expediente.caratula || segModal.row.custom.resumen || 'Sin carátula'}
                </p>
              </div>
              <button type="button" onClick={() => setSegModal(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {segModal.accion === 'ACTUALIZAR_ESTADO' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Estado del Expediente
                  </label>
                  <select
                    value={segEstado}
                    onChange={(e) => setSegEstado(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Iniciado">Iniciado</option>
                    <option value="En Trámite">En Trámite</option>
                    <option value="Diligenciado">Diligenciado</option>
                    <option value="Elevado">Elevado</option>
                    <option value="Archivado">Archivado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Prioridad
                  </label>
                  <select
                    value={segPrioridad}
                    onChange={(e) => setSegPrioridad(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Urgente">Urgente</option>
                    <option value="Muy Urgente">Muy Urgente</option>
                  </select>
                </div>
              </div>
            )}

            {segModal.accion === 'ASIGNAR_CONTROL' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Responsable de Seguimiento / Control
                  </label>
                  <input
                    type="text"
                    value={segResponsable}
                    onChange={(e) => setSegResponsable(e.target.value)}
                    placeholder="Personal encargado del control"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Próximo Paso / Diligencia Pendiente
                  </label>
                  <input
                    type="text"
                    value={segProximoPaso}
                    onChange={(e) => setSegProximoPaso(e.target.value)}
                    placeholder="Ej. Reclamar clave / Coordinar entrega en Juzgado"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Fecha Próximo Control
                    </label>
                    <input
                      type="text"
                      value={segFechaControl}
                      onChange={(e) => setSegFechaControl(e.target.value)}
                      placeholder="DD/MM/AAAA"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Prioridad
                    </label>
                    <select
                      value={segPrioridad}
                      onChange={(e) => setSegPrioridad(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="Normal">Normal</option>
                      <option value="Urgente">Urgente</option>
                      <option value="Muy Urgente">Muy Urgente</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={segAlerta}
                    onChange={(e) => setSegAlerta(e.target.checked)}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  <span>Mantener alerta visual activa sobre este expediente</span>
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {segModal.accion === 'REGISTRAR_NOVEDAD' ? 'Detalle de la Novedad *' : 'Observaciones / Motivo'}
              </label>
              <textarea
                rows={3}
                value={segNota}
                onChange={(e) => setSegNota(e.target.value)}
                required={segModal.accion === 'REGISTRAR_NOVEDAD'}
                placeholder="Registre el avance, observación o motivo del cambio..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            {segModal.accion !== 'REGISTRAR_NOVEDAD' && (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={segNotify}
                  onChange={(e) => setSegNotify(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                <span>Generar aviso en Notificaciones del Sistema</span>
              </label>
            )}

            {segError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {segError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSegModal(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={segSaving}
                className="px-5 py-2 text-xs font-bold text-white rounded-xl bg-sky-600 hover:bg-sky-700 shadow-md disabled:opacity-50"
              >
                {segSaving ? 'Guardando...' : 'Guardar Seguimiento'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
