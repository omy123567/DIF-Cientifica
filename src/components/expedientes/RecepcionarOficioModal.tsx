import React, { useState, useMemo } from 'react';
import { X, CheckCircle, FileText, Upload, Save, Building, Scale, Calendar, Plus } from 'lucide-react';
import { Expediente, DynamicCatalog, ExpedienteCustomFields } from '../../types/sgp';
import { sgpManager } from '../../db/dexieDb';

interface RecepcionarOficioModalProps {
  isOpen: boolean;
  onClose: () => void;
  expediente: Expediente | null;
  catalogs: DynamicCatalog[];
  onSuccess: () => void;
}

export const RecepcionarOficioModal: React.FC<RecepcionarOficioModalProps> = ({
  isOpen,
  onClose,
  expediente,
  catalogs,
  onSuccess
}) => {
  const juzgados = catalogs.filter((c) => c.category === 'Juzgado').map((c) => String(c.value ?? '').trim()).filter(Boolean);

  const [nroExpediente, setNroExpediente] = useState('');
  const [nroOficio, setNroOficio] = useState('');
  const [anioOficio, setAnioOficio] = useState(new Date().getFullYear().toString());
  const [letrasOficio, setLetrasOficio] = useState('');
  const [tipoOficio, setTipoOficio] = useState('Oficio J');
  const [showAddOficio, setShowAddOficio] = useState(false);
  const [newOficioInput, setNewOficioInput] = useState('');
  const [localAddedOficios, setLocalAddedOficios] = useState<string[]>([]);
  const [juzgado, setJuzgado] = useState(juzgados[0] || 'Juzgado de Instrucción y Correccional en Turno');
  const [imagenOficioUri, setImagenOficioUri] = useState<string>('');
  const [archivoOficioNombre, setArchivoOficioNombre] = useState<string>('');
  const [archivoOficioMime, setArchivoOficioMime] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const oficios = useMemo(() => {
    const canonical = [
      'Oficio J',
      'Oficio V',
      'Nota',
      'Nota V',
      'Memorandum',
      'Dictamen',
      'Proveido'
    ];
    const fromCatalog = catalogs
      .filter((c) => c.category === 'Oficio')
      .map((c) => c.value?.trim())
      .filter(Boolean) as string[];
    const combined = [...(fromCatalog.length > 0 ? fromCatalog : canonical), ...localAddedOficios];
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const c of canonical) {
      const match = combined.find((x) => x.toLowerCase() === c.toLowerCase());
      if (match && !seen.has(match.toLowerCase())) {
        seen.add(match.toLowerCase());
        ordered.push(match);
      }
    }
    for (const item of combined) {
      if (!seen.has(item.toLowerCase())) {
        seen.add(item.toLowerCase());
        ordered.push(item);
      }
    }
    if (tipoOficio && tipoOficio !== '__ADD_NEW__' && !seen.has(tipoOficio.toLowerCase())) {
      ordered.push(tipoOficio);
    }
    return ordered;
  }, [catalogs, localAddedOficios, tipoOficio]);

  if (!isOpen || !expediente) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg('El archivo adjunto excede el máximo permitido (25 MB).');
      return;
    }
    setErrorMsg(null);
    setArchivoOficioNombre(file.name);
    setArchivoOficioMime(file.type || '');

    const reader = new FileReader();
    reader.onload = () => {
      setImagenOficioUri(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!nroOficio.trim() || !nroExpediente.trim()) {
      setErrorMsg('Por favor complete el N° de Oficio y N° de Expediente asignados.');
      return;
    }

    let custom: ExpedienteCustomFields = {};
    try {
      custom = expediente.customFieldsJson ? JSON.parse(expediente.customFieldsJson) : {};
    } catch {
      // ignore
    }

    custom.isFaltaOficio = false;
    custom.oficioOrigen = nroOficio.trim();
    custom.anioOficio = anioOficio;
    custom.letrasOficio = letrasOficio.trim();
    if (imagenOficioUri) {
      custom.imagenOficioUri = imagenOficioUri;
      custom.archivoOficioNombre = archivoOficioNombre || custom.archivoOficioNombre;
      custom.archivoOficioMime = archivoOficioMime || custom.archivoOficioMime;
    }

    const todayStr = new Date().toLocaleDateString('es-AR');

    const updatedCase: Expediente = {
      ...expediente,
      nroExpediente: nroExpediente.trim(),
      anio: anioOficio,
      juzgado,
      tipoOficio,
      estado: 'En Trámite',
      observaciones: (expediente.observaciones ? expediente.observaciones + '\n' : '') +
        `[OFICIO RECEPCIONADO: Oficio N° ${nroOficio}/${anioOficio} ${letrasOficio} del ${juzgado} ingresado formalmente el ${todayStr}]`,
      customFieldsJson: JSON.stringify(custom)
    };

    setSaving(true);
    try {
      await sgpManager.saveExpediente(updatedCase);
      await onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al recepcionar el oficio en el servidor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 rounded-xl">
              <CheckCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Recepcionar Oficio Judicial
              </h3>
              <p className="text-xs text-slate-500">
                Formalizar caso preliminar {expediente.nroExpediente} con documento judicial
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Existing Case Info */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Requerimiento:</span>
            <span className="font-bold text-slate-900 dark:text-white">{expediente.tipoRequerimiento}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Personal a Cargo:</span>
            <span className="font-mono text-blue-600 dark:text-blue-400">{expediente.personalAsignado}</span>
          </div>
        </div>

        {/* Form */}
        <form noValidate onSubmit={handleConfirm} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                N° de Expediente Asignado <span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="text"
                value={nroExpediente}
                onChange={(e) => setNroExpediente(e.target.value)}
                placeholder="ej. 142/26"
                required
                className="w-full px-3 py-2 text-xs font-mono font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tipo de Oficio <span className="text-rose-500 font-bold">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddOficio((v) => !v);
                    setNewOficioInput('');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <Plus className="w-3 h-3" />
                  <span>{showAddOficio ? 'Cerrar' : 'Agregar otro'}</span>
                </button>
              </div>
              <select
                value={tipoOficio}
                onChange={(e) => {
                  if (e.target.value === '__ADD_NEW__') {
                    setShowAddOficio(true);
                    setNewOficioInput('');
                  } else {
                    setShowAddOficio(false);
                    setTipoOficio(e.target.value);
                  }
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                {oficios.map((o, i) => (
                  <option key={i} value={o}>{o}</option>
                ))}
                <option value="__ADD_NEW__">+ Agregar otro...</option>
              </select>
              {showAddOficio && (
                <div className="mt-2 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newOficioInput}
                    onChange={(e) => setNewOficioInput(e.target.value)}
                    placeholder="Nuevo tipo de oficio..."
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const clean = newOficioInput.trim();
                      if (!clean) return;
                      await sgpManager.addDynamicCatalog({ category: 'Oficio', value: clean });
                      setLocalAddedOficios((prev) => [...prev, clean]);
                      setTipoOficio(clean);
                      setShowAddOficio(false);
                      setNewOficioInput('');
                    }}
                    className="px-2.5 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg"
                  >
                    Agregar
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                N° de Oficio <span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="text"
                value={nroOficio}
                onChange={(e) => setNroOficio(e.target.value)}
                placeholder="ej. 518"
                required
                className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Año <span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="text"
                value={anioOficio}
                onChange={(e) => setAnioOficio(e.target.value)}
                placeholder="2026"
                required
                className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Letras
              </label>
              <input
                type="text"
                value={letrasOficio}
                onChange={(e) => setLetrasOficio(e.target.value)}
                placeholder="SEC. CRIM."
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Juzgado / Fiscalía Emisora <span className="text-rose-500 font-bold">*</span>
            </label>
            <select
              value={juzgado}
              onChange={(e) => setJuzgado(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {juzgados.map((j, i) => (
                <option key={i} value={j}>{j}</option>
              ))}
              {juzgado && !juzgados.includes(juzgado) && (
                <option value={juzgado}>{juzgado}</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Adjuntar Archivo del Oficio Recepcionado · PDF, DOC, DOCX, OTC, HTML o Imagen
            </label>
            <div className="flex items-center gap-3 flex-wrap">
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 rounded-lg border border-blue-200 dark:border-blue-800 transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>Subir Archivo del Oficio</span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.otc,.odt,.rtf,.html,.htm,.txt,image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              {imagenOficioUri && (
                <span className="text-xs text-emerald-600 font-bold">
                  ✓ {archivoOficioNombre || 'Archivo cargado'}
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl shadow-md transition-all active:scale-95"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Guardando...' : 'Marcar Oficio Recepcionado'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
