import React, { useState, useEffect } from 'react';
import { X, Save, User, Cake, Calendar, PenTool } from 'lucide-react';
import { Personal, DynamicCatalog } from '../../types/sgp';

interface PersonalFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (person: Personal) => Promise<void> | void;
  initialData?: Personal | null;
  catalogs: DynamicCatalog[];
  delegacionId?: number;
}

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre'
];

const FALLBACK_JERARQUIAS = [
  'Comisario General',
  'Comisario Mayor',
  'Comisario Inspector',
  'Comisario',
  'Subcomisario',
  'Oficial Principal',
  'Oficial Inspector',
  'Oficial Subinspector',
  'Oficial Ayudante',
  'Suboficial Mayor',
  'Suboficial Principal',
  'Sargento Ayudante',
  'Sargento Primero',
  'Sargento',
  'Cabo Primero',
  'Cabo',
  'Agente'
];

export function formatCumpleanosFromFecha(fechaNacimiento: string): string {
  const clean = String(fechaNacimiento ?? '').trim();
  if (!clean) return '';

  let day = 0;
  let month = 0;

  if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length >= 2) {
      day = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10);
    }
  } else if (clean.includes('-')) {
    const parts = clean.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      // YYYY-MM-DD
      month = parseInt(parts[1], 10);
      day = parseInt(parts[2], 10);
    } else if (parts.length >= 2) {
      day = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10);
    }
  }

  if (!day || !month || day < 1 || day > 31 || month < 1 || month > 12) {
    return '';
  }

  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return `${dd}/${mm} (${day} de ${MESES_ES[month - 1]})`;
}

export const PersonalFormModal: React.FC<PersonalFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  catalogs,
  delegacionId
}) => {
  const catalogJerarquias = catalogs
    .filter((c) => c.category === 'Jerarquias')
    .map((c) => String(c.value ?? '').trim())
    .filter(Boolean);
  const jerarquias = catalogJerarquias.length > 0 ? catalogJerarquias : FALLBACK_JERARQUIAS;

  const [jerarquia, setJerarquia] = useState('');
  const [apellidoNombre, setApellidoNombre] = useState('');
  const [dni, setDni] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [cumpleanos, setCumpleanos] = useState('');
  const [cumpleanosEditedManually, setCumpleanosEditedManually] = useState(false);
  const [esPeritoFirmante, setEsPeritoFirmante] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setSaving(false);

    if (initialData) {
      setJerarquia(String(initialData.jerarquia ?? '') || jerarquias[0] || 'Oficial Principal');
      setApellidoNombre(String(initialData.apellidoNombre ?? ''));
      setDni(String(initialData.dni ?? ''));
      setFechaNacimiento(String(initialData.fechaNacimiento ?? ''));
      const derived = formatCumpleanosFromFecha(String(initialData.fechaNacimiento ?? ''));
      setCumpleanos(String(initialData.cumpleanos ?? '') || derived);
      setCumpleanosEditedManually(
        Boolean(initialData.cumpleanos && initialData.cumpleanos !== derived)
      );
      setEsPeritoFirmante(Boolean(initialData.esPeritoFirmante));
    } else {
      setJerarquia(jerarquias[0] || 'Oficial Principal');
      setApellidoNombre('');
      setDni('');
      setFechaNacimiento('');
      setCumpleanos('');
      setCumpleanosEditedManually(false);
      setEsPeritoFirmante(false);
    }
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const handleFechaNacimientoChange = (val: string) => {
    setFechaNacimiento(val);
    if (!cumpleanosEditedManually) {
      const autoCumple = formatCumpleanosFromFecha(val);
      if (autoCumple) {
        setCumpleanos(autoCumple);
      } else if (!val.trim()) {
        setCumpleanos('');
      }
    }
  };

  const handleCumpleanosChange = (val: string) => {
    setCumpleanos(val);
    setCumpleanosEditedManually(val.trim().length > 0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const resolvedJerarquia = String(jerarquia || jerarquias[0] || 'Oficial Principal').trim();
    const cleanName = String(apellidoNombre ?? '').trim();
    const cleanDni = String(dni ?? '').replace(/\D/g, '');
    const cleanFechaNac = String(fechaNacimiento ?? '').trim();

    if (!resolvedJerarquia) {
      setFormError('Debe seleccionar la Jerarquía del efectivo.');
      return;
    }
    if (!cleanName) {
      setFormError('El campo Apellido y Nombre es obligatorio.');
      return;
    }
    if (!cleanDni || cleanDni.length < 6) {
      setFormError('Ingrese un número de D.N.I. válido (solo números).');
      return;
    }
    if (!cleanFechaNac) {
      setFormError('La Fecha de Nacimiento es obligatoria.');
      return;
    }

    const finalCumpleanos =
      cumpleanos.trim() || formatCumpleanosFromFecha(cleanFechaNac);

    const person: Personal = {
      id: initialData?.id,
      jerarquia: resolvedJerarquia,
      apellidoNombre: cleanName,
      dni: cleanDni,
      fechaNacimiento: cleanFechaNac,
      cumpleanos: finalCumpleanos,
      plaza: initialData?.plaza,
      fechaIngreso: initialData?.fechaIngreso,
      grupo: initialData?.grupo,
      contactoEmergencia: initialData?.contactoEmergencia,
      disponible: initialData?.disponible !== false,
      esPeritoFirmante,
      motivoNoDisponible: initialData?.motivoNoDisponible,
      customFieldsJson: initialData?.customFieldsJson,
      delegacionId: initialData?.delegacionId || delegacionId || 1
    };

    setSaving(true);
    try {
      await onSave(person);
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'Error al guardar el personal.');
    } finally {
      setSaving(false);
    }
  };

  const selectedJerarquiaMissing =
    jerarquia && !jerarquias.includes(jerarquia);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full my-6 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600/10 text-blue-600 rounded-xl">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {initialData ? `Editar Personal: ${initialData.apellidoNombre}` : 'Nuevo Efectivo Policial'}
              </h2>
              <span className="text-xs text-slate-500">
                S.I.S.D.I.F. • División Informática Forense
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Jerarquía */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Jerarquía <span className="text-rose-500 font-bold">*</span>
            </label>
            <select
              value={jerarquia}
              onChange={(e) => setJerarquia(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {selectedJerarquiaMissing && (
                <option value={jerarquia}>{jerarquia}</option>
              )}
              {jerarquias.map((j, i) => (
                <option key={i} value={j}>
                  {j}
                </option>
              ))}
            </select>
          </div>

          {/* Apellido y Nombre + DNI */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Apellido y Nombre <span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="text"
                value={apellidoNombre}
                onChange={(e) => setApellidoNombre(e.target.value)}
                placeholder="Ej. PEREZ, Juan Carlos"
                required
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                D.N.I. <span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={dni}
                onChange={(e) => setDni(e.target.value.replace(/\D/g, ''))}
                placeholder="Ej. 32450891"
                required
                className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Fecha de Nacimiento + Cumpleaños */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                <span>Fecha de Nacimiento <span className="text-rose-500 font-bold">*</span></span>
              </label>
              <input
                type="text"
                value={fechaNacimiento}
                onChange={(e) => handleFechaNacimientoChange(e.target.value)}
                placeholder="DD/MM/AAAA"
                required
                className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Cake className="w-3.5 h-3.5 text-amber-500" />
                  <span>Cumpleaños</span>
                </span>
                {fechaNacimiento && (
                  <button
                    type="button"
                    onClick={() => {
                      setCumpleanosEditedManually(false);
                      setCumpleanos(formatCumpleanosFromFecha(fechaNacimiento));
                    }}
                    className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Autocompletar
                  </button>
                )}
              </label>
              <input
                type="text"
                value={cumpleanos}
                onChange={(e) => handleCumpleanosChange(e.target.value)}
                placeholder="Ej. 15/05"
                className="w-full px-3 py-2 text-xs rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Perito Firmante checkbox */}
          <label
            className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
              esPeritoFirmante
                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-700'
            }`}
          >
            <input
              type="checkbox"
              checked={esPeritoFirmante}
              onChange={(e) => setEsPeritoFirmante(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
            />
            <div className="min-w-0">
              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <PenTool className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Perito Firmante</span>
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                Habilita a este efectivo para ser seleccionado como Perito firmante al registrar la pericia de un elemento.
              </span>
            </div>
          </label>

          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {formError}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl shadow-md transition-all active:scale-95"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Guardando...' : initialData ? 'Guardar Cambios' : 'Registrar Personal'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
