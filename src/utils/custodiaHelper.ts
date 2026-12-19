import {
  ElementoPeritado,
  EstadoCustodiaElemento,
  TipoEventoCustodia,
  TipoNotificacion,
  PrioridadNotificacion,
  DirectoryUser
} from '../types/sgp';

export interface CustodiaVisualMeta {
  estado: EstadoCustodiaElemento;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  rowClass: string;
  borderLeftClass: string;
  dotClass: string;
  legendClass: string;
  priority: number; // Higher = more urgent/attention-requiring when summarizing a group of elements
}

export const CUSTODIA_META: Record<EstadoCustodiaElemento, CustodiaVisualMeta> = {
  RECHAZADO: {
    estado: 'RECHAZADO',
    label: 'Recepción Rechazada',
    shortLabel: 'Rechazado',
    description: 'El destinatario rechazó la recepción; requiere revisión o reasignación.',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-700',
    rowClass:
      'bg-rose-50/60 dark:bg-rose-950/20 hover:bg-rose-50 dark:hover:bg-rose-950/35',
    borderLeftClass: 'border-l-4 border-l-rose-500',
    dotClass: 'bg-rose-500',
    legendClass: 'bg-rose-100 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200',
    priority: 6
  },
  TRANSFERIDO_PENDIENTE: {
    estado: 'TRANSFERIDO_PENDIENTE',
    label: 'Transferencia Pendiente',
    shortLabel: 'En transferencia',
    description: 'Enviado a otro usuario; aguarda confirmación de recepción.',
    badgeClass:
      'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/70 dark:text-violet-200 dark:border-violet-700',
    rowClass:
      'bg-violet-50/60 dark:bg-violet-950/20 hover:bg-violet-50 dark:hover:bg-violet-950/35',
    borderLeftClass: 'border-l-4 border-l-violet-500',
    dotClass: 'bg-violet-500',
    legendClass: 'bg-violet-100 dark:bg-violet-950/60 border-violet-300 dark:border-violet-700 text-violet-800 dark:text-violet-200',
    priority: 5
  },
  EN_ESPERA_RECEPCION: {
    estado: 'EN_ESPERA_RECEPCION',
    label: 'Pendiente de Aceptar',
    shortLabel: 'Por aceptar',
    description: 'Designado a un usuario; debe aceptar la recepción con los elementos.',
    badgeClass:
      'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700',
    rowClass:
      'bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/35',
    borderLeftClass: 'border-l-4 border-l-amber-500',
    dotClass: 'bg-amber-500',
    legendClass: 'bg-amber-100 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200',
    priority: 4
  },
  EN_PODER_PERITO: {
    estado: 'EN_PODER_PERITO',
    label: 'En Poder del Perito',
    shortLabel: 'En poder',
    description: 'Recepción aceptada; los elementos se encuentran bajo custodia activa.',
    badgeClass:
      'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/70 dark:text-blue-200 dark:border-blue-700',
    rowClass:
      'bg-blue-50/50 dark:bg-blue-950/15 hover:bg-blue-50 dark:hover:bg-blue-950/30',
    borderLeftClass: 'border-l-4 border-l-blue-500',
    dotClass: 'bg-blue-500',
    legendClass: 'bg-blue-100 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200',
    priority: 3
  },
  EN_DEPOSITO: {
    estado: 'EN_DEPOSITO',
    label: 'Depósito de Secuestro',
    shortLabel: 'En depósito',
    description: 'Resguardado en Depósito de Secuestro.',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700',
    rowClass:
      'bg-emerald-50/50 dark:bg-emerald-950/15 hover:bg-emerald-50 dark:hover:bg-emerald-950/30',
    borderLeftClass: 'border-l-4 border-l-emerald-500',
    dotClass: 'bg-emerald-500',
    legendClass: 'bg-emerald-100 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200',
    priority: 2
  },
  ELEVADO_JUZGADO: {
    estado: 'ELEVADO_JUZGADO',
    label: 'Elevado con Secuestros',
    shortLabel: 'Elevado c/sec.',
    description: 'Informe técnico y elementos secuestrados elevados al Juzgado o Dependencia.',
    badgeClass:
      'bg-teal-100 text-teal-900 border-teal-300 dark:bg-teal-950/70 dark:text-teal-200 dark:border-teal-700',
    rowClass:
      'bg-teal-50/55 dark:bg-teal-950/15 hover:bg-teal-50 dark:hover:bg-teal-950/30',
    borderLeftClass: 'border-l-4 border-l-teal-600',
    dotClass: 'bg-teal-600',
    legendClass: 'bg-teal-100 dark:bg-teal-950/60 border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200',
    priority: 2
  },
  DEVUELTO_SIN_PERITAR: {
    estado: 'DEVUELTO_SIN_PERITAR',
    label: 'Devuelto sin Peritar',
    shortLabel: 'Dev. s/peritar',
    description: 'Elemento devuelto al Juzgado o Dependencia sin haberse realizado la pericia.',
    badgeClass:
      'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-950/70 dark:text-orange-200 dark:border-orange-700',
    rowClass:
      'bg-orange-50/60 dark:bg-orange-950/20 hover:bg-orange-50 dark:hover:bg-orange-950/35',
    borderLeftClass: 'border-l-4 border-l-orange-500',
    dotClass: 'bg-orange-500',
    legendClass: 'bg-orange-100 dark:bg-orange-950/60 border-orange-300 dark:border-orange-700 text-orange-900 dark:text-orange-200',
    priority: 3
  },
  SIN_ASIGNAR: {
    estado: 'SIN_ASIGNAR',
    label: 'Sin Asignar',
    shortLabel: 'Sin asignar',
    description: 'Aún no tiene custodio asignado ni ingreso registrado a depósito.',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    rowClass:
      'hover:bg-slate-50/80 dark:hover:bg-slate-800/40',
    borderLeftClass: 'border-l-4 border-l-slate-300 dark:border-l-slate-700',
    dotClass: 'bg-slate-400',
    legendClass: 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300',
    priority: 1
  }
};

export const CUSTODIA_ORDER: EstadoCustodiaElemento[] = [
  'EN_ESPERA_RECEPCION',
  'EN_PODER_PERITO',
  'TRANSFERIDO_PENDIENTE',
  'EN_DEPOSITO',
  'ELEVADO_JUZGADO',
  'DEVUELTO_SIN_PERITAR',
  'RECHAZADO',
  'SIN_ASIGNAR'
];

export function normalizeCustodiaEstado(raw?: string | null): EstadoCustodiaElemento {
  if (!raw) return 'SIN_ASIGNAR';
  if (raw in CUSTODIA_META) return raw as EstadoCustodiaElemento;
  return 'SIN_ASIGNAR';
}

export function getCustodiaMeta(estado?: string | null): CustodiaVisualMeta {
  return CUSTODIA_META[normalizeCustodiaEstado(estado)];
}

export interface GroupCustodiaSummary {
  estado: EstadoCustodiaElemento;
  meta: CustodiaVisualMeta;
  total: number;
  byEstado: Record<EstadoCustodiaElemento, number>;
  holderNames: string[];
  pendingNames: string[];
  depositoLocations: string[];
  pendingForCurrentUser: ElementoPeritado[];
  hasPending: boolean;
  allInDeposito: boolean;
}

export function summarizeGroupCustodia(
  elementos: ElementoPeritado[],
  currentUserId?: number | null
): GroupCustodiaSummary {
  const byEstado: Record<EstadoCustodiaElemento, number> = {
    SIN_ASIGNAR: 0,
    EN_ESPERA_RECEPCION: 0,
    EN_PODER_PERITO: 0,
    TRANSFERIDO_PENDIENTE: 0,
    EN_DEPOSITO: 0,
    ELEVADO_JUZGADO: 0,
    DEVUELTO_SIN_PERITAR: 0,
    RECHAZADO: 0
  };
  const holderSet = new Set<string>();
  const pendingSet = new Set<string>();
  const depositoSet = new Set<string>();
  const pendingForCurrentUser: ElementoPeritado[] = [];

  for (const el of elementos) {
    const st = normalizeCustodiaEstado(el.custodiaEstado);
    byEstado[st] += 1;
    if (el.custodiaUsuarioNombre?.trim()) holderSet.add(el.custodiaUsuarioNombre.trim());
    if (el.custodiaPendienteParaNombre?.trim()) pendingSet.add(el.custodiaPendienteParaNombre.trim());
    if (el.custodiaDepositoUbicacion?.trim()) depositoSet.add(el.custodiaDepositoUbicacion.trim());
    if (
      currentUserId &&
      (st === 'EN_ESPERA_RECEPCION' || st === 'TRANSFERIDO_PENDIENTE') &&
      Number(el.custodiaPendienteParaUserId) === Number(currentUserId)
    ) {
      pendingForCurrentUser.push(el);
    }
  }

  let dominant: EstadoCustodiaElemento = 'SIN_ASIGNAR';
  if (elementos.length > 0) {
    let bestPriority = -1;
    for (const st of Object.keys(byEstado) as EstadoCustodiaElemento[]) {
      if (byEstado[st] > 0 && CUSTODIA_META[st].priority > bestPriority) {
        bestPriority = CUSTODIA_META[st].priority;
        dominant = st;
      }
    }
  }

  return {
    estado: dominant,
    meta: CUSTODIA_META[dominant],
    total: elementos.length,
    byEstado,
    holderNames: Array.from(holderSet),
    pendingNames: Array.from(pendingSet),
    depositoLocations: Array.from(depositoSet),
    pendingForCurrentUser,
    hasPending: byEstado.EN_ESPERA_RECEPCION > 0 || byEstado.TRANSFERIDO_PENDIENTE > 0,
    allInDeposito: elementos.length > 0 && byEstado.EN_DEPOSITO === elementos.length
  };
}

export const EVENTO_CUSTODIA_META: Record<
  TipoEventoCustodia,
  { label: string; badgeClass: string }
> = {
  DESIGNACION: {
    label: 'Designación y Envío',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700'
  },
  ACEPTACION: {
    label: 'Recepción Aceptada',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/70 dark:text-blue-200 dark:border-blue-700'
  },
  RECHAZO: {
    label: 'Recepción Rechazada',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-700'
  },
  TRANSFERENCIA: {
    label: 'Transferido a Otro Usuario',
    badgeClass: 'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/70 dark:text-violet-200 dark:border-violet-700'
  },
  DEPOSITO: {
    label: 'Guardado en Depósito',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700'
  },
  RETIRO_DEPOSITO: {
    label: 'Retirado de Depósito',
    badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-300 dark:bg-cyan-950/70 dark:text-cyan-200 dark:border-cyan-700'
  },
  ELEVACION_SECUESTROS: {
    label: 'Elevado con Secuestros',
    badgeClass: 'bg-teal-100 text-teal-900 border-teal-300 dark:bg-teal-950/70 dark:text-teal-200 dark:border-teal-700'
  },
  DEVOLUCION_SIN_PERITAR: {
    label: 'Devuelto sin Peritar',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-950/70 dark:text-orange-200 dark:border-orange-700'
  }
};

export const NOTIFICACION_TIPO_META: Record<
  TipoNotificacion,
  { label: string; badgeClass: string; borderClass: string }
> = {
  DESIGNACION_INFORME: {
    label: 'Designación de Informe',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-200 dark:border-indigo-700',
    borderClass: 'border-l-4 border-l-indigo-500'
  },
  CUSTODIA_RECEPCION: {
    label: 'Cargo / Recepción Pendiente',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700',
    borderClass: 'border-l-4 border-l-amber-500'
  },
  CUSTODIA_TRANSFERENCIA: {
    label: 'Transferencia de Elementos',
    badgeClass: 'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/70 dark:text-violet-200 dark:border-violet-700',
    borderClass: 'border-l-4 border-l-violet-500'
  },
  CUSTODIA_ACEPTADA: {
    label: 'Cargo y Recepción Aceptados',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/70 dark:text-blue-200 dark:border-blue-700',
    borderClass: 'border-l-4 border-l-blue-500'
  },
  CUSTODIA_RECHAZADA: {
    label: 'Cargo / Recepción Rechazados',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-700',
    borderClass: 'border-l-4 border-l-rose-500'
  },
  CUSTODIA_DEPOSITO: {
    label: 'Depósito de Secuestro',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700',
    borderClass: 'border-l-4 border-l-emerald-500'
  },
  CUSTODIA_ELEVADA: {
    label: 'Elevado con Secuestros',
    badgeClass: 'bg-teal-100 text-teal-900 border-teal-300 dark:bg-teal-950/70 dark:text-teal-200 dark:border-teal-700',
    borderClass: 'border-l-4 border-l-teal-600'
  },
  CUSTODIA_DEVUELTA_SIN_PERITAR: {
    label: 'Devuelto sin Peritar',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-950/70 dark:text-orange-200 dark:border-orange-700',
    borderClass: 'border-l-4 border-l-orange-500'
  },
  SEGUIMIENTO_ACTUALIZADO: {
    label: 'Seguimiento de Expediente',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/70 dark:text-sky-200 dark:border-sky-700',
    borderClass: 'border-l-4 border-l-sky-500'
  },
  AVISO_GENERAL: {
    label: 'Aviso del Sistema',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    borderClass: 'border-l-4 border-l-slate-400'
  }
};

export const PRIORIDAD_NOTIFICACION_META: Record<
  PrioridadNotificacion,
  { label: string; badgeClass: string }
> = {
  NORMAL: {
    label: 'Normal',
    badgeClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
  },
  IMPORTANTE: {
    label: 'Importante',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
  },
  URGENTE: {
    label: 'Urgente',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
  }
};

/** Best-effort match between a Personal label (e.g. "Oficial Insp. Juan Perez") and a DirectoryUser. */
export function matchDirectoryUserByPersonalName(
  personalLabel: string,
  users: DirectoryUser[]
): DirectoryUser | null {
  const clean = String(personalLabel || '').toLowerCase().trim();
  if (!clean || users.length === 0) return null;

  // Exact or substring match on nombreApellido
  const exact = users.find((u) => u.nombreApellido.toLowerCase().trim() === clean);
  if (exact) return exact;

  // Match if all meaningful tokens of nombreApellido appear in personalLabel or vice versa
  const cleanTokens = clean
    .replace(/[.,/]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  let best: { user: DirectoryUser; score: number } | null = null;
  for (const u of users) {
    const uName = u.nombreApellido.toLowerCase().trim();
    const uTokens = uName
      .replace(/[.,/]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (uTokens.length === 0) continue;
    const overlap = uTokens.filter((t) => cleanTokens.includes(t)).length;
    const score = overlap / Math.min(uTokens.length, Math.max(1, cleanTokens.length));
    if (overlap >= 2 && score >= 0.6) {
      if (!best || score > best.score) {
        best = { user: u, score };
      }
    }
  }
  return best?.user || null;
}
