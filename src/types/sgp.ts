export type ExpedienteEstado = 'Iniciado' | 'En Trámite' | 'Diligenciado' | 'Elevado' | 'Archivado';
export type ExpedientePrioridad = 'Normal' | 'Urgente' | 'Muy Urgente';

export interface EvidencePerson {
  id: string;
  fullName: string;
  dni: string; // Exclusivamente numérico
}

export interface PersonalPolicialInvolucrado {
  id?: string;
  jerarquia: string; // Requerido
  plaza: string; // Requerido (Plaza policial/legajo/credencial)
  apellidoNombre: string; // Requerido
  dni?: string;
  destinoActual?: string;
  situacionRevista?: string; // Actividad, Disponibilidad, Pasiva, Retiro
  observaciones?: string;
}

export type InformeTecnicoSerie = 'ESCALAMIENTO' | 'DESCARGA_FILMICA' | 'RESGUARDO_EVIDENCIA';

export interface ExpedienteCustomFields {
  imagenOficioUri?: string;
  archivoOficioNombre?: string;
  archivoOficioMime?: string;
  imagenReciboUri?: string;
  archivoReciboNombre?: string;
  archivoReciboMime?: string;
  seHizoTareaRealizada?: boolean;
  resumenTareaRealizada?: string;
  isFaltaOficio?: boolean;
  oficioOrigen?: string;
  anioOficio?: string;
  letrasOficio?: string;
  hasDependencia?: boolean;
  dependenciaSolicitante?: string;
  resumen?: string;
  personalACargo?: string;
  isPPI?: boolean;
  ppiJerarquia?: string;
  ppiPlaza?: string;
  ppiApellidoNombre?: string;
  ppiDni?: string;
  ppiDetalles?: string;
  personalPolicialInvolucrado?: PersonalPolicialInvolucrado[];
  evidencePersons?: EvidencePerson[];
  condicionElevacion?: 'No entregado' | 'Entregado';
  horaElevacion?: string;
  personalRecibeAjeno?: string;
  parentCaseId?: number;
  groupedCaseIds?: number[];
  cadenaCustodiaHash?: string;
  resguardoFilmico?: boolean;
  informeTecnicoNro?: string;
  informeTecnicoSerie?: InformeTecnicoSerie;
  fechaPericia?: string;
  fechaRecepcionElementos?: string;
  fechaRealizacion?: string;
  modalidadRecepcionElementos?: 'YA_RECIBIDOS' | 'A_RETIRAR';
  fechaRetiroElementos?: string;
  retiroLugar?: string;
  retiroObservaciones?: string;
  personalDiligenciamiento?: string;
  destinoElevacion?: string;
  secuestrosElevados?: boolean;
  seguimientoResponsable?: string;
  seguimientoProximoPaso?: string;
  seguimientoFechaProximoControl?: string;
  seguimientoAlerta?: boolean;
  seguimientoNotas?: SeguimientoNotaItem[];
}

export interface SeguimientoNotaItem {
  id: string;
  fecha: string;
  autor: string;
  tipo: 'NOVEDAD' | 'ESTADO' | 'CONTROL' | 'ALERTA';
  texto: string;
  etapaAnterior?: string;
  etapaNueva?: string;
}

export type EstadoElementoPericia =
  | 'Pendiente'
  | 'En Proceso'
  | 'Peritado'
  | 'Exitoso'
  | 'Fallido'
  | 'Entregado'
  | 'Devuelto sin peritar';

export type EstadoCustodiaElemento =
  | 'SIN_ASIGNAR'
  | 'EN_ESPERA_RECEPCION'
  | 'EN_PODER_PERITO'
  | 'TRANSFERIDO_PENDIENTE'
  | 'EN_DEPOSITO'
  | 'ELEVADO_JUZGADO'
  | 'DEVUELTO_SIN_PERITAR'
  | 'RECHAZADO';

export type TipoEventoCustodia =
  | 'DESIGNACION'
  | 'ACEPTACION'
  | 'RECHAZO'
  | 'TRANSFERENCIA'
  | 'DEPOSITO'
  | 'RETIRO_DEPOSITO'
  | 'ELEVACION_SECUESTROS'
  | 'DEVOLUCION_SIN_PERITAR';

export type TipoNotificacion =
  | 'DESIGNACION_INFORME'
  | 'CUSTODIA_RECEPCION'
  | 'CUSTODIA_TRANSFERENCIA'
  | 'CUSTODIA_ACEPTADA'
  | 'CUSTODIA_RECHAZADA'
  | 'CUSTODIA_DEPOSITO'
  | 'CUSTODIA_ELEVADA'
  | 'CUSTODIA_DEVUELTA_SIN_PERITAR'
  | 'SEGUIMIENTO_ACTUALIZADO'
  | 'AVISO_GENERAL';

export type PrioridadNotificacion = 'NORMAL' | 'IMPORTANTE' | 'URGENTE';

export interface DirectoryUser {
  id: number;
  username: string;
  nombreApellido: string;
  rol: string;
  delegacionId: number;
}

export interface CustodiaMovimiento {
  id?: number;
  elementoId: number;
  expedienteId?: number | null;
  informeTecnicoNro?: string;
  tipoEvento: TipoEventoCustodia;
  deUsuarioId?: number | null;
  deUsuarioNombre?: string;
  aUsuarioId?: number | null;
  aUsuarioNombre?: string;
  ubicacionDeposito?: string;
  observaciones?: string;
  realizadoPorUserId?: number | null;
  realizadoPorNombre?: string;
  delegacionId?: number;
  createdAt: string;
}

export interface NotificacionSistema {
  id?: number;
  userId?: number | null;
  usuarioNombre?: string;
  tipo: TipoNotificacion;
  prioridad: PrioridadNotificacion;
  titulo: string;
  mensaje: string;
  moduloDestino?: string;
  expedienteId?: number | null;
  informeTecnicoNro?: string;
  elementoIds?: number[];
  elementoIdsJson?: string;
  leida: boolean;
  fechaLeida?: string | null;
  creadoPorUserId?: number | null;
  creadoPorNombre?: string;
  delegacionId?: number;
  createdAt: string;
}

export interface ElementoPeritado {
  id?: number;
  expedienteId: number;
  expedienteNro?: string;
  anio?: string;
  caratula?: string;
  fechaIngreso?: string;
  fechaPericia?: string;
  informeTecnicoNro?: string;
  personalDiligenciamiento?: string;
  peritoFirmante?: string;
  operador?: string;
  elemento: string;
  marca: string;
  modelo: string;
  serie: string;
  imei: string;
  tareaRealizada?: string;
  capacidad?: string;
  color?: string;
  estadoFisico?: string;
  colorEstado?: string;
  precinto?: string;
  stant?: string;
  claveAcceso?: string;
  estadoPericia?: EstadoElementoPericia;
  resultadoDetalle?: string;
  observaciones?: string;
  createdAt?: string;
  updatedAt?: string;
  delegacionId?: number;
  // Cadena de Custodia / Seguimiento de Elementos Secuestrados
  custodiaEstado?: EstadoCustodiaElemento;
  custodiaUsuarioId?: number | null;
  custodiaUsuarioNombre?: string;
  custodiaPendienteParaUserId?: number | null;
  custodiaPendienteParaNombre?: string;
  custodiaDesde?: string;
  custodiaDepositoUbicacion?: string;
  custodiaDepositoFecha?: string;
  custodiaUltimoMotivo?: string;
  custodiaDestinoExterno?: string;
  custodiaNotaOficio?: string;
  custodiaRecibeNombre?: string;
  custodiaCargoAceptadoAt?: string;
  custodiaCargoAceptadoPor?: string;
}

export interface Expediente {
  id?: number;
  anio: string; // ej. "2026"
  nroExpediente: string; // ej. "121", "154/26"
  caratula: string;
  juzgado: string;
  dependencia: string;
  dependenciaSolicitante?: string;
  tipoOficio: string;
  tipoRequerimiento: string; // CRÍTICO: Resguardo de Evidencia, Descarga Fílmica, etc.
  tipoRequerimientoDetalle?: string;
  fechaIngreso: string; // DD/MM/AAAA
  fechaVencimiento: string; // DD/MM/AAAA
  plazoDias: number;
  personalAsignado: string;
  estado: ExpedienteEstado;
  prioridad: ExpedientePrioridad;
  fechaElevacion: string; // DD/MM/AAAA
  horaElevacion?: string;
  nroNotaElevacion: string;
  personalRecibeAjeno?: string;
  observaciones: string;
  customFieldsJson: string; // JSON de ExpedienteCustomFields
  delegacionId: number;
}

export interface DocumentoPersonal {
  id: string;
  tipo: string; // e.g. "DNI Frente", "Credencial / Placa", etc.
  nombre?: string;
  titulo?: string;
  dataUrl: string;
  fechaCarga?: string;
  fechaSubida?: string;
}

export interface PersonaInvestigada {
  id?: number;
  apellidoNombre: string;
  dni: string;
  observaciones?: string;
  fechaRegistro?: string; // DD/MM/AAAA
  expedientesVinculados?: string[];
  delegacionId?: number;
  ocupacion?: string;
  domicilio?: string;
  rolEnDenuncia?: string;
  origenDenuncia?: boolean;
}

export type DenunciaDiligenciaTipo = 'Sumario de Prevención' | 'Expediente Judicial';

export interface DenunciaDenunciante {
  apellido: string;
  nombre: string;
  dni: string;
  ocupacion: string;
  domicilio: string;
}

export interface DenunciaDenunciado {
  id: string;
  autoresDesconocidos: boolean;
  apellido: string;
  nombre: string;
  dni: string;
  ocupacion: string;
  domicilio: string;
  esPersonalPolicial: boolean;
  jerarquia?: string;
  prestacionServicio?: string;
}

export interface DenunciaReglamentacionRef {
  id: string;
  tipo: 'archivo' | 'url' | 'texto';
  titulo: string;
  url?: string;
  contenido?: string;
  mimeType?: string;
}

export interface DenunciaRegistro {
  id?: number;
  fecha: string; // DD/MM/AAAA
  tipoDiligencia: DenunciaDiligenciaTipo;
  nroActuacion: string;
  anio: string;
  letras: string;
  delitos?: string[]; // Selección múltiple para Sumario de Prevención (ej. Estafa, Defraudación)
  caratula: string; // Sólo aplica cuando tipoDiligencia === 'Sumario de Prevención'
  juzgado: string;
  denunciante: DenunciaDenunciante;
  denunciados: DenunciaDenunciado[];
  resumen: string;
  contenidoDenuncia?: string;
  reglamentaciones?: DenunciaReglamentacionRef[];
  aiEncuadreLegal?: string;
  hasPpi?: boolean;
  delegacionId: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PersonalCustomFields {
  cedulaProvincial?: string;
  telefono?: string;
  domicilio?: string;
  localidad?: string;
  chapaPlaca?: string;
  armaAsignada?: string;
  chalecoAsignado?: string;
  periodosManuales?: Record<string, { dias: number; estado: 'AUTOMÁTICO' | 'MANUAL' | 'VENCIDA' | 'SIN DÍAS' }>;
  documentosAdjuntos?: DocumentoPersonal[];
  // Pestaña Datos Personales
  sexo?: 'Masculino' | 'Femenino' | 'Otro' | 'M' | 'F' | 'OTRO';
  estadoCivil?: 'Soltero/a' | 'Casado/a' | 'Divorciado/a' | 'Viudo/a' | 'Unión Convivencial' | string;
  email?: string;
  // Pestaña Licencia de Conducir y Documentación
  licenciaConducirNumero?: string;
  licenciaConducirCategorias?: string[];
  licenciaConducirResumen?: string;
  licenciaConducirVencimiento?: string;
  licenciaConducirEstado?: 'Vigente' | 'Vencida' | 'Por Vencer' | 'VIGENTE' | 'VENCIDA' | 'NO_POSEE';
  obraSocial?: string;
  numeroCredencial?: string;
  // Pestaña Equipamiento a Cargo
  armaMarca?: string;
  armaModelo?: string;
  armaSerie?: string;
  armaCalibre?: string;
  armaEstado?: 'ASIGNADA' | 'RETENIDA' | 'SECUESTRADA';
  armaMotivoRetencion?: string;
  armaRetenidaSecuestrada?: boolean;
  motivoRetencionArma?: string;
  chalecoSerie?: string;
  chalecoTalla?: string;
  chalecoEstado?: 'ASIGNADO' | 'RETENIDO' | 'SECUESTRADA';
  chalecoMotivoRetencion?: string;
  chalecoRetenidoSecuestrado?: boolean;
  motivoRetencionChaleco?: string;
}

export interface Personal {
  id?: number;
  jerarquia: string;
  apellidoNombre: string;
  dni: string;
  fechaNacimiento: string; // DD/MM/AAAA
  cumpleanos?: string; // Ej: "14/05 (14 de Mayo)" o "14/05"
  plaza?: string;
  cedulaProvincial?: string;
  fechaIngreso?: string;
  grupo?: string;
  contactoEmergencia?: string;
  disponible?: boolean;
  esPeritoFirmante?: boolean;
  motivoNoDisponible?: string;
  customFieldsJson?: string; // JSON de PersonalCustomFields
  delegacionId: number;
}

export type MovilCondicion = 'En Servicio' | 'Fuera de Servicio' | 'Taller' | 'En Reserva';

export interface Movil {
  id?: number;
  identificador: string; // ej. "M-101"
  marca: string;
  modelo: string;
  tipo?: string;
  dominio: string; // Patente
  chasis: string;
  motor: string;
  condicion: MovilCondicion;
  kmActual: string;
  kmUltimoService: string;
  kmProximoService: string;
  vencimientoRto: string; // DD/MM/AAAA
  vencimientoSeguro: string; // DD/MM/AAAA
  companiaSeguro: string;
  numeroPoliza: string;
  observaciones: string;
  delegacionId: number;
}

export interface Reparacion {
  id?: number;
  movilId: number;
  fecha: string; // DD/MM/AAAA
  tallerMecanico: string;
  descripcion: string;
  repuestosCambiados: string;
  costoTotal: number;
  kmMomento: string;
  observaciones: string;
  delegacionId: number;
}

export interface Recargo {
  id?: number;
  personalId: number;
  personalNombre: string;
  personalJerarquia: string;
  fecha: string; // DD/MM/AAAA
  horarioDesde: string; // HH:mm
  horarioHasta: string; // HH:mm
  totalHoras: string;
  tipoRecargo: string;
  lugarDestino: string;
  observaciones: string;
  delegacionId: number;
}

export interface Charla {
  id?: number;
  fecha: string; // DD/MM/AAAA
  hora?: string; // HH:mm
  localidad: string;
  lugarInstitucion: string;
  temaTratado: string;
  personalDesignado: string;
  observaciones: string;
  delegacionId: number;
}

export type TipoLicencia =
  | 'Anual'
  | 'Invernal'
  | 'Extraordinaria'
  | 'Examen'
  | 'Fallecimiento Familiar'
  | 'Matrimonio'
  | 'Atención Familiar';

export interface Licencia {
  id?: number;
  personalId: number;
  jerarquia: string;
  plaza: string;
  apellidoNombre: string;
  dni: string;
  fechaIngreso: string;
  tipoLicencia: TipoLicencia;
  anioPeriodo: number; // ej. 2026
  diasHabilesTomados: number;
  sumaDiasViaje: boolean;
  disposicionViaje: string;
  diasPermitidosViaje: number;
  fueInterrumpida: boolean;
  fechaInterrupcion: string; // DD/MM/AAAA
  motivoInterrupcion: string;
  diasRestantesDevueltos: number;
  observaciones: string;
  periodosDetalleJson: string; // ej. '{"2024": 7, "2025": 14}'
  fechaSalida: string; // "" - omitida de la UI
  fechaReanudacion: string; // "" - omitida de la UI
  delegacionId: number;
}

export interface DynamicCatalog {
  id?: number;
  category:
    | 'Juzgado'
    | 'Requerimiento'
    | 'Oficio'
    | 'Dependencia'
    | 'Jerarquias'
    | 'Tarea Realizada'
    | 'ElementoTipo'
    | 'MarcaElemento'
    | 'TareaPericial'
    | 'SalaStand'
    | string;
  value: string;
  orderIndex?: number;
  delegacionId?: number;
}

export interface DynamicField {
  id?: number;
  entity: 'EXPEDIENTE' | 'ELEMENTO' | 'PERSONAL' | 'LICENCIA';
  fieldKey: string;
  fieldLabel: string;
  fieldType: 'TEXT' | 'NUMBER' | 'DATE' | 'SELECT' | 'BOOLEAN';
  optionsJson?: string;
  required?: boolean;
}

export interface AttachmentRecord {
  key: string; // e.g. "app_attachment://exp_121_oficio.jpg" or "exp_121_oficio.jpg"
  dataUrl: string;
  mimeType: string;
  name: string;
  updatedAt: string;
}

export interface SgpBackupData {
  personal: Personal[];
  expedientes: Expediente[];
  elementosPeritados?: ElementoPeritado[];
  dynamicFields: DynamicField[];
  dynamicCatalogs: DynamicCatalog[];
  recargos: Recargo[];
  charlas: Charla[];
  moviles: Movil[];
  reparaciones: Reparacion[];
  licencias: Licencia[];
  personas?: PersonaInvestigada[];
  denuncias?: DenunciaRegistro[];
  foliosNumerario?: FolioRegistro[];
  seriesNumerario?: NumerarioSerie[];
  delegacionId?: number;
  version?: number;
  institutionalConfig?: InstitutionalConfig;
}

export interface MembreteLine {
  id: string;
  text: string;
  bold: boolean;
  underline: boolean;
  size: 'XL' | 'LG' | 'MD' | 'SM' | 'XS'; // Título (XL), Subtítulo (LG), Normal (MD), Chico (SM), Mini (XS)
  color: 'AZUL_POLICIAL' | 'GRIS_OSCURO' | 'GRIS_SUAVE' | 'NEGRO';
}

export interface InstitutionalConfig {
  systemName: string; // e.g. "SGP SisPol" or customizable name
  systemFullName: string; // e.g. "SGP / SisPol - Sistema de Gestión Policial"
  province: string;
  policeForce: string;
  division: string;
  subdivision: string;
  unitLocation: string;
  headerTitle: string;
  footerTitle: string;
  footerJerarquia?: string;
  footerName: string;
  firmaImagenUri?: string;
  delegacionId: number;
  logoDataUrl?: string;
  logoLeftUrl?: string; // Logo izquierdo (Escudo Policía de Formosa)
  logoRightUrl?: string; // Logo derecho (Escudo D.G.P.C.)
  mottoLeft?: string; // "La seguridad pública es una construcción colectiva"
  mottoRight?: string; // "D.G.P.C."
  addressLine1?: string; // "Calle San Martín e H. Irigoyen - Bº Centro - Laguna Blanca - C.P. 3613"
  addressLine2?: string; // "Tel.: 3704-040169 / E-mail: pol.delgcrimlagunablanca@formosa.gov.ar"
  telefonosCorreos?: string; // Teléfonos y Correos Institucionales
  siglasDependencia?: string; // e.g. "DPC-LB" (Aparece en: 3812 /2026-DPC-LB)
  textoPiePaginaPdf?: string; // "Documento Reservado de Uso Oficial Interno - División Informática Forense (D.I.F.)."
  headerLines?: MembreteLine[]; // Líneas de texto centrales dinámicas
  diasParaInforme?: number; // Cantidad de días configurada para confeccionar el informe
  diasAlertaProximo?: number; // Días previos al vencimiento para resaltar en naranja (Próximo a vencer)
}

export type StandardUserRole =
  | 'Solo Lectura'
  | 'Cargador de Datos'
  | 'Operador'
  | 'Perito Forense'
  | 'Jefe de Turno'
  | 'Auditor'
  | 'Administrador'
  | 'superusuario';
export type UserRole = StandardUserRole | string;

export interface CustomRoleDefinition {
  id?: number;
  nombre: string;
  descripcion?: string;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete: boolean;
  readOnly?: boolean;
  canExport?: boolean;
  canResetCounters?: boolean;
  canChangeUserPasswords?: boolean;
  canManageUser2FA?: boolean;
  canConfigurePlazos?: boolean;
  canManageSeguimientoExpedientes?: boolean;
  allowedModules: string[];
  allDelegacionesAccess?: boolean;
  canAdminModules?: boolean;
  isSystem?: boolean;
  createdAt?: string;
}

export interface SisPolUser {
  id?: number;
  nombreApellido: string;
  email: string;
  username: string;
  password?: string;
  rol: UserRole;
  delegacionId: number;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete: boolean;
  readOnly?: boolean;
  canExport?: boolean;
  canResetCounters?: boolean;
  canChangeUserPasswords?: boolean;
  canManageUser2FA?: boolean;
  canConfigurePlazos?: boolean;
  canManageSeguimientoExpedientes?: boolean;
  allowedModules?: string[];
  allowedDelegacionIds?: number[];
  canAdminModules?: boolean;
  totpEnabled?: boolean;
  hasPassword?: boolean;
}

export interface TrustedDeviceInfo {
  id: number;
  deviceLabel: string;
  ipAddress?: string;
  createdAt: string;
  lastUsedAt: number;
  expiresAt: number;
  isCurrent: boolean;
}

export interface TwoFactorStatusResponse {
  totpEnabled: boolean;
  backupCodesRemaining: number;
  trustedDevices: TrustedDeviceInfo[];
}

export type AuditCategory =
  | 'ACCESO'
  | 'CREACION'
  | 'MODIFICACION'
  | 'ELIMINACION'
  | 'RESETEO'
  | 'SEGURIDAD'
  | 'RESPALDO';

export interface AuditLogEntry {
  id?: number;
  timestamp: string;
  fechaDia: string;
  hora: string;
  categoria: AuditCategory;
  operacion: string;
  modulo: string;
  entidad?: string;
  entidadId?: string;
  descripcion: string;
  detallesJson?: string;
  usuario: string;
  usuarioNombre?: string;
  usuarioRol?: string;
  delegacionId?: number;
  ipAddress?: string;
}

export interface SisPolDelegacion {
  id?: number;
  nombre: string;
  codigo: string;
  ciudad: string;
  configJson?: string;
}

export interface NavModuleItem {
  id: string;
  label: string;
  iconName: string;
  order: number;
  enabled: boolean;
  parentModuleId?: string | null;
  isFolderGroup?: boolean;
  folderIcon?: string;
  folderColor?: string;
}

export interface NumerarioSerie {
  id?: number;
  nombre: string;
  prefijo: string;
  anio: string;
  color: string;
  limiteFolios: number;
  columnas: number;
  delegacionId: number;
  descripcion?: string;
  createdAt?: string;
}

export interface FolioRegistro {
  id?: number;
  serieId: number;
  numero: number;
  rangoInicio?: number;
  rangoFin?: number;
  rangoId?: string;
  anio?: number | string;
  caratula: string;
  tipoDocumento: string;
  asunto: string;
  destinatario: string;
  solicitante?: string;
  observaciones?: string;
  fecha: string;
  fechaAsignacion?: string;
  hora: string;
  usuarioAsigno?: string;
  delegacionId: number;
}


