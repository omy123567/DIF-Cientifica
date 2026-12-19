import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  XCircle,
  Send,
  Archive,
  History,
  UserCheck,
  AlertTriangle,
  PackageOpen,
  Cpu,
  Clock,
  ArrowRight,
  MapPin,
  Scale,
  Undo2
} from 'lucide-react';
import {
  ElementoPeritado,
  EstadoCustodiaElemento,
  CustodiaMovimiento,
  DirectoryUser
} from '../../types/sgp';
import { sgpManager } from '../../db/dexieDb';
import {
  CUSTODIA_META,
  CUSTODIA_ORDER,
  EVENTO_CUSTODIA_META,
  getCustodiaMeta
} from '../../utils/custodiaHelper';

export type CustodiaModalAction =
  | 'DESIGNACION'
  | 'ACEPTAR'
  | 'RECHAZAR'
  | 'TRANSFERIR'
  | 'DEPOSITO'
  | 'RETIRAR_DEPOSITO'
  | 'ELEVAR_CON_SECUESTROS'
  | 'DEVOLVER_SIN_PERITAR';

// ============================================================================
// LEYENDA INTERACTIVA DE DISCRIMINACIÓN POR COLORES
// ============================================================================
interface CustodiaColorLegendProps {
  counts?: Partial<Record<EstadoCustodiaElemento, number>>;
  activeFilter?: string;
  onSelectFilter?: (estado: string) => void;
  compact?: boolean;
}

export const CustodiaColorLegend: React.FC<CustodiaColorLegendProps> = ({
  counts,
  activeFilter = '',
  onSelectFilter,
  compact = false
}) => {
  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${
        compact ? '' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3.5 py-2.5'
      }`}
    >
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">
        Seguimiento de Custodia:
      </span>
      {CUSTODIA_ORDER.map((estado) => {
        const meta = CUSTODIA_META[estado];
        const cnt = counts?.[estado] ?? null;
        const isActive = activeFilter === estado;
        const clickable = Boolean(onSelectFilter);
        return (
          <button
            key={estado}
            type="button"
            disabled={!clickable}
            onClick={() => onSelectFilter?.(isActive ? '' : estado)}
            title={meta.description}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-bold transition-all ${
              meta.legendClass
            } ${
              isActive
                ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white shadow-xs'
                : clickable
                ? 'hover:opacity-90 cursor-pointer'
                : 'cursor-default'
            }`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
            <span>{meta.shortLabel}</span>
            {cnt !== null && (
              <span className="font-mono tabular-nums px-1 rounded bg-black/10 dark:bg-white/15">
                {cnt}
              </span>
            )}
          </button>
        );
      })}
      {activeFilter && onSelectFilter && (
        <button
          type="button"
          onClick={() => onSelectFilter('')}
          className="text-[10px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white underline ml-1"
        >
          Ver todos
        </button>
      )}
    </div>
  );
};

// ============================================================================
// MODAL UNIFICADO DE ACCIÓN DE CUSTODIA (Aceptar / Rechazar / Transferir / Depósito)
// ============================================================================
export interface CustodiaAccionModalProps {
  isOpen: boolean;
  accion: CustodiaModalAction;
  elementos: ElementoPeritado[];
  expedienteId?: number | null;
  informeTecnicoNro?: string;
  titleContext?: string;
  defaultDestino?: string;
  currentUserId?: number;
  onClose: () => void;
  onSuccess: () => void;
}

const ACCION_CONFIG: Record<
  CustodiaModalAction,
  {
    title: string;
    subtitle: string;
    confirmLabel: string;
    headerIconBg: string;
    buttonBg: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  DESIGNACION: {
    title: 'Designar Custodio de Elementos',
    subtitle: 'El usuario receptor recibirá una notificación y deberá aceptar el cargo y la recepción física.',
    confirmLabel: 'Enviar Designación',
    headerIconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    buttonBg: 'bg-amber-600 hover:bg-amber-700',
    Icon: UserCheck
  },
  ACEPTAR: {
    title: 'Aceptar Cargo y Recepción de Elementos',
    subtitle: 'Confirme expresamente que acepta el cargo y recibe físicamente los elementos bajo su custodia.',
    confirmLabel: 'Aceptar Cargo y Recibir',
    headerIconBg: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
    buttonBg: 'bg-blue-600 hover:bg-blue-700',
    Icon: CheckCircle2
  },
  RECHAZAR: {
    title: 'Rechazar Cargo / Recepción de Elementos',
    subtitle: 'Indique el motivo del rechazo. Se notificará automáticamente a quien envió los elementos.',
    confirmLabel: 'Confirmar Rechazo',
    headerIconBg: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
    buttonBg: 'bg-rose-600 hover:bg-rose-700',
    Icon: XCircle
  },
  TRANSFERIR: {
    title: 'Enviar / Transferir Elementos a Otro Usuario',
    subtitle: 'El usuario receptor deberá aceptar el cargo y la recepción. Se notificará en su bandeja de avisos.',
    confirmLabel: 'Enviar Elementos',
    headerIconBg: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
    buttonBg: 'bg-violet-600 hover:bg-violet-700',
    Icon: Send
  },
  DEPOSITO: {
    title: 'Guardar en Depósito de Secuestro',
    subtitle: 'Registre la ubicación física para resguardar los elementos secuestrados.',
    confirmLabel: 'Guardar en Depósito',
    headerIconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    buttonBg: 'bg-emerald-600 hover:bg-emerald-700',
    Icon: Archive
  },
  RETIRAR_DEPOSITO: {
    title: 'Retirar de Depósito de Secuestro',
    subtitle: 'Reasigne el elemento para continuar pericia o trabajar con él nuevamente.',
    confirmLabel: 'Confirmar Retiro',
    headerIconBg: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400',
    buttonBg: 'bg-cyan-600 hover:bg-cyan-700',
    Icon: PackageOpen
  },
  ELEVAR_CON_SECUESTROS: {
    title: 'Elevar Informe con Secuestros al Juzgado / Dependencia',
    subtitle: 'Registre la elevación oficial del informe técnico junto con la entrega de los elementos secuestrados.',
    confirmLabel: 'Confirmar Elevación c/Secuestros',
    headerIconBg: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
    buttonBg: 'bg-teal-600 hover:bg-teal-700',
    Icon: Scale
  },
  DEVOLVER_SIN_PERITAR: {
    title: 'Devolver Elemento sin Realizar Pericia',
    subtitle: 'Registre la devolución al Juzgado o Dependencia indicando el motivo por el que no se peritó.',
    confirmLabel: 'Confirmar Devolución s/Peritar',
    headerIconBg: 'bg-orange-500/15 text-orange-600 dark:text-orange-400',
    buttonBg: 'bg-orange-600 hover:bg-orange-700',
    Icon: Undo2
  }
};

const QUICK_TRANSFER_REASONS = [
  'Finalizó confección de informe técnico',
  'Surgió otra causa prioritaria',
  'Cambio de guardia / turno',
  'Reasignación dispuesta por Jefatura'
];

const QUICK_RETURN_NO_PERICIA_REASONS = [
  'Orden judicial / Devolución dispuesta sin peritar',
  'Falta de clave / Bloqueo sin acceso',
  'Daño físico / Imposibilidad técnica',
  'Desistimiento de la parte / Sin interés procesal',
  'Incompetencia / Remisión a otra jurisdicción'
];

function todayDdmmyyyyLocal(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function nowHhmmLocal(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const CustodiaAccionModal: React.FC<CustodiaAccionModalProps> = ({
  isOpen,
  accion,
  elementos,
  expedienteId,
  informeTecnicoNro,
  titleContext,
  defaultDestino,
  currentUserId,
  onClose,
  onSuccess
}) => {
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [targetUserId, setTargetUserId] = useState<string>('');
  const [ubicacionDeposito, setUbicacionDeposito] = useState('');
  const [destinoExterno, setDestinoExterno] = useState('');
  const [notaOficio, setNotaOficio] = useState('');
  const [recibeNombre, setRecibeNombre] = useState('');
  const [fechaMovimiento, setFechaMovimiento] = useState('');
  const [horaMovimiento, setHoraMovimiento] = useState('');
  const [marcarInformeElevado, setMarcarInformeElevado] = useState(true);
  const [aceptarCargo, setAceptarCargo] = useState(false);
  const [observaciones, setObservaciones] = useState('');
  const [notifyTarget, setNotifyTarget] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedIds(elementos.map((e) => e.id).filter((id): id is number => Boolean(id)));
    setTargetUserId('');
    setUbicacionDeposito(
      elementos.find((e) => e.custodiaDepositoUbicacion)?.custodiaDepositoUbicacion || ''
    );
    setDestinoExterno(defaultDestino || elementos.find((e) => e.custodiaDestinoExterno)?.custodiaDestinoExterno || '');
    setNotaOficio('');
    setRecibeNombre('');
    setFechaMovimiento(todayDdmmyyyyLocal());
    setHoraMovimiento(nowHhmmLocal());
    setMarcarInformeElevado(true);
    setAceptarCargo(false);
    setObservaciones('');
    setNotifyTarget(true);
    setErrorMsg(null);

    if (accion === 'DESIGNACION' || accion === 'TRANSFERIR' || accion === 'RETIRAR_DEPOSITO') {
      sgpManager.getUsersDirectory().then((list) => {
        setDirectory(list);
      });
    }
  }, [isOpen, accion, elementos, defaultDestino]);

  if (!isOpen) return null;

  const cfg = ACCION_CONFIG[accion];
  const Icon = cfg.Icon;

  const toggleId = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (elementos.length > 0 && selectedIds.length === 0) {
      setErrorMsg('Debe seleccionar al menos un elemento.');
      return;
    }
    if (accion === 'ACEPTAR' && !aceptarCargo) {
      setErrorMsg('Debe marcar la confirmación expresa de aceptación del cargo para recibir los elementos.');
      return;
    }
    if ((accion === 'DESIGNACION' || accion === 'TRANSFERIR') && !targetUserId) {
      setErrorMsg('Debe seleccionar el usuario destinatario.');
      return;
    }
    if (accion === 'RECHAZAR' && !observaciones.trim()) {
      setErrorMsg('Debe indicar el motivo del rechazo.');
      return;
    }
    if (accion === 'DEPOSITO' && !ubicacionDeposito.trim()) {
      setErrorMsg('Debe indicar la ubicación física en Depósito de Secuestro.');
      return;
    }
    if (accion === 'ELEVAR_CON_SECUESTROS') {
      if (!destinoExterno.trim()) {
        setErrorMsg('Debe indicar el Juzgado o Dependencia de destino.');
        return;
      }
      if (!recibeNombre.trim()) {
        setErrorMsg('Debe indicar el personal que recibe o retira el informe y los secuestros.');
        return;
      }
    }
    if (accion === 'DEVOLVER_SIN_PERITAR') {
      if (!destinoExterno.trim()) {
        setErrorMsg('Debe indicar el Juzgado o Dependencia de devolución.');
        return;
      }
      if (!recibeNombre.trim()) {
        setErrorMsg('Debe indicar el personal que recibe o retira el elemento.');
        return;
      }
      if (!observaciones.trim()) {
        setErrorMsg('Debe indicar el motivo de la devolución sin realizar la pericia.');
        return;
      }
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const targetUserObj = targetUserId
        ? directory.find((u) => String(u.id) === String(targetUserId))
        : null;

      await sgpManager.executeCustodiaAccion({
        accion,
        elementoIds: selectedIds,
        expedienteId: expedienteId || undefined,
        informeTecnicoNro: informeTecnicoNro || undefined,
        targetUserId: targetUserObj?.id || null,
        targetUserLabel: targetUserObj?.nombreApellido || undefined,
        ubicacionDeposito: ubicacionDeposito.trim() || undefined,
        destinoExterno: destinoExterno.trim() || undefined,
        notaOficio: notaOficio.trim() || undefined,
        recibeNombre: recibeNombre.trim() || undefined,
        fechaMovimiento: fechaMovimiento.trim() || undefined,
        horaMovimiento: horaMovimiento.trim() || undefined,
        marcarInformeElevado,
        aceptarCargo: accion === 'ACEPTAR' ? aceptarCargo : undefined,
        observaciones: observaciones.trim() || undefined,
        notifyTarget
      });
      await onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al registrar el movimiento de custodia.');
    } finally {
      setSaving(false);
    }
  };

  const availableTargets = directory.filter(
    (u) => !(accion === 'TRANSFERIR' && currentUserId && Number(u.id) === Number(currentUserId))
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 overflow-y-auto">
      <form
        noValidate
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl space-y-4 my-6"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-start gap-3">
            <div className={`p-2.5 rounded-xl shrink-0 ${cfg.headerIconBg}`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {cfg.title}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {cfg.subtitle}
              </p>
              {titleContext && (
                <p className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400 mt-1">
                  {titleContext}
                </p>
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Elements checklist */}
        {elementos.length > 0 ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-cyan-600" />
                <span>Elementos incluidos ({selectedIds.length}/{elementos.length})</span>
              </span>
              {elementos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.length === elementos.length
                        ? []
                        : elementos.map((e) => e.id).filter((id): id is number => Boolean(id))
                    )
                  }
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  {selectedIds.length === elementos.length ? 'Desmarcar todos' : 'Seleccionar todos'}
                </button>
              )}
            </div>

            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {elementos.map((el) => {
                const checked = el.id ? selectedIds.includes(el.id) : false;
                const cMeta = getCustodiaMeta(el.custodiaEstado);
                return (
                  <label
                    key={el.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                      checked
                        ? 'bg-slate-50 dark:bg-slate-800 border-blue-400 dark:border-blue-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-75'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => el.id && toggleId(el.id)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {el.elemento} {el.marca} {el.modelo}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${cMeta.badgeClass}`}>
                          {cMeta.shortLabel}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 flex flex-wrap gap-x-2">
                        {el.serie && <span className="font-mono">S/N: {el.serie}</span>}
                        {el.imei && <span className="font-mono">IMEI: {el.imei}</span>}
                        {el.custodiaUsuarioNombre && <span>Actual: {el.custodiaUsuarioNombre}</span>}
                        {el.custodiaPendienteParaNombre && (
                          <span className="text-amber-700 dark:text-amber-300">
                            Pend. para: {el.custodiaPendienteParaNombre}
                          </span>
                        )}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Este informe técnico aún no tiene elementos físicos registrados. Puede enviar igual la notificación si se trata de una designación.
            </span>
          </div>
        )}

        {/* Target User selector */}
        {(accion === 'DESIGNACION' || accion === 'TRANSFERIR' || accion === 'RETIRAR_DEPOSITO') && (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {accion === 'RETIRAR_DEPOSITO'
                ? 'Asignar a Usuario (opcional — vacío queda bajo tu custodia)'
                : 'Usuario Destinatario'}{' '}
              {accion !== 'RETIRAR_DEPOSITO' && <span className="text-rose-500">*</span>}
            </label>
            <select
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              required={accion !== 'RETIRAR_DEPOSITO'}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">
                {accion === 'RETIRAR_DEPOSITO'
                  ? '— Yo mismo (tomar bajo mi custodia) —'
                  : 'Seleccionar usuario del sistema...'}
              </option>
              {availableTargets.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.nombreApellido} ({u.username} — {u.rol})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Depósito de Secuestro location */}
        {accion === 'DEPOSITO' && (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Ubicación en Depósito de Secuestro <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={ubicacionDeposito}
              onChange={(e) => setUbicacionDeposito(e.target.value)}
              placeholder="Ej. Depósito Central — Armario B — Caja N° 14 — Precinto 0045"
              className="w-full px-3 py-2 text-xs rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        )}

        {/* Cargo notice for Designación / Transferencia */}
        {(accion === 'DESIGNACION' || accion === 'TRANSFERIR') && (
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <UserCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Aceptación obligatoria del cargo:</strong> Los elementos permanecerán pendientes hasta que el usuario receptor acepte expresamente el cargo y confirme la recepción física.
            </span>
          </div>
        )}

        {/* Explicit Cargo Acceptance Checkbox */}
        {accion === 'ACEPTAR' && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl border-2 border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/35 cursor-pointer">
            <input
              type="checkbox"
              checked={aceptarCargo}
              onChange={(e) => setAceptarCargo(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-blue-400 text-blue-600"
            />
            <span className="text-xs text-blue-950 dark:text-blue-100 leading-snug">
              <strong>Declaro aceptar el cargo</strong> y confirmo la recepción física de los elementos secuestrados seleccionados, asumiendo la responsabilidad de su cadena de custodia.
            </span>
          </label>
        )}

        {/* Elevación con Secuestros / Devolución sin Peritar fields */}
        {(accion === 'ELEVAR_CON_SECUESTROS' || accion === 'DEVOLVER_SIN_PERITAR') && (
          <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {accion === 'ELEVAR_CON_SECUESTROS'
                  ? 'Juzgado / Dependencia de Destino'
                  : 'Juzgado / Dependencia a la que se devuelve'}{' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={destinoExterno}
                onChange={(e) => setDestinoExterno(e.target.value)}
                placeholder="Ej. Juzgado de Instrucción y Correccional N° 3 / Comisaría Seccional 1°"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Personal que Recibe / Retira <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={recibeNombre}
                  onChange={(e) => setRecibeNombre(e.target.value)}
                  placeholder="Jerarquía, Nombre y Apellido"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  N° Nota / Oficio de {accion === 'ELEVAR_CON_SECUESTROS' ? 'Elevación' : 'Devolución'}
                </label>
                <input
                  type="text"
                  value={notaOficio}
                  onChange={(e) => setNotaOficio(e.target.value)}
                  placeholder="Ej. Nota N° 214/26"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Fecha
                </label>
                <input
                  type="text"
                  value={fechaMovimiento}
                  onChange={(e) => setFechaMovimiento(e.target.value)}
                  placeholder="DD/MM/AAAA"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Hora
                </label>
                <input
                  type="text"
                  value={horaMovimiento}
                  onChange={(e) => setHoraMovimiento(e.target.value)}
                  placeholder="HH:MM"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            {accion === 'ELEVAR_CON_SECUESTROS' && expedienteId && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={marcarInformeElevado}
                  onChange={(e) => setMarcarInformeElevado(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                <span>Marcar también el Informe / Expediente como <strong>Elevado</strong></span>
              </label>
            )}
          </div>
        )}

        {/* Quick reasons for Transfer */}
        {accion === 'TRANSFERIR' && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TRANSFER_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => setObservaciones(reason)}
                className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800"
              >
                {reason}
              </button>
            ))}
          </div>
        )}

        {/* Quick reasons for Devolución sin peritar */}
        {accion === 'DEVOLVER_SIN_PERITAR' && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK_RETURN_NO_PERICIA_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => setObservaciones(reason)}
                className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300 border border-orange-200 dark:border-orange-800"
              >
                {reason}
              </button>
            ))}
          </div>
        )}

        {/* Observaciones / Motivo */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            {accion === 'RECHAZAR'
              ? 'Motivo del Rechazo'
              : accion === 'DEVOLVER_SIN_PERITAR'
              ? 'Motivo de Devolución sin Realizar Pericia'
              : 'Observaciones / Motivo'}{' '}
            {(accion === 'RECHAZAR' || accion === 'DEVOLVER_SIN_PERITAR') && (
              <span className="text-rose-500">*</span>
            )}
          </label>
          <textarea
            rows={2}
            required={accion === 'RECHAZAR' || accion === 'DEVOLVER_SIN_PERITAR'}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder={
              accion === 'RECHAZAR'
                ? 'Explique por qué no puede recibir ni aceptar el cargo de los elementos...'
                : accion === 'DEVOLVER_SIN_PERITAR'
                ? 'Explique por qué se devuelve el elemento sin haberse efectuado la pericia...'
                : accion === 'ELEVAR_CON_SECUESTROS'
                ? 'Estado del precinto, fojas del informe y novedades de la entrega...'
                : accion === 'DEPOSITO'
                ? 'Estado del precinto, novedades al resguardar...'
                : 'Detalle adicional para la cadena de custodia...'
            }
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>

        {/* Notify checkbox */}
        {accion !== 'ACEPTAR' && (
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyTarget}
              onChange={(e) => setNotifyTarget(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Generar notificación automática en el módulo de Notificaciones y Avisos</span>
          </label>
        )}

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className={`inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white rounded-xl shadow-md disabled:opacity-50 ${cfg.buttonBg}`}
          >
            <Icon className="w-4 h-4" />
            <span>{saving ? 'Procesando...' : cfg.confirmLabel}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// MODAL DE HISTORIAL / TRAZABILIDAD DE CUSTODIA
// ============================================================================
interface CustodiaHistorialModalProps {
  isOpen: boolean;
  title: string;
  elementoId?: number;
  expedienteId?: number;
  elementosMap?: Record<number, ElementoPeritado>;
  onClose: () => void;
}

export const CustodiaHistorialModal: React.FC<CustodiaHistorialModalProps> = ({
  isOpen,
  title,
  elementoId,
  expedienteId,
  elementosMap = {},
  onClose
}) => {
  const [movimientos, setMovimientos] = useState<CustodiaMovimiento[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setErrorMsg(null);
    sgpManager
      .getCustodiaMovimientos({
        elementoId: elementoId || undefined,
        expedienteId: !elementoId ? expedienteId || undefined : undefined
      })
      .then((rows) => setMovimientos(rows))
      .catch((err: any) => setErrorMsg(err?.message || 'Error al cargar el historial.'))
      .finally(() => setLoading(false));
  }, [isOpen, elementoId, expedienteId]);

  if (!isOpen) return null;

  const formatTimestamp = (iso: string) => {
    try {
      const d = new Date(iso);
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } catch {
      return iso;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Historial de Custodia y Seguimiento
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">{title}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Cargando movimientos de cadena de custodia...
            </div>
          ) : errorMsg ? (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              {errorMsg}
            </div>
          ) : movimientos.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <History className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Sin movimientos de custodia registrados aún
              </p>
              <p className="text-[11px] text-slate-400">
                Utilice el menú contextual (botón derecho) para designar, transferir o guardar en Depósito de Secuestro.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {movimientos.map((m) => {
                const meta = EVENTO_CUSTODIA_META[m.tipoEvento] || {
                  label: m.tipoEvento,
                  badgeClass: 'bg-slate-100 text-slate-700 border-slate-300'
                };
                const el = elementosMap[m.elementoId];
                return (
                  <div
                    key={m.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500">
                        <Clock className="w-3 h-3" />
                        {formatTimestamp(m.createdAt)}
                      </span>
                    </div>

                    {el && (
                      <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                        Elemento: {el.elemento} {el.marca} {el.modelo}
                        {el.serie ? ` (S/N: ${el.serie})` : ''}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">{m.deUsuarioNombre || 'Sistema / Sin custodio'}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="font-bold text-slate-900 dark:text-white">
                        {m.aUsuarioNombre || 'Sin destinatario'}
                      </span>
                    </div>

                    {m.ubicacionDeposito && (
                      <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <MapPin className="w-3 h-3" />
                        <span>Ubicación: {m.ubicacionDeposito}</span>
                      </div>
                    )}

                    {m.observaciones && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 italic">
                        “{m.observaciones}”
                      </p>
                    )}

                    <div className="text-[10px] text-slate-400">
                      Registrado por: <span className="font-medium">{m.realizadoPorNombre || 'Sistema'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end bg-slate-50 dark:bg-slate-950">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-200/70 hover:bg-slate-300/70 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
