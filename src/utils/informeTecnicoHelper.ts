import { Expediente, ExpedienteCustomFields, InformeTecnicoSerie } from '../types/sgp';

export interface InformeTecnicoSerieMeta {
  serie: InformeTecnicoSerie;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const INFORME_TECNICO_SERIES: Record<InformeTecnicoSerie, InformeTecnicoSerieMeta> = {
  ESCALAMIENTO: {
    serie: 'ESCALAMIENTO',
    label: 'Escalamiento de Datos / Resguardo de Evidencia C/ Escalamiento',
    shortLabel: 'Escalamiento',
    description: 'Numeración correlativa compartida entre Escalamiento de Datos y Resguardo de Evidencia C/ Escalamiento.',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
  },
  DESCARGA_FILMICA: {
    serie: 'DESCARGA_FILMICA',
    label: 'Descarga de Filmaciones',
    shortLabel: 'Descarga de Filmaciones',
    description: 'Numeración correlativa independiente exclusiva para Descarga de Filmaciones.',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
  },
  RESGUARDO_EVIDENCIA: {
    serie: 'RESGUARDO_EVIDENCIA',
    label: 'Resguardo de Evidencia',
    shortLabel: 'Resguardo de Evidencia',
    description: 'Numeración correlativa independiente exclusiva para Resguardo de Evidencia.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
  }
};

function normalizeText(raw?: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Determina a qué serie de Informe Técnico corresponde un Tipo de Requerimiento.
 * - Escalamiento de Datos o Resguardo de Evidencia C/ Escalamiento -> 'ESCALAMIENTO' (numeración compartida)
 * - Descarga de Filmaciones -> null (no lleva Informe Técnico)
 * - Resguardo de Evidencia (sin escalamiento) -> null (no lleva Informe Técnico)
 */
export function getInformeTecnicoSerie(tipoRequerimiento?: string): InformeTecnicoSerie | null {
  const norm = normalizeText(tipoRequerimiento);
  if (!norm) return null;

  if (norm.includes('escalamiento')) {
    return 'ESCALAMIENTO';
  }
  return null;
}

export function parseCustomFieldsSafe(jsonStr?: string): ExpedienteCustomFields {
  if (!jsonStr) return {};
  try {
    return JSON.parse(jsonStr) || {};
  } catch {
    return {};
  }
}

export function extractInformeSeqNumber(raw?: string): { seq: number; padLength: number } | null {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;
  // Quitar sufijo opcional de año ej. "/2026" o "/26"
  const withoutYear = cleaned.replace(/\/\d{2,4}$/, '').trim();
  const match = withoutYear.match(/(\d+)/);
  if (!match) return null;
  const digits = match[1];
  const seq = parseInt(digits, 10);
  if (Number.isNaN(seq)) return null;
  const padLength = digits.startsWith('0') && digits.length > 1 ? digits.length : 0;
  return { seq, padLength };
}

/**
 * Calcula el próximo número correlativo de Informe Técnico para una serie, año y delegación dada.
 */
export function computeNextInformeTecnicoNro(
  expedientes: Expediente[],
  serie: InformeTecnicoSerie,
  anio?: string,
  delegacionId?: number,
  excludeExpedienteId?: number
): string {
  let maxSeq = 0;
  let detectedPadLength = 0;
  const targetAnio = String(anio || '').trim();

  for (const exp of expedientes || []) {
    if (excludeExpedienteId && exp.id === excludeExpedienteId) continue;
    if (delegacionId && exp.delegacionId && Number(exp.delegacionId) !== Number(delegacionId)) continue;
    if (targetAnio && exp.anio && String(exp.anio).trim() !== targetAnio) continue;

    const custom = parseCustomFieldsSafe(exp.customFieldsJson);
    const expSerie = custom.informeTecnicoSerie || getInformeTecnicoSerie(exp.tipoRequerimiento);
    if (expSerie !== serie) continue;

    const parsed = extractInformeSeqNumber(custom.informeTecnicoNro);
    if (!parsed) continue;

    if (parsed.seq > maxSeq) {
      maxSeq = parsed.seq;
      detectedPadLength = parsed.padLength;
    } else if (parsed.seq === maxSeq && parsed.padLength > detectedPadLength) {
      detectedPadLength = parsed.padLength;
    }
  }

  const nextVal = maxSeq + 1;
  return detectedPadLength > 0 ? String(nextVal).padStart(detectedPadLength, '0') : String(nextVal);
}

/**
 * Detecta si un N° de Informe Técnico ya está asignado a otro expediente en la misma serie/año/delegación.
 */
export function findDuplicateInformeTecnico(
  expedientes: Expediente[],
  nroInput: string,
  serie: InformeTecnicoSerie,
  anio?: string,
  delegacionId?: number,
  excludeExpedienteId?: number
): Expediente | null {
  const trimmed = nroInput.trim();
  if (!trimmed) return null;
  const inputParsed = extractInformeSeqNumber(trimmed);
  const targetAnio = String(anio || '').trim();

  for (const exp of expedientes || []) {
    if (excludeExpedienteId && exp.id === excludeExpedienteId) continue;
    if (delegacionId && exp.delegacionId && Number(exp.delegacionId) !== Number(delegacionId)) continue;
    if (targetAnio && exp.anio && String(exp.anio).trim() !== targetAnio) continue;

    const custom = parseCustomFieldsSafe(exp.customFieldsJson);
    const expSerie = custom.informeTecnicoSerie || getInformeTecnicoSerie(exp.tipoRequerimiento);
    if (expSerie !== serie) continue;

    const existingRaw = String(custom.informeTecnicoNro || '').trim();
    if (!existingRaw) continue;

    if (existingRaw.toLowerCase() === trimmed.toLowerCase()) {
      return exp;
    }
    const existingParsed = extractInformeSeqNumber(existingRaw);
    if (inputParsed && existingParsed && inputParsed.seq === existingParsed.seq) {
      return exp;
    }
  }
  return null;
}
