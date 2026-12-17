import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Save,
  Upload,
  Trash2,
  Plus,
  ShieldAlert,
  Eye,
  AlertTriangle,
  FileText
} from 'lucide-react';
import {
  Expediente,
  ExpedienteCustomFields,
  DynamicCatalog,
  Personal,
  PersonalPolicialInvolucrado,
  InformeTecnicoSerie,
  InstitutionalConfig
} from '../../types/sgp';
import { sgpManager } from '../../db/dexieDb';
import {
  AttachmentZoomModal,
  isImageDataUri,
  extractAttachmentExtension
} from '../common/AttachmentZoomModal';

import {
  addDaysToDdmmyyyy,
  getNextExpedienteNumericNumber
} from '../../utils/deadlineHelper';

interface ExpedienteFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (expediente: Expediente) => Promise<void> | void;
  initialData?: Expediente | null;
  catalogs: DynamicCatalog[];
  personalList: Personal[];
  delegacionId?: number;
  existingExpedientes?: Expediente[];
  institutionalConfig?: InstitutionalConfig;
}

function ddmmyyyyToIso(fechaStr: string): string {
  const parts = String(fechaStr ?? '').trim().split('/');
  if (parts.length !== 3) return '';
  const [d, m, y] = parts;
  if (y.length !== 4) return '';
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

function isoToDdmmyyyy(isoStr: string): string {
  const parts = String(isoStr ?? '').trim().split('-');
  if (parts.length !== 3) return '';
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const ExpedienteFormModal: React.FC<ExpedienteFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  catalogs,
  personalList,
  delegacionId,
  existingExpedientes = [],
  institutionalConfig
}) => {
  const defaultDiasInforme = institutionalConfig?.diasParaInforme ?? 10;

  // Catalogs helpers
  const juzgados = catalogs.filter((c) => c.category === 'Juzgado').map((c) => String(c.value ?? '').trim()).filter(Boolean);
  const dependenciasCatalog = catalogs.filter((c) => c.category === 'Dependencia').map((c) => String(c.value ?? '').trim()).filter(Boolean);
  const jerarquias = catalogs.filter((c) => c.category === 'Jerarquias').map((c) => String(c.value ?? '').trim()).filter(Boolean);

  // Form State
  const [personalACargo, setPersonalACargo] = useState('');
  const [isFaltaOficio, setIsFaltaOficio] = useState(false);
  const [wasOriginallyFaltaOficio, setWasOriginallyFaltaOficio] = useState(false);

  // Datos relacionados al Expediente
  const [nroExpediente, setNroExpediente] = useState('');
  const [anio, setAnio] = useState(new Date().getFullYear().toString());
  const [fechaExpediente, setFechaExpediente] = useState('');

  // Datos relacionados al Oficio
  const [oficioOrigen, setOficioOrigen] = useState('');
  const [tipoOficio, setTipoOficio] = useState('');
  const [showAddOficio, setShowAddOficio] = useState(false);
  const [newOficioInput, setNewOficioInput] = useState('');
  const [localAddedOficios, setLocalAddedOficios] = useState<string[]>([]);
  const [anioOficio, setAnioOficio] = useState(new Date().getFullYear().toString());
  const [letrasOficio, setLetrasOficio] = useState('');
  const [hasDependencia, setHasDependencia] = useState(false);
  const [dependenciaSolicitante, setDependenciaSolicitante] = useState('');
  const [showAddDependencia, setShowAddDependencia] = useState(false);
  const [newDependenciaInput, setNewDependenciaInput] = useState('');
  const [dependenciaAddError, setDependenciaAddError] = useState<string | null>(null);
  const [localAddedDependencias, setLocalAddedDependencias] = useState<string[]>([]);
  const [juzgado, setJuzgado] = useState('');
  const [resumen, setResumen] = useState('');
  const [observaciones, setObservaciones] = useState('');

  // Requerimiento & Plazos
  const [tipoRequerimiento, setTipoRequerimiento] = useState('Pericia Informática');
  const [showAddReq, setShowAddReq] = useState(false);
  const [newReqInput, setNewReqInput] = useState('');
  const [localAddedReqs, setLocalAddedReqs] = useState<string[]>([]);

  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
      'Pericia Informática',
      'Escalamiento de Datos',
      'Descarga de Filmaciones',
      'Resguardo de Evidencia',
      'Resguardo de Evidencia C/ Escalamiento'
    ];
    const fromCatalog = catalogs
      .filter((c) => c.category === 'Requerimiento')
      .map((c) => c.value?.trim())
      .filter(Boolean) as string[];
    const combined = [...canonical, ...fromCatalog, ...localAddedReqs];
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

  const dependencias = useMemo(() => {
    const combined = [...dependenciasCatalog, ...localAddedDependencias];
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const item of combined) {
      const clean = String(item ?? '').trim().replace(/\s+/g, ' ');
      if (!clean) continue;
      const norm = clean.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        ordered.push(clean);
      }
    }
    const currentClean = String(dependenciaSolicitante ?? '').trim().replace(/\s+/g, ' ');
    if (currentClean && !seen.has(currentClean.toLowerCase())) {
      ordered.push(currentClean);
    }
    return ordered.sort((a, b) => a.localeCompare(b, 'es'));
  }, [dependenciasCatalog, localAddedDependencias, dependenciaSolicitante]);

  // PPI (Personal Policial Involucrado - múltiples efectivos)
  const makeEmptyPpiEntry = (defaultJer?: string): PersonalPolicialInvolucrado => ({
    id: `ppi-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    jerarquia: defaultJer ?? jerarquias[0] ?? 'Sargento',
    plaza: '',
    apellidoNombre: '',
    dni: '',
    observaciones: ''
  });
  const [isPPI, setIsPPI] = useState(false);
  const [ppiList, setPpiList] = useState<PersonalPolicialInvolucrado[]>([makeEmptyPpiEntry('')]);

  // Preview / Zoom Modal state
  const [zoomModalDoc, setZoomModalDoc] = useState<{
    url: string;
    title: string;
    fileName?: string;
    mimeType?: string;
  } | null>(null);

  // Priority
  const [prioridad, setPrioridad] = useState<'Normal' | 'Urgente' | 'Muy Urgente'>('Normal');

  // Attached document files (Oficio & Recibo de Elevación)
  const [imagenOficioUri, setImagenOficioUri] = useState('');
  const [archivoOficioNombre, setArchivoOficioNombre] = useState('');
  const [archivoOficioMime, setArchivoOficioMime] = useState('');
  const [imagenReciboUri, setImagenReciboUri] = useState('');
  const [archivoReciboNombre, setArchivoReciboNombre] = useState('');
  const [archivoReciboMime, setArchivoReciboMime] = useState('');

  // File Inputs & preserved Acciones / Elevación workflow fields
  const oficioInputRef = useRef<HTMLInputElement>(null);
  const reciboInputRef = useRef<HTMLInputElement>(null);
  const formErrorRef = useRef<HTMLDivElement>(null);
  const preservedActionFieldsRef = useRef<{
    estado?: Expediente['estado'];
    condicionElevacion?: 'No entregado' | 'Entregado';
    fechaElevacion?: string;
    horaElevacion?: string;
    personalRecibeAjeno?: string;
    nroNotaElevacion?: string;
    fechaRecepcionElementos?: string;
    modalidadRecepcionElementos?: 'YA_RECIBIDOS' | 'A_RETIRAR';
    fechaRetiroElementos?: string;
    retiroLugar?: string;
    retiroObservaciones?: string;
    seHizoTareaRealizada?: boolean;
    resumenTareaRealizada?: string;
    fechaPericia?: string;
    fechaRealizacion?: string;
    informeTecnicoNro?: string;
    informeTecnicoSerie?: InformeTecnicoSerie;
    personalDiligenciamiento?: string;
  }>({});

  // Populate data when opening
  useEffect(() => {
    if (!isOpen) return;
    preservedActionFieldsRef.current = {};
    setFormError(null);
    setSaving(false);
    setShowAddOficio(false);
    setNewOficioInput('');
    setShowAddReq(false);
    setNewReqInput('');
    setShowAddDependencia(false);
    setNewDependenciaInput('');
    setDependenciaAddError(null);

    if (initialData) {
      const initAnio = String(initialData.anio ?? new Date().getFullYear());
      const initTipoReq = String(initialData.tipoRequerimiento ?? '') || 'Pericia Informática';
      const initFechaIng = String(initialData.fechaIngreso ?? '');

      let c: ExpedienteCustomFields = {};
      if (initialData.customFieldsJson) {
        try {
          const parsed = typeof initialData.customFieldsJson === 'string'
            ? JSON.parse(initialData.customFieldsJson)
            : initialData.customFieldsJson;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            c = parsed;
          }
        } catch {
          c = {};
        }
      }

      const initFaltaOficio = !!c.isFaltaOficio;
      const isNewSynthetic = !initialData.id && !initFaltaOficio && !String(initialData.nroExpediente ?? '').trim();
      const autoNext = getNextExpedienteNumericNumber(existingExpedientes, initAnio);

      setNroExpediente(
        initFaltaOficio
          ? ''
          : isNewSynthetic
          ? autoNext
          : String(initialData.nroExpediente ?? '')
      );
      setAnio(initAnio);
      setFechaExpediente(initFaltaOficio && c.fechaRealizacion ? String(c.fechaRealizacion) : initFechaIng);
      setJuzgado(String(initialData.juzgado ?? ''));
      setTipoOficio(
        initFaltaOficio
          ? ''
          : String(initialData.tipoOficio ?? '') || oficios[0] || 'Oficio J'
      );
      setTipoRequerimiento(initTipoReq);
      setObservaciones(String(initialData.observaciones ?? ''));
      setPrioridad(initialData.prioridad || 'Normal');

      const existingDep = String(initialData.dependenciaSolicitante ?? c.dependenciaSolicitante ?? '').trim();
      setHasDependencia(initFaltaOficio ? true : Boolean(c.hasDependencia || existingDep));
      setDependenciaSolicitante(existingDep);
      setPersonalACargo(String(c.personalACargo ?? initialData.personalAsignado ?? ''));
      setIsFaltaOficio(initFaltaOficio);
      setWasOriginallyFaltaOficio(Boolean(initialData.id && initFaltaOficio));
      setOficioOrigen(String(c.oficioOrigen ?? ''));
      setAnioOficio(String(c.anioOficio ?? initAnio));
      setLetrasOficio(String(c.letrasOficio ?? ''));
      setResumen(String(c.resumen ?? initialData.caratula ?? ''));
      setIsPPI(!!c.isPPI);
      const loadedPpiArray: PersonalPolicialInvolucrado[] =
        Array.isArray(c.personalPolicialInvolucrado) && c.personalPolicialInvolucrado.length > 0
          ? c.personalPolicialInvolucrado.map((p, idx) => ({
              id: p.id || `ppi-init-${idx}`,
              jerarquia: String(p.jerarquia ?? ''),
              plaza: String(p.plaza ?? ''),
              apellidoNombre: String(p.apellidoNombre ?? ''),
              dni: String(p.dni ?? ''),
              observaciones: String(p.observaciones ?? '')
            }))
          : (c.isPPI || c.ppiApellidoNombre || c.ppiPlaza || c.ppiJerarquia)
          ? [{
              id: 'ppi-init-0',
              jerarquia: String(c.ppiJerarquia ?? ''),
              plaza: String(c.ppiPlaza ?? ''),
              apellidoNombre: String(c.ppiApellidoNombre ?? ''),
              dni: String(c.ppiDni ?? ''),
              observaciones: String(c.ppiDetalles ?? '')
            }]
          : [makeEmptyPpiEntry(jerarquias[0] || 'Sargento')];
      setPpiList(loadedPpiArray);
      setImagenOficioUri(String(c.imagenOficioUri ?? ''));
      setArchivoOficioNombre(String(c.archivoOficioNombre ?? ''));
      setArchivoOficioMime(String(c.archivoOficioMime ?? ''));
      setImagenReciboUri(String(c.imagenReciboUri ?? ''));
      setArchivoReciboNombre(String(c.archivoReciboNombre ?? ''));
      setArchivoReciboMime(String(c.archivoReciboMime ?? ''));
      preservedActionFieldsRef.current = {
        estado: initialData.estado,
        condicionElevacion: c.condicionElevacion || (initialData.estado === 'Elevado' ? 'Entregado' : 'No entregado'),
        fechaElevacion: String(initialData.fechaElevacion ?? ''),
        horaElevacion: String(c.horaElevacion ?? initialData.horaElevacion ?? ''),
        personalRecibeAjeno: String(c.personalRecibeAjeno ?? initialData.personalRecibeAjeno ?? ''),
        nroNotaElevacion: String(initialData.nroNotaElevacion ?? ''),
        fechaRecepcionElementos: c.fechaRecepcionElementos ? String(c.fechaRecepcionElementos) : undefined,
        modalidadRecepcionElementos: c.modalidadRecepcionElementos,
        fechaRetiroElementos: c.fechaRetiroElementos ? String(c.fechaRetiroElementos) : undefined,
        retiroLugar: c.retiroLugar ? String(c.retiroLugar) : undefined,
        retiroObservaciones: c.retiroObservaciones ? String(c.retiroObservaciones) : undefined,
        seHizoTareaRealizada: c.seHizoTareaRealizada,
        resumenTareaRealizada: c.resumenTareaRealizada ? String(c.resumenTareaRealizada) : undefined,
        fechaPericia: c.fechaPericia ? String(c.fechaPericia) : undefined,
        fechaRealizacion: c.fechaRealizacion ? String(c.fechaRealizacion) : undefined,
        informeTecnicoNro: c.informeTecnicoNro ? String(c.informeTecnicoNro) : undefined,
        informeTecnicoSerie: c.informeTecnicoSerie,
        personalDiligenciamiento: c.personalDiligenciamiento ? String(c.personalDiligenciamiento) : undefined
      };
    } else {
      // New record defaults
      const today = new Date();
      const dd = String(today.getDate()).padStart(2, '0');
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const yyyy = today.getFullYear().toString();
      const todayFormatted = `${dd}/${mm}/${yyyy}`;
      const nextNum = getNextExpedienteNumericNumber(existingExpedientes, yyyy);

      setNroExpediente(nextNum);
      setAnio(yyyy);
      setFechaExpediente(todayFormatted);
      setAnioOficio(yyyy);
      setPersonalACargo('');
      setIsFaltaOficio(false);
      setWasOriginallyFaltaOficio(false);
      setTipoOficio(oficios[0] || 'Oficio J');
      setOficioOrigen('');
      setLetrasOficio('');
      setHasDependencia(false);
      setDependenciaSolicitante('');
      setJuzgado(juzgados[0] || 'Juzgado de Instrucción y Correccional en Turno');
      setTipoRequerimiento('Pericia Informática');
      setResumen('');
      setObservaciones('');
      setIsPPI(false);
      setPpiList([makeEmptyPpiEntry(jerarquias[0] || 'Sargento')]);
      setImagenOficioUri('');
      setArchivoOficioNombre('');
      setArchivoOficioMime('');
      setImagenReciboUri('');
      setArchivoReciboNombre('');
      setArchivoReciboMime('');
      setPrioridad('Normal');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData, isOpen, defaultDiasInforme]);

  useEffect(() => {
    if (formError && formErrorRef.current) {
      formErrorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [formError]);

  const handleAnioChange = (rawAnio: string) => {
    const cleanAnio = rawAnio.replace(/\D/g, '').slice(0, 4);
    const prevAuto = getNextExpedienteNumericNumber(existingExpedientes, anio);
    setAnio(cleanAnio);
    if ((!initialData?.id || wasOriginallyFaltaOficio) && !isFaltaOficio && cleanAnio.length === 4 && (!nroExpediente || nroExpediente === prevAuto)) {
      setNroExpediente(getNextExpedienteNumericNumber(existingExpedientes, cleanAnio));
    }
  };

  const handleTipoOficioChange = (nextVal: string) => {
    if (nextVal === '__ADD_NEW__') {
      setShowAddOficio(true);
      setNewOficioInput('');
      return;
    }
    setShowAddOficio(false);
    setTipoOficio(nextVal);
  };

  const persistCustomOficio = async (rawValue: string): Promise<string> => {
    const clean = rawValue.trim();
    if (!clean) return '';
    const existing = oficios.find((o) => o.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;

    await sgpManager.addDynamicCatalog({
      category: 'Oficio',
      value: clean
    });
    setLocalAddedOficios((prev) => (prev.some((x) => x.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]));
    return clean;
  };

  const handleConfirmNewOficio = async () => {
    try {
      const resolved = await persistCustomOficio(newOficioInput);
      if (!resolved) return;
      setShowAddOficio(false);
      setNewOficioInput('');
      setTipoOficio(resolved);
    } catch (err: any) {
      setFormError(err?.message || 'Error al guardar el nuevo tipo de oficio.');
    }
  };

  const handleTipoRequerimientoChange = (nextTipo: string) => {
    if (nextTipo === '__ADD_NEW__') {
      setShowAddReq(true);
      setNewReqInput('');
      return;
    }
    setShowAddReq(false);
    setTipoRequerimiento(nextTipo);
    setFormError(null);
  };

  const persistCustomRequerimiento = async (rawValue: string): Promise<string> => {
    const clean = rawValue.trim();
    if (!clean) return '';
    const existing = requerimientos.find((r) => r.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;

    await sgpManager.addDynamicCatalog({
      category: 'Requerimiento',
      value: clean
    });
    setLocalAddedReqs((prev) => (prev.some((x) => x.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]));
    return clean;
  };

  const handleConfirmNewRequerimiento = async () => {
    try {
      const resolved = await persistCustomRequerimiento(newReqInput);
      if (!resolved) return;
      setShowAddReq(false);
      setNewReqInput('');
      handleTipoRequerimientoChange(resolved);
    } catch (err: any) {
      setFormError(err?.message || 'Error al guardar el nuevo tipo de requerimiento.');
    }
  };

  const handleConfirmNewDependencia = async () => {
    setDependenciaAddError(null);
    const clean = newDependenciaInput.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    const norm = clean.toLowerCase();
    const existing = dependencias.find((d) => d.trim().replace(/\s+/g, ' ').toLowerCase() === norm);
    if (existing) {
      setDependenciaAddError(
        `La dependencia "${existing}" ya se encuentra cargada (no distingue mayúsculas/minúsculas).`
      );
      return;
    }
    try {
      await sgpManager.addDynamicCatalog({
        category: 'Dependencia',
        value: clean
      });
      setLocalAddedDependencias((prev) =>
        prev.some((x) => x.trim().replace(/\s+/g, ' ').toLowerCase() === norm) ? prev : [...prev, clean]
      );
      setHasDependencia(true);
      setDependenciaSolicitante(clean);
      setShowAddDependencia(false);
      setNewDependenciaInput('');
    } catch (err: any) {
      setDependenciaAddError(err?.message || 'No se pudo guardar la nueva dependencia.');
    }
  };

  // Multi-format File Upload helper (PDF, DOC, DOCX, OTC, HTML, images, etc.)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, target: 'oficio' | 'recibo') => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 30 * 1024 * 1024) {
      setFormError(`El archivo "${file.name}" supera el límite de 30 MB.`);
      e.target.value = '';
      return;
    }
    setFormError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      if (target === 'oficio') {
        setImagenOficioUri(dataUrl);
        setArchivoOficioNombre(file.name);
        setArchivoOficioMime(file.type || '');
      } else {
        setImagenReciboUri(dataUrl);
        setArchivoReciboNombre(file.name);
        setArchivoReciboMime(file.type || '');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanNroDigits = String(nroExpediente ?? '').replace(/\D/g, '');
    const dateYearMatch = String(fechaExpediente ?? '').trim().match(/\/(\d{4})$/);
    const derivedYear = dateYearMatch ? dateYearMatch[1] : new Date().getFullYear().toString();
    const cleanAnioDigits = isFaltaOficio
      ? (String(anio ?? '').replace(/\D/g, '').length === 4 ? String(anio).replace(/\D/g, '') : derivedYear)
      : String(anio ?? '').replace(/\D/g, '');

    if (isFaltaOficio) {
      if (!String(personalACargo ?? '').trim()) {
        setFormError('Personal a Cargo de la Instrucción es requerido para registrar una causa Sin Oficio.');
        return;
      }
      if (!String(tipoRequerimiento ?? '').trim()) {
        setFormError('Tipo de Requerimiento es requerido para registrar una causa Sin Oficio.');
        return;
      }
      if (!String(dependenciaSolicitante ?? '').trim()) {
        setFormError('Dependencia es requerida para registrar una causa Sin Oficio.');
        return;
      }
      if (!String(fechaExpediente ?? '').trim()) {
        setFormError('Fecha de Realización es requerida para registrar una causa Sin Oficio.');
        return;
      }
      if (!String(resumen ?? '').trim()) {
        setFormError('Resumen es requerido para registrar una causa Sin Oficio.');
        return;
      }
    } else {
      if (cleanAnioDigits.length !== 4) {
        setFormError('El campo Año del Expediente es obligatorio y debe tener 4 dígitos.');
        return;
      }
      if (!cleanNroDigits) {
        setFormError('El campo Expediente es obligatorio y debe contener solo números.');
        return;
      }
      if (!String(fechaExpediente ?? '').trim()) {
        setFormError('La Fecha de Expediente es obligatoria.');
        return;
      }
      if (!String(tipoRequerimiento ?? '').trim()) {
        setFormError('Debe seleccionar el Tipo de Requerimiento.');
        return;
      }
      if (wasOriginallyFaltaOficio) {
        const cleanOficioOrig = String(oficioOrigen ?? '').trim();
        if (!cleanOficioOrig || cleanOficioOrig.toUpperCase() === 'S/N') {
          setFormError('Al registrar el oficio debe completar el campo Oficio de Origen.');
          return;
        }
        if (!String(tipoOficio ?? '').trim() || tipoOficio === 'Sin Oficio / Preliminar') {
          setFormError('Al registrar el oficio debe seleccionar el Tipo de Oficio.');
          return;
        }
        if (String(anioOficio ?? '').replace(/\D/g, '').length !== 4) {
          setFormError('Al registrar el oficio debe completar el Año del Oficio (4 dígitos).');
          return;
        }
        const cleanJuz = String(juzgado ?? '').trim();
        if (!cleanJuz || cleanJuz.toLowerCase().includes('a determinar por oficio')) {
          setFormError('Al registrar el oficio debe seleccionar el Juzgado Interviniente.');
          return;
        }
      }

      if (hasDependencia && !String(dependenciaSolicitante ?? '').trim()) {
        setFormError('Ingrese o seleccione la Dependencia correspondiente.');
        return;
      }

      // Validation for PPI (soporta múltiples efectivos)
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
            setFormError(`Para causas con Personal Policial Involucrado, debe ingresar la Plaza policial o Legajo del efectivo${label}.`);
            return;
          }
          if (!String(entry.apellidoNombre ?? '').trim()) {
            setFormError(`Para causas con Personal Policial Involucrado, debe ingresar el Apellido y Nombre del efectivo${label}.`);
            return;
          }
        }
      }
    }

    setSaving(true);
    try {
      let effectiveTipoReq = String(tipoRequerimiento ?? '');
      if (showAddReq && String(newReqInput ?? '').trim()) {
        effectiveTipoReq = await persistCustomRequerimiento(newReqInput);
        setShowAddReq(false);
        setNewReqInput('');
      }

      let effectiveTipoOficio = String(tipoOficio ?? '');
      if (showAddOficio && String(newOficioInput ?? '').trim()) {
        effectiveTipoOficio = await persistCustomOficio(newOficioInput);
        setShowAddOficio(false);
        setNewOficioInput('');
      }

      const preserved = preservedActionFieldsRef.current;
      const isElevado = preserved.condicionElevacion === 'Entregado' || preserved.estado === 'Elevado';
      let estado: Expediente['estado'] = preserved.estado && initialData?.id ? preserved.estado : 'En Trámite';
      if (isElevado) {
        estado = 'Elevado';
      } else if (isFaltaOficio && !initialData?.id) {
        estado = 'Iniciado';
      }

      const assignedNumber = isFaltaOficio
        ? ''
        : cleanNroDigits || getNextExpedienteNumericNumber(existingExpedientes, cleanAnioDigits);
      const resolvedFechaIngreso = String(fechaExpediente ?? '').trim() || new Date().toLocaleDateString('es-AR');
      const resolvedPlazoDias = Math.max(1, Number(defaultDiasInforme) || 10);
      const resolvedVencimiento = addDaysToDdmmyyyy(resolvedFechaIngreso, resolvedPlazoDias);
      const effectiveHasDep = isFaltaOficio || hasDependencia;
      const resolvedDependenciaSol = effectiveHasDep ? String(dependenciaSolicitante ?? '').trim() : '';

      const effectiveIsPPI = !isFaltaOficio && isPPI;
      const cleanedPpiList: PersonalPolicialInvolucrado[] = effectiveIsPPI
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
        personalACargo: String(personalACargo ?? '').trim(),
        isFaltaOficio,
        oficioOrigen: isFaltaOficio ? '' : String(oficioOrigen ?? '').trim(),
        anioOficio: isFaltaOficio ? '' : String(anioOficio ?? '').trim(),
        letrasOficio: isFaltaOficio ? '' : String(letrasOficio ?? '').trim(),
        hasDependencia: effectiveHasDep,
        dependenciaSolicitante: resolvedDependenciaSol || undefined,
        resumen: String(resumen ?? '').trim(),
        isPPI: effectiveIsPPI,
        ppiJerarquia: effectiveIsPPI && firstPpi ? firstPpi.jerarquia : undefined,
        ppiPlaza: effectiveIsPPI && firstPpi ? firstPpi.plaza : undefined,
        ppiApellidoNombre: effectiveIsPPI && firstPpi ? firstPpi.apellidoNombre : undefined,
        ppiDni: effectiveIsPPI && firstPpi ? firstPpi.dni : undefined,
        ppiDetalles: effectiveIsPPI && firstPpi ? firstPpi.observaciones : undefined,
        personalPolicialInvolucrado: effectiveIsPPI ? cleanedPpiList : undefined,
        seHizoTareaRealizada: preserved.seHizoTareaRealizada,
        resumenTareaRealizada: preserved.resumenTareaRealizada,
        imagenOficioUri: isFaltaOficio ? '' : imagenOficioUri,
        archivoOficioNombre: !isFaltaOficio && imagenOficioUri ? archivoOficioNombre : undefined,
        archivoOficioMime: !isFaltaOficio && imagenOficioUri ? archivoOficioMime : undefined,
        imagenReciboUri: isFaltaOficio ? '' : imagenReciboUri,
        archivoReciboNombre: !isFaltaOficio && imagenReciboUri ? archivoReciboNombre : undefined,
        archivoReciboMime: !isFaltaOficio && imagenReciboUri ? archivoReciboMime : undefined,
        condicionElevacion: preserved.condicionElevacion || 'No entregado',
        horaElevacion: isElevado ? preserved.horaElevacion : undefined,
        personalRecibeAjeno: isElevado ? preserved.personalRecibeAjeno : undefined,
        resguardoFilmico: effectiveTipoReq.toLowerCase().includes('film'),
        fechaPericia: preserved.fechaPericia,
        fechaRecepcionElementos: preserved.fechaRecepcionElementos,
        fechaRealizacion: isFaltaOficio ? resolvedFechaIngreso : preserved.fechaRealizacion,
        modalidadRecepcionElementos: preserved.modalidadRecepcionElementos,
        fechaRetiroElementos: preserved.fechaRetiroElementos,
        retiroLugar: preserved.retiroLugar,
        retiroObservaciones: preserved.retiroObservaciones,
        informeTecnicoNro: preserved.informeTecnicoNro,
        informeTecnicoSerie: preserved.informeTecnicoSerie,
        personalDiligenciamiento: preserved.personalDiligenciamiento
      };

      const finalCaratula = isFaltaOficio
        ? String(resumen ?? '').trim()
        : String(resumen ?? '').trim() || `Expte. N° ${assignedNumber}/${cleanAnioDigits} - ${effectiveTipoReq}`;

      const expedienteData: Expediente = {
        id: initialData?.id,
        anio: cleanAnioDigits || new Date().getFullYear().toString(),
        nroExpediente: assignedNumber,
        caratula: finalCaratula,
        juzgado: isFaltaOficio
          ? ''
          : (juzgado || 'Juzgado de Instrucción y Correccional en Turno'),
        dependencia: 'División Informática Forense',
        dependenciaSolicitante: resolvedDependenciaSol,
        tipoOficio: isFaltaOficio ? '' : (effectiveTipoOficio || 'Oficio J'),
        tipoRequerimiento: effectiveTipoReq || 'Pericia Informática',
        fechaIngreso: resolvedFechaIngreso,
        fechaVencimiento: resolvedVencimiento,
        plazoDias: resolvedPlazoDias,
        personalAsignado: String(personalACargo ?? '').trim() || 'Personal de Turno',
        estado,
        prioridad: isFaltaOficio ? 'Normal' : prioridad,
        fechaElevacion: isElevado ? (preserved.fechaElevacion || '') : '',
        horaElevacion: isElevado ? (preserved.horaElevacion || '') : '',
        nroNotaElevacion: preserved.nroNotaElevacion || '',
        personalRecibeAjeno: isElevado ? (preserved.personalRecibeAjeno || '') : '',
        observaciones: isFaltaOficio ? '' : String(observaciones ?? '').trim(),
        customFieldsJson: JSON.stringify(customFields),
        delegacionId: initialData?.delegacionId || delegacionId || 1
      };

      await onSave(expedienteData);
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'No se pudo guardar el expediente en el servidor. Verifique la conexión o los permisos.');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const renderAttachmentBadge = (
    uri: string,
    fileName: string,
    mimeType: string,
    title: string,
    onClear: () => void
  ) => {
    const isImg = isImageDataUri(uri, mimeType, fileName);
    const ext = extractAttachmentExtension(uri, mimeType, fileName);

    return (
      <div className="flex items-center gap-3 ml-auto">
        {isImg ? (
          <button
            type="button"
            onClick={() => setZoomModalDoc({ url: uri, title, fileName, mimeType })}
            className="group relative w-14 h-14 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700"
            title="Ver archivo en pantalla completa"
          >
            <img src={uri} alt={title} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white">
              <Eye className="w-4 h-4" />
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setZoomModalDoc({ url: uri, title, fileName, mimeType })}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-bold hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors max-w-[240px]"
            title="Abrir / Descargar archivo adjunto"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span className="truncate">{fileName || `Archivo ${ext}`}</span>
            <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-blue-600 text-white shrink-0">
              {ext}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onClear}
          className="p-1.5 text-rose-500 hover:text-rose-700 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40"
          title="Quitar archivo"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    );
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
        <div className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full my-6 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
          {/* Modal Top Bar */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-600/10 text-blue-600 dark:text-blue-400 rounded-lg">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {initialData?.id
                    ? 'Editar Expediente / Caso'
                    : isFaltaOficio
                    ? 'Registrar Caso Sin Oficio'
                    : 'Nuevo Expediente Judicial'}
                </h2>
                <span className="text-xs text-slate-500">
                  S.I.S.D.I.F. • División Informática Forense
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Form Body */}
          <form noValidate onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Toggle Falta de Oficio Banner */}
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-900/60 flex items-center justify-between">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFaltaOficio}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsFaltaOficio(checked);
                    if (checked) {
                      setHasDependencia(true);
                      if (!initialData?.id) {
                        setNroExpediente('');
                      }
                    } else {
                      const targetYear = anio || new Date().getFullYear().toString();
                      if (!String(nroExpediente ?? '').replace(/\D/g, '')) {
                        setNroExpediente(getNextExpedienteNumericNumber(existingExpedientes, targetYear));
                      }
                      if (wasOriginallyFaltaOficio) {
                        if (!preservedActionFieldsRef.current.fechaRealizacion && fechaExpediente.trim()) {
                          preservedActionFieldsRef.current.fechaRealizacion = fechaExpediente.trim();
                        }
                        if (fechaExpediente.trim() === (preservedActionFieldsRef.current.fechaRealizacion || '')) {
                          setFechaExpediente('');
                        }
                        if (oficioOrigen.trim().toUpperCase() === 'S/N') setOficioOrigen('');
                        if (!tipoOficio || tipoOficio === 'Sin Oficio / Preliminar') {
                          setTipoOficio(oficios[0] || 'Oficio J');
                        }
                        if (juzgado.toLowerCase().includes('a determinar por oficio')) setJuzgado('');
                      } else if (!tipoOficio) {
                        setTipoOficio(oficios[0] || 'Oficio J');
                      }
                    }
                  }}
                  className="rounded border-amber-400 text-amber-600 focus:ring-amber-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-amber-900 dark:text-amber-200 block">
                    Caso &quot;SIN OFICIO&quot;
                  </span>
                  <span className="text-[11px] text-amber-700 dark:text-amber-300">
                    {isFaltaOficio
                      ? 'El N° de expediente y los datos del oficio se generarán al recibir el oficio.'
                      : 'Marcar si la labor pericial o resguardo se inició antes de la llegada del oficio formal.'}
                  </span>
                </div>
              </label>
            </div>

            {wasOriginallyFaltaOficio && !isFaltaOficio && (() => {
              const missingWhenOficio: string[] = [];
              if (!String(nroExpediente ?? '').replace(/\D/g, '')) missingWhenOficio.push('N° Expediente');
              if (!String(fechaExpediente ?? '').trim()) missingWhenOficio.push('Fecha de Expediente');
              if (!String(oficioOrigen ?? '').trim() || oficioOrigen.trim().toUpperCase() === 'S/N') missingWhenOficio.push('Oficio de Origen');
              if (!String(tipoOficio ?? '').trim() || tipoOficio === 'Sin Oficio / Preliminar') missingWhenOficio.push('Tipo de Oficio');
              if (String(anioOficio ?? '').replace(/\D/g, '').length !== 4) missingWhenOficio.push('Año del Oficio');
              if (!String(juzgado ?? '').trim() || juzgado.toLowerCase().includes('a determinar por oficio')) missingWhenOficio.push('Juzgado Interviniente');
              if (!imagenOficioUri) missingWhenOficio.push('Archivo del Oficio');

              return (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs space-y-1.5">
                  <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Registrando Oficio en causa preliminar — Complete los datos faltantes marcados abajo
                    </span>
                  </div>
                  {missingWhenOficio.length > 0 ? (
                    <div className="text-[11px] text-amber-800 dark:text-amber-300">
                      Datos faltantes: <strong>{missingWhenOficio.join(' · ')}</strong>
                    </div>
                  ) : (
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                      Todos los datos del oficio están completos. Al guardar dejará de estar en Causas sin Oficio.
                    </div>
                  )}
                </div>
              );
            })()}

            {/* SECCIÓN 1: Responsable & Tipo de Requerimiento */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Personal a Cargo de la Instrucción {isFaltaOficio && <span className="text-rose-500 font-bold">*</span>}
                  </label>
                  <select
                    value={personalACargo}
                    onChange={(e) => setPersonalACargo(e.target.value)}
                    required={isFaltaOficio}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="">Seleccionar efectivo de Personal...</option>
                    <option value="Personal de Turno">Personal de Turno</option>
                    {personalList.map((p) => {
                      const label = `${p.jerarquia} ${p.apellidoNombre}`.trim();
                      return (
                        <option key={p.id || label} value={label}>
                          {label}
                        </option>
                      );
                    })}
                    {personalACargo &&
                      personalACargo !== 'Personal de Turno' &&
                      !personalList.some(
                        (p) => `${p.jerarquia} ${p.apellidoNombre}`.trim() === personalACargo
                      ) && (
                        <option value={personalACargo}>{personalACargo}</option>
                      )}
                  </select>
                  {personalList.length === 0 && (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 mt-1 block">
                      Sin nómina cargada: puede usar &quot;Personal de Turno&quot; o cargar efectivos en Personal &amp; Legajo.
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Tipo de Requerimiento <span className="text-rose-500 font-bold">*</span>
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
                    onChange={(e) => handleTipoRequerimientoChange(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {requerimientos.map((r, i) => (
                      <option key={i} value={r}>{r}</option>
                    ))}
                    <option value="__ADD_NEW__">+ Agregar otro tipo de requerimiento...</option>
                  </select>
                </div>
              </div>

              {showAddReq && (
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60">
                  <input
                    type="text"
                    value={newReqInput}
                    onChange={(e) => setNewReqInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmNewRequerimiento();
                      }
                    }}
                    placeholder="Escriba el nuevo tipo de requerimiento..."
                    autoFocus
                    className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmNewRequerimiento}
                    disabled={!newReqInput.trim()}
                    className="px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors"
                  >
                    Agregar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddReq(false);
                      setNewReqInput('');
                    }}
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>

            {/* Modo SIN OFICIO: Únicamente los 5 campos requeridos */}
            {isFaltaOficio ? (
              <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Dependencia <span className="text-rose-500 font-bold">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddDependencia((v) => !v);
                          setNewDependenciaInput('');
                          setDependenciaAddError(null);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{showAddDependencia ? 'Cerrar' : 'Agregar otra'}</span>
                      </button>
                    </div>
                    <select
                      required
                      value={dependenciaSolicitante}
                      onChange={(e) => {
                        if (e.target.value === '__ADD_NEW__') {
                          setShowAddDependencia(true);
                          setNewDependenciaInput('');
                          setDependenciaAddError(null);
                        } else {
                          setShowAddDependencia(false);
                          setDependenciaSolicitante(e.target.value);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="">Seleccionar Dependencia...</option>
                      {dependencias.map((d, i) => (
                        <option key={i} value={d}>{d}</option>
                      ))}
                      <option value="__ADD_NEW__">+ Agregar nueva Dependencia...</option>
                    </select>
                    {showAddDependencia && (
                      <div className="space-y-1.5 p-2 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={newDependenciaInput}
                            onChange={(e) => {
                              setNewDependenciaInput(e.target.value);
                              if (dependenciaAddError) setDependenciaAddError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleConfirmNewDependencia();
                              }
                            }}
                            placeholder="Nueva Dependencia / Comisaría..."
                            autoFocus
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <button
                            type="button"
                            onClick={handleConfirmNewDependencia}
                            disabled={!newDependenciaInput.trim()}
                            className="px-2.5 py-1.5 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white"
                          >
                            Agregar
                          </button>
                        </div>
                        {dependenciaAddError && (
                          <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                            {dependenciaAddError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Fecha de Realización <span className="text-rose-500 font-bold">*</span>
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={fechaExpediente}
                        onChange={(e) => setFechaExpediente(e.target.value)}
                        placeholder="DD/MM/AAAA"
                        required
                        className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums"
                      />
                      <input
                        type="date"
                        value={ddmmyyyyToIso(fechaExpediente)}
                        onChange={(e) => {
                          if (e.target.value) setFechaExpediente(isoToDdmmyyyy(e.target.value));
                        }}
                        title="Seleccionar en calendario"
                        className="w-9 px-1 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white shrink-0"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Resumen <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <textarea
                    value={resumen}
                    onChange={(e) => setResumen(e.target.value)}
                    required
                    rows={3}
                    placeholder="Detalle del procedimiento o actuación preliminar sin oficio..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <>
            {/* SECCIÓN 2: Datos relacionados al Expediente */}
            <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                  Datos relacionados al Expediente
                </span>
                {(!initialData?.id || wasOriginallyFaltaOficio) && (
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-mono font-bold bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded">
                    Numeración correlativa automática
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Expediente <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={nroExpediente}
                    onChange={(e) => setNroExpediente(e.target.value.replace(/\D/g, ''))}
                    placeholder="ej. 121"
                    required
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Año <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={anio}
                    onChange={(e) => handleAnioChange(e.target.value)}
                    required
                    placeholder="2026"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha de Expediente{' '}
                    <span className="text-rose-500 font-bold">*</span>
                    {wasOriginallyFaltaOficio && !String(fechaExpediente ?? '').trim() && (
                      <span className="ml-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        (Faltante)
                      </span>
                    )}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={fechaExpediente}
                      onChange={(e) => setFechaExpediente(e.target.value)}
                      placeholder="DD/MM/AAAA"
                      required
                      className={`flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums ${
                        wasOriginallyFaltaOficio && !String(fechaExpediente ?? '').trim()
                          ? 'border-amber-500 ring-1 ring-amber-400/50'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    />
                    <input
                      type="date"
                      value={ddmmyyyyToIso(fechaExpediente)}
                      onChange={(e) => {
                        if (e.target.value) setFechaExpediente(isoToDdmmyyyy(e.target.value));
                      }}
                      title="Seleccionar en calendario"
                      className="w-9 px-1 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white shrink-0"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Prioridad
                  </label>
                  <select
                    value={prioridad}
                    onChange={(e) => setPrioridad(e.target.value as any)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Urgente">Urgente</option>
                    <option value="Muy Urgente">Muy Urgente</option>
                  </select>
                </div>
              </div>
            </div>

            {/* SECCIÓN 3: Datos relacionados al Oficio */}
            <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                Datos relacionados al Oficio
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Oficio de Origen{' '}
                    {wasOriginallyFaltaOficio && !isFaltaOficio && (
                      <span className="text-rose-500 font-bold">*</span>
                    )}
                    {wasOriginallyFaltaOficio && !isFaltaOficio && (!String(oficioOrigen ?? '').trim() || oficioOrigen.trim().toUpperCase() === 'S/N') && (
                      <span className="ml-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        (Faltante)
                      </span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={oficioOrigen}
                    onChange={(e) => setOficioOrigen(e.target.value)}
                    placeholder="ej. OF-340/26"
                    className={`w-full px-3 py-2 text-sm rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono ${
                      wasOriginallyFaltaOficio && !isFaltaOficio && (!String(oficioOrigen ?? '').trim() || oficioOrigen.trim().toUpperCase() === 'S/N')
                        ? 'border-amber-500 ring-1 ring-amber-400/50'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                </div>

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
                    onChange={(e) => handleTipoOficioChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {oficios.map((o, i) => (
                      <option key={i} value={o}>{o}</option>
                    ))}
                    <option value="__ADD_NEW__">+ Agregar otro tipo de oficio...</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Año del Oficio
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={anioOficio}
                      onChange={(e) => setAnioOficio(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="2026"
                      className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums"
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
                      placeholder="SEC."
                      className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {showAddOficio && (
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60">
                  <input
                    type="text"
                    value={newOficioInput}
                    onChange={(e) => setNewOficioInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmNewOficio();
                      }
                    }}
                    placeholder="Nuevo tipo de oficio..."
                    autoFocus
                    className="flex-1 min-w-[140px] px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmNewOficio}
                    disabled={!newOficioInput.trim()}
                    className="px-2.5 py-1 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white"
                  >
                    Agregar
                  </button>
                </div>
              )}

              {/* Dependencia + Juzgado Interviniente */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  className={`p-3 rounded-xl border space-y-2 ${
                    isFaltaOficio && !String(dependenciaSolicitante ?? '').trim()
                      ? 'border-amber-400 bg-amber-50/50 dark:border-amber-700 dark:bg-amber-950/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isFaltaOficio || hasDependencia}
                        disabled={isFaltaOficio}
                        onChange={(e) => {
                          if (isFaltaOficio) return;
                          const checked = e.target.checked;
                          setHasDependencia(checked);
                          if (!checked) {
                            setDependenciaSolicitante('');
                            setShowAddDependencia(false);
                            setDependenciaAddError(null);
                          }
                        }}
                        className="rounded border-slate-400 text-blue-600 focus:ring-blue-500 w-4 h-4 disabled:opacity-80"
                      />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Dependencia {isFaltaOficio && <span className="text-rose-500 font-bold">*</span>}
                      </span>
                    </label>
                    {(isFaltaOficio || hasDependencia) && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddDependencia((v) => !v);
                          setNewDependenciaInput('');
                          setDependenciaAddError(null);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{showAddDependencia ? 'Cerrar' : 'Agregar otra'}</span>
                      </button>
                    )}
                  </div>
                  <select
                    disabled={!isFaltaOficio && !hasDependencia}
                    required={isFaltaOficio}
                    value={dependenciaSolicitante}
                    onChange={(e) => {
                      if (e.target.value === '__ADD_NEW__') {
                        setShowAddDependencia(true);
                        setNewDependenciaInput('');
                        setDependenciaAddError(null);
                      } else {
                        setShowAddDependencia(false);
                        setDependenciaSolicitante(e.target.value);
                      }
                    }}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="">
                      {isFaltaOficio || hasDependencia
                        ? 'Seleccionar Dependencia / Comisaría...'
                        : 'Marque el check para habilitar'}
                    </option>
                    {dependencias.map((d, i) => (
                      <option key={i} value={d}>{d}</option>
                    ))}
                    {(isFaltaOficio || hasDependencia) && (
                      <option value="__ADD_NEW__">+ Agregar nueva Dependencia...</option>
                    )}
                  </select>
                  {showAddDependencia && (isFaltaOficio || hasDependencia) && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newDependenciaInput}
                          onChange={(e) => {
                            setNewDependenciaInput(e.target.value);
                            if (dependenciaAddError) setDependenciaAddError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleConfirmNewDependencia();
                            }
                          }}
                          placeholder="Nueva Dependencia / Comisaría..."
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={handleConfirmNewDependencia}
                          disabled={!newDependenciaInput.trim()}
                          className="px-2.5 py-1.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg"
                        >
                          Agregar
                        </button>
                      </div>
                      {dependenciaAddError && (
                        <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                          {dependenciaAddError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Juzgado Interviniente{' '}
                    {wasOriginallyFaltaOficio && !isFaltaOficio && (
                      <span className="text-rose-500 font-bold">*</span>
                    )}
                    {wasOriginallyFaltaOficio && !isFaltaOficio && (!String(juzgado ?? '').trim() || juzgado.toLowerCase().includes('a determinar por oficio')) && (
                      <span className="ml-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        (Faltante)
                      </span>
                    )}
                  </label>
                  <select
                    value={juzgado}
                    onChange={(e) => setJuzgado(e.target.value)}
                    className={`w-full px-3 py-2 text-sm rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white ${
                      wasOriginallyFaltaOficio && !isFaltaOficio && (!String(juzgado ?? '').trim() || juzgado.toLowerCase().includes('a determinar por oficio'))
                        ? 'border-amber-500 ring-1 ring-amber-400/50'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <option value="">{isFaltaOficio ? 'A determinar por oficio...' : 'Seleccione Juzgado Interviniente...'}</option>
                    {juzgados.map((j, i) => (
                      <option key={i} value={j}>{j}</option>
                    ))}
                    {juzgado && !juzgados.includes(juzgado) && (
                      <option value={juzgado}>{juzgado}</option>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {isFaltaOficio ? 'Resumen' : 'Resumen Expediente'} {isFaltaOficio && <span className="text-rose-500 font-bold">*</span>}
                </label>
                <textarea
                  value={resumen}
                  onChange={(e) => setResumen(e.target.value)}
                  required={isFaltaOficio}
                  rows={3}
                  placeholder="Detalle del pedido judicial, puntos de pericia solicitados o carátula de la causa..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observaciones
                </label>
                <textarea
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  rows={2}
                  placeholder="Observaciones adicionales sobre recepción, cadena de custodia o particularidades..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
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
                    Tildar si hay efectivos policiales investigados o involucrados en la causa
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
                                {p.jerarquia} - {p.apellidoNombre} — DNI: {p.dni || 'S/D'}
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

            {/* SECCIÓN 4: -Contenido Adjunto- */}
            <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                -Contenido Adjunto-
              </div>

              {/* Archivo del Oficio */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Archivo del Oficio
                </label>
                <div className="flex items-center gap-3 flex-wrap">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.otc,.odt,.rtf,.html,.htm,.txt,.xml,image/*"
                    ref={oficioInputRef}
                    onChange={(e) => handleFileChange(e, 'oficio')}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => oficioInputRef.current?.click()}
                    className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-100/80 dark:bg-emerald-950/60 hover:bg-emerald-200 rounded-xl transition-colors"
                  >
                    <Upload className="w-4 h-4 text-emerald-600" />
                    <span>Adjuntar Archivo del Oficio</span>
                  </button>

                  {imagenOficioUri ? (
                    renderAttachmentBadge(
                      imagenOficioUri,
                      archivoOficioNombre,
                      archivoOficioMime,
                      `Oficio Judicial - ${nroExpediente || 'S/N'}`,
                      () => {
                        setImagenOficioUri('');
                        setArchivoOficioNombre('');
                        setArchivoOficioMime('');
                      }
                    )
                  ) : (
                    <span className="text-xs text-slate-400 italic">Ningún archivo cargado</span>
                  )}
                </div>
              </div>

              {/* Elevación del recibo */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Elevación del recibo
                </label>
                <div className="flex items-center gap-3 flex-wrap">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.otc,.odt,.rtf,.html,.htm,.txt,image/*"
                    ref={reciboInputRef}
                    onChange={(e) => handleFileChange(e, 'recibo')}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => reciboInputRef.current?.click()}
                    className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-blue-800 dark:text-blue-200 bg-blue-100/80 dark:bg-blue-950/60 hover:bg-blue-200 rounded-xl transition-colors"
                  >
                    <Upload className="w-4 h-4 text-blue-600" />
                    <span>Adjuntar Recibo de Elevación</span>
                  </button>

                  {imagenReciboUri ? (
                    renderAttachmentBadge(
                      imagenReciboUri,
                      archivoReciboNombre,
                      archivoReciboMime,
                      `Recibo de Elevación - ${nroExpediente || 'S/N'}`,
                      () => {
                        setImagenReciboUri('');
                        setArchivoReciboNombre('');
                        setArchivoReciboMime('');
                      }
                    )
                  ) : (
                    <span className="text-xs text-slate-400 italic">Ningún recibo cargado</span>
                  )}
                </div>
              </div>
            </div>
              </>
            )}

            {formError && (
              <div
                ref={formErrorRef}
                role="alert"
                className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Bottom Actions */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-1.5 px-6 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl shadow-md transition-all active:scale-95"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving
                    ? 'Guardando...'
                    : initialData?.id
                    ? 'Guardar Cambios'
                    : isFaltaOficio
                    ? 'Registrar Caso Sin Oficio'
                    : 'Guardar Expediente'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Global Attachment Preview / Zoom Modal for Oficio / Recibo */}
      {zoomModalDoc && (
        <AttachmentZoomModal
          isOpen={!!zoomModalDoc}
          onClose={() => setZoomModalDoc(null)}
          imageSrc={zoomModalDoc.url}
          fileName={zoomModalDoc.fileName}
          mimeType={zoomModalDoc.mimeType}
          title={zoomModalDoc.title}
        />
      )}
    </>
  );
};
