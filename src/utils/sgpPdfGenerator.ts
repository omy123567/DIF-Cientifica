import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  InstitutionalConfig,
  Expediente,
  ElementoPeritado,
  Personal
} from '../types/sgp';
import {
  renderDonutChartPng,
  renderHorizontalBarsPng,
  renderGroupedBarsPng,
  renderVerticalColumnsPng,
  PDF_CHART_PALETTE
} from './pdfCharts';
import {
  DashboardReportSections,
  DEFAULT_REPORT_SECTIONS,
  JuzgadoStatRow,
  RequerimientoStatRow,
  PeritoDiligStatRow,
  InformeTecnicoSummaryRow,
  TimelineBucket,
  parseExpCustom
} from './dashboardMetrics';
import { computeExpedienteVencimiento } from './deadlineHelper';
import { formatColorEstadoDisplay } from './elementoFieldProfile';

export type SgpPaperSize = 'a4' | 'legal' | 'letter';
export type SgpOrientation = 'portrait' | 'landscape';

export interface SgpPdfOptions {
  paperSize?: SgpPaperSize;
  orientation?: SgpOrientation;
  visibleColumns?: Record<string, boolean>;
  columnOrder?: string[];
  incluirGraficos?: boolean;
}

export interface PersonalRosterOptions extends SgpPdfOptions {
  discriminarGrupos?: boolean;
}

export interface ExpedienteReciboFieldsConfig {
  datosExpediente: boolean;
  fechaRecepcionElementos: boolean;
  datosOficio: boolean;
  juzgadoDependencia: boolean;
  resumenPedido: boolean;
  observaciones: boolean;
  diligenciamientoInforme: boolean;
  elementosInformaticos: boolean;
  resultadosObservacionesElemento: boolean;
  personalPolicialInvolucrado: boolean;
  elevacionEntrega: boolean;
  constanciasAdjuntas: boolean;
}

export const DEFAULT_RECIBO_FIELDS_CONFIG: ExpedienteReciboFieldsConfig = {
  datosExpediente: true,
  fechaRecepcionElementos: true,
  datosOficio: true,
  juzgadoDependencia: true,
  resumenPedido: true,
  observaciones: true,
  diligenciamientoInforme: true,
  elementosInformaticos: true,
  resultadosObservacionesElemento: true,
  personalPolicialInvolucrado: true,
  elevacionEntrega: true,
  constanciasAdjuntas: true
};

export interface ExpedienteCasoPdfOptions extends SgpPdfOptions {
  oficioImageDataUrl?: string;
  reciboImageDataUrl?: string;
  fieldsConfig?: Partial<ExpedienteReciboFieldsConfig>;
}

export function safeText(val: any, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  return s.length > 0 ? s : fallback;
}

function ensurePdfSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 18) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

function drawChartInBox(
  doc: jsPDF,
  dataUrl: string,
  x: number,
  y: number,
  boxW: number,
  boxH: number
) {
  try {
    const props = (doc as any).getImageProperties?.(dataUrl);
    if (props && props.width > 0 && props.height > 0) {
      const ratio = props.width / props.height;
      let drawW = boxW;
      let drawH = boxW / ratio;
      if (drawH > boxH) {
        drawH = boxH;
        drawW = boxH * ratio;
      }
      const offsetX = x + (boxW - drawW) / 2;
      const offsetY = y + (boxH - drawH) / 2;
      doc.addImage(dataUrl, 'PNG', offsetX, offsetY, drawW, drawH);
      return;
    }
  } catch {
    // fallback below
  }
  doc.addImage(dataUrl, 'PNG', x, y, boxW, boxH);
}

export function applySgpPageFooters(doc: jsPDF, config?: InstitutionalConfig) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const customFooter = safeText(
    config?.textoPiePaginaPdf,
    'S.I.S.D.I.F. • División Informática Forense (D.I.F.) — Documento Oficial Interno'
  );

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, pageHeight - 11, pageWidth - 14, pageHeight - 11);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(customFooter, 14, pageHeight - 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 14, pageHeight - 6.5, { align: 'right' });
  }
}

/**
 * Draws the official Formosa police letterhead with dual logos and centered typography
 */
export function drawSgpHeader(
  doc: jsPDF,
  config?: InstitutionalConfig,
  reportTitle?: string,
  subTitle?: string
): number {
  const cfg = config || ({} as InstitutionalConfig);
  const pageWidth = doc.internal.pageSize.getWidth();

  const leftLogo = cfg.logoLeftUrl || '/logo-policia-formosa.png';
  const rightLogo = cfg.logoRightUrl || cfg.logoDataUrl || '/assets/aistudio/DIF-nuevo_5b9e9f84.png';
  const mottoLeft = cfg.mottoLeft ?? '"La seguridad pública es una construcción colectiva"';
  const mottoRight = cfg.mottoRight ?? 'D.I.F.';

  // 1. Left Logo (Escudo Policía de Formosa)
  try {
    if (leftLogo && (leftLogo.startsWith('data:image') || typeof Image !== 'undefined')) {
      doc.addImage(leftLogo, 'PNG', 14, 7, 18, 18);
    } else {
      throw new Error('Not loaded');
    }
  } catch {
    doc.setDrawColor(30, 58, 138);
    doc.circle(23, 16, 8);
    doc.setFontSize(6);
    doc.setTextColor(30, 58, 138);
    doc.text('POLICÍA', 23, 16.5, { align: 'center' });
  }

  if (mottoLeft) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(5);
    doc.setTextColor(100, 116, 139);
    const splitMotto = doc.splitTextToSize(safeText(mottoLeft), 28);
    doc.text(splitMotto, 23, 27, { align: 'center' });
  }

  // 2. Right Logo (Escudo D.I.F.)
  const rightX = pageWidth - 14 - 18;
  try {
    if (rightLogo && (rightLogo.startsWith('data:image') || typeof Image !== 'undefined')) {
      doc.addImage(rightLogo, 'PNG', rightX, 7, 18, 18);
    } else {
      throw new Error('Not loaded');
    }
  } catch {
    doc.setDrawColor(30, 58, 138);
    doc.circle(rightX + 9, 16, 8);
    doc.setFontSize(6);
    doc.setTextColor(30, 58, 138);
    doc.text('D.I.F.', rightX + 9, 16.5, { align: 'center' });
  }

  if (mottoRight) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(30, 58, 138);
    doc.text(safeText(mottoRight), rightX + 9, 27, { align: 'center' });
  }

  // 3. Center Typography (Deep Police Blue #1E3A8A, Centered)
  const centerX = pageWidth / 2;
  let endHeaderY = 32;

  if (cfg.headerLines && cfg.headerLines.length > 0) {
    let lineY = 10;
    cfg.headerLines.forEach((line) => {
      const fontSize =
        line.size === 'XL' ? 9.5 : line.size === 'LG' ? 8.5 : line.size === 'MD' ? 7.5 : line.size === 'SM' ? 6.5 : 5.5;

      const [r, g, b] =
        line.color === 'AZUL_POLICIAL'
          ? [30, 58, 138]
          : line.color === 'GRIS_OSCURO'
          ? [51, 65, 85]
          : line.color === 'GRIS_SUAVE'
          ? [100, 116, 139]
          : [15, 23, 42];

      const lineText = safeText(line.text, '');
      if (lineText) {
        doc.setFont('helvetica', line.bold ? 'bold' : 'normal');
        doc.setFontSize(fontSize);
        doc.setTextColor(r, g, b);
        doc.text(lineText, centerX, lineY, { align: 'center' });

        if (line.underline) {
          const textW = doc.getTextWidth(lineText);
          doc.setDrawColor(r, g, b);
          doc.setLineWidth(0.3);
          doc.line(centerX - textW / 2, lineY + 0.8, centerX + textW / 2, lineY + 0.8);
        }
      }

      lineY += fontSize >= 9 ? 4.5 : fontSize >= 8 ? 4.2 : fontSize >= 7 ? 3.8 : 3.3;
    });
    endHeaderY = Math.max(lineY + 1.5, 31);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 58, 138);
    doc.text(safeText(cfg.policeForce || 'POLICÍA DE LA PROVINCIA DE FORMOSA').toUpperCase(), centerX, 11, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text(safeText(cfg.division || 'DIRECCIÓN GENERAL POLICÍA CIENTÍFICA').toUpperCase(), centerX, 15.5, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 58, 138);
    const subText = safeText(cfg.subdivision || 'DIVISIÓN INFORMÁTICA FORENSE').toUpperCase();
    doc.text(subText, centerX, 19.5, { align: 'center' });
    const subW = doc.getTextWidth(subText);
    doc.setDrawColor(30, 58, 138);
    doc.setLineWidth(0.3);
    doc.line(centerX - subW / 2, 20.3, centerX + subW / 2, 20.3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      safeText(cfg.addressLine1 || 'Dirección General Policía Científica — Formosa Capital'),
      centerX,
      24,
      { align: 'center' }
    );
    doc.text(
      safeText(cfg.addressLine2 || 'División Informática Forense — Policía de la Provincia de Formosa'),
      centerX,
      27.5,
      { align: 'center' }
    );
    endHeaderY = 31;
  }

  // Thin dividing line
  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(0.45);
  doc.line(14, endHeaderY + 1, pageWidth - 14, endHeaderY + 1);

  // Document Title Banner
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(safeText(reportTitle, 'REPORTE OFICIAL — S.I.S.D.I.F.'), 14, endHeaderY + 7.2);

  if (subTitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(safeText(subTitle), 14, endHeaderY + 11.8);
    return endHeaderY + 16;
  }

  return endHeaderY + 12;
}

/**
 * Draws centered Times Italic signature matching official style:
 * [Optional signature image]
 * Apellido y Nombre
 * Jerarquía
 * Cargo (multi-line centered if needed)
 */
export function drawCenteredItalicSignature(
  doc: jsPDF,
  centerX: number,
  yTop: number,
  config?: InstitutionalConfig
): number {
  const cfg = config || ({} as InstitutionalConfig);
  const footerName = safeText(cfg.footerName, 'Jefatura División Informática Forense');
  const footerJerarquia = safeText(cfg.footerJerarquia, '');
  const footerTitle = safeText(cfg.footerTitle, 'División Informática Forense');

  if (cfg.firmaImagenUri && cfg.firmaImagenUri.startsWith('data:image')) {
    try {
      const sigW = 36;
      const sigH = 14;
      doc.addImage(cfg.firmaImagenUri, 'PNG', centerX - sigW / 2, yTop - 9, sigW, sigH);
    } catch {
      // ignore invalid image
    }
  }

  let curY = yTop;
  doc.setFont('times', 'italic');
  doc.setTextColor(15, 23, 42);

  doc.setFontSize(10);
  doc.text(footerName, centerX, curY, { align: 'center' });
  curY += 4.3;

  if (footerJerarquia) {
    doc.setFontSize(9.2);
    doc.text(footerJerarquia, centerX, curY, { align: 'center' });
    curY += 4.2;
  }

  const cargoLines = String(footerTitle ?? '')
    .split(/\n|\s*\/\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  doc.setFontSize(8.8);
  (cargoLines.length > 0 ? cargoLines : ['División Informática Forense']).forEach((line) => {
    const wrapped = doc.splitTextToSize(line, 74);
    wrapped.forEach((wLine: string) => {
      doc.text(wLine, centerX, curY, { align: 'center' });
      curY += 3.9;
    });
  });

  return curY;
}

/**
 * Draws official signature block matching image_6b9ecb28.png
 */
export function drawSgpSignatureBlock(doc: jsPDF, config?: InstitutionalConfig, startY?: number) {
  const cfg = config || ({} as InstitutionalConfig);
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = startY && startY < pageHeight - 40 ? startY + 14 : pageHeight - 34;
  if (y + 24 > pageHeight - 14) {
    doc.addPage();
    y = 28;
  }

  const centerX = pageWidth - 52;
  drawCenteredItalicSignature(doc, centerX, y, cfg);
}

/**
 * Calculate Antiguedad helper
 */
export function calculateAntiguedad(fechaIngreso?: string): number {
  if (!fechaIngreso) return 0;
  const fStr = String(fechaIngreso);
  let anioIngreso = 0;
  if (fStr.includes('/')) {
    const parts = fStr.split('/');
    anioIngreso = parseInt(parts[2] || parts[0], 10);
  } else if (fStr.includes('-')) {
    const parts = fStr.split('-');
    anioIngreso = parseInt(parts[0], 10);
  }
  if (!anioIngreso || isNaN(anioIngreso)) return 0;
  const diff = new Date().getFullYear() - anioIngreso;
  return diff > 0 ? diff : 0;
}

/**
 * Calculate Age helper
 */
export function calculateEdad(fechaNacimiento?: string): string {
  if (!fechaNacimiento) return '-';
  const fStr = String(fechaNacimiento);
  let anioNac = 0;
  if (fStr.includes('/')) {
    const parts = fStr.split('/');
    anioNac = parseInt(parts[2], 10);
  } else if (fStr.includes('-')) {
    const parts = fStr.split('-');
    anioNac = parseInt(parts[0], 10);
  }
  if (!anioNac || isNaN(anioNac)) return '-';
  const age = new Date().getFullYear() - anioNac;
  return age > 0 ? `${age} años` : '-';
}

/* =========================================================================================
   1. DASHBOARD EXECUTIVE REPORT (S.I.S.D.I.F. — DIVISIÓN INFORMÁTICA FORENSE)
   ========================================================================================= */

export interface DashboardElementosSummary {
  total: number;
  pendientes: number;
  enProceso: number;
  peritados: number;
  exitosos: number;
  fallidos: number;
  entregados: number;
  pendientesTotal?: number;
  finalizadosTotal?: number;
  tasaExitoPct?: number;
  byTipo: { label: string; count: number }[];
  byMarca: { label: string; count: number }[];
  byTarea: { label: string; count: number }[];
}

export interface DashboardReportStats {
  totalExpedientes?: number;
  enTramite?: number;
  elevados?: number;
  vencidos?: number;
  proximos?: number;
  conOficio?: number;
  sinOficio?: number;
  informesDesignados?: number;
  conPeritoAsignado?: number;
  ppiCount?: number;
  ppiConOficio?: number;
  ppiSinOficio?: number;
  ppiPendientes?: number;
  ppiFinalizados?: number;
  totalTareasRealizadas?: number;
  tareasExpedientesRealizadas?: number;
  tareasElementosRealizados?: number;
}

export interface DashboardCustomReportPayload {
  sections?: Partial<DashboardReportSections>;
  courtMatrix?: JuzgadoStatRow[];
  reqComparison?: RequerimientoStatRow[];
  peritoStats?: PeritoDiligStatRow[];
  informesList?: InformeTecnicoSummaryRow[];
  timelineSeries?: TimelineBucket[];
  expedientesList?: Expediente[];
}

export function generateSgpDashboardReportDoc(
  config?: InstitutionalConfig,
  yearSelected = '2026',
  periodLabel = 'Período Oficial',
  stats?: DashboardReportStats,
  reqDistribution: { req: string; count: number }[] = [],
  courtDistribution: { court: string; count: number }[] = [],
  options?: SgpPdfOptions,
  elementosSummary?: DashboardElementosSummary,
  personalDiligenciamientoStats: { personal: string; count: number }[] = [],
  customPayload?: DashboardCustomReportPayload
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - 28;

  const sec: DashboardReportSections = {
    ...DEFAULT_REPORT_SECTIONS,
    ...(customPayload?.sections || {})
  };
  const includeCharts = sec.incluirGraficos !== false;

  const st: DashboardReportStats = stats || {
    totalExpedientes: 0,
    enTramite: 0,
    elevados: 0,
    conOficio: 0,
    sinOficio: 0,
    informesDesignados: 0,
    ppiCount: 0
  };

  const reqList = Array.isArray(reqDistribution) ? reqDistribution : [];
  const courtList = Array.isArray(courtDistribution) ? courtDistribution : [];
  const elemSum: DashboardElementosSummary = elementosSummary || {
    total: 0,
    pendientes: 0,
    enProceso: 0,
    peritados: 0,
    exitosos: 0,
    fallidos: 0,
    entregados: 0,
    byTipo: [],
    byMarca: [],
    byTarea: []
  };

  const elemPendientes = elemSum.pendientesTotal ?? (elemSum.pendientes + elemSum.enProceso);
  const elemFinalizados =
    elemSum.finalizadosTotal ??
    ((elemSum.peritados || 0) + (elemSum.exitosos || 0) + (elemSum.fallidos || 0) + (elemSum.entregados || 0));

  const totalTareas =
    st.totalTareasRealizadas ?? ((st.elevados ?? 0) + elemFinalizados);

  let currentY = drawSgpHeader(
    doc,
    config,
    `REPORTE ESTADÍSTICO DE GESTIÓN FORENSE — S.I.S.D.I.F. (${yearSelected === 'ALL' ? 'Consolidado' : yearSelected})`,
    `División Informática Forense (D.I.F.) • Período: ${periodLabel} • Emisión: ${new Date().toLocaleDateString('es-AR')} ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} hs`
  );

  // Executive KPI Cards & Summary
  if (sec.resumenEjecutivo) {
    const cardGap = 4;
    const cardW = (contentW - cardGap * 3) / 4;
    const cardH = 16;
    const kpiCards = [
      {
        title: 'EXPEDIENTES',
        val: String(st.totalExpedientes ?? 0),
        sub: `${st.conOficio ?? 0} C/Of • ${st.sinOficio ?? 0} S/Of`,
        accent: [30, 58, 138]
      },
      {
        title: 'PENDIENTES / FINALIZ.',
        val: `${st.enTramite ?? 0} / ${st.elevados ?? 0}`,
        sub: `${st.vencidos ?? 0} venc. • ${st.proximos ?? 0} próx.`,
        accent: [217, 119, 6]
      },
      {
        title: 'TAREAS REALIZADAS',
        val: String(totalTareas),
        sub: `${st.tareasExpedientesRealizadas ?? st.elevados ?? 0} exp. • ${st.tareasElementosRealizados ?? elemFinalizados} elem.`,
        accent: [13, 148, 136]
      },
      {
        title: 'ELEMENTOS PERITADOS',
        val: String(elemSum.total),
        sub: `${elemSum.exitosos || 0} Exit. • ${elemSum.fallidos || 0} Fall. • ${elemPendientes} Pend.`,
        accent: [79, 70, 229]
      }
    ];

    kpiCards.forEach((k, idx) => {
      const cx = 14 + idx * (cardW + cardGap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(cx, currentY, cardW, cardH, 1.5, 1.5, 'FD');

      doc.setFillColor(k.accent[0], k.accent[1], k.accent[2]);
      doc.roundedRect(cx, currentY, 2.2, cardH, 1, 1, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      doc.setTextColor(100, 116, 139);
      doc.text(k.title, cx + 4.5, currentY + 4.5);

      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(k.val, cx + 4.5, currentY + 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text(k.sub, cx + 4.5, currentY + 14);
    });

    currentY += cardH + 6;

    const summaryRows: any[][] = [
      ['Expedientes Totales Registrados', `${st.totalExpedientes ?? 0}`, `${st.conOficio ?? 0} Con Oficio / ${st.sinOficio ?? 0} Sin Oficio`],
      ['Expedientes Pendientes (En Trámite)', `${st.enTramite ?? 0}`, `Vencidos: ${st.vencidos ?? 0} | Próximos a vencer: ${st.proximos ?? 0}`],
      ['Expedientes Finalizados (Diligenciados / Elevados)', `${st.elevados ?? 0}`, 'Causas concluidas o elevadas con constancia'],
      ['Total de Tareas Realizadas', `${totalTareas}`, `${st.tareasExpedientesRealizadas ?? st.elevados ?? 0} requerimientos + ${st.tareasElementosRealizados ?? elemFinalizados} elementos peritados`],
      ['Elementos Informáticos Registrados', `${elemSum.total}`, `Pend.: ${elemPendientes} | Finaliz.: ${elemFinalizados} (Exitosos: ${elemSum.exitosos || 0}, Fallidos: ${elemSum.fallidos || 0})`],
      ['Informes Técnicos Designados', `${st.informesDesignados ?? 0}`, `Causas con N° Informe Técnico oficial asignado`],
      ['Causas con Personal Policial Involucrado (PPI)', `${st.ppiCount ?? 0}`, `Con Oficio: ${st.ppiConOficio ?? 0} | Sin Oficio: ${st.ppiSinOficio ?? 0}`]
    ];

    autoTable(doc, {
      startY: currentY,
      head: [['Indicador Forense / Operativo', 'Cómputo', 'Detalle Institucional']],
      body: summaryRows,
      theme: 'grid',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8 },
      styles: { fontSize: 7.4, cellPadding: 2.1 },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 70 },
        1: { halign: 'center', fontStyle: 'bold', cellWidth: 24 }
      }
    });

    currentY = (doc as any).lastAutoTable.finalY + 7;

    // Temporal evolution chart if available
    if (includeCharts && customPayload?.timelineSeries && customPayload.timelineSeries.length > 1) {
      const evoImg = renderVerticalColumnsPng(
        `Evolución del Período (${periodLabel})`,
        ['Expedientes Ingresados', 'Elementos / Pericias'],
        ['#2563EB', '#0D9488'],
        customPayload.timelineSeries.map((b) => ({
          label: b.label,
          v1: b.expedientes,
          v2: b.elementos
        }))
      );
      if (evoImg) {
        const ch = orientation === 'landscape' ? 46 : 42;
        currentY = ensurePdfSpace(doc, currentY, ch + 6);
        drawChartInBox(doc, evoImg, 14, currentY, contentW, ch);
        currentY += ch + 6;
      }
    }
  }

  // Pendientes vs Finalizados
  if (sec.pendientesVsFinalizados && includeCharts) {
    const expStateDonut = renderDonutChartPng(
      'Expedientes: Pendientes vs. Finalizados',
      [
        { label: 'Pendientes (En Trámite)', value: st.enTramite ?? 0, color: '#D97706' },
        { label: 'Finalizados (Dilig. / Elev.)', value: st.elevados ?? 0, color: '#059669' }
      ],
      'EXPEDIENTES'
    );
    const elemStateDonut = renderDonutChartPng(
      'Elementos: Pendientes vs. Finalizados',
      [
        { label: 'Pendientes / En Proceso', value: elemPendientes, color: '#D97706' },
        { label: 'Finalizados / Peritados', value: elemFinalizados, color: '#2563EB' }
      ],
      'ELEMENTOS'
    );
    if (expStateDonut || elemStateDonut) {
      const ch = 42;
      currentY = ensurePdfSpace(doc, currentY, ch + 5);
      const halfW = (contentW - 4) / 2;
      if (expStateDonut) drawChartInBox(doc, expStateDonut, 14, currentY, halfW, ch);
      if (elemStateDonut) drawChartInBox(doc, elemStateDonut, 14 + halfW + 4, currentY, halfW, ch);
      currentY += ch + 6;
    }
  }

  // Tareas Realizadas & Requerimientos
  if (sec.tareasRealizadas) {
    const reqComp = customPayload?.reqComparison || [];
    if (includeCharts) {
      const reqBarImg = renderHorizontalBarsPng(
        'Distribución por Tipo de Requerimiento Pericial',
        reqComp.length > 0
          ? reqComp.map((r, i) => ({
              label: safeText(r.req, 'Requerimiento'),
              value: r.totalCasos,
              color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
            }))
          : reqList.map((r, i) => ({
              label: safeText(r.req, 'Requerimiento'),
              value: r.count ?? 0,
              color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
            })),
        'Sin requerimientos registrados'
      );
      if (reqBarImg) {
        const ch = 42;
        currentY = ensurePdfSpace(doc, currentY, ch + 4);
        drawChartInBox(doc, reqBarImg, 14, currentY, contentW, ch);
        currentY += ch + 6;
      }
    }

    currentY = ensurePdfSpace(doc, currentY, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text(`I. TAREAS REALIZADAS Y REQUERIMIENTOS PERICIALES (Total Realizadas: ${totalTareas})`, 14, currentY);

    if (reqComp.length > 0) {
      autoTable(doc, {
        startY: currentY + 3,
        head: [['Tipo de Requerimiento Forense', 'Total', 'Pendientes', 'Finalizados', 'Con Oficio', 'Sin Oficio']],
        body: reqComp.map((r) => [
          safeText(r.req, 'Requerimiento'),
          String(r.totalCasos),
          String(r.pendientes),
          String(r.finalizados),
          String(r.conOficio),
          String(r.faltaOficio)
        ]),
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
        styles: { fontSize: 7, cellPadding: 2 },
        columnStyles: {
          1: { halign: 'center', fontStyle: 'bold', cellWidth: 18 },
          2: { halign: 'center', cellWidth: 22 },
          3: { halign: 'center', cellWidth: 22 },
          4: { halign: 'center', cellWidth: 22 },
          5: { halign: 'center', cellWidth: 22 }
        }
      });
    } else {
      autoTable(doc, {
        startY: currentY + 3,
        head: [['Tipo de Requerimiento Forense', 'Cantidad']],
        body: reqList.length > 0
          ? reqList.map((r) => [safeText(r.req, 'Requerimiento'), (r.count ?? 0).toString()])
          : [['Sin requerimientos registrados', '0']],
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
        styles: { fontSize: 7, cellPadding: 2 },
        columnStyles: { 1: { halign: 'center', fontStyle: 'bold', cellWidth: 32 } }
      });
    }

    currentY = (doc as any).lastAutoTable.finalY + 7;
  }

  // Resultados Periciales & Elementos Informáticos
  if (sec.resultadosPericiales || sec.elementosCantidad) {
    if (includeCharts) {
      const elemDonutImg = sec.resultadosPericiales
        ? renderDonutChartPng(
            'Resultados Periciales de Elementos',
            [
              { label: 'Exitosos', value: elemSum.exitosos || 0, color: '#059669' },
              { label: 'Fallidos', value: elemSum.fallidos || 0, color: '#E11D48' },
              { label: 'Peritados', value: elemSum.peritados, color: '#0D9488' },
              { label: 'Entregados', value: elemSum.entregados, color: '#4F46E5' },
              { label: 'En Proceso', value: elemSum.enProceso, color: '#2563EB' },
              { label: 'Pendientes', value: elemSum.pendientes, color: '#D97706' }
            ],
            'ELEMENTOS'
          )
        : null;
      const elemTipoImg = sec.elementosCantidad
        ? renderHorizontalBarsPng(
            'Cantidad de Elementos por Tipo de Dispositivo',
            elemSum.byTipo.map((t, i) => ({
              label: safeText(t.label, 'Otro'),
              value: t.count,
              color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
            })),
            'Sin elementos peritados registrados'
          )
        : null;

      if (elemDonutImg || elemTipoImg) {
        const ch = 42;
        currentY = ensurePdfSpace(doc, currentY, ch + 4);
        const halfW = (contentW - 4) / 2;
        if (elemDonutImg && elemTipoImg) {
          drawChartInBox(doc, elemDonutImg, 14, currentY, halfW, ch);
          drawChartInBox(doc, elemTipoImg, 14 + halfW + 4, currentY, halfW, ch);
        } else if (elemTipoImg) {
          drawChartInBox(doc, elemTipoImg, 14, currentY, contentW, ch);
        } else if (elemDonutImg) {
          drawChartInBox(doc, elemDonutImg, 14, currentY, contentW, ch);
        }
        currentY += ch + 6;
      }
    }

    currentY = ensurePdfSpace(doc, currentY, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text(`II. ELEMENTOS INFORMÁTICOS Y RESULTADOS PERICIALES (Total: ${elemSum.total})`, 14, currentY);

    const elemRows: any[][] = [];
    if (sec.resultadosPericiales) {
      elemRows.push(['Resultado Pericial', 'Exitosos', String(elemSum.exitosos || 0)]);
      elemRows.push(['Resultado Pericial', 'Fallidos', String(elemSum.fallidos || 0)]);
      elemRows.push(['Resultado Pericial', 'Peritados', String(elemSum.peritados || 0)]);
      elemRows.push(['Resultado Pericial', 'Entregados', String(elemSum.entregados || 0)]);
      elemRows.push(['Resultado Pericial', 'En Proceso', String(elemSum.enProceso || 0)]);
      elemRows.push(['Resultado Pericial', 'Pendientes', String(elemSum.pendientes || 0)]);
    }
    if (sec.elementosCantidad) {
      elemSum.byTipo.forEach((t) => elemRows.push(['Tipo de Elemento', t.label, String(t.count)]));
      elemSum.byMarca.slice(0, 8).forEach((m) => elemRows.push(['Marca Registrada', m.label, String(m.count)]));
      elemSum.byTarea.slice(0, 8).forEach((tr) => elemRows.push(['Tarea Realizada', tr.label, String(tr.count)]));
    }

    autoTable(doc, {
      startY: currentY + 3,
      head: [['Dimensión Pericial', 'Categoría / Resultado', 'Cantidad']],
      body: elemRows.length > 0 ? elemRows : [['Elementos Peritados', 'Sin elementos registrados en el período', '0']],
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
      styles: { fontSize: 7, cellPadding: 2 },
      columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold' }, 2: { halign: 'center', fontStyle: 'bold', cellWidth: 26 } }
    });

    currentY = (doc as any).lastAutoTable.finalY + 7;
  }

  // Juzgados
  if (sec.porJuzgados) {
    const courtsRich = customPayload?.courtMatrix || [];
    if (includeCharts && (courtsRich.length > 0 || courtList.length > 0)) {
      const courtChartImg =
        courtsRich.length > 0
          ? renderGroupedBarsPng(
              'Expedientes por Juzgado (Pendientes vs. Finalizados)',
              ['Pendientes', 'Finalizados'],
              ['#D97706', '#059669'],
              courtsRich.map((c) => ({
                label: safeText(c.juzgado, 'Juzgado'),
                v1: c.pendientes,
                v2: c.finalizados
              }))
            )
          : renderHorizontalBarsPng(
              'Expedientes por Juzgado / Fiscalía Interviniente',
              courtList.map((c, i) => ({
                label: safeText(c.court, 'Juzgado'),
                value: c.count ?? 0,
                color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
              }))
            );
      if (courtChartImg) {
        const ch = 46;
        currentY = ensurePdfSpace(doc, currentY, ch + 4);
        drawChartInBox(doc, courtChartImg, 14, currentY, contentW, ch);
        currentY += ch + 6;
      }
    }

    currentY = ensurePdfSpace(doc, currentY, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text('III. DISTRIBUCIÓN POR JUZGADO / FISCALÍA INTERVINIENTE', 14, currentY);

    if (courtsRich.length > 0) {
      autoTable(doc, {
        startY: currentY + 3,
        head: [['Juzgado / Fuero Judicial', 'Total', 'Pend.', 'Finaliz.', 'C/Of', 'S/Of', 'Elem.', 'PPI']],
        body: courtsRich.map((c) => [
          safeText(c.juzgado, 'Juzgado'),
          String(c.total),
          String(c.pendientes),
          String(c.finalizados),
          String(c.conOficio),
          String(c.sinOficio),
          String(c.elementos),
          String(c.ppi)
        ]),
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.3 },
        styles: { fontSize: 6.9, cellPadding: 1.9 },
        columnStyles: {
          1: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
          2: { halign: 'center', cellWidth: 16 },
          3: { halign: 'center', cellWidth: 16 },
          4: { halign: 'center', cellWidth: 14 },
          5: { halign: 'center', cellWidth: 14 },
          6: { halign: 'center', cellWidth: 16 },
          7: { halign: 'center', cellWidth: 14 }
        }
      });
    } else {
      autoTable(doc, {
        startY: currentY + 3,
        head: [['Juzgado / Fuero Judicial', 'Expedientes / Causas']],
        body: courtList.length > 0
          ? courtList.map((c) => [safeText(c.court, 'Juzgado'), (c.count ?? 0).toString()])
          : [['Sin juzgados registrados', '0']],
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
        styles: { fontSize: 7, cellPadding: 2 },
        columnStyles: { 1: { halign: 'center', fontStyle: 'bold', cellWidth: 34 } }
      });
    }

    currentY = (doc as any).lastAutoTable.finalY + 7;
  }

  // Con Oficio vs Sin Oficio
  if (sec.conYSinOficio) {
    const reqComp = customPayload?.reqComparison || [];
    if (includeCharts) {
      const oficioDonut = renderDonutChartPng(
        'Ingreso Judicial: Con Oficio vs. Sin Oficio',
        [
          { label: 'Con Oficio Judicial', value: st.conOficio ?? 0, color: '#059669' },
          { label: 'Sin Oficio (Falta de Oficio)', value: st.sinOficio ?? 0, color: '#D97706' }
        ],
        'CAUSAS'
      );
      const oficioCompBars =
        reqComp.length > 0
          ? renderGroupedBarsPng(
              'Con Oficio vs. Sin Oficio por Requerimiento',
              ['Con Oficio', 'Sin Oficio'],
              ['#059669', '#D97706'],
              reqComp.map((r) => ({ label: r.req, v1: r.conOficio, v2: r.faltaOficio }))
            )
          : null;

      if (oficioDonut || oficioCompBars) {
        const ch = 42;
        currentY = ensurePdfSpace(doc, currentY, ch + 4);
        const halfW = (contentW - 4) / 2;
        if (oficioDonut && oficioCompBars) {
          drawChartInBox(doc, oficioDonut, 14, currentY, halfW, ch);
          drawChartInBox(doc, oficioCompBars, 14 + halfW + 4, currentY, halfW, ch);
        } else if (oficioDonut) {
          drawChartInBox(doc, oficioDonut, 14, currentY, contentW, ch);
        }
        currentY += ch + 6;
      }
    }
  }

  // E. Informes Técnicos Designados y Personal a Cargo del Diligenciamiento
  if (sec.informesYPersonal) {
    const richPeritos = customPayload?.peritoStats || [];
    const fallbackPeritos = personalDiligenciamientoStats || [];
    const peritoBarItems =
      richPeritos.length > 0
        ? richPeritos.map((p, i) => ({
            label: safeText(p.personal, '-'),
            value: p.expedientesTotal,
            color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
          }))
        : fallbackPeritos.map((p, i) => ({
            label: safeText(p.personal, '-'),
            value: p.count,
            color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
          }));

    if (includeCharts && peritoBarItems.length > 0) {
      const peritoBarImg = renderHorizontalBarsPng(
        'Expedientes Asignados por Personal de Diligenciamiento',
        peritoBarItems
      );
      if (peritoBarImg) {
        const ch = 42;
        currentY = ensurePdfSpace(doc, currentY, ch + 4);
        drawChartInBox(doc, peritoBarImg, 14, currentY, contentW, ch);
        currentY += ch + 6;
      }
    }

    currentY = ensurePdfSpace(doc, currentY, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text(
      `IV. INFORMES TÉCNICOS DESIGNADOS (${st.informesDesignados ?? 0}) Y PERSONAL A CARGO DEL DILIGENCIAMIENTO`,
      14,
      currentY
    );

    if (richPeritos.length > 0) {
      autoTable(doc, {
        startY: currentY + 3,
        head: [['Personal / Perito Designado', 'Expedientes', 'Inf. Técnicos', 'Pendientes', 'Finalizados', 'Elementos']],
        body: richPeritos.map((p) => [
          safeText(p.personal, '-'),
          String(p.expedientesTotal),
          String(p.informesDesignados),
          String(p.pendientes),
          String(p.finalizados),
          String(p.elementosAsignados)
        ]),
        theme: 'striped',
        headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.4 },
        styles: { fontSize: 7, cellPadding: 2 },
        columnStyles: {
          1: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
          2: { halign: 'center', cellWidth: 22 },
          3: { halign: 'center', cellWidth: 22 },
          4: { halign: 'center', cellWidth: 22 },
          5: { halign: 'center', cellWidth: 22 }
        }
      });
    } else {
      autoTable(doc, {
        startY: currentY + 3,
        head: [['Efectivo / Perito Designado', 'Expedientes / Informes Asignados']],
        body:
          fallbackPeritos.length > 0
            ? fallbackPeritos.map((p) => [safeText(p.personal, '-'), String(p.count)])
            : [['Sin personal asignado en el período', '0']],
        theme: 'striped',
        headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
        styles: { fontSize: 7, cellPadding: 2 },
        columnStyles: { 1: { halign: 'center', fontStyle: 'bold', cellWidth: 44 } }
      });
    }
    currentY = (doc as any).lastAutoTable.finalY + 6;

    const infList = customPayload?.informesList || [];
    if (infList.length > 0) {
      currentY = ensurePdfSpace(doc, currentY, 26);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(51, 65, 85);
      doc.text(`Detalle de Informes Técnicos Designados (${infList.length})`, 14, currentY);

      autoTable(doc, {
        startY: currentY + 2.5,
        head: [['N° Inf. Técnico', 'Expediente', 'Fecha Pericia', 'Personal a Cargo', 'Juzgado', 'Estado']],
        body: infList.slice(0, 60).map((inf) => [
          safeText(inf.informeTecnicoNro, '-'),
          `${inf.expedienteNro}/${inf.anio}`,
          safeText(inf.fechaPericia, '-'),
          safeText(inf.perito, 'Sin asignar'),
          safeText(inf.juzgado, '-'),
          safeText(inf.estado, '-')
        ]),
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7 },
        styles: { fontSize: 6.7, cellPadding: 1.8 }
      });
      currentY = (doc as any).lastAutoTable.finalY + 7;
    } else {
      currentY += 1;
    }
  }

  // Causas PPI
  if (sec.causasPpi) {
    const ppiExps = (customPayload?.expedientesList || []).filter((exp) => {
      const c = parseExpCustom(exp);
      return Boolean(c.isPPI) || (Array.isArray(c.personalPolicialInvolucrado) && c.personalPolicialInvolucrado.length > 0);
    });

    if (includeCharts && (st.ppiCount ?? 0) > 0) {
      const ppiDonut = renderDonutChartPng(
        'Causas con Personal Policial Involucrado (PPI)',
        [
          { label: 'PPI Con Oficio', value: st.ppiConOficio ?? 0, color: '#0284C7' },
          { label: 'PPI Sin Oficio', value: st.ppiSinOficio ?? 0, color: '#D97706' }
        ],
        'PPI'
      );
      if (ppiDonut) {
        const ch = 38;
        currentY = ensurePdfSpace(doc, currentY, ch + 4);
        drawChartInBox(doc, ppiDonut, 14, currentY, contentW * 0.6, ch);
        currentY += ch + 5;
      }
    }

    currentY = ensurePdfSpace(doc, currentY, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text(
      `V. CAUSAS CON PERSONAL POLICIAL INVOLUCRADO (PPI: ${st.ppiCount ?? ppiExps.length})`,
      14,
      currentY
    );

    autoTable(doc, {
      startY: currentY + 3,
      head: [['Expediente', 'Efectivo Involucrado', 'Plaza', 'Juzgado', 'Inf. Téc.', 'Estado']],
      body:
        ppiExps.length > 0
          ? ppiExps.map((exp) => {
              const c = parseExpCustom(exp);
              return [
                `${exp.nroExpediente}/${exp.anio}`,
                `${c.ppiJerarquia || ''} ${c.ppiApellidoNombre || 'Sin Asignar'}`.trim(),
                c.ppiPlaza || 'S/P',
                safeText(exp.juzgado, '-'),
                c.informeTecnicoNro || '-',
                safeText(exp.estado, '-')
              ];
            })
          : [['-', `Total registrado: ${st.ppiCount ?? 0} causa/s PPI (Con Oficio: ${st.ppiConOficio ?? 0} / Sin Oficio: ${st.ppiSinOficio ?? 0})`, '-', '-', '-', '-']],
      theme: 'grid',
      headStyles: { fillColor: [2, 132, 199], textColor: 255, fontSize: 7.3 },
      styles: { fontSize: 6.9, cellPadding: 2 }
    });
    currentY = (doc as any).lastAutoTable.finalY + 7;
  }

  // Optional Nominal Expedientes Listing
  if (sec.incluirListadoExpedientes && customPayload?.expedientesList) {
    const expList = customPayload.expedientesList;
    currentY = ensurePdfSpace(doc, currentY, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text(`VI. ANEXO DETALLADO DE EXPEDIENTES DEL PERÍODO (${expList.length})`, 14, currentY);

    autoTable(doc, {
      startY: currentY + 3,
      head: [['Expte/Año', 'Ingreso', 'Juzgado', 'Requerimiento', 'Inf. Téc. / Perito', 'Estado']],
      body:
        expList.length > 0
          ? expList.map((e) => {
              const c = parseExpCustom(e);
              const inf = c.informeTecnicoNro ? `Inf. ${c.informeTecnicoNro}` : '';
              const per = c.personalDiligenciamiento || e.personalAsignado || '';
              return [
                `${e.nroExpediente || '-'}/${e.anio || '-'}`,
                safeText(e.fechaIngreso, '-'),
                safeText(e.juzgado, '-'),
                safeText(e.tipoRequerimiento, '-'),
                [inf, per].filter(Boolean).join(' · ') || '-',
                safeText(e.estado, '-')
              ];
            })
          : [['-', '-', 'Sin expedientes en el período seleccionado', '-', '-', '-']],
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.2 },
      styles: { fontSize: 6.7, cellPadding: 1.8 }
    });
    currentY = (doc as any).lastAutoTable.finalY + 7;
  }

  drawSgpSignatureBlock(doc, config, currentY);
  applySgpPageFooters(doc, config);
  return doc;
}

export function exportSgpDashboardReportPDF(
  config?: InstitutionalConfig,
  yearSelected = '2026',
  periodLabel = 'Período Oficial',
  stats?: DashboardReportStats,
  reqDistribution?: { req: string; count: number }[],
  courtDistribution?: { court: string; count: number }[],
  options?: SgpPdfOptions,
  elementosSummary?: DashboardElementosSummary,
  personalDiligenciamientoStats?: { personal: string; count: number }[],
  customPayload?: DashboardCustomReportPayload
) {
  const doc = generateSgpDashboardReportDoc(
    config,
    yearSelected,
    periodLabel,
    stats,
    reqDistribution,
    courtDistribution,
    options,
    elementosSummary,
    personalDiligenciamientoStats,
    customPayload
  );
  doc.save(`SISDIF_Informe_Gestion_${yearSelected}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   2. EXPEDIENTES LOGBOOK REPORT (SIN DEPENDENCIA SOLICITANTE)
   ========================================================================================= */

export function generateExpedientesLogbookDoc(
  config?: InstitutionalConfig,
  expedientesList: Expediente[] = [],
  filterTitle = 'Libro de Registro de Expedientes y Pericias Forenses',
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const list = Array.isArray(expedientesList) ? expedientesList : [];

  const startY = drawSgpHeader(
    doc,
    config,
    'LIBRO OFICIAL DE REGISTRO DE EXPEDIENTES Y PERICIAS INFORMÁTICAS',
    `${filterTitle} • Total Causas: ${list.length} • División Informática Forense (D.I.F.)`
  );

  const defaultColHeaders = [
    { key: 'expediente', header: 'Expediente/Año' },
    { key: 'fecha', header: 'Fecha Ingreso' },
    { key: 'oficio', header: 'Oficio/Año/Letra' },
    { key: 'juzgado', header: 'Juzgado' },
    { key: 'dependencia', header: 'Dependencia' },
    { key: 'tipoReq', header: 'Requerimiento / Inf. Téc.' },
    { key: 'resumen', header: 'Carátula / Resumen' },
    { key: 'tarea', header: 'Diligenciamiento / Elevación' },
    { key: 'informeNro', header: 'N° Inf. Técnico' },
    { key: 'perito', header: 'Perito / Operador' },
    { key: 'estado', header: 'Estado' }
  ];

  const baseOrderKeys = options?.columnOrder && options.columnOrder.length > 0
    ? [
        ...options.columnOrder.filter((k) => defaultColHeaders.some((c) => c.key === k)),
        ...defaultColHeaders.map((c) => c.key).filter((k) => !options.columnOrder!.includes(k))
      ]
    : ['expediente', 'fecha', 'oficio', 'juzgado', 'tipoReq', 'resumen', 'tarea', 'dependencia', 'informeNro', 'perito', 'estado'];

  const colDefMap = new Map(defaultColHeaders.map((c) => [c.key, c]));
  const activeColKeys = baseOrderKeys.filter((k) => {
    if (options?.visibleColumns) {
      if (Object.prototype.hasOwnProperty.call(options.visibleColumns, k)) {
        return options.visibleColumns[k] !== false;
      }
      // Keep new optional columns disabled by default unless selected
      return false;
    }
    return ['expediente', 'fecha', 'oficio', 'juzgado', 'tipoReq', 'resumen', 'tarea'].includes(k);
  });

  const resolvedActiveKeys = activeColKeys.length > 0 ? activeColKeys : ['expediente', 'resumen'];
  const finalHeaders = resolvedActiveKeys.map((k) => colDefMap.get(k)?.header || k);

  const rows = list.map((e) => {
    let custom: any = {};
    try {
      custom = e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {};
    } catch {
      // ignore
    }

    const expAnio = `${e.nroExpediente || '-'}/${e.anio || '-'}`;
    const fecha = e.fechaIngreso || '-';

    let oficioTexto = '-';
    if (custom.oficioNro) {
      oficioTexto = `${custom.oficioNro}/${custom.oficioAnio || e.anio || ''}/${custom.oficioLetras || 'S/L'}`;
    } else if (custom.oficioOrigen) {
      oficioTexto = custom.oficioOrigen;
    } else if (e.tipoOficio === 'Sin Oficio' || custom.isFaltaOficio) {
      oficioTexto = 'SIN OFICIO';
    } else {
      oficioTexto = e.tipoOficio || '-';
    }

    const juzgado = e.juzgado || '-';
    const dependencia = e.dependenciaSolicitante || custom.dependenciaSolicitante || '-';
    const infTec = custom.informeTecnicoNro ? `Inf. Téc. N° ${custom.informeTecnicoNro}` : '';
    const perito = custom.personalDiligenciamiento || e.personalAsignado || '-';
    const fechaPericia = custom.fechaPericia ? `Pericia: ${custom.fechaPericia}` : '';

    const tipoReqParts = [e.tipoRequerimiento || '-', infTec, fechaPericia].filter(Boolean);
    const tipoReq = tipoReqParts.join('\n');

    const resumen = custom.resumen || e.caratula || '-';

    let tarea = '-';
    if (custom.tareaRealizada) {
      tarea = custom.tareaRealizada;
    } else if (e.estado === 'Elevado') {
      tarea = `ELEVADO (${e.fechaElevacion || '-'}${e.horaElevacion ? ` ${e.horaElevacion}` : ''}${e.personalRecibeAjeno ? ` - Recibe: ${e.personalRecibeAjeno}` : ''})`;
    } else if (e.estado === 'Diligenciado') {
      tarea = `DILIGENCIADA${perito !== '-' ? ` (${perito})` : ''}`;
    } else {
      tarea = perito !== '-' ? `En trámite (${perito})` : 'En trámite';
    }

    const valByKey: Record<string, string> = {
      expediente: expAnio,
      fecha,
      oficio: oficioTexto,
      juzgado,
      dependencia,
      tipoReq,
      resumen,
      tarea,
      informeNro: custom.informeTecnicoNro || '-',
      perito,
      estado: e.estado || 'En Trámite'
    };

    return resolvedActiveKeys.map((k) => valByKey[k] ?? '-');
  });

  const isPortrait = orientation === 'portrait';
  const showCharts = options?.incluirGraficos !== false;

  let tableStartY = startY;
  if (showCharts && list.length > 0) {
    const pageW = doc.internal.pageSize.getWidth();
    const contentW = pageW - 28;
    const enTramite = list.filter((e) => e.estado === 'En Trámite' || e.estado === 'Iniciado').length;
    const dilig = list.filter((e) => e.estado === 'Diligenciado' || e.estado === 'Elevado').length;
    const otrosEst = Math.max(0, list.length - enTramite - dilig);
    const reqCounts = new Map<string, number>();
    list.forEach((e) => {
      const r = safeText(e.tipoRequerimiento, 'Otros');
      reqCounts.set(r, (reqCounts.get(r) || 0) + 1);
    });
    const reqArr = Array.from(reqCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({ label, value, color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length] }));

    const donutImg = renderDonutChartPng(
      'Estado de Expedientes',
      [
        { label: 'En Trámite', value: enTramite, color: '#2563EB' },
        { label: 'Diligenciados / Elevados', value: dilig, color: '#0D9488' },
        ...(otrosEst > 0 ? [{ label: 'Otros Estados', value: otrosEst, color: '#64748B' }] : [])
      ],
      'CAUSAS'
    );
    const barsImg = renderHorizontalBarsPng('Distribución por Requerimiento', reqArr);

    const chartH = 38;
    const halfW = (contentW - 4) / 2;
    if (donutImg && barsImg) {
      drawChartInBox(doc, donutImg, 14, tableStartY, halfW, chartH);
      drawChartInBox(doc, barsImg, 14 + halfW + 4, tableStartY, halfW, chartH);
      tableStartY += chartH + 5;
    }
  }

  autoTable(doc, {
    startY: tableStartY,
    head: [finalHeaders.length > 0 ? finalHeaders : ['Expediente/Año', 'Resumen']],
    body: rows.length > 0 ? rows : [[...finalHeaders.map(() => '-')]],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7, fontStyle: 'bold' },
    styles: { fontSize: isPortrait ? 5.8 : 6.6, cellPadding: isPortrait ? 1.5 : 2, overflow: 'linebreak' },
    didParseCell: (data) => {
      if (data.section === 'body' && rows.length > 0) {
        const item = list[data.row.index];
        if (item) {
          try {
            const parsed = item.customFieldsJson ? JSON.parse(item.customFieldsJson) : {};
            if (parsed.isPPI) {
              data.cell.styles.fillColor = [224, 242, 254];
              data.cell.styles.textColor = [12, 74, 110];
            }
          } catch {
            // ignore
          }
        }
      }
    }
  });

  drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable?.finalY || tableStartY + 20);
  applySgpPageFooters(doc, config);
  return doc;
}

export function exportExpedientesLogbookPDF(
  config: InstitutionalConfig,
  expedientesList: Expediente[],
  filterTitle = 'Libro de Registro de Expedientes y Pericias Forenses',
  options?: SgpPdfOptions
) {
  const doc = generateExpedientesLogbookDoc(config, expedientesList, filterTitle, options);
  doc.save(`SISDIF_Libro_Expedientes_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   2B. RECIBO DE ENTREGA AL PERSONAL DESIGNADO / REPORTE INDIVIDUAL POR EXPEDIENTE
   ========================================================================================= */

export function generateExpedienteCasoReportDoc(
  config?: InstitutionalConfig,
  expediente: Expediente = {} as Expediente,
  linkedElementos: ElementoPeritado[] = [],
  options?: ExpedienteCasoPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - 28;

  const fc: ExpedienteReciboFieldsConfig = {
    ...DEFAULT_RECIBO_FIELDS_CONFIG,
    ...(options?.fieldsConfig || {})
  };

  let custom: any = {};
  try {
    custom = expediente.customFieldsJson ? JSON.parse(expediente.customFieldsJson) : {};
  } catch {
    custom = {};
  }

  const nroLabel = custom.isFaltaOficio
    ? expediente.nroExpediente
      ? `SIN OFICIO (FO-${expediente.nroExpediente})`
      : 'SIN OFICIO (Preliminar)'
    : `N° ${safeText(expediente.nroExpediente, 'S/N')}/${safeText(expediente.anio, '-')}`;

  const oficioText = custom.isFaltaOficio
    ? 'SIN OFICIO (Actuación Directa)'
    : [
        safeText(expediente.tipoOficio, 'Oficio'),
        custom.oficioOrigen ? `N° ${custom.oficioOrigen}` : '',
        custom.anioOficio ? `Año ${custom.anioOficio}` : '',
        custom.letrasOficio ? `Letras: ${custom.letrasOficio}` : ''
      ]
        .filter(Boolean)
        .join(' — ');

  const globalDias = config?.diasParaInforme || 10;
  const effectiveVencimiento = computeExpedienteVencimiento(expediente, globalDias);

  let plazoStatusText = safeText(effectiveVencimiento, 'Sin vencimiento fijo');
  if (expediente.estado === 'Elevado' || expediente.estado === 'Diligenciado' || expediente.estado === 'Archivado') {
    plazoStatusText = `${safeText(effectiveVencimiento, '-')} (${expediente.estado})`;
  } else if (effectiveVencimiento && effectiveVencimiento.includes('/')) {
    const parts = effectiveVencimiento.split('/');
    if (parts.length === 3) {
      const targetDate = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const diffDays = Math.ceil((targetDate.getTime() - today.getTime()) / (1000 * 3600 * 24));
      const alerta = config?.diasAlertaProximo ?? 3;
      if (diffDays < 0) {
        plazoStatusText = `${effectiveVencimiento} — VENCIDO (${Math.abs(diffDays)} día/s de atraso)`;
      } else if (diffDays <= alerta) {
        plazoStatusText = `${effectiveVencimiento} — PRÓXIMO A VENCER (${diffDays} día/s)`;
      } else {
        plazoStatusText = `${effectiveVencimiento} — En término (${diffDays} día/s)`;
      }
    }
  }

  const personalDesignado = safeText(
    custom.personalDiligenciamiento || custom.personalACargo || expediente.personalAsignado,
    'Personal de Turno'
  );

  let currentY = drawSgpHeader(
    doc,
    config,
    `RECIBO DE ENTREGA PARA PERICIA INFORMÁTICA — ${nroLabel}`,
    `División Informática Forense (D.I.F.) • Estado: ${safeText(expediente.estado, 'Iniciado')} • Emisión: ${new Date().toLocaleDateString('es-AR')} ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} hs`
  );

  // Delivery Receipt Intro Banner
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(14, currentY, contentW, 14, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  const introText = `Por medio del presente se hace entrega formal de las actuaciones y/o elementos detallados al personal designado para realizar la labor pericial: ${personalDesignado}${custom.informeTecnicoNro ? ` (Informe Técnico N° ${custom.informeTecnicoNro}/${safeText(expediente.anio, '-')})` : ''}.`;
  const splitIntro = doc.splitTextToSize(introText, contentW - 8);
  doc.text(splitIntro, 18, currentY + 5.5);
  currentY += 18;

  let sectionIdx = 1;
  const roman = (n: number) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][n - 1] || String(n);

  // I. Datos del Expediente, Oficio y Pedido
  const section1Rows: [string, string][] = [];
  if (fc.datosExpediente) {
    section1Rows.push(
      ['Expediente N° / Año', `${nroLabel}  |  Estado: ${safeText(expediente.estado, '-')}  |  Prioridad: ${safeText(expediente.prioridad, 'Normal')}`],
      ['Tipo de Requerimiento Pericial', `${safeText(expediente.tipoRequerimiento, '-')}${expediente.tipoRequerimientoDetalle ? ` — ${expediente.tipoRequerimientoDetalle}` : ''}`],
      ['Fecha de Expediente y Plazo', `Fecha: ${safeText(expediente.fechaIngreso, '-')}  |  Plazo General: ${globalDias} días  |  Vencimiento: ${plazoStatusText}`]
    );
  }
  if (fc.fechaRecepcionElementos) {
    const isRetiro =
      custom.modalidadRecepcionElementos === 'A_RETIRAR' ||
      (!custom.fechaRecepcionElementos && Boolean(custom.fechaRetiroElementos));
    const elemSitText = isRetiro
      ? `A RETIRAR — Fecha programada: ${safeText(custom.fechaRetiroElementos, 'Pendiente')}${custom.retiroLugar ? ` | Lugar: ${custom.retiroLugar}` : ''}${custom.retiroObservaciones ? ` | ${custom.retiroObservaciones}` : ''}`
      : `Recepcionados en División — Fecha: ${safeText(custom.fechaRecepcionElementos, 'Pendiente de registro')}`;
    section1Rows.push([
      'Situación de Elementos a Peritar',
      elemSitText
    ]);
  }
  if (fc.datosOficio) {
    section1Rows.push(['Datos del Oficio', oficioText]);
  }
  if (fc.juzgadoDependencia) {
    const depValue = (expediente.dependenciaSolicitante || custom.dependenciaSolicitante || '').trim();
    if (depValue) {
      section1Rows.push(['Dependencia Solicitante', depValue]);
    }
    section1Rows.push(['Juzgado Interviniente', safeText(expediente.juzgado, '-')]);
  }
  if (fc.resumenPedido) {
    section1Rows.push(['Resumen Expediente (Pedido)', safeText(expediente.caratula || custom.resumen, '-')]);
  }
  if (fc.observaciones) {
    section1Rows.push(['Observaciones', safeText(expediente.observaciones, 'Sin observaciones adicionales registradas.')]);
  }

  if (section1Rows.length > 0) {
    currentY = ensurePdfSpace(doc, currentY, 30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text(`${roman(sectionIdx++)}. IDENTIFICACIÓN DEL EXPEDIENTE Y REQUERIMIENTO JUDICIAL`, 14, currentY);

    autoTable(doc, {
      startY: currentY + 2.5,
      head: [['Campo / Dato Seleccionado', 'Detalle Registrado']],
      body: section1Rows,
      theme: 'grid',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
      styles: { fontSize: 7.2, cellPadding: 2, overflow: 'linebreak' },
      columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold', fillColor: [248, 250, 252] } }
    });

    currentY = (doc as any).lastAutoTable.finalY + 6;
  }

  // II. Diligenciamiento e Informe Técnico
  if (fc.diligenciamientoInforme) {
    currentY = ensurePdfSpace(doc, currentY, 34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text(`${roman(sectionIdx++)}. PERSONAL DESIGNADO E INFORME TÉCNICO`, 14, currentY);

    const infTecStr = custom.informeTecnicoNro
      ? `N° ${custom.informeTecnicoNro}/${safeText(expediente.anio, '-')}${custom.informeTecnicoSerie ? ` (${custom.informeTecnicoSerie})` : ''}`
      : 'Sin designar';

    autoTable(doc, {
      startY: currentY + 2.5,
      head: [['Parámetro de Asignación Pericial', 'Información Designada']],
      body: [
        ['Personal Designado para la Pericia', personalDesignado],
        ['Personal a Cargo de la Instrucción', safeText(custom.personalACargo || expediente.personalAsignado, '-')],
        ['N° de Informe Técnico', infTecStr],
        ['Fecha de Pericia', safeText(custom.fechaPericia, 'Pendiente de designación')],
        ['Tarea Realizada / Solicitada', safeText(custom.resumenTareaRealizada || custom.tareaRealizada, 'Sin detalle textual registrado.')]
      ],
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
      styles: { fontSize: 7.2, cellPadding: 2, overflow: 'linebreak' },
      columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold', fillColor: [248, 250, 252] } }
    });

    currentY = (doc as any).lastAutoTable.finalY + 6;
  }

  // III. Causa con Personal Policial Involucrado (PPI) si corresponde
  if (fc.personalPolicialInvolucrado && custom.isPPI) {
    currentY = ensurePdfSpace(doc, currentY, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(3, 105, 161);
    doc.text(`${roman(sectionIdx++)}. PERSONAL POLICIAL INVOLUCRADO (CAUSA PPI)`, 14, currentY);

    const ppiRows: any[][] =
      Array.isArray(custom.personalPolicialInvolucrado) && custom.personalPolicialInvolucrado.length > 0
        ? custom.personalPolicialInvolucrado.map((p: any) => [
            safeText(p.jerarquia, '-'),
            safeText(p.apellidoNombre, '-'),
            safeText(p.plaza, '-'),
            safeText(p.dni, '-'),
            safeText(p.observaciones || p.situacionRevista, '-')
          ])
        : [[
            safeText(custom.ppiJerarquia, '-'),
            safeText(custom.ppiApellidoNombre, '-'),
            safeText(custom.ppiPlaza, '-'),
            safeText(custom.ppiDni, '-'),
            safeText(custom.ppiDetalles, '-')
          ]];

    autoTable(doc, {
      startY: currentY + 2.5,
      head: [['Jerarquía', 'Apellido y Nombre', 'Plaza', 'D.N.I.', 'Observaciones / Situación']],
      body: ppiRows,
      theme: 'grid',
      headStyles: { fillColor: [3, 105, 161], textColor: 255, fontSize: 7.2 },
      styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak' }
    });

    currentY = (doc as any).lastAutoTable.finalY + 6;
  }

  // IV. Elementos Informáticos vinculados al caso
  if (fc.elementosInformaticos || fc.resultadosObservacionesElemento) {
    currentY = ensurePdfSpace(doc, currentY, 32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text(
      `${roman(sectionIdx++)}. ELEMENTOS INFORMÁTICOS ENTREGADOS / SOMETIDOS A PERICIA (${linkedElementos.length})`,
      14,
      currentY
    );

    const includeRes = fc.resultadosObservacionesElemento;
    const elemHead = includeRes
      ? [['#', 'Elemento', 'Marca / Modelo', 'Identificación Técnica', 'Tarea Realizada', 'Resultado y Observaciones', 'Estado']]
      : [['#', 'Elemento', 'Marca / Modelo', 'Identificación Técnica', 'Tarea Realizada', 'Fecha / Perito']];

    const elemBody =
      linkedElementos.length > 0
        ? linkedElementos.map((el, idx) => {
            const colEst = formatColorEstadoDisplay(el);
            const baseCols = [
              String(idx + 1),
              safeText(el.elemento, '-'),
              [safeText(el.marca), safeText(el.modelo)].filter(Boolean).join(' ') || '-',
              [
                el.serie ? `S/N: ${el.serie}` : '',
                el.imei ? `IMEI: ${el.imei}` : '',
                el.capacidad ? `Cap.: ${el.capacidad}` : '',
                colEst ? colEst : ''
              ]
                .filter(Boolean)
                .join('\n') || '-',
              safeText(el.tareaRealizada, '-')
            ];
            if (includeRes) {
              const resAndObs = [
                el.resultadoDetalle ? `Res.: ${el.resultadoDetalle}` : '',
                el.observaciones ? `Obs.: ${el.observaciones}` : '',
                el.operador ? `Operador: ${el.operador}` : '',
                el.peritoFirmante ? `Firmante: ${el.peritoFirmante}` : '',
                el.fechaPericia || el.personalDiligenciamiento
                  ? `(${[el.fechaPericia, el.personalDiligenciamiento].filter(Boolean).join(' - ')})`
                  : ''
              ]
                .filter(Boolean)
                .join('\n') || '-';
              return [...baseCols, resAndObs, safeText(el.estadoPericia, 'Pendiente')];
            }
            return [
              ...baseCols,
              [
                el.fechaPericia || '',
                el.personalDiligenciamiento || '',
                el.peritoFirmante ? `Firmante: ${el.peritoFirmante}` : '',
                el.operador ? `Op.: ${el.operador}` : ''
              ].filter(Boolean).join('\n') || '-'
            ];
          })
        : [
            includeRes
              ? ['-', 'Sin elementos informáticos cargados en este expediente', '-', '-', '-', '-', '-']
              : ['-', 'Sin elementos informáticos cargados en este expediente', '-', '-', '-', '-']
          ];

    autoTable(doc, {
      startY: currentY + 2.5,
      head: elemHead,
      body: elemBody,
      theme: 'grid',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 6.9 },
      styles: { fontSize: 6.4, cellPadding: 1.8, overflow: 'linebreak' },
      columnStyles: includeRes
        ? {
            0: { cellWidth: 8, halign: 'center' },
            6: { cellWidth: 20, halign: 'center', fontStyle: 'bold' }
          }
        : {
            0: { cellWidth: 8, halign: 'center' }
          },
      didParseCell: (data) => {
        if (includeRes && data.section === 'body' && data.column.index === 6 && linkedElementos.length > 0) {
          const est = String(data.cell.raw || '');
          if (est === 'Exitoso') {
            data.cell.styles.fillColor = [209, 250, 229];
            data.cell.styles.textColor = [6, 95, 70];
          } else if (est === 'Fallido') {
            data.cell.styles.fillColor = [255, 228, 230];
            data.cell.styles.textColor = [159, 18, 57];
          } else if (est === 'Peritado' || est === 'Entregado') {
            data.cell.styles.fillColor = [219, 234, 254];
            data.cell.styles.textColor = [30, 64, 175];
          }
        }
      }
    });

    currentY = (doc as any).lastAutoTable.finalY + 6;
  }

  // V. Elevación y Constancia de Entrega
  if (fc.elevacionEntrega) {
    currentY = ensurePdfSpace(doc, currentY, 30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text(`${roman(sectionIdx++)}. ELEVACIÓN DEL INFORME Y CONSTANCIA DE ENTREGA`, 14, currentY);

    const isElevado = expediente.estado === 'Elevado' || custom.condicionElevacion === 'Entregado';
    autoTable(doc, {
      startY: currentY + 2.5,
      head: [['Estado de Elevación', 'Fecha y Hora', 'Nota / Referencia', 'Persona que Recibe']],
      body: [
        [
          isElevado ? 'ELEVADO / ENTREGADO' : `PENDIENTE (${safeText(expediente.estado, 'En Trámite')})`,
          `${safeText(expediente.fechaElevacion, '-')} ${safeText(custom.horaElevacion || expediente.horaElevacion, '')}`.trim(),
          safeText(expediente.nroNotaElevacion, '-'),
          safeText(custom.personalRecibeAjeno || expediente.personalRecibeAjeno, '-')
        ]
      ],
      theme: 'grid',
      headStyles: { fillColor: [13, 148, 136], textColor: 255, fontSize: 7.2 },
      styles: { fontSize: 7.2, cellPadding: 2, overflow: 'linebreak' }
    });

    currentY = (doc as any).lastAutoTable.finalY + 6;
  }

  // VI. Imágenes Adjuntas (Oficio y Recibo) si se seleccionó y son imágenes
  const hasOficioImg = options?.oficioImageDataUrl && options.oficioImageDataUrl.startsWith('data:image');
  const hasReciboImg = options?.reciboImageDataUrl && options.reciboImageDataUrl.startsWith('data:image');

  if (fc.constanciasAdjuntas && (hasOficioImg || hasReciboImg)) {
    const imgBoxH = 62;
    currentY = ensurePdfSpace(doc, currentY, imgBoxH + 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text(`${roman(sectionIdx++)}. CONSTANCIAS DIGITALIZADAS ADJUNTAS`, 14, currentY);
    currentY += 4;

    const halfW = (contentW - 6) / 2;
    const drawAttachmentCard = (dataUrl: string, title: string, x: number, w: number) => {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, currentY, w, imgBoxH, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(title, x + w / 2, currentY + 5, { align: 'center' });
      try {
        drawChartInBox(doc, dataUrl, x + 3, currentY + 7, w - 6, imgBoxH - 10);
      } catch {
        doc.setFontSize(6.5);
        doc.text('Imagen adjunta disponible en el sistema digital', x + w / 2, currentY + imgBoxH / 2, { align: 'center' });
      }
    };

    if (hasOficioImg && hasReciboImg) {
      drawAttachmentCard(options!.oficioImageDataUrl!, 'Oficio Judicial Adjunto', 14, halfW);
      drawAttachmentCard(options!.reciboImageDataUrl!, 'Recibo de Elevación Adjunto', 14 + halfW + 6, halfW);
    } else if (hasOficioImg) {
      drawAttachmentCard(options!.oficioImageDataUrl!, 'Oficio Judicial Adjunto', 14, Math.min(contentW, 110));
    } else if (hasReciboImg) {
      drawAttachmentCard(options!.reciboImageDataUrl!, 'Recibo de Elevación Adjunto', 14, Math.min(contentW, 110));
    }
    currentY += imgBoxH + 6;
  }

  // Dual Receipt Footer: Left = Recibí Conforme (Personal Designado), Right = Autoridad Entregante (Times Italic)
  currentY = ensurePdfSpace(doc, currentY, 44);
  const sigTopY = currentY + 6;
  const colW = (contentW - 14) / 2;
  const leftX = 14;
  const rightCenterX = 14 + colW + 14 + colW / 2;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(leftX, sigTopY, colW, 30, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 58, 138);
  doc.text('RECIBÍ CONFORME — PERSONAL DESIGNADO', leftX + colW / 2, sigTopY + 5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(51, 65, 85);
  doc.text(`Aclaración: ${personalDesignado}`, leftX + 4, sigTopY + 11.5, { maxWidth: colW - 8 });
  doc.text('Fecha y Hora: ____/____/______  ____:____ hs', leftX + 4, sigTopY + 18.5);
  doc.setDrawColor(100, 116, 139);
  doc.line(leftX + 16, sigTopY + 25.5, leftX + colW - 8, sigTopY + 25.5);
  doc.setFontSize(6.5);
  doc.text('Firma del Personal Designado', leftX + colW / 2, sigTopY + 28.5, { align: 'center' });

  drawCenteredItalicSignature(doc, rightCenterX, sigTopY + 12, config);

  applySgpPageFooters(doc, config);
  return doc;
}

export function exportExpedienteCasoPDF(
  config?: InstitutionalConfig,
  expediente: Expediente = {} as Expediente,
  linkedElementos: ElementoPeritado[] = [],
  options?: ExpedienteCasoPdfOptions
) {
  const doc = generateExpedienteCasoReportDoc(config, expediente, linkedElementos, options);
  const safeNro = String(expediente.nroExpediente || 'Caso').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`SISDIF_Reporte_Caso_${safeNro}_${expediente.anio || ''}.pdf`);
}

/* =========================================================================================
   3. ELEMENTOS INFORMÁTICOS PERITADOS REPORT
   ========================================================================================= */

export function generateElementosPeritadosReportDoc(
  config?: InstitutionalConfig,
  elementosList: ElementoPeritado[] = [],
  filterTitle = 'Registro Oficial de Elementos Informáticos Peritados',
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const list = Array.isArray(elementosList) ? elementosList : [];
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - 28;

  let startY = drawSgpHeader(
    doc,
    config,
    'REGISTRO OFICIAL DE ELEMENTOS INFORMÁTICOS PERITADOS',
    `${filterTitle} • Emisión: ${new Date().toLocaleDateString('es-AR')} ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} hs`
  );

  const pendientes = list.filter((e) => !e.estadoPericia || e.estadoPericia === 'Pendiente').length;
  const enProceso = list.filter((e) => e.estadoPericia === 'En Proceso').length;
  const peritados = list.filter((e) => e.estadoPericia === 'Peritado').length;
  const exitosos = list.filter((e) => e.estadoPericia === 'Exitoso').length;
  const fallidos = list.filter((e) => e.estadoPericia === 'Fallido').length;
  const entregados = list.filter((e) => e.estadoPericia === 'Entregado').length;
  const cantidadPeritados = peritados + exitosos + fallidos + entregados;

  // KPI cards (Total, Cantidad de Peritados, Exitosos, Fallidos)
  const cardGap = 4;
  const cardW = (contentW - cardGap * 3) / 4;
  const cardH = 14.5;
  const kpis = [
    { title: 'TOTAL ELEMENTOS', val: String(list.length), sub: `${pendientes + enProceso} Pend. / En Proc.`, accent: [30, 58, 138] },
    { title: 'CANTIDAD DE PERITADOS', val: String(cantidadPeritados), sub: `${peritados} Perit. • ${entregados} Entreg.`, accent: [37, 99, 235] },
    { title: 'PERICIAS EXITOSAS', val: String(exitosos), sub: `${list.length > 0 ? Math.round((exitosos / list.length) * 100) : 0}% del total`, accent: [5, 150, 105] },
    { title: 'PERICIAS FALLIDAS', val: String(fallidos), sub: `${list.length > 0 ? Math.round((fallidos / list.length) * 100) : 0}% del total`, accent: [225, 29, 72] }
  ];

  kpis.forEach((k, idx) => {
    const cx = 14 + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(cx, startY, cardW, cardH, 1.5, 1.5, 'FD');

    doc.setFillColor(k.accent[0], k.accent[1], k.accent[2]);
    doc.roundedRect(cx, startY, 2.2, cardH, 1, 1, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(k.title, cx + 4.5, startY + 4.2);

    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(k.val, cx + 4.5, startY + 9.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.sub, cx + 4.5, startY + 12.8);
  });

  startY += cardH + 5;

  if (list.length > 0) {
    const tipoMap = new Map<string, number>();
    list.forEach((el) => {
      const t = safeText(el.elemento, 'Otro');
      tipoMap.set(t, (tipoMap.get(t) || 0) + 1);
    });
    const tipoArr = Array.from(tipoMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({
        label,
        value,
        color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
      }));

    const donutImg = renderDonutChartPng(
      'Resultado y Estado Pericial',
      [
        { label: 'Exitosos', value: exitosos, color: '#059669' },
        { label: 'Fallidos', value: fallidos, color: '#E11D48' },
        { label: 'Peritados', value: peritados, color: '#0D9488' },
        { label: 'Entregados', value: entregados, color: '#4F46E5' },
        { label: 'En Proceso', value: enProceso, color: '#2563EB' },
        { label: 'Pendientes', value: pendientes, color: '#D97706' }
      ],
      'ELEMENTOS'
    );
    const barsImg = renderHorizontalBarsPng('Distribución por Tipo de Elemento', tipoArr);

    const chartH = 38;
    const halfW = (contentW - 4) / 2;
    if (donutImg && barsImg) {
      drawChartInBox(doc, donutImg, 14, startY, halfW, chartH);
      drawChartInBox(doc, barsImg, 14 + halfW + 4, startY, halfW, chartH);
      startY += chartH + 5;
    }

    // Resumen Por Año & Resumen Por Elemento
    const byYearMap = new Map<string, { total: number; peritadosTotal: number; exitosos: number; fallidos: number; pendientes: number }>();
    const byElemMap = new Map<string, { total: number; peritadosTotal: number; exitosos: number; fallidos: number; pendientes: number }>();

    list.forEach((el) => {
      const yr = safeText(el.anio, 'S/A');
      const tp = safeText(el.elemento, 'Otro');
      const st = el.estadoPericia || 'Pendiente';
      const isPerit = st === 'Peritado' || st === 'Exitoso' || st === 'Fallido' || st === 'Entregado';

      const curY = byYearMap.get(yr) || { total: 0, peritadosTotal: 0, exitosos: 0, fallidos: 0, pendientes: 0 };
      curY.total++;
      if (isPerit) curY.peritadosTotal++;
      else curY.pendientes++;
      if (st === 'Exitoso') curY.exitosos++;
      if (st === 'Fallido') curY.fallidos++;
      byYearMap.set(yr, curY);

      const curE = byElemMap.get(tp) || { total: 0, peritadosTotal: 0, exitosos: 0, fallidos: 0, pendientes: 0 };
      curE.total++;
      if (isPerit) curE.peritadosTotal++;
      else curE.pendientes++;
      if (st === 'Exitoso') curE.exitosos++;
      if (st === 'Fallido') curE.fallidos++;
      byElemMap.set(tp, curE);
    });

    const yearRows = Array.from(byYearMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([yr, v]) => [yr, String(v.total), String(v.peritadosTotal), String(v.exitosos), String(v.fallidos), String(v.pendientes)]);

    const elemTypeRows = Array.from(byElemMap.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .map(([tp, v]) => [tp, String(v.total), String(v.peritadosTotal), String(v.exitosos), String(v.fallidos), String(v.pendientes)]);

    startY = ensurePdfSpace(doc, startY, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 58, 138);
    doc.text('RESUMEN ESTADÍSTICO POR AÑO Y POR TIPO DE ELEMENTO', 14, startY);

    autoTable(doc, {
      startY: startY + 2.5,
      head: [['Año', 'Total Reg.', 'Cant. Peritados', 'Exitosos', 'Fallidos', 'Pend./Proc.']],
      body: yearRows,
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 6.8 },
      styles: { fontSize: 6.5, cellPadding: 1.5, halign: 'center' },
      columnStyles: { 0: { fontStyle: 'bold' }, 3: { textColor: [5, 150, 105], fontStyle: 'bold' }, 4: { textColor: [225, 29, 72], fontStyle: 'bold' } }
    });

    startY = (doc as any).lastAutoTable.finalY + 4;
    startY = ensurePdfSpace(doc, startY, 22);

    autoTable(doc, {
      startY,
      head: [['Elemento Informático', 'Total Reg.', 'Cant. Peritados', 'Exitosos', 'Fallidos', 'Pend./Proc.']],
      body: elemTypeRows,
      theme: 'grid',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 6.8 },
      styles: { fontSize: 6.5, cellPadding: 1.5, halign: 'center' },
      columnStyles: { 0: { halign: 'left', fontStyle: 'bold' }, 3: { textColor: [5, 150, 105], fontStyle: 'bold' }, 4: { textColor: [225, 29, 72], fontStyle: 'bold' } }
    });

    startY = (doc as any).lastAutoTable.finalY + 5;
  }

  const rows = list.map((el, idx) => {
    const expStr = el.expedienteNro ? `${el.expedienteNro}/${el.anio || '-'}` : '-';
    const infStr = safeText(el.informeTecnicoNro, '-');
    const brandModel = [safeText(el.marca), safeText(el.modelo)].filter(Boolean).join(' ') || '-';
    const colEst = formatColorEstadoDisplay(el);
    const ids = [
      el.serie ? `S/N: ${el.serie}` : '',
      el.imei ? `IMEI: ${el.imei}` : '',
      el.capacidad ? `Cap.: ${el.capacidad}` : '',
      colEst ? colEst : ''
    ]
      .filter(Boolean)
      .join('\n') || '-';
    const periciaStr = [
      el.fechaPericia ? `Fecha: ${el.fechaPericia}` : '',
      el.personalDiligenciamiento ? `Perito: ${el.personalDiligenciamiento}` : '',
      el.peritoFirmante ? `Firmante: ${el.peritoFirmante}` : '',
      el.operador ? `Op.: ${el.operador}` : ''
    ]
      .filter(Boolean)
      .join('\n') || '-';

    return [
      String(idx + 1),
      expStr,
      infStr,
      safeText(el.elemento, '-'),
      brandModel,
      ids,
      safeText(el.tareaRealizada, '-'),
      periciaStr,
      safeText(el.estadoPericia, 'Pendiente')
    ];
  });

  startY = ensurePdfSpace(doc, startY, 22);
  autoTable(doc, {
    startY,
    head: [['#', 'Expte./Año', 'Inf. Téc.', 'Elemento', 'Marca / Modelo', 'Identificación Técnica', 'Tarea Realizada', 'Fecha / Perito', 'Estado']],
    body: rows.length > 0 ? rows : [['-', '-', '-', 'Sin elementos peritados registrados', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7, fontStyle: 'bold' },
    styles: {
      fontSize: orientation === 'portrait' ? 5.8 : 6.6,
      cellPadding: orientation === 'portrait' ? 1.5 : 2,
      overflow: 'linebreak'
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 22, fontStyle: 'bold' },
      2: { cellWidth: 20 },
      8: { cellWidth: 20, halign: 'center', fontStyle: 'bold' }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 8 && list.length > 0) {
        const est = String(data.cell.raw || '');
        if (est === 'Exitoso') {
          data.cell.styles.fillColor = [209, 250, 229];
          data.cell.styles.textColor = [6, 95, 70];
        } else if (est === 'Fallido') {
          data.cell.styles.fillColor = [255, 228, 230];
          data.cell.styles.textColor = [159, 18, 57];
        }
      }
    }
  });

  drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable?.finalY || startY + 20);
  applySgpPageFooters(doc, config);
  return doc;
}

export function exportElementosPeritadosPDF(
  config?: InstitutionalConfig,
  elementosList: ElementoPeritado[] = [],
  filterTitle = 'Registro Oficial de Elementos Informáticos Peritados',
  options?: SgpPdfOptions
) {
  const doc = generateElementosPeritadosReportDoc(config, elementosList, filterTitle, options);
  doc.save(`SISDIF_Elementos_Peritados_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   4. PERSONAL ROSTER REPORT (JERARQUÍA, APELLIDO Y NOMBRE, DNI, F. NACIMIENTO, CUMPLEAÑOS)
   ========================================================================================= */

export function generatePersonalRosterDoc(
  config?: InstitutionalConfig,
  personalList: Personal[] = [],
  options?: PersonalRosterOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const filtered = Array.isArray(personalList) ? [...personalList] : [];

  const startY = drawSgpHeader(
    doc,
    config,
    'NÓMINA GENERAL DE PERSONAL POLICIAL — S.I.S.D.I.F.',
    `División Informática Forense (D.I.F.) • Total de Efectivos: ${filtered.length} • Emisión: ${new Date().toLocaleDateString('es-AR')}`
  );

  let rosterStartY = startY;
  if (filtered.length > 0) {
    const pageW = doc.internal.pageSize.getWidth();
    const contentW = pageW - 28;
    const jerMap = new Map<string, number>();
    filtered.forEach((p) => {
      const j = safeText(p.jerarquia, 'Sin jerarquía');
      jerMap.set(j, (jerMap.get(j) || 0) + 1);
    });
    const jerArr = Array.from(jerMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({ label, value, color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length] }));

    const barsImg = renderHorizontalBarsPng('Distribución por Jerarquía Policial', jerArr);
    const chartH = 38;
    if (barsImg) {
      drawChartInBox(doc, barsImg, 14, rosterStartY, contentW, chartH);
      rosterStartY += chartH + 5;
    }
  }

  const isGrouped = options?.discriminarGrupos === true;

  if (isGrouped && filtered.length > 0) {
    const groupsMap = new Map<string, Personal[]>();
    filtered.forEach((p) => {
      const g = safeText(p.jerarquia, 'Sin Jerarquía');
      if (!groupsMap.has(g)) groupsMap.set(g, []);
      groupsMap.get(g)!.push(p);
    });

    let currentY = rosterStartY;

    Array.from(groupsMap.entries()).forEach(([jerName, members]) => {
      if (currentY > doc.internal.pageSize.getHeight() - 40) {
        doc.addPage();
        currentY = 20;
      }

      doc.setFillColor(30, 58, 138);
      doc.rect(14, currentY, doc.internal.pageSize.getWidth() - 28, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text(`JERARQUÍA: ${jerName.toUpperCase()} — (${members.length} Efectivos)`, 18, currentY + 4.2);

      currentY += 8;

      const groupRows = members.map((p, mIdx) => [
        (mIdx + 1).toString(),
        safeText(p.jerarquia, '-'),
        safeText(p.apellidoNombre, '-'),
        safeText(p.dni, '-'),
        safeText(p.fechaNacimiento, '-'),
        safeText(p.cumpleanos, '-')
      ]);

      autoTable(doc, {
        startY: currentY,
        head: [['#', 'Jerarquía', 'Apellido y Nombre', 'D.N.I.', 'Fecha de Nacimiento', 'Cumpleaños']],
        body: groupRows,
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
        styles: { fontSize: 7, cellPadding: 2 }
      });

      currentY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 8 : currentY + 20;
    });

    drawSgpSignatureBlock(doc, config, currentY);
  } else {
    const tableData = filtered.map((p, idx) => [
      (idx + 1).toString(),
      safeText(p.jerarquia, '-'),
      safeText(p.apellidoNombre, '-'),
      safeText(p.dni, '-'),
      safeText(p.fechaNacimiento, '-'),
      safeText(p.cumpleanos, '-')
    ]);

    autoTable(doc, {
      startY: rosterStartY,
      head: [['#', 'Jerarquía', 'Apellido y Nombre', 'D.N.I.', 'Fecha de Nacimiento', 'Cumpleaños']],
      body: tableData.length > 0
        ? tableData
        : [['-', '-', 'Sin personal policial registrado', '-', '-', '-']],
      theme: 'grid',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.8 },
      styles: { fontSize: 7.2, cellPadding: 2 },
      columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 3: { halign: 'center' }, 4: { halign: 'center' } }
    });

    drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable?.finalY || rosterStartY + 20);
  }

  applySgpPageFooters(doc, config);
  return doc;
}

export function exportPersonalRosterPDF(
  config?: InstitutionalConfig,
  personalList: Personal[] = [],
  options?: PersonalRosterOptions
) {
  const doc = generatePersonalRosterDoc(config, personalList, options);
  doc.save(`SISDIF_Nomina_Personal_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   5. FICHA INDIVIDUAL DE PERSONAL
   ========================================================================================= */

export function generateFichaPersonalDoc(
  config: InstitutionalConfig,
  personal: Personal,
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();

  const startY = drawSgpHeader(
    doc,
    config,
    'FICHA INDIVIDUAL DE PERSONAL POLICIAL — S.I.S.D.I.F.',
    `Efectivo: ${safeText(personal.jerarquia, '')} ${safeText(personal.apellidoNombre, '-')} • DNI: ${safeText(personal.dni, '-')}`
  );

  const edad = calculateEdad(personal.fechaNacimiento);

  autoTable(doc, {
    startY,
    head: [['CAMPO OFICIAL DE LEGAJO', 'INFORMACIÓN REGISTRADA']],
    body: [
      ['Jerarquía Policial', safeText(personal.jerarquia, '-')],
      ['Apellido y Nombre', safeText(personal.apellidoNombre, '-')],
      ['D.N.I. N°', safeText(personal.dni, '-')],
      ['Fecha de Nacimiento', `${safeText(personal.fechaNacimiento, '-')}${edad !== '-' ? ` (${edad})` : ''}`],
      ['Cumpleaños', safeText(personal.cumpleanos, '-')],
      ['Destino / División', safeText(config?.subdivision, 'División Informática Forense (D.I.F.)')]
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 3 },
    columnStyles: { 0: { cellWidth: 55, fontStyle: 'bold', fillColor: [248, 250, 252] } }
  });

  const sigY = (doc as any).lastAutoTable.finalY + 18;
  const colW = (pageWidth - 28 - 20) / 2;
  const leftSigX = 14;
  const rightSigX = 14 + colW + 20;

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.4);
  doc.line(leftSigX, sigY, leftSigX + colW, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 58, 138);
  doc.text('Firma y Aclaración del Funcionario Policial', leftSigX + colW / 2, sigY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text(`D.N.I. N° ${safeText(personal.dni, '-')}`, leftSigX + colW / 2, sigY + 8, { align: 'center' });

  const cfg = config || ({} as InstitutionalConfig);
  drawCenteredItalicSignature(doc, rightSigX + colW / 2, sigY + 6, cfg);

  applySgpPageFooters(doc, cfg);
  return doc;
}

export function exportFichaPersonalPDF(
  config: InstitutionalConfig,
  personal: Personal,
  options?: SgpPdfOptions
) {
  const doc = generateFichaPersonalDoc(config, personal, options);
  doc.save(`SISDIF_Ficha_Legajo_${String(personal.dni || personal.apellidoNombre || 'Personal').replace(/[^a-zA-Z0-9]/g, '_')}.pdf`);
}

/* =========================================================================================
   6. FICHA ESTILO FORMULARIO EN BLANCO (PARA RELLENAR A MANO)
   ========================================================================================= */

export function generateFichaFormularioBlancoDoc(
  config: InstitutionalConfig,
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();

  const startY = drawSgpHeader(
    doc,
    config,
    'FORMULARIO DE PERSONAL — REGISTRO OFICIAL (RELLENO MANUAL)',
    'PLANILLA NORMALIZADA DE DATOS BÁSICOS — DIVISIÓN INFORMÁTICA FORENSE (D.I.F.)'
  );

  autoTable(doc, {
    startY,
    head: [['CAMPO DE REGISTRO', 'ESPACIO PARA RELLENO MANUAL (LETRA IMPRENTA)']],
    body: [
      ['Jerarquía Policial', '........................................................................................................................'],
      ['Apellido y Nombre', '........................................................................................................................'],
      ['D.N.I. N°', '........................................................................................................................'],
      ['Fecha de Nacimiento', '........ / ........ / .............'],
      ['Cumpleaños (Día / Mes)', '........ de ..................................................']
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 3.5 },
    columnStyles: { 0: { cellWidth: 55, fontStyle: 'bold', fillColor: [248, 250, 252] } }
  });

  const sigY = (doc as any).lastAutoTable.finalY + 18;
  const colW = (pageWidth - 28 - 20) / 2;
  const leftSigX = 14;
  const rightSigX = 14 + colW + 20;

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.4);
  doc.line(leftSigX, sigY, leftSigX + colW, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 58, 138);
  doc.text('Firma y Aclaración del Funcionario Policial', leftSigX + colW / 2, sigY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text('Aclaración de Firma: ............................................................', leftSigX + colW / 2, sigY + 8, { align: 'center' });

  const cfg = config || ({} as InstitutionalConfig);
  drawCenteredItalicSignature(doc, rightSigX + colW / 2, sigY + 6, cfg);

  applySgpPageFooters(doc, cfg);
  return doc;
}

export function exportFichaFormularioBlancoPDF(
  config: InstitutionalConfig,
  options?: SgpPdfOptions
) {
  const doc = generateFichaFormularioBlancoDoc(config, options);
  doc.save(`SISDIF_Formulario_Blanco_Legajo_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   8. TAREAS REALIZADAS Y AUDITORÍA PERICIAL CONSOLIDADA
   ========================================================================================= */

export interface TareasReportItem {
  fecha: string;
  submodulo: string;
  referencia: string;
  titulo: string;
  descripcion: string;
  personalResponsable: string;
  destinoOrganismo: string;
  magnitud?: string;
}

export interface TareasReportStats {
  total: number;
  peritajes: number;
  elementosPeritados: number;
  requerimientosElevados?: number;
  elementosConcluidos?: number;
}

export function generateTareasRealizadasReportDoc(
  config?: InstitutionalConfig,
  tasks: TareasReportItem[] = [],
  stats?: Partial<TareasReportStats>,
  periodLabel: string = 'Período Completo',
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);

  const pageWidth = doc.internal.pageSize.getWidth();

  const st: TareasReportStats = {
    total: stats?.total ?? tasks.length,
    peritajes: stats?.peritajes ?? 0,
    elementosPeritados: stats?.elementosPeritados ?? 0,
    requerimientosElevados: stats?.requerimientosElevados ?? 0,
    elementosConcluidos: stats?.elementosConcluidos ?? 0
  };

  const startY = drawSgpHeader(
    doc,
    config,
    'INFORME OFICIAL DE TAREAS REALIZADAS — S.I.S.D.I.F.',
    `Tipos de Requerimiento & Elementos Peritados • ${periodLabel} • Emisión: ${new Date().toLocaleDateString('es-AR')} ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} hs`
  );

  const cardY = startY + 2;
  const cardWidth = (pageWidth - 28 - 15) / 4;
  const cardHeight = 15;

  const kpis = [
    { title: 'TOTAL TAREAS', val: st.total.toString(), desc: 'Actuaciones consolidadas', fill: [30, 58, 138] },
    { title: 'REQUERIMIENTOS JUDICIALES', val: st.peritajes.toString(), desc: `${st.requerimientosElevados || 0} diligenciados / elevados`, fill: [14, 116, 144] },
    { title: 'ELEMENTOS PERITADOS', val: st.elementosPeritados.toString(), desc: `${st.elementosConcluidos || 0} concluidos / exit. / fall.`, fill: [79, 70, 229] },
    { title: 'TAREAS CONCLUIDAS', val: `${(st.requerimientosElevados || 0) + (st.elementosConcluidos || 0)}`, desc: 'Finalizadas con informe/recibo', fill: [15, 118, 110] }
  ];

  kpis.forEach((kpi, idx) => {
    const x = 14 + idx * (cardWidth + 5);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 2, 2, 'FD');

    doc.setFillColor(kpi.fill[0], kpi.fill[1], kpi.fill[2]);
    doc.roundedRect(x, cardY, 2.5, cardHeight, 1, 1, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.title, x + 5, cardY + 4.5);

    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.val, x + 5, cardY + 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(148, 163, 184);
    doc.text(kpi.desc, x + 5, cardY + 13);
  });

  const showCharts = options?.incluirGraficos !== false;
  let tableStartY = cardY + cardHeight + 4;

  if (showCharts) {
    const chartY = tableStartY;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 58, 138);
    doc.text('DISTRIBUCIÓN OPERATIVA (REQUERIMIENTOS JUDICIALES vs ELEMENTOS PERITADOS):', 14, chartY + 2);

    const submodDist = [
      { name: 'Requerimientos Judiciales', count: st.peritajes, color: [14, 116, 144] },
      { name: 'Elementos Informáticos Peritados', count: st.elementosPeritados, color: [79, 70, 229] }
    ];

    const totalCount = Math.max(st.total, 1);
    const barStartX = 14;
    const barTotalWidth = pageWidth - 28;
    const barY = chartY + 4;
    const barH = 5;

    let accX = barStartX;
    submodDist.forEach((s) => {
      const fraction = s.count / totalCount;
      const w = fraction * barTotalWidth;
      if (w > 0.5) {
        doc.setFillColor(s.color[0], s.color[1], s.color[2]);
        doc.rect(accX, barY, w, barH, 'F');
        accX += w;
      }
    });

    const legendY = barY + barH + 3;
    let legX = 14;
    submodDist.forEach((s) => {
      const pct = ((s.count / totalCount) * 100).toFixed(0);
      doc.setFillColor(s.color[0], s.color[1], s.color[2]);
      doc.rect(legX, legendY - 2.5, 3, 3, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      const label = `${s.name}: ${s.count} (${pct}%)`;
      doc.text(label, legX + 4.5, legendY);
      legX += doc.getTextWidth(label) + 12;
    });

    tableStartY = legendY + 5;
  }

  const defaultTareaCols = [
    { key: 'fecha', header: 'Fecha' },
    { key: 'submodulo', header: 'Categoría' },
    { key: 'referencia', header: 'Expediente / Inf. Téc.' },
    { key: 'titulo', header: 'Requerimiento / Elemento / Tarea' },
    { key: 'personalResponsable', header: 'Perito / Efectivo Responsable' },
    { key: 'destinoOrganismo', header: 'Juzgado / Destino' },
    { key: 'magnitud', header: 'Estado Pericial' }
  ];

  const baseOrder = options?.columnOrder && options.columnOrder.length > 0
    ? [
        ...options.columnOrder.filter((k) => defaultTareaCols.some((c) => c.key === k)),
        ...defaultTareaCols.map((c) => c.key).filter((k) => !options.columnOrder!.includes(k))
      ]
    : defaultTareaCols.map((c) => c.key);

  const tareaMap = new Map(defaultTareaCols.map((c) => [c.key, c]));
  const activeColKeys = baseOrder.filter((k) =>
    options?.visibleColumns ? options.visibleColumns[k] !== false : true
  );
  const resolvedKeys = activeColKeys.length > 0 ? activeColKeys : ['fecha', 'titulo'];
  const activeHeaders = resolvedKeys.map((k) => tareaMap.get(k)?.header || k);

  const tableBody = tasks.length > 0
    ? tasks.map((t) => {
        const valMap: Record<string, string> = {
          fecha: safeText(t.fecha, '-'),
          submodulo: safeText(t.submodulo, '-'),
          referencia: safeText(t.referencia, '-'),
          titulo: safeText(t.titulo, '-'),
          personalResponsable: safeText(t.personalResponsable, '-'),
          destinoOrganismo: safeText(t.destinoOrganismo, '-'),
          magnitud: safeText(t.magnitud, '-')
        };
        return resolvedKeys.map((k) => valMap[k] ?? '-');
      })
    : [[...activeHeaders.map(() => '-')]];

  autoTable(doc, {
    startY: tableStartY,
    head: [activeHeaders.length > 0 ? activeHeaders : ['Fecha', 'Tarea']],
    body: tableBody,
    theme: 'grid',
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: 255,
      fontSize: 7.5,
      fontStyle: 'bold',
      halign: 'left'
    },
    styles: {
      fontSize: 6.8,
      cellPadding: 2,
      overflow: 'linebreak',
      textColor: [30, 41, 59]
    }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || tableStartY + 50;
  drawSgpSignatureBlock(doc, config, finalY + 8);
  applySgpPageFooters(doc, config);
  return doc;
}

export function exportTareasRealizadasReportPDF(
  config?: InstitutionalConfig,
  tasks: TareasReportItem[] = [],
  stats?: Partial<TareasReportStats>,
  periodLabel: string = 'Período Completo',
  options?: SgpPdfOptions
) {
  const doc = generateTareasRealizadasReportDoc(config, tasks, stats, periodLabel, options);
  doc.save(`SISDIF_Tareas_Realizadas_${String(periodLabel || 'Periodo').replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   7. GENERADOR CONFIGURABLE GENÉRICO (Cualquier Módulo con Columnas y Gráficos Opcionales)
   ========================================================================================= */

export interface DynamicTableReportSpec {
  reportTitle: string;
  subtitle?: string;
  columns: { key: string; label: string }[];
  rows: Record<string, unknown>[];
  incluirGraficos?: boolean;
  paperSize?: SgpPaperSize;
  orientation?: SgpOrientation;
  donutTitle?: string;
  donutCenterLabel?: string;
  donutItems?: { label: string; value: number; color?: string }[];
  barsTitle?: string;
  barsItems?: { label: string; value: number; color?: string }[];
  kpis?: { label: string; value: string | number }[];
}

export function generateDynamicTableReportDoc(
  config: InstitutionalConfig | undefined,
  spec: DynamicTableReportSpec
): jsPDF {
  const paperSize = spec.paperSize || 'a4';
  const orientation = spec.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();

  let currentY = drawSgpHeader(
    doc,
    config,
    safeText(spec.reportTitle, 'REPORTE OFICIAL S.I.S.D.I.F.').toUpperCase(),
    safeText(
      spec.subtitle,
      `Registros incluidos: ${spec.rows.length} • Emisión: ${new Date().toLocaleDateString('es-AR')} ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} hs`
    )
  );

  // Optional KPI bar
  if (spec.kpis && spec.kpis.length > 0) {
    const kpiCount = Math.min(4, spec.kpis.length);
    const gap = 4;
    const cardW = (pageWidth - 28 - gap * (kpiCount - 1)) / kpiCount;
    const cardH = 13;
    spec.kpis.slice(0, 4).forEach((k, idx) => {
      const x = 14 + idx * (cardW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, currentY, cardW, cardH, 1.8, 1.8, 'FD');
      doc.setFillColor(30, 58, 138);
      doc.roundedRect(x, currentY, 2.2, cardH, 1, 1, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text(safeText(k.label).toUpperCase().slice(0, 28), x + 4.5, currentY + 4.5);
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(String(k.value ?? 0), x + 4.5, currentY + 10);
    });
    currentY += cardH + 4;
  }

  // Optional charts
  if (spec.incluirGraficos !== false && spec.rows.length > 0) {
    const donutData = (spec.donutItems || [])
      .filter((d) => d.value > 0)
      .map((d, i) => ({
        label: d.label,
        value: d.value,
        color: d.color || PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
      }));
    const barsData = (spec.barsItems || [])
      .filter((b) => b.value > 0)
      .map((b, i) => ({
        label: b.label,
        value: b.value,
        color: b.color || PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
      }));

    const donutImg = donutData.length > 0
      ? renderDonutChartPng(spec.donutTitle || 'Distribución por Estado', donutData, spec.donutCenterLabel || 'TOTAL')
      : null;
    const barsImg = barsData.length > 0
      ? renderHorizontalBarsPng(spec.barsTitle || 'Desglose por Categoría', barsData)
      : null;

    const contentW = pageWidth - 28;
    const chartH = 38;
    if (donutImg && barsImg) {
      const halfW = (contentW - 4) / 2;
      drawChartInBox(doc, donutImg, 14, currentY, halfW, chartH);
      drawChartInBox(doc, barsImg, 14 + halfW + 4, currentY, halfW, chartH);
      currentY += chartH + 5;
    } else if (donutImg) {
      drawChartInBox(doc, donutImg, 14, currentY, contentW * 0.55, chartH);
      currentY += chartH + 5;
    } else if (barsImg) {
      drawChartInBox(doc, barsImg, 14, currentY, contentW, chartH);
      currentY += chartH + 5;
    }
  }

  const activeCols = spec.columns.length > 0 ? spec.columns : [{ key: 'id', label: 'Registro' }];
  const headers = activeCols.map((c) => c.label);
  const body = spec.rows.length > 0
    ? spec.rows.map((r) => activeCols.map((c) => safeText(r[c.key], '-')))
    : [[...headers.map(() => '-')]];

  const isPortrait = orientation === 'portrait';
  autoTable(doc, {
    startY: currentY,
    head: [headers],
    body,
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: isPortrait ? 6.5 : 7.2, fontStyle: 'bold' },
    styles: { fontSize: isPortrait ? 5.8 : 6.6, cellPadding: isPortrait ? 1.5 : 2, overflow: 'linebreak' }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || currentY + 30;
  drawSgpSignatureBlock(doc, config, finalY + 8);
  applySgpPageFooters(doc, config);
  return doc;
}
