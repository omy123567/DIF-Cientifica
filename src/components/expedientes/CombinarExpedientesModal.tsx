import React, { useState, useEffect, useMemo } from 'react';
import { X, Layers, Save, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import {
  Expediente,
  DynamicCatalog,
  Personal,
  PersonalPolicialInvolucrado,
  ExpedienteCustomFields,
  InstitutionalConfig
} from '../../types/sgp';
import { db, sgpManager } from '../../db/dexieDb';

interface CombinarExpedientesModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedCases: Expediente[];
  catalogs: DynamicCatalog[];
  personalList: Personal[];
  institutionalConfig?: InstitutionalConfig;
  onConfirmCombine: (
    consolidatedCase: Omit<Expediente, 'id'>,
    sourceCaseIds: number[]
  ) => Promise<void> | void;
}

export const CombinarExpedientesModal: React.FC<CombinarExpedientesModalProps> = ({
  isOpen,
  onClose,
  selectedCases,
  catalogs,
  personalList,
  institutionalConfig,
  onConfirmCombine
}) => {
  const juzgados = catalogs.filter((c) => c.category === 'Juzgado').map((c) => String(c.value ?? '').trim()).filter(Boolean);
  const jerarquias = catalogs.filter((c) => c.category === 'Jerarquias').map((c) => String(c.value ?? '').trim()).filter(Boolean);
  const defaultDiasInforme = institutionalConfig?.diasParaInforme ?? 10;

  const [personalACargo, setPersonalACargo] = useState('');
  const [nroExpediente, setNroExpediente] = useState('');
  const [anio, setAnio] = useState(new Date().getFullYear().toString());
  const [fechaExpediente, setFechaExpediente] = useState(new Date().toLocaleDateString('es-AR'));
  const [tipoOficio, setTipoOficio] = useState('Oficio J');
  const [showAddOficio, setShowAddOficio] = useState(false);
  const [newOficioInput, setNewOficioInput] = useState('');
  const [localAddedOficios, setLocalAddedOficios] = useState<string[]>([]);
  const [oficioOrigen, setOficioOrigen] = useState('');
  const [anioOficio, setAnioOficio] = useState(new Date().getFullYear().toString());
  const [letrasOficio, setLetrasOficio] = useState('');
  const [juzgado, setJuzgado] = useState(juzgados[0] || 'Juzgado de Instrucción y Correccional en Turno');
  const [tipoRequerimiento, setTipoRequerimiento] = useState('Escalamiento de Datos');
  const [showAddReq, setShowAddReq] = useState(false);
  const [newReqInput, setNewReqInput] = useState('');
  const [localAddedReqs, setLocalAddedReqs] = useState<string[]>([]);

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

  const requerimientos = useMemo(() => {
    const canonical = [
      'Escalamiento de Datos',
      'Descarga de Filmaciones',
      'Resguardo de Evidencia',
      'Resguardo de Evidencia C/ Escalamiento'
    ];
    const fromCatalog = catalogs
      .filter((c) => c.category === 'Requerimiento')
      .map((c) => c.value?.trim())
      .filter(Boolean) as string[];
    const combined = [...(fromCatalog.length > 0 ? fromCatalog : canonical), ...localAddedReqs];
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
    if (tipoRequerimiento && tipoRequerimiento !== '__ADD_NEW__' && !seen.has(tipoRequerimiento.toLowerCase())) {
      ordered.push(tipoRequerimiento);
    }
    return ordered;
  }, [catalogs, localAddedReqs, tipoRequerimiento]);

  const makeEmptyPpiEntry = (defaultJer?: string): PersonalPolicialInvolucrado => ({
    id: `ppi-comb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    jerarquia: defaultJer ?? jerarquias[0] ?? 'Sargento',
    plaza: '',
    apellidoNombre: '',
    dni: '',
    observaciones: ''
  });
  const [resumen, setResumen] = useState('');
  const [isPPI, setIsPPI] = useState(false);
  const [ppiList, setPpiList] = useState<PersonalPolicialInvolucrado[]>([makeEmptyPpiEntry('')]);
  const [formError, setFormError] = useState<string | null>(null);

  const buildSummaryFromCases = () => {
    let text = `Causa Unificada y Consolidada (${selectedCases.length} expedientes/casos combinados):\n\n`;
    text += `REGISTROS FUSIONADOS:\n`;
    selectedCases.forEach((c, idx) => {
      text += ` • [Caso ${idx + 1}] Exp/Oficio: ${c.nroExpediente}/${c.anio} - ${c.tipoRequerimiento}\n`;
      if (c.caratula && c.caratula !== c.tipoRequerimiento) {
        text += `   Detalle previo: ${c.caratula}\n`;
      }
    });
    return text;
  };

  useEffect(() => {
    if (isOpen && selectedCases.length > 0) {
      setFormError(null);
      let foundPPI = false;
      const collected: PersonalPolicialInvolucrado[] = [];
      const seenKeys = new Set<string>();

      const pushUniqueOfficer = (entry: PersonalPolicialInvolucrado) => {
        const key = `${String(entry.plaza || '').trim().toLowerCase()}|${String(entry.apellidoNombre || '').trim().toLowerCase()}|${String(entry.dni || '').trim()}`;
        if (!entry.apellidoNombre && !entry.plaza && !entry.jerarquia) return;
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        collected.push({
          id: entry.id || `ppi-comb-${collected.length}-${Date.now()}`,
          jerarquia: String(entry.jerarquia ?? ''),
          plaza: String(entry.plaza ?? ''),
          apellidoNombre: String(entry.apellidoNombre ?? ''),
          dni: String(entry.dni ?? ''),
          observaciones: String(entry.observaciones ?? '')
        });
      };

      selectedCases.forEach((c) => {
        if (c.customFieldsJson) {
          try {
            const custom: ExpedienteCustomFields = JSON.parse(c.customFieldsJson);
            if (custom.isPPI) {
              foundPPI = true;
              if (Array.isArray(custom.personalPolicialInvolucrado) && custom.personalPolicialInvolucrado.length > 0) {
                custom.personalPolicialInvolucrado.forEach((p) => pushUniqueOfficer(p));
              } else {
                pushUniqueOfficer({
                  jerarquia: custom.ppiJerarquia || '',
                  plaza: custom.ppiPlaza || '',
                  apellidoNombre: custom.ppiApellidoNombre || '',
                  dni: custom.ppiDni || '',
                  observaciones: custom.ppiDetalles || ''
                });
              }
            }
          } catch {
            // ignore
          }
        }
      });

      const first = selectedCases[0];
      let firstCustom: any = {};
      try {
        firstCustom = first.customFieldsJson ? JSON.parse(first.customFieldsJson) : {};
      } catch {
        // ignore
      }

      const firstNro = String(first.nroExpediente ?? '');
      setPersonalACargo(String(firstCustom.personalACargo ?? first.personalAsignado ?? personalList[0]?.apellidoNombre ?? ''));
      setNroExpediente(firstNro.startsWith('FO-') ? '' : firstNro);
      setAnio(String(first.anio ?? new Date().getFullYear()));
      setJuzgado(String(first.juzgado ?? '') || juzgados[0] || '');
      setTipoOficio(String(first.tipoOficio ?? '') || oficios[0] || 'Oficio J');
      setTipoRequerimiento(String(first.tipoRequerimiento ?? '') || 'Escalamiento de Datos');
      setOficioOrigen(String(firstCustom.oficioOrigen ?? ''));
      setLetrasOficio(String(firstCustom.letrasOficio ?? ''));
      setIsPPI(foundPPI);
      setPpiList(collected.length > 0 ? collected : [makeEmptyPpiEntry(jerarquias[0] || 'Sargento')]);
      setResumen(buildSummaryFromCases());
    }
  }, [isOpen, selectedCases]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!String(nroExpediente ?? '').trim()) {
      setFormError('Por favor ingrese el N° de Expediente asignado para la causa consolidada.');
      return;
    }

    if (isPPI) {
      if (ppiList.length === 0) {
        setFormError('Para causas con Personal Policial Involucrado, debe cargar al menos un efectivo.');
        return;
      }
      for (let idx = 0; idx < ppiList.length; idx++) {
        const entry = ppiList[idx];
        const label = ppiList.length > 1 ? ` (Efectivo N° ${idx + 1})` : '';
        if (!String(entry.jerarquia ?? '').trim()) {
          setFormError(`Para causas con Personal Policial Involucrado, debe ingresar la Jerarquía del efectivo${label}.`);
          return;
        }
        if (!String(entry.plaza ?? '').trim()) {
          setFormError(`Para causas con Personal Policial Involucrado, debe ingresar la Plaza o Legajo policial${label}.`);
          return;
        }
        if (!String(entry.apellidoNombre ?? '').trim()) {
          setFormError(`Para causas con Personal Policial Involucrado, debe ingresar el Apellido y Nombre del efectivo${label}.`);
          return;
        }
      }
    }

    const targetVenc = new Date();
    targetVenc.setDate(targetVenc.getDate() + defaultDiasInforme);
    const fechaVencimiento = `${String(targetVenc.getDate()).padStart(2, '0')}/${String(targetVenc.getMonth() + 1).padStart(2, '0')}/${targetVenc.getFullYear()}`;

    const cleanedPpiList: PersonalPolicialInvolucrado[] = isPPI
      ? ppiList.map((entry) => ({
          id: entry.id,
          jerarquia: String(entry.jerarquia ?? '').trim(),
          plaza: String(entry.plaza ?? '').trim(),
          apellidoNombre: String(entry.apellidoNombre ?? '').trim(),
          dni: String(entry.dni ?? '').trim(),
          observaciones: String(entry.observaciones ?? '').trim()
        }))
      : [];
    const firstPpi = cleanedPpiList[0];

    const customFields: ExpedienteCustomFields = {
      personalACargo,
      isFaltaOficio: false,
      oficioOrigen,
      anioOficio,
      letrasOficio,
      isPPI,
      ppiJerarquia: isPPI && firstPpi ? firstPpi.jerarquia : undefined,
      ppiPlaza: isPPI && firstPpi ? firstPpi.plaza : undefined,
      ppiApellidoNombre: isPPI && firstPpi ? firstPpi.apellidoNombre : undefined,
      ppiDni: isPPI && firstPpi ? firstPpi.dni : undefined,
      ppiDetalles: isPPI && firstPpi ? firstPpi.observaciones : undefined,
      personalPolicialInvolucrado: isPPI ? cleanedPpiList : undefined,
      condicionElevacion: 'No entregado',
      groupedCaseIds: selectedCases.map((c) => c.id!).filter(Boolean)
    };

    const consolidated: Omit<Expediente, 'id'> = {
      nroExpediente: String(nroExpediente ?? '').trim(),
      anio: String(anio ?? '').trim() || new Date().getFullYear().toString(),
      caratula: `Causa Consolidada: ${String(resumen ?? '').split('\n')[0] || nroExpediente}`,
      juzgado,
      dependencia: 'División Informática Forense (D.I.F.)',
      tipoOficio,
      tipoRequerimiento,
      fechaIngreso: fechaExpediente || new Date().toLocaleDateString('es-AR'),
      fechaVencimiento,
      plazoDias: defaultDiasInforme,
      personalAsignado: personalACargo,
      estado: 'En Trámite',
      prioridad: 'Urgente',
      fechaElevacion: '',
      nroNotaElevacion: '',
      observaciones: resumen,
      customFieldsJson: JSON.stringify(customFields),
      delegacionId: 1
    };

    const sourceIds = selectedCases.map((c) => c.id!).filter(Boolean);
    try {
      await onConfirmCombine(consolidated, sourceIds);
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'No se pudo combinar los expedientes en el servidor.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full my-6 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600/10 text-blue-600 rounded-xl">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Combinar y Unificar Expedientes Registrados
              </h2>
              <p className="text-xs text-slate-500">
                Fusión en un único expediente judicial y depuración de registros redundantes en la base de datos
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Container */}
        <form noValidate onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="p-3.5 bg-blue-50 dark:bg-blue-950/40 rounded-xl border border-blue-200 dark:border-blue-900/60 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
            <div className="text-xs text-blue-900 dark:text-blue-200 space-y-1">
              <span className="font-bold block">
                Unificación en un Único Registro Oficial
              </span>
              <p>
                Se combinarán <strong>{selectedCases.length} casos</strong>: {selectedCases.map((c) => c.nroExpediente).join(', ')}. Al confirmar, el sistema guardará este expediente consolidado y <strong>depurará automáticamente los registros de origen</strong> para evitar duplicidad.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Personal a Cargo de la Instrucción <span className="text-rose-500 font-bold">*</span>
            </label>
            <select
              value={personalACargo}
              onChange={(e) => setPersonalACargo(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Seleccionar efectivo de Personal...</option>
              {personalList.map((p) => {
                const label = `${p.jerarquia} ${p.apellidoNombre}`.trim();
                return (
                  <option key={p.id || label} value={label}>
                    {label}
                  </option>
                );
              })}
              {personalACargo &&
                !personalList.some(
                  (p) => `${p.jerarquia} ${p.apellidoNombre}`.trim() === personalACargo
                ) && <option value={personalACargo}>{personalACargo}</option>}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nuevo N° de Expediente Judicial <span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="text"
                value={nroExpediente}
                onChange={(e) => setNroExpediente(e.target.value)}
                placeholder="ej. 145/26"
                required
                className="w-full px-3 py-2 text-xs font-mono font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Año <span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="text"
                value={anio}
                onChange={(e) => setAnio(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Fecha Registro
              </label>
              <input
                type="text"
                value={fechaExpediente}
                onChange={(e) => setFechaExpediente(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tipo de Oficio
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                N° Oficio / Origen
              </label>
              <input
                type="text"
                value={oficioOrigen}
                onChange={(e) => setOficioOrigen(e.target.value)}
                placeholder="ej. OF-512"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Letras Oficio
              </label>
              <input
                type="text"
                value={letrasOficio}
                onChange={(e) => setLetrasOficio(e.target.value)}
                placeholder="SEC. CRIM."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Juzgado Interviniente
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
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tipo de Requerimiento
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddReq((v) => !v);
                    setNewReqInput('');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <Plus className="w-3 h-3" />
                  <span>{showAddReq ? 'Cerrar' : 'Agregar otro'}</span>
                </button>
              </div>
              <select
                value={tipoRequerimiento}
                onChange={(e) => {
                  if (e.target.value === '__ADD_NEW__') {
                    setShowAddReq(true);
                    setNewReqInput('');
                  } else {
                    setShowAddReq(false);
                    setTipoRequerimiento(e.target.value);
                  }
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                {requerimientos.map((r, i) => (
                  <option key={i} value={r}>{r}</option>
                ))}
                <option value="__ADD_NEW__">+ Agregar otro...</option>
              </select>
              {showAddReq && (
                <div className="mt-2 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newReqInput}
                    onChange={(e) => setNewReqInput(e.target.value)}
                    placeholder="Nuevo tipo de requerimiento..."
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const clean = newReqInput.trim();
                      if (!clean) return;
                      await sgpManager.addDynamicCatalog({ category: 'Requerimiento', value: clean });
                      setLocalAddedReqs((prev) => [...prev, clean]);
                      setTipoRequerimiento(clean);
                      setShowAddReq(false);
                      setNewReqInput('');
                    }}
                    className="px-2.5 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg"
                  >
                    Agregar
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* CHECKBOX: ¿Causa con personal policial involucrado? */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={isPPI}
                onChange={(e) => setIsPPI(e.target.checked)}
                className="mt-1 rounded border-slate-300 text-rose-600 focus:ring-rose-500 w-4 h-4"
              />
              <div className="flex-1">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  ¿Causa con personal policial involucrado?
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tildar si hay efectivos policiales investigados o involucrados en la causa consolidada
                </p>
              </div>
            </label>

            {isPPI && (
              <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                {ppiList.map((entry, idx) => (
                  <div
                    key={entry.id || idx}
                    className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                        Efectivo Policial N° {idx + 1}
                      </span>
                      {ppiList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setPpiList((prev) => prev.filter((_, i) => i !== idx))}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Quitar</span>
                        </button>
                      )}
                    </div>

                    {personalList && personalList.length > 0 && (
                      <div className="flex items-center gap-2 p-2 bg-purple-50 dark:bg-purple-950/30 rounded-lg border border-purple-200 dark:border-purple-900/50">
                        <span className="text-[11px] font-bold text-purple-900 dark:text-purple-300 whitespace-nowrap">
                          Autocompletar con:
                        </span>
                        <select
                          onChange={(e) => {
                            const p = personalList.find((item) => item.id?.toString() === e.target.value);
                            if (p) {
                              setPpiList((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? {
                                        ...row,
                                        jerarquia: p.jerarquia || row.jerarquia,
                                        apellidoNombre: p.apellidoNombre || '',
                                        dni: p.dni || ''
                                      }
                                    : row
                                )
                              );
                            }
                          }}
                          defaultValue=""
                          className="flex-1 text-xs px-2 py-1 bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded-md text-slate-800 dark:text-slate-200"
                        >
                          <option value="">Seleccionar efectivo de la lista de Personal...</option>
                          {personalList.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.jerarquia} - {p.apellidoNombre} · DNI {p.dni || 'S/D'}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Jerarquía <span className="text-rose-500 font-bold">*</span>
                        </label>
                        <select
                          value={entry.jerarquia}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPpiList((prev) => prev.map((row, i) => (i === idx ? { ...row, jerarquia: val } : row)));
                          }}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        >
                          <option value="">Seleccionar...</option>
                          {jerarquias.map((j, i) => (
                            <option key={i} value={j}>{j}</option>
                          ))}
                          {entry.jerarquia && !jerarquias.includes(entry.jerarquia) && (
                            <option value={entry.jerarquia}>{entry.jerarquia}</option>
                          )}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Plaza Policial <span className="text-rose-500 font-bold">*</span>
                        </label>
                        <input
                          type="text"
                          value={entry.plaza}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPpiList((prev) => prev.map((row, i) => (i === idx ? { ...row, plaza: val } : row)));
                          }}
                          placeholder="Ej. PL-084 / LEG-102"
                          className="w-full px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Apellido y Nombre <span className="text-rose-500 font-bold">*</span>
                        </label>
                        <input
                          type="text"
                          value={entry.apellidoNombre}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPpiList((prev) => prev.map((row, i) => (i === idx ? { ...row, apellidoNombre: val } : row)));
                          }}
                          placeholder="Apellido, Nombres"
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          DNI Efectivo
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={entry.dni || ''}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '');
                            setPpiList((prev) => prev.map((row, i) => (i === idx ? { ...row, dni: val } : row)));
                          }}
                          placeholder="Solo números"
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Observaciones / Actuaciones Sumarias del Efectivo
                      </label>
                      <input
                        type="text"
                        value={entry.observaciones || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPpiList((prev) => prev.map((row, i) => (i === idx ? { ...row, observaciones: val } : row)));
                        }}
                        placeholder="Ej. Sumario administrativo interno / Actuación preliminar judicial"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => setPpiList((prev) => [...prev, makeEmptyPpiEntry(jerarquias[0] || 'Sargento')])}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-300 dark:border-sky-800 rounded-xl transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar otro Personal Policial</span>
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Resumen / Carátula Consolidada <span className="text-rose-500 font-bold">*</span>
            </label>
            <textarea
              value={resumen}
              onChange={(e) => setResumen(e.target.value)}
              rows={6}
              required
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-semibold">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md transition-all active:scale-95"
            >
              <Save className="w-4 h-4" />
              <span>Guardar Caso Unificado y Depurar Anteriores</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
