import {
  Expediente,
  ElementoPeritado,
  ExpedienteCustomFields,
  InstitutionalConfig
} from '../types/sgp';
import { computeExpedienteVencimiento } from './deadlineHelper';

export type DashboardPeriodFilter = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';

export interface DashboardReportSections {
  resumenEjecutivo: boolean;
  pendientesVsFinalizados: boolean;
  tareasRealizadas: boolean;
  elementosCantidad: boolean;
  resultadosPericiales: boolean;
  porJuzgados: boolean;
  conYSinOficio: boolean;
  informesYPersonal: boolean;
  causasPpi: boolean;
  incluirGraficos: boolean;
  incluirListadoExpedientes: boolean;
}

export const DEFAULT_REPORT_SECTIONS: DashboardReportSections = {
  resumenEjecutivo: true,
  pendientesVsFinalizados: true,
  tareasRealizadas: true,
  elementosCantidad: true,
  resultadosPericiales: true,
  porJuzgados: true,
  conYSinOficio: true,
  informesYPersonal: true,
  causasPpi: true,
  incluirGraficos: true,
  incluirListadoExpedientes: false
};

export function parseDateFlexible(raw?: string): Date | null {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const [d, m, y] = s.split('/').map((x) => parseInt(x, 10));
    const dt = new Date(y, m - 1, d);
    return isNaN(dt.getTime()) ? null : dt;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-').map((x) => parseInt(x, 10));
    const dt = new Date(y, m - 1, d);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(s);
  return isNaN(dt.getTime()) ? null : dt;
}

export function formatShortDate(dt: Date): string {
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
}

export function getDashboardPeriodInfo(
  period: DashboardPeriodFilter,
  selectedYear: string,
  customStart?: string,
  customEnd?: string
): { start: Date | null; end: Date | null; label: string } {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (period === 'today') {
    return {
      start: todayStart,
      end: todayEnd,
      label: `Hoy (${formatShortDate(todayStart)})`
    };
  }

  if (period === 'week') {
    const start = new Date(todayStart);
    start.setDate(start.getDate() - 6);
    return {
      start,
      end: todayEnd,
      label: `Semana (${formatShortDate(start)} al ${formatShortDate(todayEnd)})`
    };
  }

  if (period === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const monthName = now.toLocaleString('es-AR', { month: 'long' });
    const capMonth = monthName.charAt(0).toUpperCase() + monthName.slice(1);
    return {
      start,
      end,
      label: `Mes Actual (${capMonth} ${now.getFullYear()})`
    };
  }

  if (period === 'year') {
    if (!selectedYear || selectedYear === 'ALL') {
      return { start: null, end: null, label: 'Todos los Años' };
    }
    const y = parseInt(selectedYear, 10) || now.getFullYear();
    return {
      start: new Date(y, 0, 1, 0, 0, 0, 0),
      end: new Date(y, 11, 31, 23, 59, 59, 999),
      label: `Año ${selectedYear}`
    };
  }

  if (period === 'custom') {
    const s = customStart ? parseDateFlexible(customStart) : todayStart;
    const e = customEnd ? parseDateFlexible(customEnd) : todayEnd;
    const start = s ? new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0, 0) : todayStart;
    const end = e ? new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999) : todayEnd;
    return {
      start,
      end,
      label: `Personalizado (${formatShortDate(start)} al ${formatShortDate(end)})`
    };
  }

  return {
    start: null,
    end: null,
    label: selectedYear && selectedYear !== 'ALL' ? `Histórico (${selectedYear})` : 'Histórico Consolidado'
  };
}

export function isExpedienteFinalizado(estado?: string): boolean {
  return estado === 'Diligenciado' || estado === 'Elevado' || estado === 'Archivado';
}

export function isElementoFinalizado(estadoPericia?: string): boolean {
  return (
    estadoPericia === 'Peritado' ||
    estadoPericia === 'Exitoso' ||
    estadoPericia === 'Fallido' ||
    estadoPericia === 'Entregado'
  );
}

export function parseExpCustom(exp: Expediente): ExpedienteCustomFields {
  try {
    return exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
  } catch {
    return {};
  }
}

export interface JuzgadoStatRow {
  juzgado: string;
  total: number;
  pendientes: number;
  finalizados: number;
  conOficio: number;
  sinOficio: number;
  ppi: number;
  elementos: number;
  escalam: number;
  resgEvid: number;
  resgCEsc: number;
  descFilm: number;
  otras: number;
}

export interface RequerimientoStatRow {
  req: string;
  conOficio: number;
  faltaOficio: number;
  totalCasos: number;
  pendientes: number;
  finalizados: number;
  entregados: number;
}

export interface PeritoDiligStatRow {
  personal: string;
  expedientesTotal: number;
  informesDesignados: number;
  pendientes: number;
  finalizados: number;
  elementosAsignados: number;
}

export interface InformeTecnicoSummaryRow {
  expedienteId?: number;
  expedienteNro: string;
  anio: string;
  informeTecnicoNro: string;
  fechaPericia: string;
  perito: string;
  juzgado: string;
  estado: string;
}

export interface TimelineBucket {
  label: string;
  expedientes: number;
  elementos: number;
  tareasRealizadas: number;
}

export function computeDashboardMetrics(
  expedientes: Expediente[],
  elementosPeritados: ElementoPeritado[],
  institutionalConfig: InstitutionalConfig | undefined,
  period: DashboardPeriodFilter,
  selectedYear: string,
  customStart?: string,
  customEnd?: string
) {
  const periodInfo = getDashboardPeriodInfo(period, selectedYear, customStart, customEnd);
  const { start, end, label: periodLabel } = periodInfo;

  // 1. Filter Expedientes
  const filteredExpedientes = expedientes.filter((e) => {
    const expAnioStr = e.anio !== undefined && e.anio !== null ? String(e.anio) : '';
    if (period === 'all') {
      if (selectedYear && selectedYear !== 'ALL' && expAnioStr && expAnioStr !== selectedYear) {
        return false;
      }
      return true;
    }

    const ingDate = parseDateFlexible(e.fechaIngreso);
    if (period === 'year') {
      if (selectedYear === 'ALL') return true;
      if (expAnioStr) return expAnioStr === selectedYear;
      return ingDate ? ingDate.getFullYear().toString() === selectedYear : false;
    }

    if (!ingDate || !start || !end) return false;
    return ingDate.getTime() >= start.getTime() && ingDate.getTime() <= end.getTime();
  });

  const filteredExpIds = new Set(
    filteredExpedientes.map((e) => e.id).filter((id): id is number => typeof id === 'number')
  );

  // 2. Filter Elementos Peritados
  const filteredElementos = (elementosPeritados || []).filter((el) => {
    const elAnioStr = el.anio !== undefined && el.anio !== null ? String(el.anio) : '';
    if (period === 'all') {
      if (selectedYear && selectedYear !== 'ALL' && elAnioStr && elAnioStr !== selectedYear) {
        return false;
      }
      return true;
    }

    const dt = parseDateFlexible(el.fechaPericia || el.fechaIngreso || el.createdAt);
    if (period === 'year') {
      if (selectedYear === 'ALL') return true;
      if (elAnioStr) return elAnioStr === selectedYear;
      if (dt) return dt.getFullYear().toString() === selectedYear;
      return filteredExpIds.has(el.expedienteId);
    }

    if (dt && start && end) {
      return dt.getTime() >= start.getTime() && dt.getTime() <= end.getTime();
    }
    return filteredExpIds.has(el.expedienteId);
  });

  // Count elementos per expedienteId
  const elemCountByExpId = new Map<number, number>();
  filteredElementos.forEach((el) => {
    if (typeof el.expedienteId === 'number') {
      elemCountByExpId.set(el.expedienteId, (elemCountByExpId.get(el.expedienteId) || 0) + 1);
    }
  });

  // 3. Expedientes breakdown
  const todayMidnight = new Date();
  todayMidnight.setHours(0, 0, 0, 0);
  const diasParaInforme = institutionalConfig?.diasParaInforme ?? 10;
  const alertaProximoDias = institutionalConfig?.diasAlertaProximo ?? 3;

  let expedientesPendientes = 0;
  let expedientesFinalizados = 0;
  let expedientesVencidos = 0;
  let expedientesProximos = 0;

  let escalamientosCount = 0;
  let escalamientosConRecibo = 0;
  let escalamientosSinRecibo = 0;
  let totalExpedientesResguardo = 0;
  let descargaFilmicaCount = 0;
  let resguardoConEscalamientoCount = 0;
  let otrasTareasCount = 0;

  let ppiCount = 0;
  let ppiConOficio = 0;
  let ppiSinOficio = 0;
  let ppiPendientes = 0;
  let ppiFinalizados = 0;

  let faltaOficioCount = 0;
  let conOficioCount = 0;
  let informesDesignadosCount = 0;
  let conPeritoAsignadoCount = 0;
  let tareasExpedientesRealizadas = 0;

  const peritoMap = new Map<string, PeritoDiligStatRow>();
  const informesList: InformeTecnicoSummaryRow[] = [];
  const courtMap = new Map<string, JuzgadoStatRow>();
  const reqMap = new Map<string, RequerimientoStatRow>();

  filteredExpedientes.forEach((exp) => {
    const custom = parseExpCustom(exp);
    const finalized = isExpedienteFinalizado(exp.estado);
    if (finalized) expedientesFinalizados++;
    else {
      expedientesPendientes++;
      const computedVencStr = computeExpedienteVencimiento(exp, diasParaInforme);
      const vencDt = parseDateFlexible(computedVencStr);
      if (vencDt) {
        const diffDays = Math.round((vencDt.getTime() - todayMidnight.getTime()) / (1000 * 3600 * 24));
        if (diffDays < 0) expedientesVencidos++;
        else if (diffDays <= alertaProximoDias) expedientesProximos++;
      }
    }

    if (finalized || Boolean(String(custom.resumenTareaRealizada ?? '').trim()) || Boolean(custom.fechaPericia)) {
      tareasExpedientesRealizadas++;
    }

    const isFO = Boolean(custom.isFaltaOficio) || exp.tipoOficio === 'Sin Oficio';
    if (isFO) faltaOficioCount++;
    else conOficioCount++;

    const isPPI =
      Boolean(custom.isPPI) ||
      (Array.isArray(custom.personalPolicialInvolucrado) && custom.personalPolicialInvolucrado.length > 0);
    if (isPPI) {
      ppiCount++;
      if (isFO) ppiSinOficio++;
      else ppiConOficio++;
      if (finalized) ppiFinalizados++;
      else ppiPendientes++;
    }

    const infNro = String(custom.informeTecnicoNro || '').trim();
    const hasInf = Boolean(infNro);
    if (hasInf) informesDesignadosCount++;

    const diligPerito = String(custom.personalDiligenciamiento || exp.personalAsignado || '').trim();
    if (diligPerito) {
      conPeritoAsignadoCount++;
      const existing = peritoMap.get(diligPerito) || {
        personal: diligPerito,
        expedientesTotal: 0,
        informesDesignados: 0,
        pendientes: 0,
        finalizados: 0,
        elementosAsignados: 0
      };
      existing.expedientesTotal++;
      if (hasInf) existing.informesDesignados++;
      if (finalized) existing.finalizados++;
      else existing.pendientes++;
      peritoMap.set(diligPerito, existing);
    }

    if (hasInf || diligPerito) {
      if (hasInf) {
        informesList.push({
          expedienteId: exp.id,
          expedienteNro: String(exp.nroExpediente || 'S/N'),
          anio: String(exp.anio || '-'),
          informeTecnicoNro: infNro,
          fechaPericia: custom.fechaPericia || '-',
          perito: diligPerito || 'Sin asignar',
          juzgado: exp.juzgado || '-',
          estado: exp.estado
        });
      }
    }

    // Juzgado Matrix
    const court = String(exp.juzgado ?? '').trim() || 'Sin juzgado consignado';
    const cRow = courtMap.get(court) || {
      juzgado: court,
      total: 0,
      pendientes: 0,
      finalizados: 0,
      conOficio: 0,
      sinOficio: 0,
      ppi: 0,
      elementos: 0,
      escalam: 0,
      resgEvid: 0,
      resgCEsc: 0,
      descFilm: 0,
      otras: 0
    };
    cRow.total++;
    if (finalized) cRow.finalizados++;
    else cRow.pendientes++;
    if (isFO) cRow.sinOficio++;
    else cRow.conOficio++;
    if (isPPI) cRow.ppi++;
    if (typeof exp.id === 'number') {
      cRow.elementos += elemCountByExpId.get(exp.id) || 0;
    }

    const reqLower = String(exp.tipoRequerimiento || '').toLowerCase();
    if (reqLower.includes('escalamiento') && !reqLower.includes('resguardo')) {
      escalamientosCount++;
      cRow.escalam++;
      if (custom.imagenReciboUri || exp.estado === 'Elevado') escalamientosConRecibo++;
      else escalamientosSinRecibo++;
    } else if (reqLower.includes('resguardo') && reqLower.includes('escalamiento')) {
      resguardoConEscalamientoCount++;
      totalExpedientesResguardo++;
      cRow.resgCEsc++;
    } else if (reqLower.includes('resguardo') || reqLower.includes('evidencia')) {
      totalExpedientesResguardo++;
      cRow.resgEvid++;
    } else if (reqLower.includes('film') || reqLower.includes('descarga') || reqLower.includes('camara')) {
      descargaFilmicaCount++;
      cRow.descFilm++;
    } else {
      otrasTareasCount++;
      cRow.otras++;
    }
    courtMap.set(court, cRow);

    // Requerimiento Comparison
    const reqName = String(exp.tipoRequerimiento || '').trim() || 'Otros';
    const rRow = reqMap.get(reqName) || {
      req: reqName,
      conOficio: 0,
      faltaOficio: 0,
      totalCasos: 0,
      pendientes: 0,
      finalizados: 0,
      entregados: 0
    };
    rRow.totalCasos++;
    if (isFO) rRow.faltaOficio++;
    else rRow.conOficio++;
    if (finalized) {
      rRow.finalizados++;
      rRow.entregados++;
    } else {
      rRow.pendientes++;
    }
    reqMap.set(reqName, rRow);
  });

  // Add elements count per perito from filteredElementos
  filteredElementos.forEach((el) => {
    const pName = String(el.personalDiligenciamiento || '').trim();
    if (!pName) return;
    const existing = peritoMap.get(pName) || {
      personal: pName,
      expedientesTotal: 0,
      informesDesignados: 0,
      pendientes: 0,
      finalizados: 0,
      elementosAsignados: 0
    };
    existing.elementosAsignados++;
    peritoMap.set(pName, existing);
  });

  // 4. Elementos stats & Resultados
  let elemPendientes = 0;
  let elemEnProceso = 0;
  let elemPeritados = 0;
  let elemExitosos = 0;
  let elemFallidos = 0;
  let elemEntregados = 0;
  let tareasElementosRealizados = 0;

  const tipoMap = new Map<string, number>();
  const marcaMap = new Map<string, number>();
  const tareaMap = new Map<string, number>();

  filteredElementos.forEach((el) => {
    const est = el.estadoPericia || 'Pendiente';
    if (est === 'Pendiente') elemPendientes++;
    else if (est === 'En Proceso') elemEnProceso++;
    else if (est === 'Peritado') elemPeritados++;
    else if (est === 'Exitoso') elemExitosos++;
    else if (est === 'Fallido') elemFallidos++;
    else if (est === 'Entregado') elemEntregados++;

    if (isElementoFinalizado(est)) {
      tareasElementosRealizados++;
    }

    const tipo = String(el.elemento || 'Otro').trim() || 'Otro';
    tipoMap.set(tipo, (tipoMap.get(tipo) || 0) + 1);

    const marca = String(el.marca || 'Sin Marca').trim() || 'Sin Marca';
    marcaMap.set(marca, (marcaMap.get(marca) || 0) + 1);

    const tarea = String(el.tareaRealizada || 'Sin tarea').trim() || 'Sin tarea';
    tareaMap.set(tarea, (tareaMap.get(tarea) || 0) + 1);
  });

  const toSorted = (m: Map<string, number>) =>
    Array.from(m.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

  const elementosPendientesTotal = elemPendientes + elemEnProceso;
  const elementosFinalizadosTotal = elemPeritados + elemExitosos + elemFallidos + elemEntregados;
  const tasaExitoPct =
    elemExitosos + elemFallidos > 0
      ? Math.round((elemExitosos / (elemExitosos + elemFallidos)) * 100)
      : elementosFinalizadosTotal > 0
      ? 100
      : 0;

  const elementosStats = {
    total: filteredElementos.length,
    pendientes: elemPendientes,
    enProceso: elemEnProceso,
    peritados: elemPeritados,
    exitosos: elemExitosos,
    fallidos: elemFallidos,
    entregados: elemEntregados,
    pendientesTotal: elementosPendientesTotal,
    finalizadosTotal: elementosFinalizadosTotal,
    tasaExitoPct,
    byTipo: toSorted(tipoMap),
    byMarca: toSorted(marcaMap),
    byTarea: toSorted(tareaMap)
  };

  // 5. Timeline Evolution Series (for temporal chart)
  const timelineSeries: TimelineBucket[] = [];
  if (period === 'week' && start) {
    const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const label = `${dayNames[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}`;
      let expC = 0;
      let elC = 0;
      let tarC = 0;
      filteredExpedientes.forEach((e) => {
        const dt = parseDateFlexible(e.fechaIngreso);
        if (dt && dt.getDate() === d.getDate() && dt.getMonth() === d.getMonth() && dt.getFullYear() === d.getFullYear()) {
          expC++;
          if (isExpedienteFinalizado(e.estado)) tarC++;
        }
      });
      filteredElementos.forEach((el) => {
        const dt = parseDateFlexible(el.fechaPericia || el.fechaIngreso || el.createdAt);
        if (dt && dt.getDate() === d.getDate() && dt.getMonth() === d.getMonth() && dt.getFullYear() === d.getFullYear()) {
          elC++;
          if (isElementoFinalizado(el.estadoPericia)) tarC++;
        }
      });
      timelineSeries.push({ label, expedientes: expC, elementos: elC, tareasRealizadas: tarC });
    }
  } else if (period === 'month' && start) {
    const buckets = [
      { label: 'Sem 1 (1-7)', min: 1, max: 7 },
      { label: 'Sem 2 (8-14)', min: 8, max: 14 },
      { label: 'Sem 3 (15-21)', min: 15, max: 21 },
      { label: 'Sem 4 (22-31)', min: 22, max: 31 }
    ];
    buckets.forEach((b) => {
      let expC = 0;
      let elC = 0;
      let tarC = 0;
      filteredExpedientes.forEach((e) => {
        const dt = parseDateFlexible(e.fechaIngreso);
        if (dt && dt.getDate() >= b.min && dt.getDate() <= b.max) {
          expC++;
          if (isExpedienteFinalizado(e.estado)) tarC++;
        }
      });
      filteredElementos.forEach((el) => {
        const dt = parseDateFlexible(el.fechaPericia || el.fechaIngreso || el.createdAt);
        if (dt && dt.getDate() >= b.min && dt.getDate() <= b.max) {
          elC++;
          if (isElementoFinalizado(el.estadoPericia)) tarC++;
        }
      });
      timelineSeries.push({ label: b.label, expedientes: expC, elementos: elC, tareasRealizadas: tarC });
    });
  } else if (period === 'today') {
    timelineSeries.push({
      label: formatShortDate(new Date()),
      expedientes: filteredExpedientes.length,
      elementos: filteredElementos.length,
      tareasRealizadas: tareasExpedientesRealizadas + tareasElementosRealizados
    });
  } else {
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    months.forEach((mName, mIdx) => {
      let expC = 0;
      let elC = 0;
      let tarC = 0;
      filteredExpedientes.forEach((e) => {
        const dt = parseDateFlexible(e.fechaIngreso);
        if (dt && dt.getMonth() === mIdx) {
          expC++;
          if (isExpedienteFinalizado(e.estado)) tarC++;
        }
      });
      filteredElementos.forEach((el) => {
        const dt = parseDateFlexible(el.fechaPericia || el.fechaIngreso || el.createdAt);
        if (dt && dt.getMonth() === mIdx) {
          elC++;
          if (isElementoFinalizado(el.estadoPericia)) tarC++;
        }
      });
      timelineSeries.push({ label: mName, expedientes: expC, elementos: elC, tareasRealizadas: tarC });
    });
  }

  const courtMatrix = Array.from(courtMap.values()).sort((a, b) => b.total - a.total);
  const reqComparison = Array.from(reqMap.values()).sort((a, b) => b.totalCasos - a.totalCasos);
  const personalDiligenciamientoStats = Array.from(peritoMap.values()).sort(
    (a, b) => b.expedientesTotal + b.elementosAsignados - (a.expedientesTotal + a.elementosAsignados)
  );

  return {
    periodInfo,
    periodLabel,
    filteredExpedientes,
    filteredElementos,
    summary: {
      totalExpedientes: filteredExpedientes.length,
      expedientesPendientes,
      expedientesFinalizados,
      expedientesVencidos,
      expedientesProximos,
      totalTareasRealizadas: tareasExpedientesRealizadas + tareasElementosRealizados,
      tareasExpedientesRealizadas,
      tareasElementosRealizados,
      totalActuaciones: filteredExpedientes.length + filteredElementos.length,
      conOficioCount,
      faltaOficioCount,
      informesDesignadosCount,
      sinInformeCount: Math.max(0, filteredExpedientes.length - informesDesignadosCount),
      conPeritoAsignadoCount,
      sinPeritoAsignadoCount: Math.max(0, filteredExpedientes.length - conPeritoAsignadoCount),
      ppiCount,
      ppiConOficio,
      ppiSinOficio,
      ppiPendientes,
      ppiFinalizados,
      escalamientosCount,
      escalamientosConRecibo,
      escalamientosSinRecibo,
      totalExpedientesResguardo,
      descargaFilmicaCount,
      resguardoConEscalamientoCount,
      otrasTareasCount
    },
    elementosStats,
    courtMatrix,
    reqComparison,
    personalDiligenciamientoStats,
    informesList,
    timelineSeries
  };
}
