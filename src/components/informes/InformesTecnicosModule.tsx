import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  FileCheck2,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  UserCog,
  Calendar,
  Cpu,
  Send,
  Printer,
  MoreVertical,
  ClipboardCheck,
  ExternalLink,
  ShieldAlert,
  FileSpreadsheet,
  X,
  Lock,
  Archive,
  History,
  UserCheck,
  XCircle,
  PackageOpen,
  Scale,
  Undo2
} from 'lucide-react';
import {
  Expediente,
  ExpedienteCustomFields,
  ElementoPeritado,
  Personal,
  DynamicCatalog,
  InstitutionalConfig,
  InformeTecnicoSerie,
  EstadoCustodiaElemento,
  SisPolUser
} from '../../types/sgp';
import { usePermissions } from '../../context/PermissionsContext';
import { INFORME_TECNICO_SERIES, getInformeTecnicoSerie } from '../../utils/informeTecnicoHelper';
import { getExpedienteDeadlineStatus } from '../../utils/deadlineHelper';
import { sgpManager } from '../../db/dexieDb';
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
  FechaPericiaModal,
  DesignarInformePersonalModal,
  AgregarElementosModal,
  ElementoResultadosModal,
  ElevarInformeModal,
  InformeEntregadoModal
} from '../expedientes/ExpedienteAccionesModals';
import { ExpedienteReciboPdfModal } from '../expedientes/ExpedienteReciboPdfModal';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import {
  generateExpedienteCasoReportDoc,
  ExpedienteReciboFieldsConfig,
  DEFAULT_RECIBO_FIELDS_CONFIG,
  SgpPaperSize,
  SgpOrientation
} from '../../utils/sgpPdfGenerator';
import {
  summarizeGroupCustodia,
  GroupCustodiaSummary
} from '../../utils/custodiaHelper';
import {
  CustodiaColorLegend,
  CustodiaAccionModal,
  CustodiaHistorialModal,
  CustodiaModalAction
} from '../custodia/CustodiaModals';

const INFORMES_COLUMNS: TableColumnDef[] = [
  { key: 'informeNro', label: 'N° Inf. Técnico', defaultVisible: true },
  { key: 'causa', label: 'Expediente / Causa', defaultVisible: true },
  { key: 'caratula', label: 'Carátula / Requerimiento', defaultVisible: true },
  { key: 'personal', label: 'Perito / Operadores', defaultVisible: true },
  { key: 'fechaPericia', label: 'Fecha Pericia', defaultVisible: true },
  { key: 'elementos', label: 'Elementos Peritados', defaultVisible: true },
  { key: 'custodia', label: 'Custodia / Seguimiento', defaultVisible: true },
  { key: 'estado', label: 'Entrega / Semáforo', defaultVisible: true },
  { key: 'dependencia', label: 'Dependencia / Juzgado', defaultVisible: false },
  { key: 'elevacion', label: 'Datos de Elevación', defaultVisible: false }
];

const INFORMES_REPORT_FIELDS: ConfigurableReportField[] = [
  { key: 'informeNro', label: 'N° Informe Técnico', defaultVisible: true },
  { key: 'serie', label: 'Serie de Informe', defaultVisible: true },
  { key: 'anio', label: 'Año', defaultVisible: true },
  { key: 'causa', label: 'Expediente / Causa', defaultVisible: true },
  { key: 'caratula', label: 'Carátula', defaultVisible: true },
  { key: 'tipoRequerimiento', label: 'Tipo de Requerimiento', defaultVisible: true },
  { key: 'perito', label: 'Perito / Responsable', defaultVisible: true },
  { key: 'operadores', label: 'Operadores', defaultVisible: true },
  { key: 'fechaPericia', label: 'Fecha de Pericia', defaultVisible: true },
  { key: 'elementos', label: 'Elementos Peritados', defaultVisible: true },
  { key: 'custodiaEstado', label: 'Estado de Custodia', defaultVisible: true },
  { key: 'custodiaResponsable', label: 'Custodio / Depósito', defaultVisible: true },
  { key: 'estadoEntrega', label: 'Estado de Entrega', defaultVisible: true },
  { key: 'semaforo', label: 'Semáforo de Plazo', defaultVisible: true },
  { key: 'dependencia', label: 'Dependencia Solicitante', defaultVisible: false },
  { key: 'juzgado', label: 'Juzgado Interviniente', defaultVisible: false },
  { key: 'fechaElevacion', label: 'Fecha Elevación / Entrega', defaultVisible: false },
  { key: 'recibeAjeno', label: 'Personal que Recibe', defaultVisible: false }
];

interface InformeTecnicoRecord {
  key: string;
  informeNro: string;
  hasAssignedNro: boolean;
  serie: InformeTecnicoSerie | null;
  serieLabel: string;
  anio: string;
  expediente: Expediente | null;
  isFaltaOficio: boolean;
  isPPI: boolean;
  causaLabel: string;
  caratula: string;
  tipoRequerimiento: string;
  juzgado: string;
  dependencia: string;
  perito: string;
  operadores: string[];
  fechaPericia: string;
  linkedElementos: ElementoPeritado[];
  elementosCount: number;
  elementosResumen: string;
  isEntregado: boolean;
  estadoEntregaLabel: string;
  fechaElevacion: string;
  horaElevacion: string;
  recibeAjeno: string;
  nroNotaElevacion: string;
  deadlineKind: 'completed' | 'overdue' | 'upcoming' | 'ontime' | 'none';
  deadlineLabel: string;
  custodia: GroupCustodiaSummary;
}

function parseCustomSafe(jsonStr?: string): ExpedienteCustomFields {
  if (!jsonStr) return {};
  try {
    return JSON.parse(jsonStr) || {};
  } catch {
    return {};
  }
}

interface InformesTecnicosModuleProps {
  expedientes: Expediente[];
  elementosPeritados: ElementoPeritado[];
  personalList: Personal[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  currentUser?: SisPolUser;
  onRefresh: () => void;
  onNavigate?: (module: string) => void;
}

export const InformesTecnicosModule: React.FC<InformesTecnicosModuleProps> = ({
  expedientes = [],
  elementosPeritados = [],
  personalList = [],
  catalogs = [],
  institutionalConfig,
  currentUser,
  onRefresh,
  onNavigate
}) => {
  const perms = usePermissions();
  const colCfg = useTableColumns('informes_tecnicos', INFORMES_COLUMNS);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterSerie, setFilterSerie] = useState<string>('');
  const [filterEntrega, setFilterEntrega] = useState<'ALL' | 'PENDIENTE' | 'ENTREGADO'>('ALL');
  const [filterSemaforo, setFilterSemaforo] = useState<'ALL' | 'VENCIDO' | 'PROXIMO'>('ALL');
  const [filterCustodia, setFilterCustodia] = useState<string>('');
  const [filterAnio, setFilterAnio] = useState('');
  const [filterOperador, setFilterOperador] = useState('');
  const [showFilters, setShowFilters] = useState(true);

  // Action Modals
  const [informePersonalExp, setInformePersonalExp] = useState<Expediente | null>(null);
  const [fechaPericiaExp, setFechaPericiaExp] = useState<Expediente | null>(null);
  const [elementosExp, setElementosExp] = useState<Expediente | null>(null);
  const [elementoResultadosExp, setElementoResultadosExp] = useState<Expediente | null>(null);
  const [informeEntregadoExp, setInformeEntregadoExp] = useState<Expediente | null>(null);
  const [elevarExp, setElevarExp] = useState<Expediente | null>(null);

  // Custody Tracking Modals
  const [custodiaModal, setCustodiaModal] = useState<{
    accion: CustodiaModalAction;
    record: InformeTecnicoRecord;
  } | null>(null);
  const [historialModal, setHistorialModal] = useState<InformeTecnicoRecord | null>(null);

  // Report & PDF Preview Modals
  const [isReportOpen, setIsReportOpen] = useState(false);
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

  // Context Menu
  const [contextMenu, setContextMenu] = useState<{
    record: InformeTecnicoRecord;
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

  const openAccionesMenu = (clientX: number, clientY: number, record: InformeTecnicoRecord) => {
    const menuWidth = 304;
    const menuHeight = 560;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const x = Math.max(8, Math.min(clientX, vw - menuWidth - 12));
    const y = Math.max(8, Math.min(clientY, vh - menuHeight - 12));
    setContextMenu({ record, x, y });
  };

  const diasParaInformeDefault = institutionalConfig?.diasParaInforme ?? 10;
  const diasAlertaProximo = institutionalConfig?.diasAlertaProximo ?? 3;

  // Consolidate all Informes Técnicos across expedientes & elementosPeritados
  const allInformes = useMemo<InformeTecnicoRecord[]>(() => {
    const records: InformeTecnicoRecord[] = [];
    const matchedElementIds = new Set<number>();

    for (const exp of expedientes) {
      const custom = parseCustomSafe(exp.customFieldsJson);
      const linked = exp.id ? elementosPeritados.filter((el) => el.expedienteId === exp.id) : [];
      const detectedSerie = custom.informeTecnicoSerie || getInformeTecnicoSerie(exp.tipoRequerimiento);
      const elemWithInf = linked.find((el) => Boolean(String(el.informeTecnicoNro || '').trim()));
      const rawNro = String(custom.informeTecnicoNro || elemWithInf?.informeTecnicoNro || '').trim();

      // Include if it has an informe number OR requires an Informe Técnico series OR has linked elements with informe
      if (!rawNro && !detectedSerie && !elemWithInf) {
        continue;
      }

      linked.forEach((el) => {
        if (el.id) matchedElementIds.add(el.id);
      });

      const serie = detectedSerie || (rawNro ? 'ESCALAMIENTO' : null);
      const serieLabel = serie ? INFORME_TECNICO_SERIES[serie].shortLabel : 'General';
      const isFaltaOficio = Boolean(custom.isFaltaOficio);
      const isPPI = Boolean(custom.isPPI);

      const causaLabel = isFaltaOficio
        ? exp.nroExpediente
          ? `Sin Oficio (FO-${exp.nroExpediente})`
          : `Causa Sin Oficio${exp.id ? ` #${exp.id}` : ''}`
        : `Expte. N° ${exp.nroExpediente}/${exp.anio}`;

      const perito =
        String(custom.personalDiligenciamiento || custom.personalACargo || exp.personalAsignado || '').trim() ||
        String(linked.find((e) => e.personalDiligenciamiento)?.personalDiligenciamiento || '').trim() ||
        'Sin designar';

      const opSet = new Set<string>();
      linked.forEach((el) => {
        if (el.operador && el.operador.trim()) opSet.add(el.operador.trim());
      });

      const fechaPericia =
        String(custom.fechaPericia || '').trim() ||
        String(linked.find((el) => el.fechaPericia)?.fechaPericia || '').trim() ||
        '';

      const isEntregado = custom.condicionElevacion === 'Entregado' || exp.estado === 'Elevado';
      const estadoEntregaLabel = isEntregado
        ? custom.condicionElevacion === 'Entregado' && exp.estado !== 'Elevado'
          ? 'Informe Entregado'
          : 'Elevado / Entregado'
        : exp.estado || 'En Confección';

      const dl = getExpedienteDeadlineStatus(exp, diasParaInformeDefault, diasAlertaProximo);

      const elementosResumen =
        linked.length > 0
          ? linked
              .slice(0, 3)
              .map((el) => `${el.elemento}${el.marca ? ` ${el.marca}` : ''}${el.modelo ? ` ${el.modelo}` : ''}`.trim())
              .join(', ') + (linked.length > 3 ? ` (+${linked.length - 3})` : '')
          : 'Sin elementos cargados';

      records.push({
        key: `exp-${exp.id ?? exp.nroExpediente}`,
        informeNro: rawNro ? `${rawNro}/${exp.anio}` : 'Sin designar',
        hasAssignedNro: Boolean(rawNro),
        serie,
        serieLabel,
        anio: String(exp.anio || new Date().getFullYear()),
        expediente: exp,
        isFaltaOficio,
        isPPI,
        causaLabel,
        caratula: exp.caratula || custom.resumen || 'Sin carátula',
        tipoRequerimiento: exp.tipoRequerimiento || '-',
        juzgado: exp.juzgado || '-',
        dependencia: exp.dependenciaSolicitante || custom.dependenciaSolicitante || '-',
        perito,
        operadores: Array.from(opSet),
        fechaPericia,
        linkedElementos: linked,
        elementosCount: linked.length,
        elementosResumen,
        isEntregado,
        estadoEntregaLabel,
        fechaElevacion: exp.fechaElevacion || '',
        horaElevacion: custom.horaElevacion || exp.horaElevacion || '',
        recibeAjeno: custom.personalRecibeAjeno || exp.personalRecibeAjeno || '',
        nroNotaElevacion: exp.nroNotaElevacion || '',
        deadlineKind: isEntregado ? 'completed' : dl.kind,
        deadlineLabel: isEntregado ? 'Entregado' : dl.label,
        custodia: summarizeGroupCustodia(linked, currentUser?.id)
      });
    }

    // Standalone elementos that carry informeTecnicoNro without a matching parent expediente
    for (const el of elementosPeritados) {
      if (el.id && matchedElementIds.has(el.id)) continue;
      const nro = String(el.informeTecnicoNro || '').trim();
      if (!nro) continue;

      const isEntregado = el.estadoPericia === 'Entregado';
      records.push({
        key: `el-${el.id ?? nro}`,
        informeNro: `${nro}/${el.anio || new Date().getFullYear()}`,
        hasAssignedNro: true,
        serie: null,
        serieLabel: 'Elemento Directo',
        anio: String(el.anio || new Date().getFullYear()),
        expediente: null,
        isFaltaOficio: false,
        isPPI: false,
        causaLabel: el.expedienteNro ? `Expte. N° ${el.expedienteNro}/${el.anio}` : 'Sin Expte. vinculado',
        caratula: el.caratula || `${el.elemento} ${el.marca} ${el.modelo}`.trim(),
        tipoRequerimiento: el.tareaRealizada || 'Pericia Informática',
        juzgado: '-',
        dependencia: '-',
        perito: el.personalDiligenciamiento || 'Sin designar',
        operadores: el.operador ? [el.operador] : [],
        fechaPericia: el.fechaPericia || '',
        linkedElementos: [el],
        elementosCount: 1,
        elementosResumen: `${el.elemento} ${el.marca || ''} ${el.modelo || ''}`.trim(),
        isEntregado,
        estadoEntregaLabel: el.estadoPericia || 'Pendiente',
        fechaElevacion: '',
        horaElevacion: '',
        recibeAjeno: '',
        nroNotaElevacion: '',
        deadlineKind: isEntregado ? 'completed' : 'none',
        deadlineLabel: isEntregado ? 'Entregado' : el.estadoPericia || 'Sin plazo',
        custodia: summarizeGroupCustodia([el], currentUser?.id)
      });
    }

    return records.sort((a, b) => {
      if (a.isEntregado !== b.isEntregado) return a.isEntregado ? 1 : -1;
      return b.anio.localeCompare(a.anio) || b.informeNro.localeCompare(a.informeNro);
    });
  }, [expedientes, elementosPeritados, diasParaInformeDefault, diasAlertaProximo, currentUser?.id]);

  // Available options for filters
  const aniosOptions = useMemo(
    () => Array.from(new Set(allInformes.map((r) => r.anio).filter(Boolean))).sort().reverse(),
    [allInformes]
  );

  const operadoresOptions = useMemo(() => {
    const set = new Set<string>();
    allInformes.forEach((r) => {
      if (r.perito && r.perito !== 'Sin designar') set.add(r.perito);
      r.operadores.forEach((o) => set.add(o));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allInformes]);

  const filteredInformes = useMemo(() => {
    return allInformes.filter((r) => {
      if (filterSerie && r.serie !== filterSerie) return false;
      if (filterEntrega === 'PENDIENTE' && r.isEntregado) return false;
      if (filterEntrega === 'ENTREGADO' && !r.isEntregado) return false;
      if (filterSemaforo === 'VENCIDO' && r.deadlineKind !== 'overdue') return false;
      if (filterSemaforo === 'PROXIMO' && r.deadlineKind !== 'upcoming') return false;
      if (filterCustodia && r.custodia.estado !== filterCustodia) return false;
      if (filterAnio && r.anio !== filterAnio) return false;
      if (filterOperador && r.perito !== filterOperador && !r.operadores.includes(filterOperador)) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const hay = [
          r.informeNro,
          r.causaLabel,
          r.caratula,
          r.tipoRequerimiento,
          r.perito,
          ...r.operadores,
          r.dependencia,
          r.juzgado,
          r.elementosResumen,
          r.serieLabel,
          r.custodia.meta.label,
          ...r.custodia.holderNames,
          ...r.custodia.pendingNames,
          ...r.custodia.depositoLocations
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allInformes, filterSerie, filterEntrega, filterSemaforo, filterCustodia, filterAnio, filterOperador, searchTerm]);

  const custodiaCounts = useMemo(() => {
    const map: Partial<Record<EstadoCustodiaElemento, number>> = {
      EN_ESPERA_RECEPCION: 0,
      EN_PODER_PERITO: 0,
      TRANSFERIDO_PENDIENTE: 0,
      EN_DEPOSITO: 0,
      ELEVADO_JUZGADO: 0,
      DEVUELTO_SIN_PERITAR: 0,
      RECHAZADO: 0,
      SIN_ASIGNAR: 0
    };
    for (const r of allInformes) {
      map[r.custodia.estado] = (map[r.custodia.estado] || 0) + 1;
    }
    return map;
  }, [allInformes]);

  const kpis = useMemo(() => {
    const total = allInformes.length;
    const pendientes = allInformes.filter((r) => !r.isEntregado).length;
    const alertas = allInformes.filter((r) => !r.isEntregado && (r.deadlineKind === 'overdue' || r.deadlineKind === 'upcoming')).length;
    const entregados = allInformes.filter((r) => r.isEntregado).length;
    return { total, pendientes, alertas, entregados };
  }, [allInformes]);

  const viewPager = useViewModePagination('informes_tecnicos', filteredInformes, {
    defaultViewMode: 'tabla',
    defaultPageSize: 20
  });

  const activeFiltersCount = useMemo(() => {
    let c = 0;
    if (searchTerm.trim()) c++;
    if (filterSerie) c++;
    if (filterEntrega !== 'ALL') c++;
    if (filterSemaforo !== 'ALL') c++;
    if (filterCustodia) c++;
    if (filterAnio) c++;
    if (filterOperador) c++;
    return c;
  }, [searchTerm, filterSerie, filterEntrega, filterSemaforo, filterCustodia, filterAnio, filterOperador]);

  const clearFilters = () => {
    setSearchTerm('');
    setFilterSerie('');
    setFilterEntrega('ALL');
    setFilterSemaforo('ALL');
    setFilterCustodia('');
    setFilterAnio('');
    setFilterOperador('');
  };

  // Report rows & chart summary for ConfigurableReportModal
  const reportRows = useMemo(
    () =>
      filteredInformes.map((r) => ({
        informeNro: r.informeNro,
        serie: r.serieLabel,
        anio: r.anio,
        causa: r.causaLabel,
        caratula: r.caratula,
        tipoRequerimiento: r.tipoRequerimiento,
        perito: r.perito,
        operadores: r.operadores.join(', ') || '-',
        fechaPericia: r.fechaPericia || '-',
        elementos: r.elementosCount > 0 ? `${r.elementosCount} (${r.elementosResumen})` : '0',
        custodiaEstado: r.custodia.meta.label,
        custodiaResponsable:
          r.custodia.depositoLocations.length > 0
            ? `Depósito: ${r.custodia.depositoLocations.join(', ')}`
            : r.custodia.pendingNames.length > 0
            ? `Pend. aceptar: ${r.custodia.pendingNames.join(', ')}`
            : r.custodia.holderNames.join(', ') || '-',
        estadoEntrega: r.estadoEntregaLabel,
        semaforo: r.deadlineLabel,
        dependencia: r.dependencia,
        juzgado: r.juzgado,
        fechaElevacion: r.fechaElevacion ? `${r.fechaElevacion} ${r.horaElevacion}`.trim() : '-',
        recibeAjeno: r.recibeAjeno || '-'
      })),
    [filteredInformes]
  );

  const reportChartSummary = useMemo(() => {
    const entregados = filteredInformes.filter((r) => r.isEntregado).length;
    const vencidos = filteredInformes.filter((r) => !r.isEntregado && r.deadlineKind === 'overdue').length;
    const enCurso = Math.max(0, filteredInformes.length - entregados - vencidos);

    const bySerie = new Map<string, number>();
    filteredInformes.forEach((r) => {
      bySerie.set(r.serieLabel, (bySerie.get(r.serieLabel) || 0) + 1);
    });

    return {
      kpis: [
        { label: 'Total Informes en Reporte', value: filteredInformes.length },
        { label: 'Entregados / Elevados', value: entregados },
        { label: 'En Confección / Pendientes', value: filteredInformes.length - entregados },
        { label: 'Vencidos (Urgente)', value: vencidos }
      ],
      donutTitle: 'Estado de Entrega de Informes Técnicos',
      donutCenterLabel: 'INFORMES',
      donutItems: [
        { label: 'Entregados / Elevados', value: entregados, color: '#059669' },
        { label: 'En Confección', value: enCurso, color: '#2563EB' },
        { label: 'Vencidos', value: vencidos, color: '#DC2626' }
      ],
      barsTitle: 'Distribución por Serie / Tipo de Informe',
      barsItems: Array.from(bySerie.entries()).map(([label, value]) => ({
        label,
        value,
        color: '#4F46E5'
      }))
    };
  }, [filteredInformes]);

  const resolveAttachmentDataUrl = async (uri?: string): Promise<string | undefined> => {
    if (!uri) return undefined;
    if (uri.startsWith('data:image')) return uri;
    if (uri.startsWith('app_attachment://')) {
      const dataUrl = await sgpManager.getAttachment(uri);
      return dataUrl && dataUrl.startsWith('data:image') ? dataUrl : undefined;
    }
    return undefined;
  };

  const handleGenerateCasoPdfWithOptions = async (
    exp: Expediente,
    fieldsConfig: ExpedienteReciboFieldsConfig = DEFAULT_RECIBO_FIELDS_CONFIG,
    paperSize: SgpPaperSize = 'a4',
    orientation: SgpOrientation = 'portrait'
  ) => {
    const custom = parseCustomSafe(exp.customFieldsJson);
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
      title: `Informe Técnico y Recibo — Expte. N° ${exp.nroExpediente || 'S/N'}/${exp.anio || ''}`,
      filename: `SISDIF_Informe_${safeNro}_${exp.anio || ''}.pdf`
    });
  };

  const renderCell = (colKey: string, r: InformeTecnicoRecord) => {
    switch (colKey) {
      case 'informeNro':
        return (
          <td key={colKey} className="py-3 px-4 whitespace-nowrap">
            <div className="flex flex-col gap-1">
              <span
                className={`font-mono font-bold tabular-nums text-xs px-2 py-0.5 rounded-md border w-fit ${
                  r.hasAssignedNro
                    ? r.serie
                      ? INFORME_TECNICO_SERIES[r.serie].badgeClass
                      : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                    : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                }`}
              >
                {r.hasAssignedNro ? `Inf. Téc. N° ${r.informeNro}` : 'Pendiente de N°'}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                {r.serieLabel}
              </span>
            </div>
          </td>
        );

      case 'causa':
        return (
          <td key={colKey} className="py-3 px-4 whitespace-nowrap">
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => onNavigate?.(r.isFaltaOficio ? 'sin_oficio' : 'expedientes')}
                className="inline-flex items-center gap-1 text-left font-bold font-mono text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                title={r.isFaltaOficio ? 'Abrir en Causas sin Oficio' : 'Abrir en Expedientes'}
              >
                <span>{r.causaLabel}</span>
                <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
              </button>
              <div className="flex items-center gap-1 flex-wrap">
                {r.isFaltaOficio && (
                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                    Sin Oficio
                  </span>
                )}
                {r.isPPI && (
                  <button
                    type="button"
                    onClick={() => onNavigate?.('ppi')}
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.2 rounded bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300 border border-sky-300 dark:border-sky-800"
                    title="Ver en Módulo Causas PPI"
                  >
                    <ShieldAlert className="w-2.5 h-2.5" />
                    <span>PPI</span>
                  </button>
                )}
              </div>
            </div>
          </td>
        );

      case 'caratula':
        return (
          <td key={colKey} className="py-3 px-4 max-w-xs">
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-blue-700 dark:text-blue-400 text-[11px]">
                {r.tipoRequerimiento}
              </span>
              <span className="text-slate-800 dark:text-slate-200 line-clamp-2" title={r.caratula}>
                {r.caratula}
              </span>
            </div>
          </td>
        );

      case 'personal':
        return (
          <td key={colKey} className="py-3 px-4 max-w-xs">
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {r.perito}
              </span>
              {r.operadores.length > 0 && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Operador: {r.operadores.join(', ')}
                </span>
              )}
            </div>
          </td>
        );

      case 'fechaPericia':
        return (
          <td key={colKey} className="py-3 px-4 whitespace-nowrap">
            {r.fechaPericia ? (
              <button
                type="button"
                onClick={() => onNavigate?.('calendario')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-mono text-[11px] font-bold hover:bg-blue-100 transition-colors"
                title="Ver en Calendario Pericial"
              >
                <Calendar className="w-3 h-3" />
                <span>{r.fechaPericia}</span>
              </button>
            ) : (
              <span className="text-[11px] text-slate-400 italic">Sin fecha</span>
            )}
          </td>
        );

      case 'elementos':
        return (
          <td key={colKey} className="py-3 px-4 max-w-xs">
            {r.elementosCount > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate?.('elementos')}
                className="flex flex-col items-start gap-0.5 text-left group"
                title="Abrir módulo Elementos Peritados"
              >
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800 text-[10px] font-bold group-hover:bg-cyan-100 transition-colors">
                  <Cpu className="w-3 h-3" />
                  <span>{r.elementosCount} elemento(s)</span>
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[210px]">
                  {r.elementosResumen}
                </span>
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">Sin elementos</span>
            )}
          </td>
        );

      case 'custodia': {
        const c = r.custodia;
        return (
          <td key={colKey} className="py-3 px-4 max-w-[230px]">
            <div className="flex flex-col gap-1">
              <span
                className={`inline-flex items-center gap-1.5 w-fit px-2 py-0.5 rounded-md border text-[10px] font-bold ${c.meta.badgeClass}`}
                title={c.meta.description}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${c.meta.dotClass}`} />
                <span>{c.meta.label}</span>
              </span>
              {c.pendingNames.length > 0 && (
                <span className="text-[10px] text-amber-800 dark:text-amber-300 font-semibold truncate">
                  Aguarda: {c.pendingNames.join(', ')}
                </span>
              )}
              {c.pendingNames.length === 0 && c.holderNames.length > 0 && (
                <span className="text-[10px] text-blue-700 dark:text-blue-300 font-medium truncate">
                  Tiene: {c.holderNames.join(', ')}
                </span>
              )}
              {c.depositoLocations.length > 0 && (
                <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-medium truncate" title={c.depositoLocations.join(', ')}>
                  {c.depositoLocations.join(', ')}
                </span>
              )}
              {c.pendingForCurrentUser.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCustodiaModal({ accion: 'ACEPTAR', record: r })}
                  className="inline-flex items-center gap-1 w-fit mt-0.5 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold shadow-xs"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Aceptar ({c.pendingForCurrentUser.length})</span>
                </button>
              )}
            </div>
          </td>
        );
      }

      case 'estado':
        return (
          <td key={colKey} className="py-3 px-4 whitespace-nowrap">
            <div className="flex flex-col gap-1">
              {r.isEntregado ? (
                <span className="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-[10px] font-bold">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{r.estadoEntregaLabel}</span>
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center w-fit px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-semibold">
                    {r.estadoEntregaLabel}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                      r.deadlineKind === 'overdue'
                        ? 'bg-red-100 text-red-700 border-red-300 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800'
                        : r.deadlineKind === 'upcoming'
                        ? 'bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-800'
                        : r.deadlineKind === 'ontime'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                        : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>{r.deadlineLabel}</span>
                  </span>
                </>
              )}
            </div>
          </td>
        );

      case 'dependencia':
        return (
          <td key={colKey} className="py-3 px-4 max-w-xs text-slate-700 dark:text-slate-300">
            <div className="flex flex-col text-[11px]">
              <span className="font-medium truncate" title={r.dependencia}>{r.dependencia}</span>
              <span className="text-slate-400 truncate" title={r.juzgado}>{r.juzgado}</span>
            </div>
          </td>
        );

      case 'elevacion':
        return (
          <td key={colKey} className="py-3 px-4 max-w-xs text-[11px]">
            {r.fechaElevacion || r.recibeAjeno ? (
              <div className="flex flex-col text-emerald-700 dark:text-emerald-300">
                <span className="font-mono font-bold">{r.fechaElevacion} {r.horaElevacion}</span>
                {r.recibeAjeno && <span className="truncate">Recibe: {r.recibeAjeno}</span>}
              </div>
            ) : (
              <span className="text-slate-400">-</span>
            )}
          </td>
        );

      default:
        return <td key={colKey} className="py-3 px-4">-</td>;
    }
  };

  return (
    <div className="space-y-5 pb-10">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 shrink-0">
            <FileCheck2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              Informes Técnicos Periciales
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Registro unificado de Informes Técnicos vinculados con Expedientes, Causas sin Oficio, Elementos Peritados y Calendario.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigate && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('expedientes')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <span>Expedientes</span>
                <ExternalLink className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('elementos')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <span>Elementos</span>
                <ExternalLink className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('calendario')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <span>Calendario</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </>
          )}

          {perms.canExport && (
            <button
              type="button"
              onClick={() => setIsReportOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Exportar Reporte</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Informes Técnicos</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">{kpis.total}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">En Confección / Pendientes</div>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">{kpis.pendientes}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">Vencidos / Próximos</div>
          <div className="text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-1">{kpis.alertas}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Entregados / Elevados</div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">{kpis.entregados}</div>
        </div>
      </div>

      {/* Color Discrimination Legend for Custody Tracking */}
      <CustodiaColorLegend
        counts={custodiaCounts}
        activeFilter={filterCustodia}
        onSelectFilter={setFilterCustodia}
      />

      {/* Filters & Column Config */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Filter className="w-3.5 h-3.5 text-blue-600" />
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
                onClick={clearFilters}
                className="text-slate-500 hover:text-slate-800 dark:hover:text-white font-semibold underline"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-slate-500">
              Mostrando <strong className="text-slate-800 dark:text-white font-mono">{filteredInformes.length}</strong> de <span className="font-mono">{allInformes.length}</span> informes
            </span>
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
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div className="relative sm:col-span-4">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por N° Informe, expediente, carátula, operador..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <select
                value={filterSerie}
                onChange={(e) => setFilterSerie(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="">Todas las Series</option>
                {Object.values(INFORME_TECNICO_SERIES).map((s) => (
                  <option key={s.serie} value={s.serie}>{s.shortLabel}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <select
                value={filterEntrega}
                onChange={(e) => setFilterEntrega(e.target.value as 'ALL' | 'PENDIENTE' | 'ENTREGADO')}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">Todos los Estados</option>
                <option value="PENDIENTE">En Confección / Pendientes</option>
                <option value="ENTREGADO">Entregados / Elevados</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <select
                value={filterSemaforo}
                onChange={(e) => setFilterSemaforo(e.target.value as 'ALL' | 'VENCIDO' | 'PROXIMO')}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">Todos los Plazos</option>
                <option value="VENCIDO">Vencidos</option>
                <option value="PROXIMO">Próximos a vencer</option>
              </select>
            </div>

            <div className="sm:col-span-1">
              <select
                value={filterOperador}
                onChange={(e) => setFilterOperador(e.target.value)}
                className="w-full px-2 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="">Perito</option>
                {operadoresOptions.map((op) => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-1">
              <select
                value={filterAnio}
                onChange={(e) => setFilterAnio(e.target.value)}
                className="w-full px-2 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              >
                <option value="">Año</option>
                {aniosOptions.map((a) => (
                  <option key={a} value={a}>{a}</option>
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

      {/* Main Content (Table / List / Grid / Compact) */}
      {filteredInformes.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs py-16 text-center space-y-2">
          <FileCheck2 className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            No se encontraron Informes Técnicos
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Los expedientes que requieran Informe Técnico o tengan un N° asignado aparecerán automáticamente aquí.
          </p>
        </div>
      ) : viewPager.viewMode === 'tabla' ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  {colCfg.orderedVisibleColumns.map((col) => (
                    <th key={col.key} className="py-3 px-4 whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                {viewPager.paginatedItems.map((r) => (
                  <tr
                    key={r.key}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openAccionesMenu(e.clientX, e.clientY, r);
                    }}
                    className={`transition-colors ${r.custodia.meta.borderLeftClass} ${r.custodia.meta.rowClass}`}
                    title="Clic derecho para seguimiento de custodia y acciones del informe"
                  >
                    {colCfg.orderedVisibleColumns.map((col) => renderCell(col.key, r))}

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {r.expediente ? (
                          <>
                            {perms.canEdit && (
                              <button
                                type="button"
                                onClick={() => setInformePersonalExp(r.expediente)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-lg"
                                title="Designar N° Informe Técnico y Personal"
                              >
                                <UserCog className="w-3.5 h-3.5" />
                                <span>{r.hasAssignedNro ? 'Editar N°' : 'Designar N°'}</span>
                              </button>
                            )}
                            {perms.canEdit && !r.isEntregado && (
                              <button
                                type="button"
                                onClick={() => setInformeEntregadoExp(r.expediente)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg"
                                title="Marcar Informe como Entregado"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Entregar</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                openAccionesMenu(rect.right - 270, rect.bottom + 4, r);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg"
                              title="Más acciones del Informe Técnico"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                              <span>Acciones</span>
                            </button>
                          </>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onNavigate?.('elementos')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 rounded-lg"
                            >
                              <span>Ver Elemento</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                openAccionesMenu(rect.right - 280, rect.bottom + 4, r);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : viewPager.viewMode === 'lista' ? (
        <div className="space-y-2.5">
          {viewPager.paginatedItems.map((r) => (
            <div
              key={r.key}
              onContextMenu={(e) => {
                e.preventDefault();
                openAccionesMenu(e.clientX, e.clientY, r);
              }}
              className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 ${r.custodia.meta.borderLeftClass} p-4 shadow-xs transition-colors ${r.custodia.meta.rowClass}`}
              title="Clic derecho para seguimiento de custodia y acciones"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-sm text-slate-900 dark:text-white">
                      {r.hasAssignedNro ? `Inf. Téc. N° ${r.informeNro}` : 'Sin N° Asignado'}
                    </span>
                    <span className="text-xs font-mono text-slate-500">{r.causaLabel}</span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${r.custodia.meta.badgeClass}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${r.custodia.meta.dotClass}`} />
                      {r.custodia.meta.label}
                    </span>
                    {r.isEntregado && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 text-[10px] font-bold">
                        Entregado
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                    {r.caratula || r.tipoRequerimiento || '—'}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                    <span>Perito: <strong className="text-slate-700 dark:text-slate-300">{r.perito || (r.operadores.length > 0 ? r.operadores.join(', ') : 'Sin asignar')}</strong></span>
                    <span>Elementos: <strong className="font-mono">{r.elementosCount}</strong></span>
                    {r.fechaPericia && <span>Pericia: <strong className="font-mono">{r.fechaPericia}</strong></span>}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {r.expediente && perms.canEdit && (
                    <button
                      type="button"
                      onClick={() => setInformePersonalExp(r.expediente)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-lg"
                    >
                      <UserCog className="w-3.5 h-3.5" />
                      <span>{r.hasAssignedNro ? 'Editar N°' : 'Designar'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      openAccionesMenu(rect.right - 280, rect.bottom + 4, r);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                    <span>Custodia / Acciones</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : viewPager.viewMode === 'cuadricula' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {viewPager.paginatedItems.map((r) => (
            <div
              key={r.key}
              onContextMenu={(e) => {
                e.preventDefault();
                openAccionesMenu(e.clientX, e.clientY, r);
              }}
              className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 ${r.custodia.meta.borderLeftClass} p-4 shadow-xs flex flex-col justify-between gap-3 ${r.custodia.meta.rowClass}`}
              title="Clic derecho para custodia y acciones"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-black text-sm text-slate-900 dark:text-white truncate">
                      {r.hasAssignedNro ? `IT N° ${r.informeNro}` : 'Sin N°'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">{r.causaLabel}</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      openAccionesMenu(rect.right - 280, rect.bottom + 4, r);
                    }}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    title="Custodia y Acciones"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 line-clamp-2 min-h-[2rem]">
                  {r.caratula || r.tipoRequerimiento || '—'}
                </p>
                <div className="text-[11px] text-slate-500 space-y-0.5">
                  <div className="truncate">Perito: <strong className="text-slate-700 dark:text-slate-300">{r.perito || (r.operadores.length > 0 ? r.operadores.join(', ') : 'Sin asignar')}</strong></div>
                  <div>Elementos: <strong className="font-mono">{r.elementosCount}</strong></div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold ${r.custodia.meta.badgeClass}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${r.custodia.meta.dotClass}`} />
                  {r.custodia.meta.shortLabel}
                </span>
                <span className={`text-[10px] font-bold ${r.isEntregado ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {r.isEntregado ? 'Entregado' : r.deadlineLabel || 'Pendiente'}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
          {viewPager.paginatedItems.map((r) => (
            <div
              key={r.key}
              onContextMenu={(e) => {
                e.preventDefault();
                openAccionesMenu(e.clientX, e.clientY, r);
              }}
              className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 text-xs ${r.custodia.meta.borderLeftClass} ${r.custodia.meta.rowClass}`}
              title="Clic derecho para custodia y acciones"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="font-mono font-bold text-slate-900 dark:text-white w-20 shrink-0 truncate">
                  {r.hasAssignedNro ? `IT ${r.informeNro}` : 'S/N'}
                </span>
                <span className="font-mono text-[11px] text-slate-500 w-24 shrink-0 truncate">
                  {r.causaLabel}
                </span>
                <span className="truncate text-slate-700 dark:text-slate-200">
                  {r.caratula || r.tipoRequerimiento || '—'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${r.custodia.meta.badgeClass}`}>
                  {r.custodia.meta.shortLabel}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    openAccionesMenu(rect.right - 280, rect.bottom + 4, r);
                  }}
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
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

      {/* Action Modals linked to parent Expediente */}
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
        canDelete={perms.canDelete}
        onClose={() => setElementosExp(null)}
        onSuccess={onRefresh}
        onNavigateToElementos={onNavigate ? () => onNavigate('elementos') : undefined}
      />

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
      />

      <InformeEntregadoModal
        expediente={informeEntregadoExp}
        onClose={() => setInformeEntregadoExp(null)}
        onSuccess={onRefresh}
      />

      <ElevarInformeModal
        expediente={elevarExp}
        onClose={() => setElevarExp(null)}
        onSuccess={onRefresh}
      />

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

      {pdfPreviewBlob && (
        <PdfPreviewModal
          isOpen={true}
          pdfBlob={pdfPreviewBlob.blob}
          title={pdfPreviewBlob.title}
          filename={pdfPreviewBlob.filename}
          paperSize={casoPdfContext?.paperSize}
          orientation={casoPdfContext?.orientation}
          onChangeFormat={(paperSize, orientation) => {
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
          }}
          onClose={() => {
            setPdfPreviewBlob(null);
            setCasoPdfContext(null);
          }}
        />
      )}

      {/* Configurable Report Modal */}
      <ConfigurableReportModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        title="Reporte de Informes Técnicos Periciales"
        subtitle={`Período / Filtro activo (${filteredInformes.length} informes)`}
        filenameBase="SISDIF_Informes_Tecnicos"
        sheetName="Informes Técnicos"
        config={institutionalConfig}
        fields={INFORMES_REPORT_FIELDS}
        rows={reportRows}
        chartSummary={reportChartSummary}
      />

      {/* Custody Modals */}
      {custodiaModal && (
        <CustodiaAccionModal
          isOpen={true}
          accion={custodiaModal.accion}
          elementos={custodiaModal.record.linkedElementos}
          expedienteId={custodiaModal.record.expediente?.id || null}
          informeTecnicoNro={custodiaModal.record.hasAssignedNro ? custodiaModal.record.informeNro : ''}
          titleContext={`${custodiaModal.record.hasAssignedNro ? `Inf. Téc. N° ${custodiaModal.record.informeNro}` : custodiaModal.record.causaLabel} — ${custodiaModal.record.causaLabel}`}
          defaultDestino={custodiaModal.record.juzgado || custodiaModal.record.dependencia}
          currentUserId={currentUser?.id}
          onClose={() => setCustodiaModal(null)}
          onSuccess={onRefresh}
        />
      )}

      {historialModal && (
        <CustodiaHistorialModal
          isOpen={true}
          title={`${historialModal.hasAssignedNro ? `Inf. Téc. N° ${historialModal.informeNro}` : historialModal.causaLabel} (${historialModal.elementosCount} elemento/s)`}
          expedienteId={historialModal.expediente?.id}
          elementoId={!historialModal.expediente ? historialModal.linkedElementos[0]?.id : undefined}
          elementosMap={Object.fromEntries(
            historialModal.linkedElementos.filter((e) => e.id).map((e) => [e.id!, e])
          )}
          onClose={() => setHistorialModal(null)}
        />
      )}

      {/* Context Menu (Botón Derecho: Custodia de Elementos + Acciones del Informe) */}
      {contextMenu && (() => {
        const rec = contextMenu.record;
        const exp = rec.expediente;
        const custom = exp ? parseCustomSafe(exp.customFieldsJson) : {};
        const hasFechaRecepcion = Boolean(
          (custom.fechaRecepcionElementos && String(custom.fechaRecepcionElementos).trim()) ||
          (custom.fechaRetiroElementos && String(custom.fechaRetiroElementos).trim())
        );
        const canAcceptOrReject =
          rec.linkedElementos.length > 0 &&
          (rec.custodia.pendingForCurrentUser.length > 0 ||
            (rec.custodia.hasPending && currentUser?.rol === 'superusuario'));
        const hasInDeposito = rec.custodia.byEstado.EN_DEPOSITO > 0;

        return (
          <div
            ref={contextMenuRef}
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
            className="fixed z-60 w-[304px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl py-1.5 text-xs select-none"
          >
            <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold font-mono text-slate-900 dark:text-white truncate">
                  {rec.hasAssignedNro ? `Inf. Téc. N° ${rec.informeNro}` : rec.causaLabel}
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`w-2 h-2 rounded-full ${rec.custodia.meta.dotClass}`} />
                  <p className="text-[10px] font-semibold text-slate-500 truncate">{rec.custodia.meta.label}</p>
                </div>
              </div>
              <button type="button" onClick={() => setContextMenu(null)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Sección: Seguimiento / Custodia de Elementos Secuestrados */}
            <div className="py-1 border-b border-slate-100 dark:border-slate-800">
              <div className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Seguimiento de Elementos ({rec.elementosCount})
              </div>

              {canAcceptOrReject && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      setCustodiaModal({ accion: 'ACEPTAR', record: rec });
                    }}
                    className="w-full px-3 py-2 flex items-center gap-2.5 text-left font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Aceptar Cargo y Recepción</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      setCustodiaModal({ accion: 'RECHAZAR', record: rec });
                    }}
                    className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Rechazar Cargo / Recepción</span>
                  </button>
                </>
              )}

              {!perms.readOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      setCustodiaModal({ accion: 'DESIGNACION', record: rec });
                    }}
                    className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                  >
                    <UserCheck className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Designar / Enviar para Aceptación</span>
                  </button>

                  <button
                    type="button"
                    disabled={rec.elementosCount === 0}
                    onClick={() => {
                      if (rec.elementosCount === 0) return;
                      setContextMenu(null);
                      setCustodiaModal({ accion: 'TRANSFERIR', record: rec });
                    }}
                    className={`w-full px-3 py-2 flex items-center gap-2.5 text-left ${
                      rec.elementosCount > 0
                        ? 'text-violet-800 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40'
                        : 'text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <Send className="w-4 h-4 text-violet-600 shrink-0" />
                    <span>Enviar Elementos a Otro Usuario</span>
                  </button>

                  <button
                    type="button"
                    disabled={rec.elementosCount === 0}
                    onClick={() => {
                      if (rec.elementosCount === 0) return;
                      setContextMenu(null);
                      setCustodiaModal({ accion: 'DEPOSITO', record: rec });
                    }}
                    className={`w-full px-3 py-2 flex items-center gap-2.5 text-left ${
                      rec.elementosCount > 0
                        ? 'text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        : 'text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <Archive className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Guardar en Depósito de Secuestro</span>
                  </button>

                  {hasInDeposito && (
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        setCustodiaModal({ accion: 'RETIRAR_DEPOSITO', record: rec });
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-cyan-800 dark:text-cyan-300 hover:bg-cyan-50 dark:hover:bg-cyan-950/40"
                    >
                      <PackageOpen className="w-4 h-4 text-cyan-600 shrink-0" />
                      <span>Retirar de Depósito de Secuestro</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={rec.elementosCount === 0}
                    onClick={() => {
                      if (rec.elementosCount === 0) return;
                      setContextMenu(null);
                      setCustodiaModal({ accion: 'ELEVAR_CON_SECUESTROS', record: rec });
                    }}
                    className={`w-full px-3 py-2 flex items-center gap-2.5 text-left ${
                      rec.elementosCount > 0
                        ? 'text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40'
                        : 'text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <Scale className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>Elevar Informe c/Secuestros (Juzgado/Dep.)</span>
                  </button>

                  <button
                    type="button"
                    disabled={rec.elementosCount === 0}
                    onClick={() => {
                      if (rec.elementosCount === 0) return;
                      setContextMenu(null);
                      setCustodiaModal({ accion: 'DEVOLVER_SIN_PERITAR', record: rec });
                    }}
                    className={`w-full px-3 py-2 flex items-center gap-2.5 text-left ${
                      rec.elementosCount > 0
                        ? 'text-orange-800 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/40'
                        : 'text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <Undo2 className="w-4 h-4 text-orange-600 shrink-0" />
                    <span>Devolver Elemento sin Peritar</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  setHistorialModal(rec);
                }}
                className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-slate-800"
              >
                <History className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Ver Historial de Custodia</span>
              </button>
            </div>

            {/* Sección: Acciones del Informe Técnico */}
            {exp && (
              <div className="py-1">
                {perms.canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        setInformePersonalExp(exp);
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-slate-800"
                    >
                      <UserCog className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>Designar N° Informe Técnico</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        setFechaPericiaExp(exp);
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800"
                    >
                      <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>Fecha de Pericia</span>
                    </button>

                    <button
                      type="button"
                      disabled={!hasFechaRecepcion}
                      onClick={() => {
                        if (!hasFechaRecepcion) return;
                        setContextMenu(null);
                        setElementosExp(exp);
                      }}
                      className={`w-full px-3 py-2 flex items-center gap-2.5 text-left ${
                        hasFechaRecepcion
                          ? 'text-slate-700 dark:text-slate-200 hover:bg-cyan-50 dark:hover:bg-slate-800'
                          : 'text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {hasFechaRecepcion ? <Cpu className="w-4 h-4 text-cyan-600 shrink-0" /> : <Lock className="w-4 h-4 shrink-0" />}
                      <span>Agregar / Ver Elementos ({rec.elementosCount})</span>
                    </button>

                    <button
                      type="button"
                      disabled={!hasFechaRecepcion}
                      onClick={() => {
                        if (!hasFechaRecepcion) return;
                        setContextMenu(null);
                        setElementoResultadosExp(exp);
                      }}
                      className={`w-full px-3 py-2 flex items-center gap-2.5 text-left ${
                        hasFechaRecepcion
                          ? 'text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800'
                          : 'text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {hasFechaRecepcion ? <ClipboardCheck className="w-4 h-4 text-emerald-600 shrink-0" /> : <Lock className="w-4 h-4 shrink-0" />}
                      <span>Cargar Resultados por Elemento</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        setInformeEntregadoExp(exp);
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{rec.isEntregado ? 'Informe Entregado ✓' : 'Marcar Informe Entregado'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        setElevarExp(exp);
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800"
                    >
                      <Send className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Elevar Informe y Recibo</span>
                    </button>
                  </>
                )}

                {perms.canExport && (
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      setReciboPdfTarget(exp);
                    }}
                    className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800"
                  >
                    <Printer className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Recibo de Entrega / PDF Caso</span>
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
