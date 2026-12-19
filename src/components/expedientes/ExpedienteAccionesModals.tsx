import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Calendar,
  Hash,
  UserCog,
  Cpu,
  Send,
  Upload,
  Eye,
  Trash2,
  Edit,
  Plus,
  RefreshCw,
  AlertTriangle,
  Save,
  CheckCircle2,
  ExternalLink,
  PackageCheck,
  ClipboardCheck,
  Lock
} from 'lucide-react';
import {
  Expediente,
  ExpedienteCustomFields,
  ElementoPeritado,
  EstadoElementoPericia,
  DynamicCatalog,
  Personal,
  InformeTecnicoSerie,
  DirectoryUser
} from '../../types/sgp';
import { sgpManager } from '../../db/dexieDb';
import {
  INFORME_TECNICO_SERIES,
  getInformeTecnicoSerie,
  computeNextInformeTecnicoNro,
  findDuplicateInformeTecnico
} from '../../utils/informeTecnicoHelper';
import { AttachmentZoomModal, isImageDataUri, extractAttachmentExtension } from '../common/AttachmentZoomModal';
import {
  getElementFieldProfile,
  splitLegacyColorEstado,
  formatColorEstadoDisplay
} from '../../utils/elementoFieldProfile';
import { matchDirectoryUserByPersonalName } from '../../utils/custodiaHelper';

function parseCustomFields(jsonStr?: string): ExpedienteCustomFields {
  if (!jsonStr) return {};
  try {
    return JSON.parse(jsonStr);
  } catch {
    return {};
  }
}

function ddmmyyyyToIso(val: string): string {
  const parts = String(val ?? '').trim().split('/');
  if (parts.length !== 3) return '';
  const [dd, mm, yyyy] = parts;
  if (yyyy.length !== 4) return '';
  return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
}

function isoToDdmmyyyy(val: string): string {
  const parts = String(val ?? '').trim().split('-');
  if (parts.length !== 3) return '';
  const [yyyy, mm, dd] = parts;
  return `${dd.padStart(2, '0')}/${mm.padStart(2, '0')}/${yyyy}`;
}

function todayDdmmyyyy(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function nowHhmm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// ============================================================================
// 1. MODAL: FECHA DE PERICIA
// ============================================================================
interface FechaPericiaModalProps {
  expediente: Expediente | null;
  elementosVinculados: ElementoPeritado[];
  onClose: () => void;
  onSuccess: () => void;
}

export const FechaPericiaModal: React.FC<FechaPericiaModalProps> = ({
  expediente,
  elementosVinculados,
  onClose,
  onSuccess
}) => {
  const [fechaPericia, setFechaPericia] = useState('');
  const [aplicarElementos, setAplicarElementos] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!expediente) return;
    const custom = parseCustomFields(expediente.customFieldsJson);
    setFechaPericia(custom.fechaPericia || todayDdmmyyyy());
    setAplicarElementos(true);
    setErrorMsg(null);
  }, [expediente]);

  if (!expediente) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fechaPericia.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const custom = parseCustomFields(expediente.customFieldsJson);
      custom.fechaPericia = fechaPericia.trim();

      await sgpManager.saveExpediente({
        ...expediente,
        customFieldsJson: JSON.stringify(custom)
      });

      if (aplicarElementos && expediente.id) {
        const linked = elementosVinculados.filter((el) => el.expedienteId === expediente.id);
        for (const el of linked) {
          if (el.id) {
            await sgpManager.saveElemento({
              ...el,
              fechaPericia: fechaPericia.trim(),
              updatedAt: new Date().toISOString()
            });
          }
        }
      }

      await onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar la fecha de pericia.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <form
        noValidate
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Fecha de Pericia
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                Expte. N° {expediente.nroExpediente}/{expediente.anio}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
          <div className="font-semibold text-slate-800 dark:text-slate-200 line-clamp-2">
            {expediente.caratula}
          </div>
          <div className="text-[11px] text-slate-500">
            Requerimiento: <span className="font-semibold text-blue-600 dark:text-blue-400">{expediente.tipoRequerimiento}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Fecha de Pericia <span className="text-rose-500 font-bold">*</span>
            </label>
            <input
              type="text"
              required
              value={fechaPericia}
              onChange={(e) => setFechaPericia(e.target.value)}
              placeholder="DD/MM/AAAA"
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Selector de Calendario
            </label>
            <input
              type="date"
              value={ddmmyyyyToIso(fechaPericia)}
              onChange={(e) => {
                if (e.target.value) setFechaPericia(isoToDdmmyyyy(e.target.value));
              }}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {elementosVinculados.length > 0 && (
          <label className="flex items-center gap-2 p-2.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={aplicarElementos}
              onChange={(e) => setAplicarElementos(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>
              Sincronizar fecha en los <strong>{elementosVinculados.length}</strong> elementos vinculados
            </span>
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
            className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Guardando...' : 'Guardar Fecha de Pericia'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 1B. MODAL: FECHA DE RECEPCIÓN DE ELEMENTOS A PERITAR
// ============================================================================
interface FechaRecepcionElementosModalProps {
  expediente: Expediente | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const FechaRecepcionElementosModal: React.FC<FechaRecepcionElementosModalProps> = ({
  expediente,
  onClose,
  onSuccess
}) => {
  const [modalidad, setModalidad] = useState<'YA_RECIBIDOS' | 'A_RETIRAR'>('YA_RECIBIDOS');
  const [fechaRecepcion, setFechaRecepcion] = useState('');
  const [fechaRetiro, setFechaRetiro] = useState('');
  const [retiroLugar, setRetiroLugar] = useState('');
  const [retiroObservaciones, setRetiroObservaciones] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!expediente) return;
    const custom = parseCustomFields(expediente.customFieldsJson);
    const isRetiro =
      custom.modalidadRecepcionElementos === 'A_RETIRAR' ||
      (!custom.fechaRecepcionElementos && Boolean(custom.fechaRetiroElementos));
    setModalidad(isRetiro ? 'A_RETIRAR' : 'YA_RECIBIDOS');
    setFechaRecepcion(custom.fechaRecepcionElementos || todayDdmmyyyy());
    setFechaRetiro(custom.fechaRetiroElementos || todayDdmmyyyy());
    setRetiroLugar(custom.retiroLugar || expediente.dependenciaSolicitante || '');
    setRetiroObservaciones(custom.retiroObservaciones || '');
    setErrorMsg(null);
  }, [expediente]);

  if (!expediente) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalidad === 'YA_RECIBIDOS' && !fechaRecepcion.trim()) {
      setErrorMsg('Debe ingresar la Fecha de Recepción de Elementos a Peritar.');
      return;
    }
    if (modalidad === 'A_RETIRAR' && !fechaRetiro.trim()) {
      setErrorMsg('Debe ingresar la Fecha Programada de Retiro de Elementos.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const custom = parseCustomFields(expediente.customFieldsJson);
      custom.modalidadRecepcionElementos = modalidad;
      if (modalidad === 'YA_RECIBIDOS') {
        custom.fechaRecepcionElementos = fechaRecepcion.trim();
        custom.fechaRetiroElementos = undefined;
        custom.retiroLugar = undefined;
        custom.retiroObservaciones = undefined;
      } else {
        custom.fechaRetiroElementos = fechaRetiro.trim();
        custom.retiroLugar = retiroLugar.trim() || undefined;
        custom.retiroObservaciones = retiroObservaciones.trim() || undefined;
        custom.fechaRecepcionElementos = undefined;
      }

      await sgpManager.saveExpediente({
        ...expediente,
        customFieldsJson: JSON.stringify(custom)
      });

      await onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar la situación de elementos a peritar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <form
        noValidate
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className={`p-2 rounded-xl ${modalidad === 'A_RETIRAR' ? 'bg-orange-500/10 text-orange-600 dark:text-orange-400' : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'}`}>
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Situación de Elementos a Peritar
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                Expte. N° {expediente.nroExpediente}/{expediente.anio}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Circunstancia Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setModalidad('YA_RECIBIDOS')}
            className={`text-left p-3 rounded-xl border transition-all ${
              modalidad === 'YA_RECIBIDOS'
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-500/40'
                : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Ya se tienen los elementos
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Los dispositivos ya ingresaron físicamente a la División.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setModalidad('A_RETIRAR')}
            className={`text-left p-3 rounded-xl border transition-all ${
              modalidad === 'A_RETIRAR'
                ? 'bg-orange-50 dark:bg-orange-950/40 border-orange-500 ring-1 ring-orange-500/40'
                : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Se deben retirar los elementos
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Programar fecha de retiro e incluir en el Calendario.
            </p>
          </button>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/70 text-xs text-slate-600 dark:text-slate-300">
          Al confirmar esta información quedará habilitada la opción <strong>Agregar / Ver Elementos</strong> y la carga de resultados por elemento en este expediente.
        </div>

        {modalidad === 'YA_RECIBIDOS' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Fecha de Recepción <span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="text"
                required
                value={fechaRecepcion}
                onChange={(e) => setFechaRecepcion(e.target.value)}
                placeholder="DD/MM/AAAA"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Selector de Calendario
              </label>
              <input
                type="date"
                value={ddmmyyyyToIso(fechaRecepcion)}
                onChange={(e) => {
                  if (e.target.value) setFechaRecepcion(isoToDdmmyyyy(e.target.value));
                }}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Fecha de Retiro <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={fechaRetiro}
                  onChange={(e) => setFechaRetiro(e.target.value)}
                  placeholder="DD/MM/AAAA"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-orange-300 dark:border-orange-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Selector de Calendario
                </label>
                <input
                  type="date"
                  value={ddmmyyyyToIso(fechaRetiro)}
                  onChange={(e) => {
                    if (e.target.value) setFechaRetiro(isoToDdmmyyyy(e.target.value));
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Dependencia / Lugar de Retiro
              </label>
              <input
                type="text"
                value={retiroLugar}
                onChange={(e) => setRetiroLugar(e.target.value)}
                placeholder="Ej. Juzgado de Instrucción N° 1 / Comisaría Seccional 3ra..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Observaciones para el Retiro
              </label>
              <input
                type="text"
                value={retiroObservaciones}
                onChange={(e) => setRetiroObservaciones(e.target.value)}
                placeholder="Horario, persona de contacto o indicación de diligencia..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>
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
            className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className={`flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white rounded-xl shadow-md disabled:opacity-50 ${
              modalidad === 'A_RETIRAR'
                ? 'bg-orange-600 hover:bg-orange-700'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'Guardando...'
                : modalidad === 'A_RETIRAR'
                ? 'Confirmar Fecha de Retiro'
                : 'Confirmar Recepción'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 2. MODAL: DESIGNAR N° INFORME TÉCNICO Y PERSONAL A CARGO DEL DILIGENCIAMIENTO
// ============================================================================
interface DesignarInformePersonalModalProps {
  expediente: Expediente | null;
  allExpedientes: Expediente[];
  elementosVinculados: ElementoPeritado[];
  personalList: Personal[];
  onClose: () => void;
  onSuccess: () => void;
}

export const DesignarInformePersonalModal: React.FC<DesignarInformePersonalModalProps> = ({
  expediente,
  allExpedientes,
  elementosVinculados,
  personalList,
  onClose,
  onSuccess
}) => {
  const [serie, setSerie] = useState<InformeTecnicoSerie>('ESCALAMIENTO');
  const [informeNro, setInformeNro] = useState('');
  const [personalDiligenciamiento, setPersonalDiligenciamiento] = useState('');
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
  const [targetUserId, setTargetUserId] = useState<string>('');
  const [targetUserManuallyChanged, setTargetUserManuallyChanged] = useState(false);
  const [notifyAndMarkPending, setNotifyAndMarkPending] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!expediente) return;
    const custom = parseCustomFields(expediente.customFieldsJson);
    const detectedSerie =
      custom.informeTecnicoSerie || getInformeTecnicoSerie(expediente.tipoRequerimiento) || 'ESCALAMIENTO';
    setSerie(detectedSerie);
    setInformeNro(custom.informeTecnicoNro || '');
    const initialPersonal =
      custom.personalDiligenciamiento || custom.personalACargo || expediente.personalAsignado || '';
    setPersonalDiligenciamiento(initialPersonal);
    setTargetUserId('');
    setTargetUserManuallyChanged(false);
    setNotifyAndMarkPending(true);
    setErrorMsg(null);

    let active = true;
    sgpManager.getUsersDirectory().then((users) => {
      if (!active) return;
      setDirectoryUsers(users);
      if (initialPersonal) {
        const matched = matchDirectoryUserByPersonalName(initialPersonal, users);
        if (matched) setTargetUserId(String(matched.id));
      }
    });
    return () => {
      active = false;
    };
  }, [expediente]);

  useEffect(() => {
    if (targetUserManuallyChanged || !personalDiligenciamiento || directoryUsers.length === 0) return;
    const matched = matchDirectoryUserByPersonalName(personalDiligenciamiento, directoryUsers);
    setTargetUserId(matched ? String(matched.id) : '');
  }, [personalDiligenciamiento, directoryUsers, targetUserManuallyChanged]);

  if (!expediente) return null;

  const suggestedNro = computeNextInformeTecnicoNro(
    allExpedientes,
    serie,
    String(expediente.anio ?? ''),
    expediente.delegacionId || 1,
    expediente.id
  );
  const duplicateConflict = String(informeNro ?? '').trim()
    ? findDuplicateInformeTecnico(
        allExpedientes,
        informeNro,
        serie,
        String(expediente.anio ?? ''),
        expediente.delegacionId || 1,
        expediente.id
      )
    : null;
  const serieMeta = INFORME_TECNICO_SERIES[serie];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!informeNro.trim()) {
      setErrorMsg('Debe ingresar o sugerir el N° de Informe Técnico.');
      return;
    }
    if (!personalDiligenciamiento.trim()) {
      setErrorMsg('Debe seleccionar el Personal a Cargo del Diligenciamiento.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const custom = parseCustomFields(expediente.customFieldsJson);
      custom.informeTecnicoNro = informeNro.trim();
      custom.informeTecnicoSerie = serie;
      custom.personalDiligenciamiento = personalDiligenciamiento.trim();

      await sgpManager.saveExpediente({
        ...expediente,
        personalAsignado: expediente.personalAsignado?.trim()
          ? expediente.personalAsignado
          : personalDiligenciamiento.trim(),
        customFieldsJson: JSON.stringify(custom)
      });

      const fullInformeNro = `${informeNro.trim()}/${expediente.anio}`;
      const linked = expediente.id
        ? elementosVinculados.filter((el) => el.expedienteId === expediente.id)
        : [];
      const linkedIds: number[] = [];

      if (expediente.id) {
        for (const el of linked) {
          if (el.id) {
            linkedIds.push(el.id);
            await sgpManager.saveElemento({
              ...el,
              informeTecnicoNro: fullInformeNro,
              personalDiligenciamiento: personalDiligenciamiento.trim(),
              updatedAt: new Date().toISOString()
            });
          }
        }
      }

      if (notifyAndMarkPending && targetUserId) {
        const targetUser = directoryUsers.find((u) => String(u.id) === String(targetUserId));
        try {
          if (linkedIds.length > 0) {
            await sgpManager.executeCustodiaAccion({
              accion: 'DESIGNACION',
              elementoIds: linkedIds,
              expedienteId: expediente.id,
              informeTecnicoNro: fullInformeNro,
              targetUserId: Number(targetUserId),
              targetUserLabel: targetUser?.nombreApellido || personalDiligenciamiento.trim(),
              observaciones: `Designado para confeccionar Informe Técnico N° ${fullInformeNro} (Expte. ${expediente.nroExpediente}/${expediente.anio}).`,
              notifyTarget: true
            });
          } else {
            await sgpManager.createNotificacion({
              userId: Number(targetUserId),
              usuarioNombre: targetUser?.nombreApellido || personalDiligenciamiento.trim(),
              tipo: 'DESIGNACION_INFORME',
              prioridad: 'IMPORTANTE',
              titulo: `Designación: Informe Técnico N° ${fullInformeNro}`,
              mensaje: `Fue designado para confeccionar el Informe Técnico N° ${fullInformeNro} del Expte. ${expediente.nroExpediente}/${expediente.anio} (${expediente.caratula || expediente.tipoRequerimiento}).`,
              moduloDestino: 'informes_tecnicos',
              expedienteId: expediente.id || null,
              informeTecnicoNro: fullInformeNro,
              delegacionId: expediente.delegacionId || 1
            });
          }
        } catch (notifyErr) {
          console.warn('No se pudo emitir la notificación de designación:', notifyErr);
        }
      }

      await onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al designar informe técnico y personal.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <form
        noValidate
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 my-6"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <UserCog className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Designar N° Informe Técnico y Personal a Cargo
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                Expte. N° {expediente.nroExpediente}/{expediente.anio} • {expediente.tipoRequerimiento}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Tipo / Serie de Informe Técnico
          </label>
          <select
            value={serie}
            onChange={(e) => {
              const nextSerie = e.target.value as InformeTecnicoSerie;
              setSerie(nextSerie);
            }}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            {Object.entries(INFORME_TECNICO_SERIES).map(([k, meta]) => (
              <option key={k} value={k}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Hash className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>N° de Informe Técnico <span className="text-rose-500 font-bold">*</span></span>
            </label>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${serieMeta.badgeClass}`}>
              {serieMeta.shortLabel}
            </span>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="flex items-center flex-1 min-w-[180px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500">
              <span className="px-2.5 py-2 text-xs font-semibold text-slate-500 bg-slate-100 dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700">
                Inf. Téc. N°
              </span>
              <input
                type="text"
                required
                value={informeNro}
                onChange={(e) => setInformeNro(e.target.value)}
                placeholder={`Ej. ${suggestedNro}`}
                className="flex-1 px-3 py-2 text-sm font-mono font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none"
              />
              <span className="px-2.5 py-2 text-xs font-mono font-semibold text-slate-500 bg-slate-50 dark:bg-slate-800/60 border-l border-slate-200 dark:border-slate-700">
                /{expediente.anio}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setInformeNro(suggestedNro)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sugerir {suggestedNro}</span>
            </button>
          </div>

          {duplicateConflict && (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                El N° {informeNro}/{expediente.anio} ya figura en Expte. N° {duplicateConflict.nroExpediente}/{duplicateConflict.anio}.
              </span>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Personal a Cargo del Diligenciamiento <span className="text-rose-500 font-bold">*</span>
          </label>
          <select
            required
            value={personalDiligenciamiento}
            onChange={(e) => setPersonalDiligenciamiento(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="">Seleccionar efectivo / perito...</option>
            {personalList.map((p) => {
              const label = `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim();
              return (
                <option key={p.id || label} value={label}>
                  {label}
                </option>
              );
            })}
            {personalDiligenciamiento &&
              !personalList.some(
                (p) => `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim() === personalDiligenciamiento
              ) && (
                <option value={personalDiligenciamiento}>{personalDiligenciamiento}</option>
              )}
          </select>
        </div>

        <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 space-y-2.5">
          <div>
            <label className="block text-xs font-bold text-amber-900 dark:text-amber-200 mb-1">
              Usuario del Sistema (Recibe Notificación y Elementos a Aceptar)
            </label>
            <select
              value={targetUserId}
              onChange={(e) => {
                setTargetUserManuallyChanged(true);
                setTargetUserId(e.target.value);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">No vincular a usuario / Solo registro administrativo</option>
              {directoryUsers.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.nombreApellido} (@{u.username}) — {u.rol}
                </option>
              ))}
            </select>
          </div>
          {targetUserId && (
            <label className="flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyAndMarkPending}
                onChange={(e) => setNotifyAndMarkPending(e.target.checked)}
                className="mt-0.5 rounded border-amber-400 text-amber-600"
              />
              <span>
                Enviar aviso al módulo <strong>Notificaciones y Avisos</strong>
                {elementosVinculados.filter((el) => el.expedienteId === expediente.id).length > 0
                  ? ` y marcar ${elementosVinculados.filter((el) => el.expedienteId === expediente.id).length} elemento(s) como Pendiente de Aceptar (Ámbar).`
                  : ' informando la designación del Informe Técnico.'}
              </span>
            </label>
          )}
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Guardando...' : 'Designar Informe y Personal'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 3. MODAL: AGREGAR ELEMENTOS INFORMÁTICOS A PERITAR (SOLO IDENTIFICACIÓN FÍSICA)
// ============================================================================
const DEFAULT_ELEMENTOS = [
  'Celular',
  'Notebook',
  'USB / Pendrive',
  'PC de Escritorio',
  'Disco Rígido / SSD',
  'Tarjeta de Memoria SD',
  'Tablet',
  'DVR / NVR',
  'Otro'
];

const DEFAULT_MARCAS = [
  'Samsung',
  'Motorola',
  'Apple / iPhone',
  'Xiaomi',
  'Lenovo',
  'HP',
  'Dell',
  'Kingston',
  'SanDisk',
  'Huawei',
  'LG',
  'Genérico / Sin Marca'
];

const DEFAULT_TAREAS = [
  'Extracción Forense UFED / Cellebrite',
  'Adquisición / Imagen Forense',
  'Descarga y Preservación de Datos',
  'Análisis de Almacenamiento',
  'Desbloqueo y Extracción Lógica',
  'Resguardo y Cadena de Custodia',
  'Verificación de Integridad Hash'
];

interface AgregarElementosModalProps {
  expediente: Expediente | null;
  elementosExistentes: ElementoPeritado[];
  catalogs: DynamicCatalog[];
  personalList?: Personal[];
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onNavigateToElementos?: () => void;
  onOpenResultados?: () => void;
}

export const AgregarElementosModal: React.FC<AgregarElementosModalProps> = ({
  expediente,
  elementosExistentes,
  catalogs,
  canEdit,
  canDelete,
  onClose,
  onSuccess,
  onNavigateToElementos,
  onOpenResultados
}) => {
  const [editingId, setEditingId] = useState<number | undefined>(undefined);
  const [elemento, setElemento] = useState('Celular');
  const [showAddElem, setShowAddElem] = useState(false);
  const [newElemInput, setNewElemInput] = useState('');
  const [localAddedElems, setLocalAddedElems] = useState<string[]>([]);

  const [marca, setMarca] = useState('Samsung');
  const [showAddMarca, setShowAddMarca] = useState(false);
  const [newMarcaInput, setNewMarcaInput] = useState('');
  const [localAddedMarcas, setLocalAddedMarcas] = useState<string[]>([]);

  const [modelo, setModelo] = useState('');
  const [serie, setSerie] = useState('');
  const [imei, setImei] = useState('');
  const [capacidad, setCapacidad] = useState('');
  const [color, setColor] = useState('');
  const [estadoFisico, setEstadoFisico] = useState('');
  const [claveAcceso, setClaveAcceso] = useState('');

  const preservedResultMetaRef = useRef<{
    tareaRealizada?: string;
    estadoPericia?: EstadoElementoPericia;
    fechaPericia?: string;
    personalDiligenciamiento?: string;
    operador?: string;
    resultadoDetalle?: string;
    observaciones?: string;
  }>({});

  const [localFechaRecepcion, setLocalFechaRecepcion] = useState('');
  const [localFechaRetiro, setLocalFechaRetiro] = useState('');
  const [quickModalidad, setQuickModalidad] = useState<'YA_RECIBIDOS' | 'A_RETIRAR'>('YA_RECIBIDOS');
  const [quickFechaInput, setQuickFechaInput] = useState(todayDdmmyyyy());
  const [quickRetiroLugar, setQuickRetiroLugar] = useState('');
  const [savingQuickFecha, setSavingQuickFecha] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const elementOptions = useMemo(() => {
    const fromCat = catalogs.filter((c) => c.category === 'ElementoTipo').map((c) => String(c.value ?? '').trim()).filter(Boolean);
    return Array.from(new Set([...DEFAULT_ELEMENTOS, ...fromCat, ...localAddedElems, elemento].filter(Boolean)));
  }, [catalogs, localAddedElems, elemento]);

  const marcaOptions = useMemo(() => {
    const fromCat = catalogs.filter((c) => c.category === 'MarcaElemento').map((c) => String(c.value ?? '').trim()).filter(Boolean);
    return Array.from(new Set([...DEFAULT_MARCAS, ...fromCat, ...localAddedMarcas, marca].filter(Boolean)));
  }, [catalogs, localAddedMarcas, marca]);

  const fieldProfile = useMemo(() => getElementFieldProfile(elemento), [elemento]);

  const resetFormFields = () => {
    setEditingId(undefined);
    preservedResultMetaRef.current = {};
    setElemento(elementOptions[0] || 'Celular');
    setMarca(marcaOptions[0] || 'Samsung');
    setModelo('');
    setSerie('');
    setImei('');
    setCapacidad('');
    setColor('');
    setEstadoFisico('');
    setClaveAcceso('');
    setShowAddElem(false);
    setShowAddMarca(false);
  };

  useEffect(() => {
    if (expediente) {
      const customExp = parseCustomFields(expediente.customFieldsJson);
      const isRet = customExp.modalidadRecepcionElementos === 'A_RETIRAR' || (!customExp.fechaRecepcionElementos && Boolean(customExp.fechaRetiroElementos));
      setLocalFechaRecepcion(customExp.fechaRecepcionElementos || '');
      setLocalFechaRetiro(customExp.fechaRetiroElementos || '');
      setQuickModalidad(isRet ? 'A_RETIRAR' : 'YA_RECIBIDOS');
      setQuickFechaInput(customExp.fechaRecepcionElementos || customExp.fechaRetiroElementos || todayDdmmyyyy());
      setQuickRetiroLugar(customExp.retiroLugar || expediente.dependenciaSolicitante || '');
      resetFormFields();
      setSavedFeedback(null);
      setErrorMsg(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expediente?.id, expediente?.customFieldsJson]);

  if (!expediente) return null;

  const custom = parseCustomFields(expediente.customFieldsJson);
  const fechaRecepcionHabilitada = Boolean(
    (localFechaRecepcion || custom.fechaRecepcionElementos || localFechaRetiro || custom.fechaRetiroElementos || '').trim()
  );

  const handleSaveQuickFechaRecepcion = async () => {
    if (!quickFechaInput.trim()) {
      setErrorMsg(
        quickModalidad === 'A_RETIRAR'
          ? 'Ingrese la fecha programada de retiro de elementos.'
          : 'Ingrese la fecha de recepción de elementos.'
      );
      return;
    }
    setSavingQuickFecha(true);
    setErrorMsg(null);
    try {
      const updatedCustom: ExpedienteCustomFields = {
        ...custom,
        modalidadRecepcionElementos: quickModalidad,
        ...(quickModalidad === 'YA_RECIBIDOS'
          ? {
              fechaRecepcionElementos: quickFechaInput.trim(),
              fechaRetiroElementos: undefined,
              retiroLugar: undefined,
              retiroObservaciones: undefined
            }
          : {
              fechaRetiroElementos: quickFechaInput.trim(),
              retiroLugar: quickRetiroLugar.trim() || undefined,
              fechaRecepcionElementos: undefined
            })
      };
      await sgpManager.saveExpediente({
        ...expediente,
        customFieldsJson: JSON.stringify(updatedCustom)
      });
      if (quickModalidad === 'YA_RECIBIDOS') {
        setLocalFechaRecepcion(quickFechaInput.trim());
        setLocalFechaRetiro('');
        setSavedFeedback(`Recepción de elementos registrada: ${quickFechaInput.trim()}. Carga habilitada.`);
      } else {
        setLocalFechaRetiro(quickFechaInput.trim());
        setLocalFechaRecepcion('');
        setSavedFeedback(`Fecha de retiro programada: ${quickFechaInput.trim()}. Carga habilitada.`);
      }
      await onSuccess();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo guardar la situación de elementos.');
    } finally {
      setSavingQuickFecha(false);
    }
  };

  const handleSaveCatalogItem = async (
    category: 'ElementoTipo' | 'MarcaElemento',
    raw: string,
    onAdded: (val: string) => void
  ) => {
    const clean = raw.trim();
    if (!clean) return;
    try {
      await sgpManager.addDynamicCatalog({ category, value: clean });
      onAdded(clean);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al agregar opción al catálogo.');
    }
  };

  const handleEditExisting = (el: ElementoPeritado) => {
    const split = splitLegacyColorEstado(el);
    setEditingId(el.id);
    setElemento(el.elemento || 'Celular');
    setMarca(el.marca || 'Samsung');
    setModelo(el.modelo || '');
    setSerie(el.serie || '');
    setImei(el.imei || '');
    setCapacidad(el.capacidad || '');
    setColor(split.color);
    setEstadoFisico(split.estadoFisico);
    setClaveAcceso(el.claveAcceso || '');
    preservedResultMetaRef.current = {
      tareaRealizada: el.tareaRealizada,
      estadoPericia: el.estadoPericia,
      fechaPericia: el.fechaPericia,
      personalDiligenciamiento: el.personalDiligenciamiento,
      operador: el.operador,
      resultadoDetalle: el.resultadoDetalle,
      observaciones: el.observaciones
    };
    setSavedFeedback(null);
    setErrorMsg(null);
  };

  const handleDeleteExisting = async (id: number) => {
    if (!canDelete) return;
    setErrorMsg(null);
    try {
      await sgpManager.deleteElemento(id);
      await onSuccess();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al eliminar el elemento.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expediente.id) return;
    if (!fechaRecepcionHabilitada) {
      setErrorMsg('Debe registrar la Fecha de Recepción de Elementos a Peritar antes de cargar elementos.');
      return;
    }
    setSaving(true);
    setSavedFeedback(null);
    setErrorMsg(null);
    try {
      const nowIso = new Date().toISOString();
      const preserved = preservedResultMetaRef.current;
      const cleanColor = fieldProfile.showColor ? color.trim() : '';
      const cleanEstado = fieldProfile.showEstadoFisico ? estadoFisico.trim() : '';

      const payload: ElementoPeritado = {
        ...(editingId ? { id: editingId } : {}),
        expedienteId: expediente.id,
        expedienteNro: expediente.nroExpediente,
        anio: expediente.anio,
        caratula: expediente.caratula,
        fechaIngreso: expediente.fechaIngreso,
        fechaPericia: editingId ? (preserved.fechaPericia || '') : (custom.fechaPericia || ''),
        informeTecnicoNro: custom.informeTecnicoNro ? `${custom.informeTecnicoNro}/${expediente.anio}` : '',
        personalDiligenciamiento: editingId
          ? (preserved.personalDiligenciamiento || '')
          : (custom.personalDiligenciamiento || expediente.personalAsignado || ''),
        operador: editingId ? (preserved.operador || '') : '',
        elemento: elemento.trim(),
        marca: marca.trim(),
        modelo: fieldProfile.showModelo ? modelo.trim() : '',
        serie: fieldProfile.showSerie ? serie.trim() : '',
        imei: fieldProfile.showImei ? imei.trim() : '',
        tareaRealizada: editingId ? (preserved.tareaRealizada || '') : '',
        capacidad: fieldProfile.showCapacidad ? capacidad.trim() : '',
        color: cleanColor,
        estadoFisico: cleanEstado,
        colorEstado: formatColorEstadoDisplay({ color: cleanColor, estadoFisico: cleanEstado }),
        claveAcceso: fieldProfile.showClaveAcceso ? claveAcceso.trim() : '',
        estadoPericia: editingId ? (preserved.estadoPericia || 'Pendiente') : 'Pendiente',
        resultadoDetalle: editingId ? (preserved.resultadoDetalle || '') : '',
        observaciones: editingId ? (preserved.observaciones || '') : '',
        updatedAt: nowIso,
        createdAt: editingId ? undefined : nowIso,
        delegacionId: expediente.delegacionId || 1
      };

      await sgpManager.saveElemento(payload);
      if (editingId) {
        setSavedFeedback(`Elemento "${elemento} ${marca} ${modelo}" actualizado.`);
      } else {
        setSavedFeedback(`Elemento "${elemento} ${marca} ${modelo}" agregado. Puede cargar sus resultados desde la acción Elemento.`);
      }
      await onSuccess();
      resetFormFields();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar el elemento en el servidor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full my-6 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Agregar Elementos Informáticos a Peritar
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                Expte. N° {expediente.nroExpediente}/{expediente.anio}
                {custom.informeTecnicoNro ? ` • Inf. Téc. N° ${custom.informeTecnicoNro}/${expediente.anio}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Existing linked elements list */}
          {elementosExistentes.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Elementos Cargados en este Expediente: {elementosExistentes.length}
                </h4>
                <div className="flex items-center gap-3">
                  {onOpenResultados && (
                    <button
                      type="button"
                      onClick={onOpenResultados}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Cargar Resultados</span>
                    </button>
                  )}
                  {onNavigateToElementos && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateToElementos();
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      <span>Ver en Módulo Elementos Peritados</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-950/50">
                {elementosExistentes.map((el) => {
                  const colorEstadoTxt = formatColorEstadoDisplay(el);
                  return (
                    <div key={el.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-300 text-[10px]">
                            {el.elemento}
                          </span>
                          <span>{el.marca} {el.modelo}</span>
                          {el.capacidad && (
                            <span className="text-[10px] font-mono text-slate-500">{el.capacidad}</span>
                          )}
                          {el.serie && (
                            <span className="text-[10px] font-mono text-slate-500">S/N: {el.serie}</span>
                          )}
                          {el.imei && (
                            <span className="text-[10px] font-mono text-slate-500">IMEI: {el.imei}</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.2 rounded font-bold text-[10px] ${
                              el.estadoPericia === 'Exitoso'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : el.estadoPericia === 'Fallido'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-slate-200/70 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {el.estadoPericia || 'Pendiente'}
                          </span>
                          {colorEstadoTxt && <span className="truncate">{colorEstadoTxt}</span>}
                          {el.tareaRealizada && (
                            <>
                              <span>•</span>
                              <span className="truncate">{el.tareaRealizada}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleEditExisting(el)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-white dark:hover:bg-slate-800"
                            title="Editar identificación del elemento"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && el.id && (
                          <button
                            type="button"
                            onClick={() => handleDeleteExisting(el.id!)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-white dark:hover:bg-slate-800"
                            title="Eliminar elemento"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {savedFeedback && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedFeedback}</span>
            </div>
          )}

          {!fechaRecepcionHabilitada && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <div className="font-bold">Situación de Elementos Pendiente</div>
                  <p className="mt-0.5">
                    Indique si los elementos ya se encuentran recepcionados en la División o si deben retirarse en una fecha programada para habilitar la carga.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setQuickModalidad('YA_RECIBIDOS')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors ${
                    quickModalidad === 'YA_RECIBIDOS'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-amber-300 dark:border-amber-700'
                  }`}
                >
                  Ya se tienen los elementos
                </button>
                <button
                  type="button"
                  onClick={() => setQuickModalidad('A_RETIRAR')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors ${
                    quickModalidad === 'A_RETIRAR'
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-amber-300 dark:border-amber-700'
                  }`}
                >
                  Se deben retirar (Fecha de retiro)
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={quickFechaInput}
                  onChange={(e) => setQuickFechaInput(e.target.value)}
                  placeholder="DD/MM/AAAA"
                  className="px-3 py-1.5 text-xs font-mono rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
                <input
                  type="date"
                  value={ddmmyyyyToIso(quickFechaInput)}
                  onChange={(e) => {
                    if (e.target.value) setQuickFechaInput(isoToDdmmyyyy(e.target.value));
                  }}
                  className="px-2 py-1.5 text-xs rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900"
                />
                {quickModalidad === 'A_RETIRAR' && (
                  <input
                    type="text"
                    value={quickRetiroLugar}
                    onChange={(e) => setQuickRetiroLugar(e.target.value)}
                    placeholder="Lugar / Dependencia de retiro..."
                    className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-lg border border-orange-300 dark:border-orange-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                )}
                <button
                  type="button"
                  onClick={handleSaveQuickFechaRecepcion}
                  disabled={savingQuickFecha}
                  className={`px-3.5 py-1.5 text-xs font-bold text-white rounded-lg disabled:opacity-50 ${
                    quickModalidad === 'A_RETIRAR'
                      ? 'bg-orange-600 hover:bg-orange-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {savingQuickFecha
                    ? 'Guardando...'
                    : quickModalidad === 'A_RETIRAR'
                    ? 'Guardar Fecha de Retiro y Habilitar'
                    : 'Guardar Fecha y Habilitar Carga'}
                </button>
              </div>
            </div>
          )}

          {/* Add / Edit Element Physical Registration Form */}
          <form noValidate onSubmit={handleSubmit} className={`space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800 ${!fechaRecepcionHabilitada ? 'opacity-50 pointer-events-none select-none' : ''}`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                {editingId ? 'Editar Elemento Seleccionado' : 'Nuevo Elemento Informático'}
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={() => resetFormFields()}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  + Cambiar a Nuevo Elemento
                </button>
              )}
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
                      setShowAddElem((v) => !v);
                      setNewElemInput('');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{showAddElem ? 'Cerrar' : 'Agregar otro'}</span>
                  </button>
                </div>
                <select
                  value={elemento}
                  onChange={(e) => {
                    if (e.target.value === '__ADD_NEW__') {
                      setShowAddElem(true);
                    } else {
                      setElemento(e.target.value);
                    }
                  }}
                  required
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {elementOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                  <option value="__ADD_NEW__">+ Agregar otro tipo de elemento...</option>
                </select>
                {showAddElem && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newElemInput}
                      onChange={(e) => setNewElemInput(e.target.value)}
                      placeholder="Ej. Consola, Smartwatch, Router..."
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveCatalogItem('ElementoTipo', newElemInput, (clean) => {
                          setLocalAddedElems((p) => [...p, clean]);
                          setElemento(clean);
                          setShowAddElem(false);
                          setNewElemInput('');
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg"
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
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{showAddMarca ? 'Cerrar' : 'Agregar otra'}</span>
                  </button>
                </div>
                <select
                  value={marca}
                  onChange={(e) => {
                    if (e.target.value === '__ADD_NEW__') {
                      setShowAddMarca(true);
                    } else {
                      setMarca(e.target.value);
                    }
                  }}
                  required
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {marcaOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                  <option value="__ADD_NEW__">+ Agregar otra marca...</option>
                </select>
                {showAddMarca && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newMarcaInput}
                      onChange={(e) => setNewMarcaInput(e.target.value)}
                      placeholder="Ej. Asus, Realme, Seagate..."
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveCatalogItem('MarcaElemento', newMarcaInput, (clean) => {
                          setLocalAddedMarcas((p) => [...p, clean]);
                          setMarca(clean);
                          setShowAddMarca(false);
                          setNewMarcaInput('');
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg"
                    >
                      Agregar
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Campos específicos según tipo de elemento */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {fieldProfile.showModelo && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Modelo
                  </label>
                  <input
                    type="text"
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    placeholder="ej. Galaxy A54 / DataTraveler"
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
                    value={serie}
                    onChange={(e) => setSerie(e.target.value)}
                    placeholder="ej. SN-88412009"
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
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
                    value={imei}
                    onChange={(e) => setImei(e.target.value)}
                    placeholder="ej. 354891110293841"
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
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
                    value={capacidad}
                    onChange={(e) => setCapacidad(e.target.value)}
                    placeholder="ej. 64 GB / 1 TB"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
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
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="ej. Negro / Azul"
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
                    value={estadoFisico}
                    onChange={(e) => setEstadoFisico(e.target.value)}
                    placeholder="ej. Bueno / Pantalla trizada"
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
                    value={claveAcceso}
                    onChange={(e) => setClaveAcceso(e.target.value)}
                    placeholder="PIN / Patrón / S/D"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-cyan-600 hover:bg-cyan-700 rounded-xl shadow-md disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Guardando...' : editingId ? 'Actualizar Elemento' : 'Agregar Elemento'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 4. MODAL: ELEVAR INFORME (RECIBO + FECHA + HORA + PERSONA QUE RECIBE)
// ============================================================================
interface ElevarInformeModalProps {
  expediente: Expediente | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const ElevarInformeModal: React.FC<ElevarInformeModalProps> = ({
  expediente,
  onClose,
  onSuccess
}) => {
  const [imagenReciboUri, setImagenReciboUri] = useState('');
  const [archivoReciboNombre, setArchivoReciboNombre] = useState('');
  const [archivoReciboMime, setArchivoReciboMime] = useState('');
  const [fechaElevacion, setFechaElevacion] = useState('');
  const [horaElevacion, setHoraElevacion] = useState('');
  const [personalRecibeAjeno, setPersonalRecibeAjeno] = useState('');
  const [nroNotaElevacion, setNroNotaElevacion] = useState('');
  const [zoomOpen, setZoomOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!expediente) return;
    const custom = parseCustomFields(expediente.customFieldsJson);
    setImagenReciboUri(custom.imagenReciboUri || '');
    setArchivoReciboNombre(custom.archivoReciboNombre || '');
    setArchivoReciboMime(custom.archivoReciboMime || '');
    setFechaElevacion(expediente.fechaElevacion || todayDdmmyyyy());
    setHoraElevacion(custom.horaElevacion || expediente.horaElevacion || nowHhmm());
    setPersonalRecibeAjeno(custom.personalRecibeAjeno || expediente.personalRecibeAjeno || '');
    setNroNotaElevacion(expediente.nroNotaElevacion || '');
    setErrorMsg(null);
  }, [expediente]);

  if (!expediente) return null;

  const custom = parseCustomFields(expediente.customFieldsJson);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg('El archivo del recibo excede el máximo permitido (25 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImagenReciboUri(reader.result as string);
      setArchivoReciboNombre(file.name);
      setArchivoReciboMime(file.type || '');
      setErrorMsg(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imagenReciboUri) {
      setErrorMsg('Debe anexar la imagen o archivo del recibo de elevación.');
      return;
    }
    if (!fechaElevacion.trim() || !horaElevacion.trim() || !personalRecibeAjeno.trim()) {
      setErrorMsg('Complete fecha, hora y persona que recibe el informe.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const nextCustom: ExpedienteCustomFields = {
        ...custom,
        imagenReciboUri,
        archivoReciboNombre: archivoReciboNombre || custom.archivoReciboNombre,
        archivoReciboMime: archivoReciboMime || custom.archivoReciboMime,
        condicionElevacion: 'Entregado',
        horaElevacion: horaElevacion.trim(),
        personalRecibeAjeno: personalRecibeAjeno.trim()
      };

      await sgpManager.saveExpediente({
        ...expediente,
        estado: 'Elevado',
        fechaElevacion: fechaElevacion.trim(),
        horaElevacion: horaElevacion.trim(),
        personalRecibeAjeno: personalRecibeAjeno.trim(),
        nroNotaElevacion: nroNotaElevacion.trim(),
        customFieldsJson: JSON.stringify(nextCustom)
      });

      await onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al registrar la elevación del informe.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
        <form
          noValidate
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 my-6"
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Send className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Elevar Informe y Registrar Recibo
                </h3>
                <p className="text-[11px] text-slate-500 font-mono">
                  Expte. N° {expediente.nroExpediente}/{expediente.anio}
                  {custom.informeTecnicoNro ? ` • Inf. Téc. N° ${custom.informeTecnicoNro}/${expediente.anio}` : ''}
                </p>
              </div>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Archivo / Imagen del Recibo */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Archivo o Imagen del Recibo de Elevación <span className="text-rose-500 font-bold">*</span>
            </label>
            <div className="flex items-center gap-3 flex-wrap">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.otc,.odt,.rtf,.html,.htm,.txt,image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{imagenReciboUri ? 'Cambiar Recibo' : 'Anexar Recibo'}</span>
              </button>

              {imagenReciboUri ? (
                <div className="flex items-center gap-2 ml-auto">
                  {isImageDataUri(imagenReciboUri, archivoReciboMime, archivoReciboNombre) ? (
                    <button
                      type="button"
                      onClick={() => setZoomOpen(true)}
                      className="group relative w-14 h-14 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700"
                      title="Ver recibo ampliado"
                    >
                      <img src={imagenReciboUri} alt="Recibo" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white">
                        <Eye className="w-4 h-4" />
                      </div>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setZoomOpen(true)}
                      className="px-2.5 py-1.5 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-xs font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{archivoReciboNombre || extractAttachmentExtension(imagenReciboUri, archivoReciboMime, archivoReciboNombre)}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setImagenReciboUri('');
                      setArchivoReciboNombre('');
                      setArchivoReciboMime('');
                    }}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                    title="Quitar archivo"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-400 italic">Sin recibo adjunto</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Fecha de Elevación <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  value={fechaElevacion}
                  onChange={(e) => setFechaElevacion(e.target.value)}
                  placeholder="DD/MM/AAAA"
                  className="flex-1 px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <input
                  type="date"
                  value={ddmmyyyyToIso(fechaElevacion)}
                  onChange={(e) => {
                    if (e.target.value) setFechaElevacion(isoToDdmmyyyy(e.target.value));
                  }}
                  className="w-10 px-1 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  title="Elegir fecha"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Hora <span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="time"
                required
                value={horaElevacion}
                onChange={(e) => setHoraElevacion(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Persona que Recibe <span className="text-rose-500 font-bold">*</span>
            </label>
            <input
              type="text"
              required
              value={personalRecibeAjeno}
              onChange={(e) => setPersonalRecibeAjeno(e.target.value)}
              placeholder="Nombre, apellido, cargo / dependencia receptora..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              N° Nota / Oficio de Elevación
            </label>
            <input
              type="text"
              value={nroNotaElevacion}
              onChange={(e) => setNroNotaElevacion(e.target.value)}
              placeholder="ej. Nota N° 118/26 - D.I.F."
              className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>{saving ? 'Elevando...' : 'Confirmar Elevación'}</span>
            </button>
          </div>
        </form>
      </div>

      {zoomOpen && imagenReciboUri && (
        <AttachmentZoomModal
          isOpen={zoomOpen}
          onClose={() => setZoomOpen(false)}
          imageSrc={imagenReciboUri}
          fileName={archivoReciboNombre}
          mimeType={archivoReciboMime}
          title={`Recibo de Elevación - Expte. N° ${expediente.nroExpediente}/${expediente.anio}`}
        />
      )}
    </>
  );
};

// ============================================================================
// 5. MODAL: ELEMENTO — CARGA DE RESULTADOS DE PERICIA Y OBSERVACIONES POR ELEMENTO
// ============================================================================
interface ElementoResultadosModalProps {
  expediente: Expediente | null;
  elementosVinculados: ElementoPeritado[];
  catalogs?: DynamicCatalog[];
  personalList: Personal[];
  onClose: () => void;
  onSuccess: () => void;
  onOpenAgregarElementos?: () => void;
}

export const ElementoResultadosModal: React.FC<ElementoResultadosModalProps> = ({
  expediente,
  elementosVinculados,
  catalogs = [],
  personalList,
  onClose,
  onSuccess,
  onOpenAgregarElementos
}) => {
  const [selectedId, setSelectedId] = useState<number | undefined>(undefined);
  const [estadoPericia, setEstadoPericia] = useState<EstadoElementoPericia>('Pendiente');
  const [resultadoDetalle, setResultadoDetalle] = useState('');
  const [tareaRealizada, setTareaRealizada] = useState('');
  const [showAddTarea, setShowAddTarea] = useState(false);
  const [newTareaInput, setNewTareaInput] = useState('');
  const [localAddedTareas, setLocalAddedTareas] = useState<string[]>([]);
  const [fechaPericia, setFechaPericia] = useState('');
  const [personalDiligenciamiento, setPersonalDiligenciamiento] = useState('');
  const [operador, setOperador] = useState('');
  const [claveAcceso, setClaveAcceso] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedElement = useMemo(
    () => elementosVinculados.find((el) => el.id === selectedId) || elementosVinculados[0] || null,
    [elementosVinculados, selectedId]
  );

  const tareaOptions = useMemo(() => {
    const fromCat = catalogs.filter((c) => c.category === 'TareaPericial').map((c) => String(c.value ?? '').trim()).filter(Boolean);
    return Array.from(new Set([...DEFAULT_TAREAS, ...fromCat, ...localAddedTareas, tareaRealizada].filter(Boolean)));
  }, [catalogs, localAddedTareas, tareaRealizada]);

  useEffect(() => {
    if (!expediente) return;
    setSavedMsg(null);
    setErrorMsg(null);
    setShowAddTarea(false);
    setNewTareaInput('');
    if (elementosVinculados.length > 0 && (!selectedId || !elementosVinculados.some((e) => e.id === selectedId))) {
      setSelectedId(elementosVinculados[0].id);
    }
  }, [expediente?.id, elementosVinculados]);

  useEffect(() => {
    if (!selectedElement) return;
    const custom = expediente ? parseCustomFields(expediente.customFieldsJson) : {};
    setEstadoPericia(selectedElement.estadoPericia || 'Pendiente');
    setResultadoDetalle(selectedElement.resultadoDetalle || '');
    setTareaRealizada(selectedElement.tareaRealizada || tareaOptions[0] || DEFAULT_TAREAS[0]);
    setFechaPericia(selectedElement.fechaPericia || custom.fechaPericia || todayDdmmyyyy());
    setPersonalDiligenciamiento(
      selectedElement.personalDiligenciamiento || custom.personalDiligenciamiento || expediente?.personalAsignado || ''
    );
    setOperador(selectedElement.operador || '');
    setClaveAcceso(selectedElement.claveAcceso || '');
    setObservaciones(selectedElement.observaciones || '');
    setSavedMsg(null);
    setErrorMsg(null);
    setShowAddTarea(false);
  }, [selectedElement?.id]);

  if (!expediente) return null;

  const custom = parseCustomFields(expediente.customFieldsJson);
  const selectedProfile = getElementFieldProfile(selectedElement?.elemento || '');

  const handleAddTareaCatalog = async () => {
    const clean = newTareaInput.trim();
    if (!clean) return;
    try {
      await sgpManager.addDynamicCatalog({ category: 'TareaPericial', value: clean });
      setLocalAddedTareas((p) => [...p, clean]);
      setTareaRealizada(clean);
      setShowAddTarea(false);
      setNewTareaInput('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al agregar la tarea pericial.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedElement?.id) return;
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      let resolvedTarea = tareaRealizada;
      if (showAddTarea && newTareaInput.trim()) {
        const clean = newTareaInput.trim();
        await sgpManager.addDynamicCatalog({ category: 'TareaPericial', value: clean });
        setLocalAddedTareas((p) => [...p, clean]);
        resolvedTarea = clean;
        setTareaRealizada(clean);
        setShowAddTarea(false);
        setNewTareaInput('');
      }

      await sgpManager.saveElemento({
        ...selectedElement,
        estadoPericia,
        resultadoDetalle: String(resultadoDetalle ?? '').trim(),
        tareaRealizada: String(resolvedTarea ?? '').trim() || selectedElement.tareaRealizada || '',
        fechaPericia: String(fechaPericia ?? '').trim(),
        personalDiligenciamiento: String(personalDiligenciamiento ?? '').trim(),
        operador: String(operador ?? '').trim(),
        claveAcceso: selectedProfile.showClaveAcceso ? String(claveAcceso ?? '').trim() : '',
        observaciones: String(observaciones ?? '').trim(),
        updatedAt: new Date().toISOString()
      });
      await onSuccess();
      setSavedMsg(`Resultados guardados para ${selectedElement.elemento} ${selectedElement.marca} ${selectedElement.modelo || ''}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar los resultados del elemento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full my-6 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Elemento — Resultados de Pericia y Observaciones
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                Expte. N° {expediente.nroExpediente}/{expediente.anio}
                {custom.fechaRecepcionElementos ? ` • Recepción: ${custom.fechaRecepcionElementos}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {elementosVinculados.length === 0 ? (
            <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 space-y-3">
              <Cpu className="w-8 h-8 mx-auto text-slate-400" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No hay elementos cargados en este expediente
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Primero agregue los elementos informáticos recibidos para poder registrar resultados de pericia y observaciones individuales.
              </p>
              {onOpenAgregarElementos && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAgregarElementos();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ir a Agregar Elementos</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Seleccionar Elemento del Expediente: {elementosVinculados.length}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {elementosVinculados.map((el) => {
                    const active = el.id === selectedElement?.id;
                    return (
                      <button
                        key={el.id}
                        type="button"
                        onClick={() => setSelectedId(el.id)}
                        className={`text-left p-2.5 rounded-xl border transition-all text-xs ${
                          active
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 ring-1 ring-emerald-500/40'
                            : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white truncate">
                            {el.elemento} — {el.marca} {el.modelo}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              el.estadoPericia === 'Exitoso'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
                                : el.estadoPericia === 'Fallido'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300'
                                : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {el.estadoPericia || 'Pendiente'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                          {[
                            el.capacidad ? `Cap.: ${el.capacidad}` : '',
                            el.serie ? `S/N: ${el.serie}` : '',
                            el.imei ? `IMEI: ${el.imei}` : '',
                            formatColorEstadoDisplay(el)
                          ]
                            .filter(Boolean)
                            .join(' • ') || 'Sin detalles adicionales'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedElement && (
                <form noValidate onSubmit={handleSubmit} className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Estado Pericia <span className="text-rose-500 font-bold">*</span>
                      </label>
                      <select
                        value={estadoPericia}
                        onChange={(e) => setEstadoPericia(e.target.value as EstadoElementoPericia)}
                        className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      >
                        <option value="Pendiente">Pendiente</option>
                        <option value="En Proceso">En Proceso</option>
                        <option value="Peritado">Peritado</option>
                        <option value="Exitoso">Exitoso</option>
                        <option value="Fallido">Fallido</option>
                        <option value="Entregado">Entregado</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Fecha de Pericia
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={fechaPericia}
                          onChange={(e) => setFechaPericia(e.target.value)}
                          placeholder="DD/MM/AAAA"
                          className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                        <input
                          type="date"
                          value={ddmmyyyyToIso(fechaPericia)}
                          onChange={(e) => {
                            if (e.target.value) setFechaPericia(isoToDdmmyyyy(e.target.value));
                          }}
                          className="w-9 px-1 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 shrink-0"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Perito / Responsable
                      </label>
                      <select
                        value={personalDiligenciamiento}
                        onChange={(e) => setPersonalDiligenciamiento(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      >
                        <option value="">Seleccionar efectivo...</option>
                        {personalList.map((p) => {
                          const label = `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim();
                          return (
                            <option key={p.id || label} value={label}>
                              {label}
                            </option>
                          );
                        })}
                        {personalDiligenciamiento &&
                          !personalList.some(
                            (p) => `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim() === personalDiligenciamiento
                          ) && (
                            <option value={personalDiligenciamiento}>{personalDiligenciamiento}</option>
                          )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Operador
                      </label>
                      <select
                        value={operador}
                        onChange={(e) => setOperador(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      >
                        <option value="">Seleccionar operador...</option>
                        {personalList.map((p) => {
                          const label = `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim();
                          return (
                            <option key={`op-${p.id || label}`} value={label}>
                              {label}
                            </option>
                          );
                        })}
                        {operador &&
                          !personalList.some(
                            (p) => `${p.jerarquia || ''} ${p.apellidoNombre || ''}`.trim() === operador
                          ) && (
                            <option value={operador}>{operador}</option>
                          )}
                      </select>
                    </div>
                  </div>

                  {/* Tarea Realizada / Diligencia Pericial */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Tarea Realizada / Diligencia Pericial <span className="text-rose-500 font-bold">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddTarea((v) => !v);
                          setNewTareaInput('');
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{showAddTarea ? 'Cerrar' : 'Agregar otra'}</span>
                      </button>
                    </div>
                    <select
                      value={tareaRealizada}
                      onChange={(e) => {
                        if (e.target.value === '__ADD_NEW__') {
                          setShowAddTarea(true);
                        } else {
                          setShowAddTarea(false);
                          setTareaRealizada(e.target.value);
                        }
                      }}
                      required
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {tareaOptions.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                      <option value="__ADD_NEW__">+ Agregar otra tarea pericial...</option>
                    </select>
                    {showAddTarea && (
                      <div className="mt-2 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newTareaInput}
                          onChange={(e) => setNewTareaInput(e.target.value)}
                          placeholder="Nueva tarea pericial..."
                          className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={handleAddTareaCatalog}
                          className="px-2.5 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg"
                        >
                          Agregar
                        </button>
                      </div>
                    )}
                  </div>

                  {selectedProfile.showClaveAcceso && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Clave / Patrón de Desbloqueo
                      </label>
                      <input
                        type="text"
                        value={claveAcceso}
                        onChange={(e) => setClaveAcceso(e.target.value)}
                        placeholder="PIN / Patrón / S/D"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Resultado / Conclusión Detallada de la Pericia
                    </label>
                    <textarea
                      rows={3}
                      value={resultadoDetalle}
                      onChange={(e) => setResultadoDetalle(e.target.value)}
                      placeholder="Describa el resultado obtenido sobre este dispositivo..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Observaciones Técnicas / Hash / Hallazgos
                    </label>
                    <textarea
                      rows={2}
                      value={observaciones}
                      onChange={(e) => setObservaciones(e.target.value)}
                      placeholder="Observaciones físicas, hash SHA-256, chip SIM, tarjetas de memoria, incidencias..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>

                  {savedMsg && (
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{savedMsg}</span>
                    </div>
                  )}

                  {errorMsg && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                      {errorMsg}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
                    >
                      Cerrar
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      <span>{saving ? 'Guardando...' : 'Guardar Resultado del Elemento'}</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 6. MODAL: ESPECIFICAR COMO INFORME ENTREGADO (RÁPIDO DESDE BOTÓN DERECHO)
// ============================================================================
interface InformeEntregadoModalProps {
  expediente: Expediente | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const InformeEntregadoModal: React.FC<InformeEntregadoModalProps> = ({
  expediente,
  onClose,
  onSuccess
}) => {
  const [fechaElevacion, setFechaElevacion] = useState('');
  const [horaElevacion, setHoraElevacion] = useState('');
  const [personalRecibeAjeno, setPersonalRecibeAjeno] = useState('');
  const [nroNotaElevacion, setNroNotaElevacion] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!expediente) return;
    const custom = parseCustomFields(expediente.customFieldsJson);
    setFechaElevacion(expediente.fechaElevacion || todayDdmmyyyy());
    setHoraElevacion(custom.horaElevacion || expediente.horaElevacion || nowHhmm());
    setPersonalRecibeAjeno(custom.personalRecibeAjeno || expediente.personalRecibeAjeno || '');
    setNroNotaElevacion(expediente.nroNotaElevacion || '');
    setErrorMsg(null);
  }, [expediente]);

  if (!expediente) return null;

  const custom = parseCustomFields(expediente.customFieldsJson);
  const isAlreadyDelivered = custom.condicionElevacion === 'Entregado' || expediente.estado === 'Elevado';

  const handleConfirmDelivered = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedFecha = fechaElevacion.trim() || todayDdmmyyyy();
    const resolvedHora = horaElevacion.trim() || nowHhmm();

    setSaving(true);
    setErrorMsg(null);
    try {
      const nextCustom: ExpedienteCustomFields = {
        ...custom,
        condicionElevacion: 'Entregado',
        horaElevacion: resolvedHora,
        personalRecibeAjeno: personalRecibeAjeno.trim() || custom.personalRecibeAjeno
      };

      await sgpManager.saveExpediente({
        ...expediente,
        estado: 'Elevado',
        fechaElevacion: resolvedFecha,
        horaElevacion: resolvedHora,
        personalRecibeAjeno: personalRecibeAjeno.trim() || expediente.personalRecibeAjeno || '',
        nroNotaElevacion: nroNotaElevacion.trim() || expediente.nroNotaElevacion || '',
        customFieldsJson: JSON.stringify(nextCustom)
      });

      await onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo marcar el informe como entregado.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevertDelivered = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const nextCustom: ExpedienteCustomFields = {
        ...custom,
        condicionElevacion: 'No entregado',
        horaElevacion: '',
        personalRecibeAjeno: ''
      };
      const fallbackEstado: Expediente['estado'] = custom.fechaPericia ? 'Diligenciado' : 'En Trámite';

      await sgpManager.saveExpediente({
        ...expediente,
        estado: fallbackEstado,
        fechaElevacion: '',
        horaElevacion: '',
        personalRecibeAjeno: '',
        nroNotaElevacion: '',
        customFieldsJson: JSON.stringify(nextCustom)
      });

      await onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo revertir el estado de entrega.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <form
        noValidate
        onSubmit={handleConfirmDelivered}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 my-6"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isAlreadyDelivered ? 'Informe Entregado' : 'Especificar como Informe Entregado'}
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                Expte. N° {expediente.nroExpediente}/{expediente.anio}
                {custom.informeTecnicoNro ? ` • Inf. Téc. N° ${custom.informeTecnicoNro}/${expediente.anio}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {isAlreadyDelivered && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Este expediente ya figura marcado como Informe Entregado. Puede actualizar los datos o revertir su estado.</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Fecha de Entrega
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={fechaElevacion}
                onChange={(e) => setFechaElevacion(e.target.value)}
                placeholder="DD/MM/AAAA"
                className="flex-1 px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              <input
                type="date"
                value={ddmmyyyyToIso(fechaElevacion)}
                onChange={(e) => {
                  if (e.target.value) setFechaElevacion(isoToDdmmyyyy(e.target.value));
                }}
                className="w-10 px-1 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                title="Elegir fecha"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Hora
            </label>
            <input
              type="time"
              value={horaElevacion}
              onChange={(e) => setHoraElevacion(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Persona / Dependencia que Recibe
          </label>
          <input
            type="text"
            value={personalRecibeAjeno}
            onChange={(e) => setPersonalRecibeAjeno(e.target.value)}
            placeholder="Opcional: apellido, nombre o juzgado receptor..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            N° Nota / Oficio de Entrega
          </label>
          <input
            type="text"
            value={nroNotaElevacion}
            onChange={(e) => setNroNotaElevacion(e.target.value)}
            placeholder="Opcional: ej. Nota N° 118/26 - D.I.F."
            className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 flex-wrap">
          {isAlreadyDelivered ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleRevertDelivered}
              className="px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800 rounded-xl disabled:opacity-50"
            >
              Revertir a No Entregado
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? 'Guardando...' : isAlreadyDelivered ? 'Actualizar Entrega' : 'Confirmar Informe Entregado'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
