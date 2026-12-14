import { Expediente } from '../types/sgp';

export type DeadlineStatusKind = 'completed' | 'overdue' | 'upcoming' | 'ontime' | 'none';

export interface ExpedienteDeadlineInfo {
  kind: DeadlineStatusKind;
  label: string;
  diffDays: number | null;
  fechaVencimiento: string;
}

export function parseDdmmyyyy(raw?: string): Date | null {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const [d, m, y] = s.split('/').map((n) => parseInt(n, 10));
    const dt = new Date(y, m - 1, d);
    dt.setHours(0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-').map((n) => parseInt(n, 10));
    const dt = new Date(y, m - 1, d);
    dt.setHours(0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(s);
  if (isNaN(dt.getTime())) return null;
  dt.setHours(0, 0, 0, 0);
  return dt;
}

export function formatDateDdmmyyyy(dt: Date): string {
  const d = String(dt.getDate()).padStart(2, '0');
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const y = dt.getFullYear();
  return `${d}/${m}/${y}`;
}

export function addDaysToDdmmyyyy(baseDateStr: string, days: number): string {
  const parsed = parseDdmmyyyy(baseDateStr);
  const base = parsed ? new Date(parsed) : new Date();
  base.setHours(0, 0, 0, 0);
  base.setDate(base.getDate() + Math.max(0, Math.round(Number(days) || 0)));
  return formatDateDdmmyyyy(base);
}

export function computeExpedienteVencimiento(
  exp: Pick<Expediente, 'fechaIngreso' | 'fechaVencimiento'>,
  diasParaInforme: number = 10
): string {
  const safeDias = Math.max(1, Math.round(Number(diasParaInforme) || 10));
  const ing = parseDdmmyyyy(exp.fechaIngreso);
  if (ing) {
    return addDaysToDdmmyyyy(exp.fechaIngreso, safeDias);
  }
  return exp.fechaVencimiento || '';
}

export function getExpedienteDeadlineStatus(
  exp: Pick<Expediente, 'estado' | 'fechaIngreso' | 'fechaVencimiento'>,
  diasParaInforme: number = 10,
  diasAlertaProximo: number = 3
): ExpedienteDeadlineInfo {
  const computedVenc = computeExpedienteVencimiento(exp, diasParaInforme);

  if (exp.estado === 'Diligenciado' || exp.estado === 'Elevado' || exp.estado === 'Archivado') {
    return {
      kind: 'completed',
      label: 'Completado',
      diffDays: null,
      fechaVencimiento: computedVenc
    };
  }

  const vencDt = parseDdmmyyyy(computedVenc);
  if (!vencDt) {
    return {
      kind: 'none',
      label: 'Sin plazo',
      diffDays: null,
      fechaVencimiento: ''
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((vencDt.getTime() - today.getTime()) / (1000 * 3600 * 24));
  const threshold = Math.max(0, Math.round(Number(diasAlertaProximo) ?? 3));

  if (diffDays < 0) {
    return {
      kind: 'overdue',
      label: `Vencido ${Math.abs(diffDays)}d`,
      diffDays,
      fechaVencimiento: computedVenc
    };
  }
  if (diffDays === 0) {
    return {
      kind: 'upcoming',
      label: 'Vence Hoy',
      diffDays: 0,
      fechaVencimiento: computedVenc
    };
  }
  if (diffDays <= threshold) {
    return {
      kind: 'upcoming',
      label: `Próximo ${diffDays}d`,
      diffDays,
      fechaVencimiento: computedVenc
    };
  }
  return {
    kind: 'ontime',
    label: `En término ${diffDays}d`,
    diffDays,
    fechaVencimiento: computedVenc
  };
}

export function getNextExpedienteNumericNumber(
  expedientes: Pick<Expediente, 'nroExpediente' | 'anio'>[],
  targetAnio?: string | number
): string {
  const activeAnio = String(targetAnio ?? '').trim();
  const candidates = activeAnio
    ? expedientes.filter((e) => e.anio === undefined || e.anio === null || String(e.anio).trim() === '' || String(e.anio).trim() === activeAnio)
    : expedientes;
  const pool = candidates.length > 0 ? candidates : expedientes;

  let maxNum = 0;
  for (const exp of pool) {
    const raw = String(exp.nroExpediente || '').trim();
    if (!raw || raw.toUpperCase().startsWith('FO-')) continue;
    const beforeSlash = raw.split('/')[0].replace(/\D/g, '');
    const parsed = parseInt(beforeSlash, 10);
    if (!isNaN(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }
  return String(maxNum + 1);
}
