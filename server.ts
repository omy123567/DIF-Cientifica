import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';
import QRCode from 'qrcode';
import { initialCatalogsList, initialInstitutionalConfig, initialSgpBackup } from './src/db/sgpInitialData.ts';
import { SisPolDelegacion, SisPolUser } from './src/types/sgp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Data directory & SQLite database path
const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const DB_PATH = path.join(DATA_DIR, 'sispol.sqlite');

// Initialize better-sqlite3 with lightweight, fast settings
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('cache_size = -64000'); // 64MB memory cache for instant queries
db.pragma('temp_store = MEMORY');
db.pragma('synchronous = NORMAL');

// -------------------------------------------------------------
// Database Schema Initialization
// -------------------------------------------------------------
function initializeSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS delegaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT UNIQUE NOT NULL,
      nombre TEXT NOT NULL,
      ciudad TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT NOT NULL,
      password TEXT NOT NULL,
      nombreApellido TEXT NOT NULL,
      rol TEXT NOT NULL,
      delegacionId INTEGER NOT NULL,
      canDelete INTEGER NOT NULL DEFAULT 0,
      allowedModules TEXT NOT NULL,
      allowedDelegacionIds TEXT,
      canAdminModules INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS institutional_configs (
      delegacionId INTEGER PRIMARY KEY,
      configJson TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expedientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      anio INTEGER NOT NULL,
      nroExpediente TEXT NOT NULL,
      fechaIngreso TEXT NOT NULL,
      fechaVencimiento TEXT,
      tipoRequerimiento TEXT NOT NULL,
      juzgado TEXT NOT NULL,
      caratula TEXT NOT NULL,
      estado TEXT NOT NULL,
      tipoOficio TEXT,
      dependencia TEXT,
      plazoDias INTEGER,
      personalAsignado TEXT,
      prioridad TEXT,
      fechaElevacion TEXT,
      horaElevacion TEXT,
      nroNotaElevacion TEXT,
      personalRecibeAjeno TEXT,
      observaciones TEXT,
      customFieldsJson TEXT,
      delegacionId INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jerarquia TEXT NOT NULL,
      plaza TEXT NOT NULL,
      apellidoNombre TEXT NOT NULL,
      dni TEXT NOT NULL,
      fechaNacimiento TEXT NOT NULL,
      fechaIngreso TEXT NOT NULL,
      grupo TEXT NOT NULL,
      contactoEmergencia TEXT,
      disponible INTEGER NOT NULL DEFAULT 1,
      esPeritoFirmante INTEGER NOT NULL DEFAULT 0,
      motivoNoDisponible TEXT,
      customFieldsJson TEXT,
      delegacionId INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS moviles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      identificador TEXT NOT NULL,
      marca TEXT NOT NULL,
      modelo TEXT NOT NULL,
      tipo TEXT,
      dominio TEXT NOT NULL,
      chasis TEXT,
      motor TEXT,
      condicion TEXT NOT NULL,
      kmActual TEXT,
      kmUltimoService TEXT,
      kmProximoService TEXT,
      vencimientoRto TEXT,
      vencimientoSeguro TEXT,
      companiaSeguro TEXT,
      numeroPoliza TEXT,
      observaciones TEXT,
      delegacionId INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reparaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      movilId INTEGER NOT NULL,
      fecha TEXT NOT NULL,
      tallerMecanico TEXT,
      descripcion TEXT NOT NULL,
      repuestosCambiados TEXT,
      costoTotal REAL,
      kmMomento TEXT,
      observaciones TEXT,
      delegacionId INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recargos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      personalId INTEGER NOT NULL,
      personalNombre TEXT,
      personalJerarquia TEXT,
      fecha TEXT NOT NULL,
      horarioDesde TEXT,
      horarioHasta TEXT,
      totalHoras TEXT,
      tipoRecargo TEXT NOT NULL,
      lugarDestino TEXT,
      observaciones TEXT,
      delegacionId INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS charlas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT NOT NULL,
      hora TEXT,
      lugarInstitucion TEXT NOT NULL,
      localidad TEXT NOT NULL,
      temaTratado TEXT NOT NULL,
      personalDesignado TEXT,
      observaciones TEXT,
      delegacionId INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS licencias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      personalId INTEGER NOT NULL,
      jerarquia TEXT,
      plaza TEXT,
      apellidoNombre TEXT,
      dni TEXT,
      fechaIngreso TEXT,
      tipoLicencia TEXT NOT NULL,
      anioPeriodo INTEGER NOT NULL,
      diasHabilesTomados INTEGER NOT NULL DEFAULT 0,
      sumaDiasViaje INTEGER DEFAULT 0,
      disposicionViaje TEXT,
      diasPermitidosViaje INTEGER DEFAULT 0,
      fueInterrumpida INTEGER DEFAULT 0,
      fechaInterrupcion TEXT,
      motivoInterrupcion TEXT,
      diasRestantesDevueltos INTEGER DEFAULT 0,
      observaciones TEXT,
      periodosDetalleJson TEXT,
      fechaSalida TEXT,
      delegacionId INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      apellidoNombre TEXT NOT NULL,
      dni TEXT NOT NULL,
      observaciones TEXT,
      fechaRegistro TEXT,
      expedientesVinculados TEXT,
      delegacionId INTEGER
    );

    CREATE TABLE IF NOT EXISTS denuncias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT NOT NULL,
      tipoDiligencia TEXT NOT NULL,
      nroActuacion TEXT NOT NULL,
      anio TEXT NOT NULL,
      letras TEXT,
      delitosJson TEXT,
      caratula TEXT,
      juzgado TEXT NOT NULL,
      denuncianteJson TEXT NOT NULL,
      denunciadosJson TEXT NOT NULL,
      resumen TEXT,
      contenidoDenuncia TEXT,
      reglamentacionesJson TEXT,
      aiEncuadreLegal TEXT,
      hasPpi INTEGER NOT NULL DEFAULT 0,
      delegacionId INTEGER NOT NULL,
      createdAt TEXT,
      updatedAt TEXT
    );

    CREATE TABLE IF NOT EXISTS elementos_peritados (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expedienteId INTEGER NOT NULL,
      expedienteNro TEXT,
      anio TEXT,
      caratula TEXT,
      fechaIngreso TEXT,
      fechaPericia TEXT,
      informeTecnicoNro TEXT,
      personalDiligenciamiento TEXT,
      peritoFirmante TEXT,
      operador TEXT,
      elemento TEXT NOT NULL,
      marca TEXT,
      modelo TEXT,
      serie TEXT,
      imei TEXT,
      tareaRealizada TEXT,
      capacidad TEXT,
      color TEXT,
      estadoFisico TEXT,
      colorEstado TEXT,
      precinto TEXT,
      stant TEXT,
      claveAcceso TEXT,
      estadoPericia TEXT DEFAULT 'Pendiente',
      resultadoDetalle TEXT,
      observaciones TEXT,
      createdAt TEXT,
      updatedAt TEXT,
      delegacionId INTEGER NOT NULL DEFAULT 1,
      custodiaEstado TEXT DEFAULT 'SIN_ASIGNAR',
      custodiaUsuarioId INTEGER,
      custodiaUsuarioNombre TEXT,
      custodiaPendienteParaUserId INTEGER,
      custodiaPendienteParaNombre TEXT,
      custodiaDesde TEXT,
      custodiaDepositoUbicacion TEXT,
      custodiaDepositoFecha TEXT,
      custodiaUltimoMotivo TEXT,
      custodiaDestinoExterno TEXT,
      custodiaNotaOficio TEXT,
      custodiaRecibeNombre TEXT,
      custodiaCargoAceptadoAt TEXT,
      custodiaCargoAceptadoPor TEXT
    );

    CREATE TABLE IF NOT EXISTS custodia_movimientos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      elementoId INTEGER NOT NULL,
      expedienteId INTEGER,
      informeTecnicoNro TEXT,
      tipoEvento TEXT NOT NULL,
      deUsuarioId INTEGER,
      deUsuarioNombre TEXT,
      aUsuarioId INTEGER,
      aUsuarioNombre TEXT,
      ubicacionDeposito TEXT,
      observaciones TEXT,
      realizadoPorUserId INTEGER,
      realizadoPorNombre TEXT,
      delegacionId INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notificaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER,
      usuarioNombre TEXT,
      tipo TEXT NOT NULL,
      prioridad TEXT NOT NULL DEFAULT 'NORMAL',
      titulo TEXT NOT NULL,
      mensaje TEXT NOT NULL,
      moduloDestino TEXT,
      expedienteId INTEGER,
      informeTecnicoNro TEXT,
      elementoIdsJson TEXT,
      leida INTEGER NOT NULL DEFAULT 0,
      fechaLeida TEXT,
      creadoPorUserId INTEGER,
      creadoPorNombre TEXT,
      delegacionId INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dynamic_catalogs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      value TEXT NOT NULL,
      delegacionId INTEGER
    );

    CREATE TABLE IF NOT EXISTS series_numerario (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      prefijo TEXT NOT NULL,
      anio INTEGER NOT NULL,
      limiteFolios INTEGER NOT NULL,
      columnas INTEGER NOT NULL DEFAULT 20,
      color TEXT,
      delegacionId INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS folios_numerario (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      serieId INTEGER NOT NULL,
      numero INTEGER NOT NULL,
      rangoId TEXT,
      anio INTEGER NOT NULL DEFAULT 2026,
      caratula TEXT NOT NULL,
      asunto TEXT NOT NULL,
      destinatario TEXT NOT NULL,
      solicitante TEXT,
      observaciones TEXT,
      tipoDocumento TEXT NOT NULL,
      fecha TEXT NOT NULL,
      hora TEXT NOT NULL,
      usuarioAsigno TEXT NOT NULL,
      delegacionId INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS custom_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL UNIQUE,
      descripcion TEXT,
      canDelete INTEGER NOT NULL DEFAULT 0,
      allowedModules TEXT NOT NULL,
      allDelegacionesAccess INTEGER NOT NULL DEFAULT 0,
      canAdminModules INTEGER NOT NULL DEFAULT 0,
      isSystem INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL,
      fechaDia TEXT NOT NULL,
      hora TEXT NOT NULL,
      categoria TEXT NOT NULL,
      operacion TEXT NOT NULL,
      modulo TEXT NOT NULL,
      entidad TEXT,
      entidadId TEXT,
      descripcion TEXT NOT NULL,
      detallesJson TEXT,
      usuario TEXT NOT NULL,
      usuarioNombre TEXT,
      usuarioRol TEXT,
      delegacionId INTEGER,
      ipAddress TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      tokenHash TEXT PRIMARY KEY,
      userId INTEGER NOT NULL,
      username TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      expiresAt TEXT NOT NULL,
      lastActivityAt INTEGER NOT NULL,
      ipAddress TEXT,
      userAgent TEXT
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 0,
      lockedUntil INTEGER,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trusted_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tokenHash TEXT UNIQUE NOT NULL,
      userId INTEGER NOT NULL,
      deviceLabel TEXT NOT NULL,
      userAgent TEXT,
      ipAddress TEXT,
      createdAt TEXT NOT NULL,
      lastUsedAt INTEGER NOT NULL,
      expiresAt INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_expedientes_fecha ON expedientes(fechaIngreso);
    CREATE INDEX IF NOT EXISTS idx_folios_fecha ON folios_numerario(fecha, anio);
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      valueJson TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_recargos_fecha ON recargos(fecha);
    CREATE INDEX IF NOT EXISTS idx_licencias_fechas ON licencias(fechaSalida, fechaIngreso);
    CREATE INDEX IF NOT EXISTS idx_reparaciones_fecha ON reparaciones(fecha);
    CREATE INDEX IF NOT EXISTS idx_charlas_fecha ON charlas(fecha);
    CREATE INDEX IF NOT EXISTS idx_personas_fecha ON personas(fechaRegistro);
    CREATE INDEX IF NOT EXISTS idx_denuncias_del ON denuncias(delegacionId);
    CREATE INDEX IF NOT EXISTS idx_denuncias_tipo ON denuncias(tipoDiligencia);
    CREATE INDEX IF NOT EXISTS idx_denuncias_fecha ON denuncias(fecha);
    CREATE INDEX IF NOT EXISTS idx_denuncias_juzgado ON denuncias(juzgado);
    CREATE INDEX IF NOT EXISTS idx_elementos_expediente ON elementos_peritados(expedienteId);
    CREATE INDEX IF NOT EXISTS idx_elementos_serie ON elementos_peritados(serie);
    CREATE INDEX IF NOT EXISTS idx_elementos_imei ON elementos_peritados(imei);
    CREATE INDEX IF NOT EXISTS idx_custodia_elemento ON custodia_movimientos(elementoId);
    CREATE INDEX IF NOT EXISTS idx_custodia_expediente ON custodia_movimientos(expedienteId);
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notificaciones(userId);
    CREATE INDEX IF NOT EXISTS idx_notif_leida ON notificaciones(leida);
    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp);
    CREATE INDEX IF NOT EXISTS idx_audit_fechaDia ON audit_logs(fechaDia);
    CREATE INDEX IF NOT EXISTS idx_audit_categoria ON audit_logs(categoria);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expiresAt);
    CREATE INDEX IF NOT EXISTS idx_sessions_userId ON sessions(userId);
    CREATE INDEX IF NOT EXISTS idx_trusted_devices_userId ON trusted_devices(userId);
    CREATE INDEX IF NOT EXISTS idx_trusted_devices_expiresAt ON trusted_devices(expiresAt);
  `);

  // Ensure tipo column exists on moviles and hora exists on charlas if created in earlier version
  try { db.exec('ALTER TABLE moviles ADD COLUMN tipo TEXT'); } catch {}
  try { db.exec('ALTER TABLE charlas ADD COLUMN hora TEXT'); } catch {}

  // Ensure granular permission columns exist on users and custom_roles
  const granularCols = [
    'ALTER TABLE users ADD COLUMN canCreate INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE users ADD COLUMN canEdit INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE users ADD COLUMN readOnly INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE users ADD COLUMN canExport INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE users ADD COLUMN canResetCounters INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE custom_roles ADD COLUMN canCreate INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE custom_roles ADD COLUMN canEdit INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE custom_roles ADD COLUMN readOnly INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE custom_roles ADD COLUMN canExport INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE custom_roles ADD COLUMN canResetCounters INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE users ADD COLUMN totpEnabled INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE users ADD COLUMN totpSecretEnc TEXT',
    'ALTER TABLE users ADD COLUMN totpPendingSecretEnc TEXT',
    'ALTER TABLE users ADD COLUMN totpBackupCodesJson TEXT',
    'ALTER TABLE users ADD COLUMN totpLastStep INTEGER',
    'ALTER TABLE users ADD COLUMN canChangeUserPasswords INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE users ADD COLUMN canManageUser2FA INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE custom_roles ADD COLUMN canChangeUserPasswords INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE custom_roles ADD COLUMN canManageUser2FA INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE expedientes ADD COLUMN tipoOficio TEXT',
    'ALTER TABLE expedientes ADD COLUMN dependencia TEXT',
    'ALTER TABLE expedientes ADD COLUMN plazoDias INTEGER',
    'ALTER TABLE expedientes ADD COLUMN personalAsignado TEXT',
    'ALTER TABLE expedientes ADD COLUMN prioridad TEXT',
    'ALTER TABLE expedientes ADD COLUMN fechaElevacion TEXT',
    'ALTER TABLE expedientes ADD COLUMN horaElevacion TEXT',
    'ALTER TABLE expedientes ADD COLUMN nroNotaElevacion TEXT',
    'ALTER TABLE expedientes ADD COLUMN personalRecibeAjeno TEXT',
    'ALTER TABLE expedientes ADD COLUMN observaciones TEXT',
    'ALTER TABLE denuncias ADD COLUMN delitosJson TEXT',
    'ALTER TABLE denuncias ADD COLUMN contenidoDenuncia TEXT',
    'ALTER TABLE denuncias ADD COLUMN reglamentacionesJson TEXT',
    'ALTER TABLE denuncias ADD COLUMN aiEncuadreLegal TEXT',
    'ALTER TABLE personal ADD COLUMN cumpleanos TEXT',
    'ALTER TABLE personal ADD COLUMN esPeritoFirmante INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE expedientes ADD COLUMN dependenciaSolicitante TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN color TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN estadoFisico TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN resultadoDetalle TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN operador TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN peritoFirmante TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN stant TEXT',
    "ALTER TABLE elementos_peritados ADD COLUMN custodiaEstado TEXT DEFAULT 'SIN_ASIGNAR'",
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaUsuarioId INTEGER',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaUsuarioNombre TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaPendienteParaUserId INTEGER',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaPendienteParaNombre TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaDesde TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaDepositoUbicacion TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaDepositoFecha TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaUltimoMotivo TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaDestinoExterno TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaNotaOficio TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaRecibeNombre TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaCargoAceptadoAt TEXT',
    'ALTER TABLE elementos_peritados ADD COLUMN custodiaCargoAceptadoPor TEXT',
    'ALTER TABLE users ADD COLUMN canConfigurePlazos INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE custom_roles ADD COLUMN canConfigurePlazos INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE users ADD COLUMN canManageSeguimientoExpedientes INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE custom_roles ADD COLUMN canManageSeguimientoExpedientes INTEGER NOT NULL DEFAULT 0'
  ];
  for (const sql of granularCols) {
    try { db.exec(sql); } catch {}
  }

  // Create indexes on columns that may have been added via ALTER TABLE above
  try {
    db.exec('CREATE INDEX IF NOT EXISTS idx_elementos_custodia ON elementos_peritados(custodiaEstado);');
  } catch {}

  // Ensure administrators and superusers have proper flags
  try {
    db.prepare("UPDATE users SET canAdminModules = 1, canCreate = 1, canEdit = 1, readOnly = 0, canExport = 1, canResetCounters = 1 WHERE rol = 'Administrador' OR rol = 'superusuario'").run();
    db.prepare("UPDATE custom_roles SET canAdminModules = 1, canCreate = 1, canEdit = 1, readOnly = 0, canExport = 1, canResetCounters = 1 WHERE nombre = 'Administrador' OR nombre = 'superusuario'").run();
    db.prepare("UPDATE users SET canChangeUserPasswords = 1, canManageUser2FA = 1, canConfigurePlazos = 1 WHERE rol = 'superusuario'").run();
    db.prepare("UPDATE custom_roles SET canChangeUserPasswords = 1, canManageUser2FA = 1, canConfigurePlazos = 1 WHERE nombre = 'superusuario'").run();
    const plazosMig = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'plazos_perm_migration_v1'").get();
    if (!plazosMig) {
      db.prepare("UPDATE users SET canConfigurePlazos = 1 WHERE rol = 'Administrador'").run();
      db.prepare("UPDATE custom_roles SET canConfigurePlazos = 1 WHERE nombre = 'Administrador'").run();
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('plazos_perm_migration_v1', ?)").run(
        JSON.stringify({ at: new Date().toISOString() })
      );
    }
  } catch {}

  // Seed / ensure all standard & extended roles exist idempotently
  const defaultRoles = [
    {
      nombre: 'Solo Lectura',
      descripcion: 'Consulta visual de módulos autorizados sin permisos de carga, edición ni eliminación',
      canCreate: 0,
      canEdit: 0,
      canDelete: 0,
      readOnly: 1,
      canExport: 1,
      canResetCounters: 0,
      allowedModules: JSON.stringify(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']),
      allDelegacionesAccess: 0,
      canAdminModules: 0,
      isSystem: 1
    },
    {
      nombre: 'Cargador de Datos',
      descripcion: 'Alta de nuevos registros operativos (expedientes, elementos, folios) sin editar ni eliminar',
      canCreate: 1,
      canEdit: 0,
      canDelete: 0,
      readOnly: 0,
      canExport: 1,
      canResetCounters: 0,
      allowedModules: JSON.stringify(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']),
      allDelegacionesAccess: 0,
      canAdminModules: 0,
      isSystem: 1
    },
    {
      nombre: 'Operador',
      descripcion: 'Carga y modificación de datos operativos, registro de expedientes, elementos, personal y consultas',
      canCreate: 1,
      canEdit: 1,
      canDelete: 0,
      readOnly: 0,
      canExport: 1,
      canResetCounters: 0,
      allowedModules: JSON.stringify(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']),
      allDelegacionesAccess: 0,
      canAdminModules: 0,
      isSystem: 1
    },
    {
      nombre: 'Perito Forense',
      descripcion: 'Especialista de laboratorio con carga y edición de pericias, elementos informáticos, informes y numerario',
      canCreate: 1,
      canEdit: 1,
      canDelete: 0,
      readOnly: 0,
      canExport: 1,
      canResetCounters: 0,
      allowedModules: JSON.stringify(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi']),
      allDelegacionesAccess: 0,
      canAdminModules: 0,
      isSystem: 0
    },
    {
      nombre: 'Jefe de Turno',
      descripcion: 'Supervisión de guardia, asignación de folios, elementos peritados y reinicio controlado de series',
      canCreate: 1,
      canEdit: 1,
      canDelete: 0,
      readOnly: 0,
      canExport: 1,
      canResetCounters: 1,
      allowedModules: JSON.stringify(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']),
      allDelegacionesAccess: 0,
      canAdminModules: 0,
      isSystem: 0
    },
    {
      nombre: 'Auditor',
      descripcion: 'Supervisión institucional en modo solo lectura y exportación de reportes',
      canCreate: 0,
      canEdit: 0,
      canDelete: 0,
      readOnly: 1,
      canExport: 1,
      canResetCounters: 0,
      allowedModules: JSON.stringify(['dashboard', 'tareas', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']),
      allDelegacionesAccess: 1,
      canAdminModules: 0,
      isSystem: 0
    },
    {
      nombre: 'Encargado de Seguimiento',
      descripcion: 'Administra el seguimiento integral de todos los expedientes mediante menú contextual (botón derecho): etapas, novedades, prioridades, controles y alertas.',
      canCreate: 1,
      canEdit: 1,
      canDelete: 0,
      readOnly: 0,
      canExport: 1,
      canResetCounters: 0,
      canManageSeguimientoExpedientes: 1,
      allowedModules: JSON.stringify(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi']),
      allDelegacionesAccess: 0,
      canAdminModules: 0,
      isSystem: 1
    },
    {
      nombre: 'Administrador',
      descripcion: 'Gestión completa de la División Informática Forense, reportes, usuarios y eliminación de registros',
      canCreate: 1,
      canEdit: 1,
      canDelete: 1,
      readOnly: 0,
      canExport: 1,
      canResetCounters: 1,
      canConfigurePlazos: 1,
      canManageSeguimientoExpedientes: 1,
      allowedModules: JSON.stringify(['dashboard', 'tareas', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal', 'membrete', 'catalogos', 'respaldos', 'usuarios', 'roles']),
      allDelegacionesAccess: 0,
      canAdminModules: 1,
      isSystem: 1
    },
    {
      nombre: 'superusuario',
      descripcion: 'Acceso irrestricto total al sistema, auditoría de acciones, roles, permisos y orden de módulos',
      canCreate: 1,
      canEdit: 1,
      canDelete: 1,
      readOnly: 0,
      canExport: 1,
      canResetCounters: 1,
      canConfigurePlazos: 1,
      canManageSeguimientoExpedientes: 1,
      allowedModules: JSON.stringify(['dashboard', 'tareas', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal', 'membrete', 'catalogos', 'respaldos', 'usuarios', 'roles', 'modulos', 'auditoria']),
      allDelegacionesAccess: 1,
      canAdminModules: 1,
      isSystem: 1
    }
  ];

  const insertRole = db.prepare(`
    INSERT OR IGNORE INTO custom_roles (nombre, descripcion, canCreate, canEdit, canDelete, readOnly, canExport, canResetCounters, canConfigurePlazos, canManageSeguimientoExpedientes, allowedModules, allDelegacionesAccess, canAdminModules, isSystem, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `);
  for (const r of defaultRoles) {
    insertRole.run(
      r.nombre,
      r.descripcion,
      r.canCreate,
      r.canEdit,
      r.canDelete,
      r.readOnly,
      r.canExport,
      r.canResetCounters,
      (r as any).canConfigurePlazos ? 1 : 0,
      (r as any).canManageSeguimientoExpedientes ? 1 : 0,
      r.allowedModules,
      r.allDelegacionesAccess,
      r.canAdminModules,
      r.isSystem
    );
  }

  // Seed default single division (División Informática Forense) if empty
  const countDel = db.prepare('SELECT count(*) as count FROM delegaciones').get() as { count: number };
  if (countDel.count === 0) {
    const defaultDelegaciones: SisPolDelegacion[] = [
      { id: 1, codigo: 'DIF', nombre: 'División Informática Forense', ciudad: 'Formosa Capital' }
    ];

    const insertDel = db.prepare('INSERT INTO delegaciones (id, codigo, nombre, ciudad) VALUES (?, ?, ?, ?)');
    for (const d of defaultDelegaciones) {
      insertDel.run(d.id, d.codigo, d.nombre, d.ciudad);
    }
  }

  // Seed default users if empty
  const countUsers = db.prepare('SELECT count(*) as count FROM users').get() as { count: number };
  if (countUsers.count === 0) {
    const allModules = [
      'dashboard', 'tareas', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi',
      'personal',
      'membrete', 'catalogos', 'respaldos', 'usuarios', 'roles', 'modulos', 'auditoria'
    ];

    const defaultUsers: SisPolUser[] = [
      {
        id: 1,
        nombreApellido: 'Jefatura División Informática Forense',
        email: 'superadmin.dif@formosa.gov.ar',
        username: 'superadmin',
        password: 'admin123',
        rol: 'superusuario',
        delegacionId: 1,
        canDelete: true,
        allowedModules: allModules,
        allowedDelegacionIds: [1],
        canAdminModules: true
      }
    ];

    const insertUser = db.prepare(`
      INSERT INTO users (id, username, email, password, nombreApellido, rol, delegacionId, canDelete, allowedModules, allowedDelegacionIds, canAdminModules)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const u of defaultUsers) {
      const isSuper = u.rol === 'superusuario';
      insertUser.run(
        u.id,
        u.username,
        u.email,
        isSuper ? hashPassword(u.password || 'admin123') : '',
        u.nombreApellido,
        u.rol,
        u.delegacionId,
        u.canDelete ? 1 : 0,
        JSON.stringify(u.allowedModules),
        JSON.stringify(u.allowedDelegacionIds || [u.delegacionId]),
        u.canAdminModules ? 1 : 0
      );
    }
  }

  // Seed default institutional configs if empty
  const countConfigs = db.prepare('SELECT count(*) as count FROM institutional_configs').get() as { count: number };
  if (countConfigs.count === 0) {
    const insertConfig = db.prepare('INSERT INTO institutional_configs (delegacionId, configJson) VALUES (?, ?)');
    insertConfig.run(1, JSON.stringify(initialInstitutionalConfig));
  }

  // Seed default catalogs if empty
  const countCats = db.prepare('SELECT count(*) as count FROM dynamic_catalogs').get() as { count: number };
  if (countCats.count === 0) {
    const insertCat = db.prepare('INSERT INTO dynamic_catalogs (category, value, delegacionId) VALUES (?, ?, ?)');
    for (const c of initialCatalogsList) {
      insertCat.run(c.category, c.value, c.delegacionId || null);
    }
  }

  // One-time idempotent cleanup: remove all users except 'superadmin' so administrator creates them manually
  try {
    const cleanupDone = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'cleanup_only_superadmin_user_v1'").get();
    if (!cleanupDone) {
      const superExists = db.prepare("SELECT id FROM users WHERE LOWER(username) = 'superadmin'").get();
      if (!superExists) {
        const allModules = [
          'dashboard', 'tareas', 'expedientes', 'elementos', 'numerario', 'ppi',
          'personal', 'membrete', 'catalogos', 'respaldos', 'usuarios', 'modulos', 'auditoria'
        ];
        db.prepare(`
          INSERT INTO users (username, email, password, nombreApellido, rol, delegacionId, canDelete, allowedModules, allowedDelegacionIds, canAdminModules)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          'superadmin',
          'superadmin.dgpc@formosa.gov.ar',
          hashPassword('admin123'),
          'Superintendente Forense D.G.P.C.',
          'superusuario',
          1,
          1,
          JSON.stringify(allModules),
          JSON.stringify([1, 2, 3, 4, 5]),
          1
        );
      }

      db.prepare("DELETE FROM users WHERE LOWER(username) != 'superadmin'").run();
      db.prepare('DELETE FROM sessions WHERE userId NOT IN (SELECT id FROM users)').run();
      db.prepare('DELETE FROM two_factor_challenges WHERE userId NOT IN (SELECT id FROM users)').run();
      db.prepare('DELETE FROM trusted_devices WHERE userId NOT IN (SELECT id FROM users)').run();
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('cleanup_only_superadmin_user_v1', ?)").run(
        JSON.stringify({ at: new Date().toISOString() })
      );
    }
  } catch (err) {
    console.warn('[Superadmin-only user cleanup warning]:', err);
  }

  // One-time idempotent migration to grant 'denuncias' to existing roles & users with 'expedientes' (or admins)
  try {
    const migrationDone = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_denuncias_module_v1'").get();
    if (!migrationDone) {
      const rolesRows = db.prepare('SELECT id, nombre, allowedModules FROM custom_roles').all() as { id: number; nombre: string; allowedModules: string }[];
      const updRoleMods = db.prepare('UPDATE custom_roles SET allowedModules = ? WHERE id = ?');
      for (const r of rolesRows) {
        try {
          const mods = JSON.parse(r.allowedModules || '[]');
          if (Array.isArray(mods) && !mods.includes('denuncias') && (mods.includes('expedientes') || r.nombre === 'superusuario' || r.nombre === 'Administrador')) {
            const expIdx = mods.indexOf('expedientes');
            if (expIdx >= 0) mods.splice(expIdx + 1, 0, 'denuncias');
            else mods.push('denuncias');
            updRoleMods.run(JSON.stringify(mods), r.id);
          }
        } catch {}
      }

      const userRows = db.prepare('SELECT id, rol, allowedModules FROM users').all() as { id: number; rol: string; allowedModules: string }[];
      const updUserMods = db.prepare('UPDATE users SET allowedModules = ? WHERE id = ?');
      for (const u of userRows) {
        try {
          const mods = JSON.parse(u.allowedModules || '[]');
          if (Array.isArray(mods) && !mods.includes('denuncias') && (mods.includes('expedientes') || u.rol === 'superusuario' || u.rol === 'Administrador')) {
            const expIdx = mods.indexOf('expedientes');
            if (expIdx >= 0) mods.splice(expIdx + 1, 0, 'denuncias');
            else mods.push('denuncias');
            updUserMods.run(JSON.stringify(mods), u.id);
          }
        } catch {}
      }

      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_denuncias_module_v1', ?)").run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[Denuncias module migration warning]:', err);
  }

  // Transparently migrate any legacy plaintext passwords across all user roles
  try {
    const allUsersWithPw = db.prepare("SELECT id, password FROM users WHERE password != ''").all() as { id: number; password: string }[];
    const updatePw = db.prepare('UPDATE users SET password = ? WHERE id = ?');
    for (const u of allUsersWithPw) {
      if (u.password && !String(u.password).startsWith('scrypt$')) {
        updatePw.run(hashPassword(String(u.password)), u.id);
      }
    }
  } catch (err) {
    console.warn('[Password Migration Warning]:', err);
  }

  // One-time idempotent seed for default 'Delitos' catalog (Estafa, Defraudación)
  try {
    const delitosSeeded = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'seed_default_delitos_catalog_v1'").get();
    if (!delitosSeeded) {
      const existingDelitos = db.prepare("SELECT count(*) as count FROM dynamic_catalogs WHERE category = 'Delitos'").get() as { count: number };
      if (existingDelitos.count === 0) {
        const insCat = db.prepare('INSERT INTO dynamic_catalogs (category, value, delegacionId) VALUES (?, ?, NULL)');
        insCat.run('Delitos', 'Estafa');
        insCat.run('Delitos', 'Defraudación');
      }
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('seed_default_delitos_catalog_v1', ?)").run(
        JSON.stringify({ at: new Date().toISOString() })
      );
    }
  } catch (err) {
    console.warn('[Delitos Catalog Seed Warning]:', err);
  }

  // One-time idempotent migration for 'Requerimiento' catalog to the 4 canonical options
  try {
    const reqMigrated = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_requerimientos_catalog_v1'").get();
    if (!reqMigrated) {
      const legacyDefaultReqs = [
        'Descarga Fílmica / Registro Fílmico',
        'Resguardo de Evidencia Digital',
        'Resguardo c/ Escalamiento',
        'Escalamiento / Peritaje',
        'Extracción Forense de Dispositivos',
        'Peritaje Balístico / Armas',
        'Inspección Ocular y Croquis',
        'Cuestiones de Familia / Exclusión de Hogar',
        'Captura y Detención',
        'Embargo Operativo',
        'Notificación de Cargo',
        'Averiguación de Paradero',
        'Citación / Testimonial',
        'Allanamiento y Secuestro'
      ];
      const delLegacy = db.prepare("DELETE FROM dynamic_catalogs WHERE category = 'Requerimiento' AND value = ?");
      for (const oldVal of legacyDefaultReqs) {
        delLegacy.run(oldVal);
      }
      const canonicalReqs = [
        'Escalamiento de Datos',
        'Descarga de Filmaciones',
        'Resguardo de Evidencia',
        'Resguardo de Evidencia C/ Escalamiento'
      ];
      const checkReq = db.prepare("SELECT id FROM dynamic_catalogs WHERE category = 'Requerimiento' AND LOWER(TRIM(value)) = LOWER(?)");
      const insReq = db.prepare("INSERT INTO dynamic_catalogs (category, value, delegacionId) VALUES ('Requerimiento', ?, NULL)");
      for (const reqVal of canonicalReqs) {
        if (!checkReq.get(reqVal)) {
          insReq.run(reqVal);
        }
      }
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_requerimientos_catalog_v1', ?)").run(
        JSON.stringify({ at: new Date().toISOString() })
      );
    }
  } catch (err) {
    console.warn('[Requerimientos Catalog Migration Warning]:', err);
  }

  // One-time idempotent migration for 'Oficio' catalog to the 7 canonical options
  try {
    const oficioMigrated = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_oficios_catalog_v1'").get();
    if (!oficioMigrated) {
      const legacyDefaultOficios = [
        'Oficio Judicial',
        'Cédula de Notificación',
        'Mandamiento de Allanamiento',
        'Requerimiento Fiscal Urgente',
        'Orden de Detención',
        'Oficio Preliminar / Sin Oficio',
        'Radiomensaje Policial'
      ];
      const delLegacyOficio = db.prepare("DELETE FROM dynamic_catalogs WHERE category = 'Oficio' AND value = ?");
      for (const oldVal of legacyDefaultOficios) {
        delLegacyOficio.run(oldVal);
      }
      const canonicalOficios = [
        'Oficio J',
        'Oficio V',
        'Nota',
        'Nota V',
        'Memorandum',
        'Dictamen',
        'Proveido'
      ];
      const checkOficio = db.prepare("SELECT id FROM dynamic_catalogs WHERE category = 'Oficio' AND LOWER(TRIM(value)) = LOWER(?)");
      const insOficio = db.prepare("INSERT INTO dynamic_catalogs (category, value, delegacionId) VALUES ('Oficio', ?, NULL)");
      for (const oficioVal of canonicalOficios) {
        if (!checkOficio.get(oficioVal)) {
          insOficio.run(oficioVal);
        }
      }
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_oficios_catalog_v1', ?)").run(
        JSON.stringify({ at: new Date().toISOString() })
      );
    }
  } catch (err) {
    console.warn('[Oficios Catalog Migration Warning]:', err);
  }

  // Seed default series numerario if empty
  const countSeries = db.prepare('SELECT count(*) as count FROM series_numerario').get() as { count: number };
  if (countSeries.count === 0) {
    const insertSerie = db.prepare(`
      INSERT INTO series_numerario (nombre, prefijo, anio, limiteFolios, columnas, color, delegacionId)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const defaultSeries = [
      { nombre: 'Oficios Jefatura', prefijo: 'OF-JEF', anio: 2026, limiteFolios: 1000, columnas: 20, color: 'blue' },
      { nombre: 'Oficios Vicedirección', prefijo: 'OF-VIC', anio: 2026, limiteFolios: 1000, columnas: 20, color: 'indigo' },
      { nombre: 'Memorándums', prefijo: 'MEMO', anio: 2026, limiteFolios: 1000, columnas: 20, color: 'emerald' },
      { nombre: 'Circulares', prefijo: 'CIRC', anio: 2026, limiteFolios: 1000, columnas: 20, color: 'amber' },
      { nombre: 'Dictámenes Técnicos Forenses', prefijo: 'DICT-TEC', anio: 2026, limiteFolios: 1000, columnas: 20, color: 'purple' }
    ];

    for (const s of defaultSeries) {
      insertSerie.run(s.nombre, s.prefijo, s.anio, s.limiteFolios, s.columnas, s.color, 1);
    }
  }

  // One-time idempotent migration for División Informática Forense (D.I.F.)
  try {
    const difMigrated = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'dif_system_migration_v1'").get();
    if (!difMigrated) {
      const removedModules = new Set(['moviles', 'recargos', 'charlas', 'denuncias']);
      const cleanModsArray = (raw: string | null | undefined, ensureElementos: boolean): string[] => {
        const parsed = (() => {
          try { return JSON.parse(raw || '[]'); } catch { return []; }
        })();
        const list = Array.isArray(parsed) ? parsed.filter((m) => !removedModules.has(m)) : [];
        if (ensureElementos && !list.includes('elementos')) {
          const expIdx = list.indexOf('expedientes');
          if (expIdx >= 0) list.splice(expIdx + 1, 0, 'elementos');
          else list.push('elementos');
        }
        return list;
      };

      const roleRows = db.prepare('SELECT id, nombre, allowedModules FROM custom_roles').all() as { id: number; nombre: string; allowedModules: string }[];
      const updRole = db.prepare('UPDATE custom_roles SET allowedModules = ? WHERE id = ?');
      for (const r of roleRows) {
        const hasExp = (r.allowedModules || '').includes('expedientes') || r.nombre === 'Administrador' || r.nombre === 'superusuario';
        updRole.run(JSON.stringify(cleanModsArray(r.allowedModules, hasExp)), r.id);
      }

      const userRows = db.prepare('SELECT id, rol, allowedModules FROM users').all() as { id: number; rol: string; allowedModules: string }[];
      const updUser = db.prepare('UPDATE users SET allowedModules = ?, delegacionId = 1, allowedDelegacionIds = ? WHERE id = ?');
      for (const u of userRows) {
        const hasExp = (u.allowedModules || '').includes('expedientes') || u.rol === 'Administrador' || u.rol === 'superusuario';
        updUser.run(JSON.stringify(cleanModsArray(u.allowedModules, hasExp)), JSON.stringify([1]), u.id);
      }

      const navRow = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
      if (navRow?.valueJson) {
        try {
          const navList = JSON.parse(navRow.valueJson);
          if (Array.isArray(navList)) {
            const filtered = navList.filter((m: any) => !removedModules.has(m?.id));
            if (!filtered.some((m: any) => m?.id === 'elementos')) {
              const expIdx = filtered.findIndex((m: any) => m?.id === 'expedientes');
              const elemMod = { id: 'elementos', label: 'Elementos Peritados', iconName: 'Cpu', order: expIdx >= 0 ? expIdx + 2 : 3, enabled: true };
              if (expIdx >= 0) filtered.splice(expIdx + 1, 0, elemMod);
              else filtered.push(elemMod);
            }
            const normalized = filtered.map((m: any, idx: number) => ({ ...m, order: idx + 1 }));
            db.prepare("UPDATE app_settings SET valueJson = ? WHERE key = 'nav_modules'").run(JSON.stringify(normalized));
          }
        } catch {}
      }

      // Single division D.I.F.
      db.prepare('UPDATE delegaciones SET codigo = ?, nombre = ?, ciudad = ? WHERE id = 1')
        .run('DIF', 'División Informática Forense', 'Formosa Capital');

      // Refresh institutional_configs[1] if still using old Laguna Blanca / Cibercrimen / logo-sisdic defaults
      const cfgRow = db.prepare('SELECT configJson FROM institutional_configs WHERE delegacionId = 1').get() as { configJson: string } | undefined;
      if (cfgRow?.configJson) {
        if (
          cfgRow.configJson.includes('Laguna Blanca') ||
          cfgRow.configJson.includes('CIBERCRIMEN') ||
          cfgRow.configJson.includes('DPC-LB') ||
          cfgRow.configJson.includes('/logo-sisdic.png')
        ) {
          db.prepare('UPDATE institutional_configs SET configJson = ? WHERE delegacionId = 1')
            .run(JSON.stringify(initialInstitutionalConfig));
        }
      } else {
        db.prepare('INSERT OR REPLACE INTO institutional_configs (delegacionId, configJson) VALUES (1, ?)')
          .run(JSON.stringify(initialInstitutionalConfig));
      }

      // Clean obsolete catalog categories and seed forensic element catalogs
      const delCat = db.prepare('DELETE FROM dynamic_catalogs WHERE category = ?');
      for (const oldCat of ['Delitos', 'Tipos de Recargo', 'Tipo Movil', 'Marca Movil', 'Modelo Movil', 'Aseguradoras']) {
        delCat.run(oldCat);
      }
      const checkCat = db.prepare('SELECT id FROM dynamic_catalogs WHERE category = ? AND LOWER(TRIM(value)) = LOWER(?)');
      const insCat = db.prepare('INSERT INTO dynamic_catalogs (category, value, delegacionId) VALUES (?, ?, NULL)');
      for (const c of initialCatalogsList) {
        if (['ElementoTipo', 'MarcaElemento', 'TareaPericial'].includes(c.category)) {
          if (!checkCat.get(c.category, c.value)) {
            insCat.run(c.category, c.value);
          }
        }
      }

      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('dif_system_migration_v1', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration Warning]:', err);
  }

  // One-time idempotent migration v2: remove Personas & Licencias modules, prune obsolete catalogs, add deadline defaults
  try {
    const difMigratedV2 = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'dif_system_migration_v2'").get();
    if (!difMigratedV2) {
      const removedModulesV2 = new Set(['moviles', 'recargos', 'charlas', 'denuncias', 'personas', 'licencias']);
      const cleanModsV2 = (raw: string | null | undefined): string[] => {
        const parsed = (() => {
          try { return JSON.parse(raw || '[]'); } catch { return []; }
        })();
        return Array.isArray(parsed) ? parsed.filter((m) => !removedModulesV2.has(m)) : [];
      };

      const roleRows = db.prepare('SELECT id, allowedModules FROM custom_roles').all() as { id: number; allowedModules: string }[];
      const updRole = db.prepare('UPDATE custom_roles SET allowedModules = ? WHERE id = ?');
      for (const r of roleRows) {
        updRole.run(JSON.stringify(cleanModsV2(r.allowedModules)), r.id);
      }

      const userRows = db.prepare('SELECT id, allowedModules FROM users').all() as { id: number; allowedModules: string }[];
      const updUser = db.prepare('UPDATE users SET allowedModules = ? WHERE id = ?');
      for (const u of userRows) {
        updUser.run(JSON.stringify(cleanModsV2(u.allowedModules)), u.id);
      }

      const navRow = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
      if (navRow?.valueJson) {
        try {
          const navList = JSON.parse(navRow.valueJson);
          if (Array.isArray(navList)) {
            const filtered = navList.filter((m: any) => !removedModulesV2.has(m?.id));
            const normalized = filtered.map((m: any, idx: number) => ({ ...m, order: idx + 1 }));
            db.prepare("UPDATE app_settings SET valueJson = ? WHERE key = 'nav_modules'").run(JSON.stringify(normalized));
          }
        } catch {}
      }

      // Prune obsolete catalog categories & ensure active ones exist
      const delCat = db.prepare('DELETE FROM dynamic_catalogs WHERE category = ?');
      for (const oldCat of [
        'Dependencias', 'Grupos', 'Localidades', 'Arma Marcas', 'Arma Modelo',
        'Chaleco Tallas', 'Delitos', 'Tipos de Recargo', 'Tipo Movil', 'Marca Movil',
        'Modelo Movil', 'Aseguradoras'
      ]) {
        delCat.run(oldCat);
      }
      const checkCat = db.prepare('SELECT id FROM dynamic_catalogs WHERE category = ? AND LOWER(TRIM(value)) = LOWER(?)');
      const insCat = db.prepare('INSERT INTO dynamic_catalogs (category, value, delegacionId) VALUES (?, ?, NULL)');
      for (const c of initialCatalogsList) {
        if (!checkCat.get(c.category, c.value)) {
          insCat.run(c.category, c.value);
        }
      }

      // Ensure diasParaInforme & diasAlertaProximo defaults on institutional_configs[1]
      const cfgRow = db.prepare('SELECT configJson FROM institutional_configs WHERE delegacionId = 1').get() as { configJson: string } | undefined;
      if (cfgRow?.configJson) {
        try {
          const parsedCfg = JSON.parse(cfgRow.configJson);
          let dirty = false;
          if (parsedCfg.diasParaInforme === undefined) {
            parsedCfg.diasParaInforme = 10;
            dirty = true;
          }
          if (parsedCfg.diasAlertaProximo === undefined) {
            parsedCfg.diasAlertaProximo = 3;
            dirty = true;
          }
          if (dirty) {
            db.prepare('UPDATE institutional_configs SET configJson = ? WHERE delegacionId = 1').run(JSON.stringify(parsedCfg));
          }
        } catch {}
      }

      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('dif_system_migration_v2', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v2 Warning]:', err);
  }

  // One-time idempotent migration v3: update S.I.S.D.I.C. -> S.I.S.D.I.F. in stored institutional_configs
  try {
    const difMigratedV3 = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'dif_system_migration_v3'").get();
    if (!difMigratedV3) {
      const cfgRows = db.prepare('SELECT delegacionId, configJson FROM institutional_configs').all() as { delegacionId: number; configJson: string }[];
      const updCfg = db.prepare('UPDATE institutional_configs SET configJson = ? WHERE delegacionId = ?');
      for (const row of cfgRows) {
        if (row.configJson && /S\.I\.S\.D\.I\.C\.|SISDIC/i.test(row.configJson)) {
          const updatedJson = row.configJson
            .replace(/S\.I\.S\.D\.I\.C\./g, 'S.I.S.D.I.F.')
            .replace(/SISDIC/g, 'SISDIF');
          updCfg.run(updatedJson, row.delegacionId);
        }
      }
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('dif_system_migration_v3', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v3 Warning]:', err);
  }

  // One-time idempotent migration v4: ensure 'Pericia Informática' exists in Requerimiento catalog
  try {
    const reqPericiaV4 = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'dif_requerimiento_pericia_v4'").get();
    if (!reqPericiaV4) {
      const existsPericia = db
        .prepare("SELECT id FROM dynamic_catalogs WHERE category = 'Requerimiento' AND LOWER(TRIM(value)) IN ('pericia informática', 'pericia informatica')")
        .get();
      if (!existsPericia) {
        db.prepare("INSERT INTO dynamic_catalogs (category, value, delegacionId) VALUES ('Requerimiento', 'Pericia Informática', NULL)").run();
      }
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('dif_requerimiento_pericia_v4', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v4 Warning]:', err);
  }

  // One-time idempotent migration v5: add 'calendario' module to roles, users, and nav_modules
  try {
    const calMigrated = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_calendario_module_v1'").get();
    if (!calMigrated) {
      const addCalModule = (raw: string | null | undefined): string[] => {
        const parsed = (() => {
          try { return JSON.parse(raw || '[]'); } catch { return []; }
        })();
        const list: string[] = Array.isArray(parsed) ? [...parsed] : [];
        if (!list.includes('calendario')) {
          const elemIdx = list.indexOf('elementos');
          const expIdx = list.indexOf('expedientes');
          const insertIdx = elemIdx >= 0 ? elemIdx + 1 : expIdx >= 0 ? expIdx + 1 : list.length;
          list.splice(insertIdx, 0, 'calendario');
        }
        return list;
      };

      const roleRows = db.prepare('SELECT id, allowedModules FROM custom_roles').all() as { id: number; allowedModules: string }[];
      const updRole = db.prepare('UPDATE custom_roles SET allowedModules = ? WHERE id = ?');
      for (const r of roleRows) {
        updRole.run(JSON.stringify(addCalModule(r.allowedModules)), r.id);
      }

      const userRows = db.prepare('SELECT id, allowedModules FROM users').all() as { id: number; allowedModules: string }[];
      const updUser = db.prepare('UPDATE users SET allowedModules = ? WHERE id = ?');
      for (const u of userRows) {
        updUser.run(JSON.stringify(addCalModule(u.allowedModules)), u.id);
      }

      const navRow = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
      if (navRow?.valueJson) {
        try {
          const navList = JSON.parse(navRow.valueJson);
          if (Array.isArray(navList) && !navList.some((m: any) => m?.id === 'calendario')) {
            const elemIdx = navList.findIndex((m: any) => m?.id === 'elementos');
            const expIdx = navList.findIndex((m: any) => m?.id === 'expedientes');
            const insertIdx = elemIdx >= 0 ? elemIdx + 1 : expIdx >= 0 ? expIdx + 1 : navList.length;
            navList.splice(insertIdx, 0, {
              id: 'calendario',
              label: 'Calendario',
              iconName: 'Calendar',
              order: insertIdx + 1,
              enabled: true,
              parentModuleId: null
            });
            const normalized = navList.map((m: any, idx: number) => ({ ...m, order: idx + 1 }));
            db.prepare("UPDATE app_settings SET valueJson = ? WHERE key = 'nav_modules'").run(JSON.stringify(normalized));
          }
        } catch {}
      }

      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_calendario_module_v1', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v5 Calendario Warning]:', err);
  }

  // One-time idempotent migration v6: add 'sin_oficio' module to roles, users, and nav_modules
  try {
    const sinOficioMigrated = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_sin_oficio_module_v1'").get();
    if (!sinOficioMigrated) {
      const addSinOficioModule = (raw: string | null | undefined): string[] => {
        const parsed = (() => {
          try { return JSON.parse(raw || '[]'); } catch { return []; }
        })();
        const list: string[] = Array.isArray(parsed) ? [...parsed] : [];
        if (!list.includes('sin_oficio')) {
          const expIdx = list.indexOf('expedientes');
          const insertIdx = expIdx >= 0 ? expIdx + 1 : list.length;
          list.splice(insertIdx, 0, 'sin_oficio');
        }
        return list;
      };

      const roleRows = db.prepare('SELECT id, allowedModules FROM custom_roles').all() as { id: number; allowedModules: string }[];
      const updRole = db.prepare('UPDATE custom_roles SET allowedModules = ? WHERE id = ?');
      for (const r of roleRows) {
        updRole.run(JSON.stringify(addSinOficioModule(r.allowedModules)), r.id);
      }

      const userRows = db.prepare('SELECT id, allowedModules FROM users').all() as { id: number; allowedModules: string }[];
      const updUser = db.prepare('UPDATE users SET allowedModules = ? WHERE id = ?');
      for (const u of userRows) {
        updUser.run(JSON.stringify(addSinOficioModule(u.allowedModules)), u.id);
      }

      const navRow = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
      if (navRow?.valueJson) {
        try {
          const navList = JSON.parse(navRow.valueJson);
          if (Array.isArray(navList) && !navList.some((m: any) => m?.id === 'sin_oficio')) {
            const expIdx = navList.findIndex((m: any) => m?.id === 'expedientes');
            const insertIdx = expIdx >= 0 ? expIdx + 1 : navList.length;
            navList.splice(insertIdx, 0, {
              id: 'sin_oficio',
              label: 'Causas sin Oficio',
              iconName: 'AlertTriangle',
              order: insertIdx + 1,
              enabled: true,
              parentModuleId: null
            });
            const normalized = navList.map((m: any, idx: number) => ({ ...m, order: idx + 1 }));
            db.prepare("UPDATE app_settings SET valueJson = ? WHERE key = 'nav_modules'").run(JSON.stringify(normalized));
          }
        } catch {}
      }

      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_sin_oficio_module_v1', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v6 Sin Oficio Warning]:', err);
  }

  // One-time idempotent migration v7: add 'informes_tecnicos', 'roles' and seed 'Dependencia' catalog
  try {
    const v7Done = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_informes_roles_dependencia_v1'").get();
    if (!v7Done) {
      const addV7Modules = (raw: string | null | undefined, grantRoles: boolean): string[] => {
        const parsed = (() => {
          try { return JSON.parse(raw || '[]'); } catch { return []; }
        })();
        const list: string[] = Array.isArray(parsed) ? [...parsed] : [];
        if (!list.includes('informes_tecnicos')) {
          const elemIdx = list.indexOf('elementos');
          const expIdx = list.indexOf('expedientes');
          const insertIdx = elemIdx >= 0 ? elemIdx + 1 : expIdx >= 0 ? expIdx + 1 : list.length;
          list.splice(insertIdx, 0, 'informes_tecnicos');
        }
        if (grantRoles && !list.includes('roles')) {
          const usrIdx = list.indexOf('usuarios');
          if (usrIdx >= 0) list.splice(usrIdx + 1, 0, 'roles');
          else list.push('roles');
        }
        return list;
      };

      const roleRows = db.prepare('SELECT id, nombre, allowedModules FROM custom_roles').all() as { id: number; nombre: string; allowedModules: string }[];
      const updRole = db.prepare('UPDATE custom_roles SET allowedModules = ? WHERE id = ?');
      for (const r of roleRows) {
        const mods = (() => { try { return JSON.parse(r.allowedModules || '[]'); } catch { return []; } })();
        const shouldGrantRoles = r.nombre === 'superusuario' || r.nombre === 'Administrador' || (Array.isArray(mods) && mods.includes('usuarios'));
        updRole.run(JSON.stringify(addV7Modules(r.allowedModules, shouldGrantRoles)), r.id);
      }

      const userRows = db.prepare('SELECT id, rol, allowedModules FROM users').all() as { id: number; rol: string; allowedModules: string }[];
      const updUser = db.prepare('UPDATE users SET allowedModules = ? WHERE id = ?');
      for (const u of userRows) {
        const mods = (() => { try { return JSON.parse(u.allowedModules || '[]'); } catch { return []; } })();
        const shouldGrantRoles = u.rol === 'superusuario' || u.rol === 'Administrador' || (Array.isArray(mods) && mods.includes('usuarios'));
        updUser.run(JSON.stringify(addV7Modules(u.allowedModules, shouldGrantRoles)), u.id);
      }

      const navRow = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
      if (navRow?.valueJson) {
        try {
          const navList = JSON.parse(navRow.valueJson);
          if (Array.isArray(navList)) {
            if (!navList.some((m: any) => m?.id === 'informes_tecnicos')) {
              const elemIdx = navList.findIndex((m: any) => m?.id === 'elementos');
              const expIdx = navList.findIndex((m: any) => m?.id === 'expedientes');
              const insertIdx = elemIdx >= 0 ? elemIdx + 1 : expIdx >= 0 ? expIdx + 1 : navList.length;
              navList.splice(insertIdx, 0, {
                id: 'informes_tecnicos',
                label: 'Informes Técnicos',
                iconName: 'FileCheck2',
                order: insertIdx + 1,
                enabled: true,
                parentModuleId: null
              });
            }
            if (!navList.some((m: any) => m?.id === 'roles')) {
              const usrIdx = navList.findIndex((m: any) => m?.id === 'usuarios');
              const insertIdx = usrIdx >= 0 ? usrIdx + 1 : navList.length;
              navList.splice(insertIdx, 0, {
                id: 'roles',
                label: 'Roles',
                iconName: 'Shield',
                order: insertIdx + 1,
                enabled: true,
                parentModuleId: 'usuarios'
              });
            }
            const normalized = navList.map((m: any, idx: number) => ({ ...m, order: idx + 1 }));
            db.prepare("UPDATE app_settings SET valueJson = ? WHERE key = 'nav_modules'").run(JSON.stringify(normalized));
          }
        } catch {}
      }

      const existingDepCount = db.prepare("SELECT count(*) as count FROM dynamic_catalogs WHERE category = 'Dependencia'").get() as { count: number };
      if (existingDepCount.count === 0) {
        const depDefaults = initialCatalogsList.filter((c) => c.category === 'Dependencia');
        const insDep = db.prepare("INSERT INTO dynamic_catalogs (category, value, delegacionId) VALUES ('Dependencia', ?, NULL)");
        for (const d of depDefaults) {
          insDep.run(d.value);
        }
      }

      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_informes_roles_dependencia_v1', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v7 Informes/Roles/Dependencia Warning]:', err);
  }

  // One-time idempotent migration v8: add 'notificaciones' module to all roles, users & nav_modules
  try {
    const v8Done = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_notificaciones_custodia_v1'").get();
    if (!v8Done) {
      const addNotifModule = (raw: string | null | undefined): string[] => {
        const parsed = (() => {
          try { return JSON.parse(raw || '[]'); } catch { return []; }
        })();
        const list: string[] = Array.isArray(parsed) ? [...parsed] : [];
        if (!list.includes('notificaciones')) {
          const infIdx = list.indexOf('informes_tecnicos');
          const insertIdx = infIdx >= 0 ? infIdx + 1 : list.length;
          list.splice(insertIdx, 0, 'notificaciones');
        }
        return list;
      };

      const roleRows = db.prepare('SELECT id, allowedModules FROM custom_roles').all() as { id: number; allowedModules: string }[];
      const updRole = db.prepare('UPDATE custom_roles SET allowedModules = ? WHERE id = ?');
      for (const r of roleRows) {
        updRole.run(JSON.stringify(addNotifModule(r.allowedModules)), r.id);
      }

      const userRows = db.prepare('SELECT id, allowedModules FROM users').all() as { id: number; allowedModules: string }[];
      const updUser = db.prepare('UPDATE users SET allowedModules = ? WHERE id = ?');
      for (const u of userRows) {
        updUser.run(JSON.stringify(addNotifModule(u.allowedModules)), u.id);
      }

      const navRow = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
      if (navRow?.valueJson) {
        try {
          const navList = JSON.parse(navRow.valueJson);
          if (Array.isArray(navList) && !navList.some((m: any) => m?.id === 'notificaciones')) {
            const infIdx = navList.findIndex((m: any) => m?.id === 'informes_tecnicos');
            const insertIdx = infIdx >= 0 ? infIdx + 1 : navList.length;
            navList.splice(insertIdx, 0, {
              id: 'notificaciones',
              label: 'Notificaciones y Avisos',
              iconName: 'Bell',
              order: insertIdx + 1,
              enabled: true,
              parentModuleId: null
            });
            const normalized = navList.map((m: any, idx: number) => ({ ...m, order: idx + 1 }));
            db.prepare("UPDATE app_settings SET valueJson = ? WHERE key = 'nav_modules'").run(JSON.stringify(normalized));
          }
        } catch {}
      }

      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_notificaciones_custodia_v1', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v8 Notificaciones/Custodia Warning]:', err);
  }

  // One-time idempotent migration v9: add 'seguimiento_expedientes' module to all roles, users & nav_modules
  try {
    const v9Done = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_seguimiento_expedientes_v1'").get();
    if (!v9Done) {
      const addSegModule = (raw: string | null | undefined): string[] => {
        const parsed = (() => {
          try { return JSON.parse(raw || '[]'); } catch { return []; }
        })();
        const list: string[] = Array.isArray(parsed) ? [...parsed] : [];
        if (!list.includes('seguimiento_expedientes')) {
          const expIdx = list.indexOf('expedientes');
          const insertIdx = expIdx >= 0 ? expIdx + 1 : list.length;
          list.splice(insertIdx, 0, 'seguimiento_expedientes');
        }
        return list;
      };

      const roleRows = db.prepare('SELECT id, allowedModules FROM custom_roles').all() as { id: number; allowedModules: string }[];
      const updRole = db.prepare('UPDATE custom_roles SET allowedModules = ? WHERE id = ?');
      for (const r of roleRows) {
        updRole.run(JSON.stringify(addSegModule(r.allowedModules)), r.id);
      }

      const userRows = db.prepare('SELECT id, allowedModules FROM users').all() as { id: number; allowedModules: string }[];
      const updUser = db.prepare('UPDATE users SET allowedModules = ? WHERE id = ?');
      for (const u of userRows) {
        updUser.run(JSON.stringify(addSegModule(u.allowedModules)), u.id);
      }

      const navRow = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
      if (navRow?.valueJson) {
        try {
          const navList = JSON.parse(navRow.valueJson);
          if (Array.isArray(navList) && !navList.some((m: any) => m?.id === 'seguimiento_expedientes')) {
            const expIdx = navList.findIndex((m: any) => m?.id === 'expedientes');
            const insertIdx = expIdx >= 0 ? expIdx + 1 : navList.length;
            navList.splice(insertIdx, 0, {
              id: 'seguimiento_expedientes',
              label: 'Seguimiento de Expedientes',
              iconName: 'Route',
              order: insertIdx + 1,
              enabled: true,
              parentModuleId: null
            });
            const normalized = navList.map((m: any, idx: number) => ({ ...m, order: idx + 1 }));
            db.prepare("UPDATE app_settings SET valueJson = ? WHERE key = 'nav_modules'").run(JSON.stringify(normalized));
          }
        } catch {}
      }

      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_seguimiento_expedientes_v1', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v9 Seguimiento Expedientes Warning]:', err);
  }

  // One-time idempotent migration v10: ensure Encargado de Seguimiento role and canManageSeguimientoExpedientes flags
  try {
    const v10Done = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_seguimiento_role_v1'").get();
    if (!v10Done) {
      db.prepare("UPDATE users SET canManageSeguimientoExpedientes = 1 WHERE rol IN ('superusuario', 'Administrador', 'Encargado de Seguimiento')").run();
      db.prepare("UPDATE custom_roles SET canManageSeguimientoExpedientes = 1 WHERE nombre IN ('superusuario', 'Administrador', 'Encargado de Seguimiento')").run();
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_seguimiento_role_v1', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v10 Encargado Seguimiento Warning]:', err);
  }

  // One-time idempotent migration v11: add 'sala_secuestros' module to all roles, users & nav_modules
  try {
    const v11Done = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_sala_secuestros_v1'").get();
    if (!v11Done) {
      const addSalaModule = (raw: string | null | undefined): string[] => {
        const parsed = (() => {
          try { return JSON.parse(raw || '[]'); } catch { return []; }
        })();
        const list: string[] = Array.isArray(parsed) ? [...parsed] : [];
        if (!list.includes('sala_secuestros')) {
          const elemIdx = list.indexOf('elementos');
          const insertIdx = elemIdx >= 0 ? elemIdx + 1 : list.length;
          list.splice(insertIdx, 0, 'sala_secuestros');
        }
        return list;
      };

      const roleRows = db.prepare('SELECT id, allowedModules FROM custom_roles').all() as { id: number; allowedModules: string }[];
      const updRole = db.prepare('UPDATE custom_roles SET allowedModules = ? WHERE id = ?');
      for (const r of roleRows) {
        updRole.run(JSON.stringify(addSalaModule(r.allowedModules)), r.id);
      }

      const userRows = db.prepare('SELECT id, allowedModules FROM users').all() as { id: number; allowedModules: string }[];
      const updUser = db.prepare('UPDATE users SET allowedModules = ? WHERE id = ?');
      for (const u of userRows) {
        updUser.run(JSON.stringify(addSalaModule(u.allowedModules)), u.id);
      }

      const navRow = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
      if (navRow?.valueJson) {
        try {
          const navList = JSON.parse(navRow.valueJson);
          if (Array.isArray(navList) && !navList.some((m: any) => m?.id === 'sala_secuestros')) {
            const elemIdx = navList.findIndex((m: any) => m?.id === 'elementos');
            const insertIdx = elemIdx >= 0 ? elemIdx + 1 : navList.length;
            navList.splice(insertIdx, 0, {
              id: 'sala_secuestros',
              label: 'Sala de Secuestros',
              iconName: 'PackageCheck',
              order: insertIdx + 1,
              enabled: true,
              parentModuleId: null
            });
            const normalized = navList.map((m: any, idx: number) => ({ ...m, order: idx + 1 }));
            db.prepare("UPDATE app_settings SET valueJson = ? WHERE key = 'nav_modules'").run(JSON.stringify(normalized));
          }
        } catch {}
      }

      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_sala_secuestros_v1', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v11 Sala de Secuestros Warning]:', err);
  }

  // One-time idempotent migration v12: seed default Stands (Stand 1, Stand 2, Stand 3) in dynamic_catalogs
  try {
    const v12Done = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'migrated_sala_stands_v1'").get();
    if (!v12Done) {
      const existing = db.prepare("SELECT COUNT(*) as cnt FROM dynamic_catalogs WHERE category = 'SalaStand'").get() as { cnt: number };
      if (!existing || existing.cnt === 0) {
        const ins = db.prepare("INSERT INTO dynamic_catalogs (category, value, delegacionId) VALUES ('SalaStand', ?, NULL)");
        for (const standName of ['Stand 1', 'Stand 2', 'Stand 3']) {
          ins.run(standName);
        }
      }
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('migrated_sala_stands_v1', ?)")
        .run(JSON.stringify({ at: new Date().toISOString() }));
    }
  } catch (err) {
    console.warn('[D.I.F. Migration v12 Sala Stands Warning]:', err);
  }
}

// -------------------------------------------------------------
// Cryptographic, Session & Security Helpers
// -------------------------------------------------------------
const SESSION_COOKIE_NAME = 'sispol_sid';
const TRUSTED_DEVICE_COOKIE_NAME = 'sispol_td';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h absolute max
const SESSION_IDLE_MS = 45 * 60 * 1000; // 45m server idle expiry (UI logs out at 30m)
const TRUSTED_DEVICE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (1 week) of inactivity
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes for 2FA challenge
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000; // 15 minutes

let cachedSessionSecret: string | null = null;
function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) {
    return process.env.SESSION_SECRET;
  }
  if (cachedSessionSecret) return cachedSessionSecret;
  try {
    const row = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'session_secret'").get() as { valueJson: string } | undefined;
    if (row?.valueJson) {
      const parsed = JSON.parse(row.valueJson);
      if (typeof parsed === 'string' && parsed.length >= 32) {
        cachedSessionSecret = parsed;
        return parsed;
      }
    }
  } catch {}
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('session_secret', ?) ON CONFLICT(key) DO UPDATE SET valueJson = excluded.valueJson")
      .run(JSON.stringify(generated));
  } catch {}
  cachedSessionSecret = generated;
  return generated;
}

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain: string, stored: string): boolean {
  if (!plain || !stored) return false;
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, hexHash] = parts;
    try {
      const expected = Buffer.from(hexHash, 'hex');
      const actual = crypto.scryptSync(plain, salt, 64);
      if (expected.length !== actual.length) return false;
      return crypto.timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  }
  const a = Buffer.from(plain, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function validatePasswordStrength(password: string): string | null {
  if (!password || password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'La contraseña debe incluir al menos una letra y un número.';
  }
  return null;
}

interface AuthUser {
  id: number;
  username: string;
  email: string;
  nombreApellido: string;
  rol: string;
  delegacionId: number;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  readOnly: boolean;
  canExport: boolean;
  canResetCounters: boolean;
  canChangeUserPasswords: boolean;
  canManageUser2FA: boolean;
  canConfigurePlazos: boolean;
  canManageSeguimientoExpedientes: boolean;
  allowedModules: string[];
  allowedDelegacionIds: number[];
  canAdminModules: boolean;
  allDelegacionesAccess: boolean;
  totpEnabled: boolean;
  hasPassword: boolean;
}

interface AuthedRequest extends Request {
  authUser?: AuthUser;
  sessionTokenHash?: string;
}

function parseJsonSafe<T>(val: any, fallback: T): T {
  if (typeof val !== 'string') return Array.isArray(val) ? (val as unknown as T) : fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

function sanitizeUserRow(u: any): AuthUser {
  const isSuper = u.rol === 'superusuario';
  const isReadOnly = isSuper ? false : Boolean(u.readOnly);
  const allowedModules = parseJsonSafe<string[]>(u.allowedModules, []);
  const allowedDelegacionIds = parseJsonSafe<number[]>(u.allowedDelegacionIds, [u.delegacionId || 1]);

  let roleAllDelegaciones = isSuper;
  if (!isSuper) {
    try {
      const roleRow = db.prepare('SELECT allDelegacionesAccess FROM custom_roles WHERE nombre = ?').get(u.rol) as { allDelegacionesAccess?: number } | undefined;
      if (roleRow?.allDelegacionesAccess) roleAllDelegaciones = true;
    } catch {}
  }

  return {
    id: u.id,
    username: u.username,
    email: u.email,
    nombreApellido: u.nombreApellido,
    rol: u.rol,
    delegacionId: u.delegacionId || 1,
    canCreate: isSuper ? true : (isReadOnly ? false : (u.canCreate !== undefined ? Boolean(u.canCreate) : true)),
    canEdit: isSuper ? true : (isReadOnly ? false : (u.canEdit !== undefined ? Boolean(u.canEdit) : true)),
    canDelete: isSuper ? true : (isReadOnly ? false : Boolean(u.canDelete)),
    readOnly: isReadOnly,
    canExport: isSuper ? true : (u.canExport !== undefined ? Boolean(u.canExport) : true),
    canResetCounters: isSuper ? true : (isReadOnly ? false : Boolean(u.canResetCounters)),
    canChangeUserPasswords: isSuper ? true : (isReadOnly ? false : Boolean(u.canChangeUserPasswords)),
    canManageUser2FA: isSuper ? true : (isReadOnly ? false : Boolean(u.canManageUser2FA)),
    canConfigurePlazos: isSuper
      ? true
      : (isReadOnly
          ? false
          : (u.canConfigurePlazos !== undefined && u.canConfigurePlazos !== null
              ? Boolean(u.canConfigurePlazos)
              : u.rol === 'Administrador')),
    canManageSeguimientoExpedientes: isSuper
      ? true
      : (isReadOnly
          ? false
          : (u.canManageSeguimientoExpedientes !== undefined && u.canManageSeguimientoExpedientes !== null
              ? Boolean(u.canManageSeguimientoExpedientes)
              : u.rol === 'Administrador' || u.rol === 'Encargado de Seguimiento')),
    allowedModules: isSuper ? allowedModules : allowedModules.filter((m) => m !== 'auditoria'),
    allowedDelegacionIds,
    canAdminModules: isSuper ? true : (isReadOnly ? false : Boolean(u.canAdminModules)),
    allDelegacionesAccess: roleAllDelegaciones,
    totpEnabled: Boolean(u.totpEnabled),
    hasPassword: Boolean(u.password)
  };
}

function signSessionToken(rawToken: string): string {
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(rawToken).digest('hex');
  return `${rawToken}.${sig}`;
}

function verifySignedToken(signedToken: string): string | null {
  if (!signedToken || !signedToken.includes('.')) return null;
  const idx = signedToken.lastIndexOf('.');
  const rawToken = signedToken.slice(0, idx);
  const sig = signedToken.slice(idx + 1);
  if (!rawToken || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(rawToken).digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return rawToken;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

// -------------------------------------------------------------
// TOTP (Google Authenticator RFC 6238) & Trusted Device Helpers
// -------------------------------------------------------------
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateBase32Secret(byteLength = 20): string {
  const bytes = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(base32: string): Buffer {
  const cleaned = base32.toUpperCase().replace(/[\s=-]+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeTotpCode(secretBase32: string, stepCounter: number): string {
  const key = decodeBase32(secretBase32);
  const msg = Buffer.alloc(8);
  const high = Math.floor(stepCounter / 0x100000000);
  const low = stepCounter >>> 0;
  msg.writeUInt32BE(high, 0);
  msg.writeUInt32BE(low, 4);
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

function verifyTotpCode(
  secretBase32: string,
  submittedCode: string,
  lastUsedStep?: number | null
): { valid: boolean; step?: number } {
  const cleanCode = String(submittedCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return { valid: false };
  const currentStep = Math.floor(Date.now() / 30_000);
  for (const offset of [-1, 0, 1]) {
    const step = currentStep + offset;
    if (typeof lastUsedStep === 'number' && step <= lastUsedStep) continue;
    const expected = computeTotpCode(secretBase32, step);
    const a = Buffer.from(cleanCode, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { valid: true, step };
    }
  }
  return { valid: false };
}

function getTotpAesKey(): Buffer {
  return crypto.createHash('sha256').update(`sispol-totp:${getSessionSecret()}`).digest();
}

function encryptTotpSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getTotpAesKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${enc.toString('hex')}`;
}

function decryptTotpSecret(payload: string | null | undefined): string | null {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const enc = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getTotpAesKey(), iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}

function generateBackupCodes(count = 8): { plainCodes: string[]; hashedCodes: string[] } {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += chars[bytes[j] % chars.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    plainCodes.push(formatted);
    hashedCodes.push(hashToken(raw));
  }
  return { plainCodes, hashedCodes };
}

function consumeBackupCode(userRow: any, submittedCode: string): boolean {
  const normalized = String(submittedCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length !== 8) return false;
  const hashes = parseJsonSafe<string[]>(userRow.totpBackupCodesJson, []);
  if (!Array.isArray(hashes) || hashes.length === 0) return false;
  const submittedHash = hashToken(normalized);
  const idx = hashes.indexOf(submittedHash);
  if (idx === -1) return false;
  hashes.splice(idx, 1);
  db.prepare('UPDATE users SET totpBackupCodesJson = ? WHERE id = ?').run(JSON.stringify(hashes), userRow.id);
  return true;
}

function createTwoFactorChallengeToken(userId: number, username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      userId,
      username,
      exp: Date.now() + CHALLENGE_TTL_MS,
      nonce: crypto.randomBytes(12).toString('hex')
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(`2fa:${payload}`).digest('hex');
  return `${payload}.${sig}`;
}

function verifyTwoFactorChallengeToken(token: string): { userId: number; username: string } | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const idx = token.lastIndexOf('.');
  const payload = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(`2fa:${payload}`).digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.userId || !parsed?.username || !parsed?.exp || Date.now() > Number(parsed.exp)) {
      return null;
    }
    return { userId: Number(parsed.userId), username: String(parsed.username) };
  } catch {
    return null;
  }
}

function deriveDefaultDeviceLabel(req: Request): string {
  const ua = String(req.headers['user-agent'] || '');
  let browser = 'Navegador Web';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';

  let os = 'Equipo';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  else if (/Mac OS/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} en ${os}`;
}

function setTrustedDeviceCookie(req: Request, res: Response, signedToken: string) {
  const secure = isHttpsRequest(req);
  res.cookie(TRUSTED_DEVICE_COOKIE_NAME, signedToken, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: TRUSTED_DEVICE_TTL_MS
  });
}

function clearTrustedDeviceCookie(req: Request, res: Response) {
  const secure = isHttpsRequest(req);
  res.clearCookie(TRUSTED_DEVICE_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/'
  });
}

function extractTrustedDeviceCandidate(req: Request): string | null {
  const cookieVal = req.cookies?.[TRUSTED_DEVICE_COOKIE_NAME];
  const headerVal = req.header('x-sispol-device');
  const bodyVal = req.body?.trustedDeviceToken;
  const candidate = headerVal || bodyVal || cookieVal;
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null;
}

function createTrustedDevice(
  userId: number,
  req: Request,
  res: Response,
  customLabel?: string
): { signedToken: string; deviceLabel: string; expiresAt: number } {
  // Prune expired trusted devices opportunistically
  const now = Date.now();
  try {
    db.prepare('DELETE FROM trusted_devices WHERE expiresAt <= ?').run(now);
  } catch {}

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tHash = hashToken(rawToken);
  const signedToken = signSessionToken(rawToken);
  const label = String(customLabel || '').trim().slice(0, 80) || deriveDefaultDeviceLabel(req);
  const expiresAt = now + TRUSTED_DEVICE_TTL_MS;

  db.prepare(`
    INSERT INTO trusted_devices (tokenHash, userId, deviceLabel, userAgent, ipAddress, createdAt, lastUsedAt, expiresAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    tHash,
    userId,
    label,
    String(req.headers['user-agent'] || '').slice(0, 250),
    getClientIp(req),
    new Date(now).toISOString(),
    now,
    expiresAt
  );

  setTrustedDeviceCookie(req, res, signedToken);
  return { signedToken, deviceLabel: label, expiresAt };
}

function validateAndTouchTrustedDevice(
  userId: number,
  req: Request,
  res: Response
): { valid: boolean; expired?: boolean; deviceLabel?: string; signedToken?: string } {
  const candidate = extractTrustedDeviceCandidate(req);
  if (!candidate) return { valid: false };
  const rawToken = verifySignedToken(candidate);
  if (!rawToken) return { valid: false };

  const tHash = hashToken(rawToken);
  const row = db.prepare('SELECT * FROM trusted_devices WHERE tokenHash = ? AND userId = ?').get(tHash, userId) as any;
  if (!row) return { valid: false };

  const now = Date.now();
  if (now > Number(row.expiresAt)) {
    // Inactive for > 7 days: remove and require 2FA again
    try {
      db.prepare('DELETE FROM trusted_devices WHERE id = ?').run(row.id);
    } catch {}
    clearTrustedDeviceCookie(req, res);
    return { valid: false, expired: true };
  }

  // Rolling 7-day inactivity window: refresh expiresAt on login
  const nextExpiresAt = now + TRUSTED_DEVICE_TTL_MS;
  try {
    db.prepare('UPDATE trusted_devices SET lastUsedAt = ?, expiresAt = ?, ipAddress = ? WHERE id = ?')
      .run(now, nextExpiresAt, getClientIp(req), row.id);
  } catch {}
  setTrustedDeviceCookie(req, res, candidate);
  return { valid: true, deviceLabel: row.deviceLabel, signedToken: candidate };
}

function getClientIp(req: Request): string {
  return (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'local';
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || proto === 'https';
}

function setSessionCookie(req: Request, res: Response, signedToken: string) {
  const secure = isHttpsRequest(req);
  res.cookie(SESSION_COOKIE_NAME, signedToken, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS
  });
}

function clearSessionCookie(req: Request, res: Response) {
  const secure = isHttpsRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/'
  });
}

function createSessionForUser(user: AuthUser, req: Request): string {
  // Prune expired sessions opportunistically
  try {
    db.prepare('DELETE FROM sessions WHERE expiresAt < ? OR lastActivityAt < ?')
      .run(new Date().toISOString(), Date.now() - SESSION_IDLE_MS);
  } catch {}

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tHash = hashToken(rawToken);
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();

  db.prepare(`
    INSERT INTO sessions (tokenHash, userId, username, createdAt, expiresAt, lastActivityAt, ipAddress, userAgent)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    tHash,
    user.id,
    user.username,
    createdAt,
    expiresAt,
    now,
    getClientIp(req),
    String(req.headers['user-agent'] || '').slice(0, 250)
  );

  return signSessionToken(rawToken);
}

function revokeUserSessions(userId: number, exceptTokenHash?: string) {
  try {
    if (exceptTokenHash) {
      db.prepare('DELETE FROM sessions WHERE userId = ? AND tokenHash != ?').run(userId, exceptTokenHash);
    } else {
      db.prepare('DELETE FROM sessions WHERE userId = ?').run(userId);
    }
  } catch {}
}

function resolveAuthenticatedUser(req: AuthedRequest): AuthUser | null {
  if (req.authUser) return req.authUser;
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  const headerToken = req.header('x-sispol-session');
  const candidate = cookieToken || headerToken;
  if (!candidate || typeof candidate !== 'string') return null;

  const rawToken = verifySignedToken(candidate);
  if (!rawToken) return null;

  const tHash = hashToken(rawToken);
  const now = Date.now();
  const session = db.prepare('SELECT * FROM sessions WHERE tokenHash = ?').get(tHash) as any;
  if (!session) return null;

  if (Date.parse(session.expiresAt) <= now || now - Number(session.lastActivityAt) > SESSION_IDLE_MS) {
    db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(tHash);
    return null;
  }

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as any;
  if (!userRow) {
    db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(tHash);
    return null;
  }

  if (now - Number(session.lastActivityAt) > 30_000) {
    try {
      db.prepare('UPDATE sessions SET lastActivityAt = ? WHERE tokenHash = ?').run(now, tHash);
    } catch {}
  }

  const authUser = sanitizeUserRow(userRow);
  req.authUser = authUser;
  req.sessionTokenHash = tHash;
  return authUser;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = resolveAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Sesión inválida o expirada. Inicie sesión nuevamente.' });
  }
  next();
}

function requireSuperuser(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = resolveAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Sesión inválida o expirada. Inicie sesión nuevamente.' });
  }
  if (user.rol !== 'superusuario') {
    return res.status(403).json({ error: 'Acceso denegado. Operación exclusiva para Superusuario.' });
  }
  next();
}

function canAccessDelegacion(user: AuthUser, delegacionId: number | null | undefined): boolean {
  if (user.rol === 'superusuario' || user.allDelegacionesAccess) return true;
  if (!delegacionId) return true;
  return user.allowedDelegacionIds.includes(Number(delegacionId));
}

function canManageUsers(user: AuthUser): boolean {
  return (
    user.rol === 'superusuario' ||
    user.rol === 'Administrador' ||
    user.allowedModules.includes('usuarios') ||
    (!user.readOnly && (user.canChangeUserPasswords || user.canManageUser2FA))
  );
}

function parsePositiveId(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

// -------------------------------------------------------------
// Audit & Traceability Helpers (30-day rolling retention)
// -------------------------------------------------------------
const AUDIT_RETENTION_DAYS = 30;

function purgeOldAuditLogs(): number {
  try {
    const cutoffIso = new Date(Date.now() - AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const info = db.prepare('DELETE FROM audit_logs WHERE timestamp < ?').run(cutoffIso);
    return info.changes || 0;
  } catch {
    return 0;
  }
}

function getAuditActorFromReq(req: AuthedRequest) {
  const authUser = resolveAuthenticatedUser(req);
  const ip = getClientIp(req);
  if (authUser) {
    return {
      usuario: authUser.username,
      usuarioNombre: authUser.nombreApellido,
      usuarioRol: authUser.rol,
      delegacionId: authUser.delegacionId || 1,
      ipAddress: ip
    };
  }
  return {
    usuario: 'anonimo',
    usuarioNombre: undefined,
    usuarioRol: undefined,
    delegacionId: 1,
    ipAddress: ip
  };
}

function recordAuditLog(entry: {
  categoria: string;
  operacion: string;
  modulo: string;
  entidad?: string;
  entidadId?: string;
  descripcion: string;
  detalles?: any;
  usuario: string;
  usuarioNombre?: string;
  usuarioRol?: string;
  delegacionId?: number;
  ipAddress?: string;
}) {
  try {
    const now = new Date();
    const timestamp = now.toISOString();
    const fechaDia = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const hora = now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    const detallesJson = entry.detalles !== undefined ? JSON.stringify(entry.detalles).slice(0, 8000) : null;

    db.prepare(`
      INSERT INTO audit_logs (timestamp, fechaDia, hora, categoria, operacion, modulo, entidad, entidadId, descripcion, detallesJson, usuario, usuarioNombre, usuarioRol, delegacionId, ipAddress)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      timestamp,
      fechaDia,
      hora,
      entry.categoria,
      entry.operacion,
      entry.modulo,
      entry.entidad || null,
      entry.entidadId || null,
      entry.descripcion,
      detallesJson,
      entry.usuario || 'sistema',
      entry.usuarioNombre || null,
      entry.usuarioRol || null,
      entry.delegacionId || 1,
      entry.ipAddress || null
    );
  } catch (err) {
    console.warn('[AuditLog Insert Error]:', err);
  }
}

// -------------------------------------------------------------
// REST API Routes Configuration
// -------------------------------------------------------------
function setupApiRoutes(app: express.Express) {
  // Purge logs older than 30 days on boot and periodically every 6 hours
  purgeOldAuditLogs();
  setInterval(() => {
    purgeOldAuditLogs();
  }, 6 * 60 * 60 * 1000);

  // Automatic Audit Trail Middleware for standard CRUD mutations
  app.use('/api', (req: Request, res: Response, next) => {
    const method = req.method.toUpperCase();
    if (!['POST', 'PUT', 'DELETE'].includes(method)) {
      return next();
    }

    const reqPath = req.path;
    const skipPaths = [
      '/auth/login',
      '/auth/login/2fa',
      '/auth/logout',
      '/auth/change-password',
      '/auth/2fa/setup',
      '/auth/2fa/enable',
      '/auth/2fa/disable',
      '/auth/2fa/trusted-devices',
      '/auth/2fa/trusted-devices/current',
      '/audit-logs',
      '/audit-logs/purge-expired',
      '/maintenance/purge-period',
      '/maintenance/clear-all',
      '/maintenance/restore-period'
    ];
    if (
      skipPaths.includes(reqPath) ||
      /^\/auth\/2fa\/trusted-devices\/\d+$/.test(reqPath) ||
      /^\/users\/\d+\/(reset-2fa|change-password|2fa\/setup|2fa\/enable|2fa\/disable)$/.test(reqPath) ||
      /^\/numerario\/series\/\d+\/reset$/.test(reqPath)
    ) {
      return next();
    }

    res.on('finish', () => {
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      const actor = getAuditActorFromReq(req);

      let modulo = 'Sistema';
      let entidad = reqPath.replace(/^\//, '').split('/')[0] || 'general';
      let categoria = method === 'POST' ? 'CREACION' : method === 'PUT' ? 'MODIFICACION' : 'ELIMINACION';
      let operacion = `${method}_${entidad.toUpperCase()}`;
      let entidadId = reqPath.split('/').pop();
      if (entidadId && isNaN(Number(entidadId))) entidadId = undefined;
      if (!entidadId && req.body?.id) entidadId = String(req.body.id);

      let descripcion = `${method} en ${reqPath}`;
      const body = req.body || {};

      if (reqPath.startsWith('/expedientes')) {
        modulo = 'Expedientes & Evidencias';
        entidad = 'expedientes';
        const label = body.nroExpediente ? `${body.nroExpediente}/${body.anio || ''}` : (entidadId ? `#${entidadId}` : '');
        if (method === 'POST') {
          operacion = 'ALTA_EXPEDIENTE';
          descripcion = `Registro de expediente ${label} (${body.caratula || body.tipoRequerimiento || 'Sin carátula'})`;
        } else if (method === 'PUT') {
          operacion = 'MODIFICAR_EXPEDIENTE';
          descripcion = `Modificación de expediente ${label} — Estado: ${body.estado || 'Actualizado'}`;
        } else {
          operacion = 'ELIMINAR_EXPEDIENTE';
          descripcion = `Eliminación de expediente ID #${entidadId || '?'}`;
        }
      } else if (reqPath.startsWith('/elementos')) {
        modulo = 'Elementos Peritados';
        entidad = 'elementos_peritados';
        const label = body.elemento ? `${body.elemento}${body.marca ? ` ${body.marca}` : ''}${body.modelo ? ` ${body.modelo}` : ''}` : (entidadId ? `#${entidadId}` : '');
        if (method === 'POST') {
          operacion = 'ALTA_ELEMENTO_PERITADO';
          descripcion = `Registro de elemento peritado ${label} (Expte: ${body.expedienteNro || body.expedienteId || '-'})`;
        } else if (method === 'PUT') {
          operacion = 'MODIFICAR_ELEMENTO_PERITADO';
          descripcion = `Modificación de elemento peritado ${label}`;
        } else {
          operacion = 'ELIMINAR_ELEMENTO_PERITADO';
          descripcion = `Eliminación de elemento peritado ID #${entidadId || '?'}`;
        }
      } else if (reqPath.startsWith('/denuncias')) {
        modulo = 'Denuncias y Expedientes';
        entidad = 'denuncias';
        const label = body.nroActuacion ? `${body.nroActuacion}/${body.anio || ''}${body.letras ? ` ${body.letras}` : ''}` : (entidadId ? `#${entidadId}` : '');
        if (method === 'POST') {
          operacion = 'ALTA_DENUNCIA';
          descripcion = `Registro de ${body.tipoDiligencia || 'Denuncia'} ${label}${body.juzgado ? ` — ${body.juzgado}` : ''}`;
        } else if (method === 'PUT') {
          operacion = 'MODIFICAR_DENUNCIA';
          descripcion = `Modificación de ${body.tipoDiligencia || 'Denuncia'} ${label}`;
        } else {
          operacion = 'ELIMINAR_DENUNCIA';
          descripcion = `Eliminación de denuncia / expediente judicial ID #${entidadId || '?'}`;
        }
      } else if (reqPath.startsWith('/personal')) {
        modulo = 'Personal & Legajos';
        entidad = 'personal';
        const name = body.apellidoNombre ? `${body.jerarquia || ''} ${body.apellidoNombre}`.trim() : `ID #${entidadId || '?'}`;
        if (method === 'POST') {
          operacion = 'ALTA_PERSONAL';
          descripcion = `Alta de efectivo policial: ${name} (DNI ${body.dni || 'S/D'})`;
        } else if (method === 'PUT') {
          operacion = 'MODIFICAR_PERSONAL';
          descripcion = `Actualización de legajo policial: ${name}`;
        } else {
          operacion = 'ELIMINAR_PERSONAL';
          descripcion = `Baja / eliminación de efectivo policial ID #${entidadId || '?'}`;
        }
      } else if (reqPath.startsWith('/licencias')) {
        modulo = 'Licencias & Cuatrienio';
        entidad = 'licencias';
        if (method === 'POST') {
          operacion = 'IMPUTAR_LICENCIA';
          descripcion = `Carga de licencia ${body.tipoLicencia || ''} para ${body.apellidoNombre || 'Efectivo'} (${body.diasHabilesTomados || 0} días)`;
        } else if (method === 'PUT') {
          operacion = 'MODIFICAR_LICENCIA';
          descripcion = `Modificación de licencia ID #${entidadId || '?'} (${body.apellidoNombre || ''})`;
        } else {
          operacion = 'ELIMINAR_LICENCIA';
          descripcion = `Eliminación de registro de licencia ID #${entidadId || '?'}`;
        }
      } else if (reqPath.startsWith('/numerario/folios/range')) {
        modulo = 'Numerario & Control de Folios';
        entidad = 'folios_numerario';
        const count = Array.isArray(body.folios) ? body.folios.length : 0;
        operacion = 'ASIGNAR_RANGO_FOLIOS';
        descripcion = `Asignación múltiple de ${count} folio(s) en numerario`;
      } else if (reqPath.startsWith('/numerario/folios')) {
        modulo = 'Numerario & Control de Folios';
        entidad = 'folios_numerario';
        if (method === 'POST') {
          operacion = 'ASIGNAR_FOLIO';
          descripcion = `Asignación de folio N° ${body.numero || '?'}/${body.anio || ''} (${body.tipoDocumento || ''}) — ${body.asunto || body.caratula || ''}`;
        } else if (method === 'PUT') {
          operacion = 'MODIFICAR_FOLIO';
          descripcion = `Modificación de folio ID #${entidadId || '?'} (${body.asunto || ''})`;
        } else {
          operacion = 'LIBERAR_FOLIO';
          descripcion = `Liberación / eliminación de folio ID #${entidadId || '?'}`;
        }
      } else if (reqPath.startsWith('/numerario/series')) {
        modulo = 'Numerario & Control de Folios';
        entidad = 'series_numerario';
        if (method === 'POST') {
          operacion = 'CREAR_SERIE_FOLIO';
          descripcion = `Creación de tipo de folio / serie "${body.nombre || ''}" (${body.prefijo || ''})`;
        } else if (method === 'PUT') {
          operacion = 'MODIFICAR_SERIE_FOLIO';
          descripcion = `Edición de serie "${body.nombre || ''}" (${body.prefijo || ''}, límite ${body.limiteFolios || '?'})`;
        } else {
          operacion = 'ELIMINAR_SERIE_FOLIO';
          descripcion = `Eliminación de serie de folios ID #${entidadId || '?'}`;
        }
      } else if (reqPath.startsWith('/moviles')) {
        modulo = 'Parque Automotor';
        entidad = 'moviles';
        if (method === 'POST') {
          operacion = 'ALTA_MOVIL';
          descripcion = `Alta de móvil policial ${body.identificador || ''} (${body.marca || ''} ${body.modelo || ''} - ${body.dominio || ''})`;
        } else if (method === 'PUT') {
          operacion = 'MODIFICAR_MOVIL';
          descripcion = `Actualización de móvil ${body.identificador || `#${entidadId}`}`;
        } else {
          operacion = 'ELIMINAR_MOVIL';
          descripcion = `Eliminación de móvil ID #${entidadId || '?'}`;
        }
      } else if (reqPath.startsWith('/reparaciones')) {
        modulo = 'Parque Automotor';
        entidad = 'reparaciones';
        operacion = method === 'POST' ? 'ALTA_REPARACION' : method === 'PUT' ? 'MODIFICAR_REPARACION' : 'ELIMINAR_REPARACION';
        descripcion = `${method === 'POST' ? 'Registro' : method === 'PUT' ? 'Edición' : 'Eliminación'} de reparación/mantenimiento ${body.descripcion || `ID #${entidadId || '?'}`}`;
      } else if (reqPath.startsWith('/recargos')) {
        modulo = 'Recargos de Servicio';
        entidad = 'recargos';
        operacion = method === 'POST' ? 'ALTA_RECARGO' : method === 'PUT' ? 'MODIFICAR_RECARGO' : 'ELIMINAR_RECARGO';
        descripcion = `${method === 'POST' ? 'Registro' : method === 'PUT' ? 'Edición' : 'Eliminación'} de recargo (${body.personalNombre || `ID #${entidadId || '?'}`})`;
      } else if (reqPath.startsWith('/charlas')) {
        modulo = 'Charlas y Prevención';
        entidad = 'charlas';
        operacion = method === 'POST' ? 'ALTA_CHARLA' : method === 'PUT' ? 'MODIFICAR_CHARLA' : 'ELIMINAR_CHARLA';
        descripcion = `${method === 'POST' ? 'Registro' : method === 'PUT' ? 'Edición' : 'Eliminación'} de charla preventiva (${body.temaTratado || body.lugarInstitucion || `ID #${entidadId || '?'}`})`;
      } else if (reqPath.startsWith('/personas')) {
        modulo = 'Personas (Evidencias)';
        entidad = 'personas';
        operacion = method === 'POST' ? 'ALTA_PERSONA' : method === 'PUT' ? 'MODIFICAR_PERSONA' : 'ELIMINAR_PERSONA';
        descripcion = `${method === 'POST' ? 'Registro' : method === 'PUT' ? 'Edición' : 'Eliminación'} de persona (${body.apellidoNombre || `ID #${entidadId || '?'}`})`;
      } else if (reqPath.startsWith('/users')) {
        modulo = 'Usuarios y Roles';
        entidad = 'users';
        categoria = 'SEGURIDAD';
        operacion = method === 'POST' ? 'CREAR_USUARIO' : method === 'PUT' ? 'MODIFICAR_USUARIO' : 'ELIMINAR_USUARIO';
        descripcion = `${method === 'POST' ? 'Creación' : method === 'PUT' ? 'Modificación' : 'Eliminación'} de usuario ${body.username ? `"${body.username}" (Rol: ${body.rol})` : `ID #${entidadId || '?'}`}`;
      } else if (reqPath.startsWith('/roles')) {
        modulo = 'Usuarios y Roles';
        entidad = 'custom_roles';
        categoria = 'SEGURIDAD';
        operacion = method === 'POST' ? 'CREAR_ROL' : method === 'PUT' ? 'MODIFICAR_ROL' : 'ELIMINAR_ROL';
        descripcion = `${method === 'POST' ? 'Creación' : method === 'PUT' ? 'Modificación de permisos' : 'Eliminación'} de rol ${body.nombre ? `"${body.nombre}"` : `ID #${entidadId || '?'}`}`;
      } else if (reqPath.startsWith('/dynamic-catalogs')) {
        modulo = 'Catálogos Dinámicos';
        entidad = 'dynamic_catalogs';
        operacion = method === 'POST' ? 'AGREGAR_CATALOGO' : 'ELIMINAR_CATALOGO';
        descripcion = `${method === 'POST' ? `Alta de opción "${body.value}" en catálogo "${body.category}"` : `Eliminación de opción de catálogo ID #${entidadId || '?'}`}`;
      } else if (reqPath.startsWith('/institutional-config')) {
        modulo = 'Membrete Oficial';
        entidad = 'institutional_configs';
        categoria = 'MODIFICACION';
        operacion = 'ACTUALIZAR_MEMBRETE';
        descripcion = `Actualización de configuración institucional / membrete (Delegación #${reqPath.split('/').pop()})`;
      } else if (reqPath.startsWith('/settings/nav-modules')) {
        modulo = 'Administrador de Módulos';
        entidad = 'app_settings';
        categoria = 'MODIFICACION';
        operacion = 'PERSONALIZAR_MODULOS';
        const modCount = Array.isArray(body) ? body.length : 0;
        descripcion = `Actualización de estructura, orden o carpetas de módulos (${modCount} elementos)`;
      } else if (reqPath.startsWith('/delegaciones')) {
        modulo = 'Delegaciones';
        entidad = 'delegaciones';
        categoria = 'SEGURIDAD';
        operacion = method === 'POST' ? 'CREAR_DELEGACION' : method === 'PUT' ? 'MODIFICAR_DELEGACION' : 'ELIMINAR_DELEGACION';
        descripcion = method === 'POST'
          ? `Creación de delegación "${body.nombre || ''}" (${body.codigo || ''})`
          : method === 'PUT'
          ? `Modificación de delegación "${body.nombre || `#${entidadId}`}"`
          : `Eliminación de delegación ID #${entidadId || '?'}`;
      }

      const safeBody = typeof body === 'object' && body !== null
        ? { ...body, password: body.password ? '***' : undefined }
        : undefined;

      recordAuditLog({
        categoria,
        operacion,
        modulo,
        entidad,
        entidadId,
        descripcion,
        detalles: safeBody,
        usuario: actor.usuario,
        usuarioNombre: actor.usuarioNombre,
        usuarioRol: actor.usuarioRol,
        delegacionId: actor.delegacionId,
        ipAddress: actor.ipAddress
      });
    });

    next();
  });

  // Rate Limiters
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Demasiados intentos de inicio de sesión desde esta terminal. Aguarde unos minutos.' }
  });

  const passwordLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Demasiados intentos de cambio de clave. Aguarde unos minutos.' }
  });

  // Helper for delegation-scoped SQL filtering
  const buildDelegacionFilter = (user: AuthUser, requestedDelId: number | null) => {
    if (user.rol === 'superusuario' || user.allDelegacionesAccess) {
      return requestedDelId ? { clause: 'WHERE delegacionId = ?', params: [requestedDelId] } : { clause: '', params: [] as any[] };
    }
    if (requestedDelId) {
      if (!canAccessDelegacion(user, requestedDelId)) {
        return null;
      }
      return { clause: 'WHERE delegacionId = ?', params: [requestedDelId] };
    }
    const ids = user.allowedDelegacionIds.length > 0 ? user.allowedDelegacionIds : [user.delegacionId || 1];
    return {
      clause: `WHERE delegacionId IN (${ids.map(() => '?').join(',')})`,
      params: ids
    };
  };

  const checkUpsertAccess = (user: AuthUser, table: string, id: any, targetDelId: number): string | null => {
    if (user.readOnly || !user.canCreate) {
      return 'Su perfil no posee permisos para cargar o crear registros.';
    }
    if (!canAccessDelegacion(user, targetDelId)) {
      return 'No posee autorización para operar sobre la delegación seleccionada.';
    }
    if (id !== undefined && id !== null && id !== '') {
      const parsedId = Number(id);
      if (Number.isInteger(parsedId) && parsedId > 0) {
        const existing = db.prepare(`SELECT delegacionId FROM ${table} WHERE id = ?`).get(parsedId) as { delegacionId?: number } | undefined;
        if (existing && !canAccessDelegacion(user, existing.delegacionId)) {
          return 'No posee autorización para modificar un registro perteneciente a otra delegación.';
        }
      }
    }
    return null;
  };

  const checkUpdateAccess = (user: AuthUser, table: string, id: number, targetDelId?: number): string | null => {
    if (user.readOnly || !user.canEdit) {
      return 'Su perfil no posee permisos para editar registros.';
    }
    const existing = db.prepare(`SELECT delegacionId FROM ${table} WHERE id = ?`).get(id) as { delegacionId?: number } | undefined;
    if (existing && !canAccessDelegacion(user, existing.delegacionId)) {
      return 'No posee autorización para editar registros de otra delegación.';
    }
    if (targetDelId !== undefined && !canAccessDelegacion(user, targetDelId)) {
      return 'No posee autorización para mover el registro a otra delegación.';
    }
    return null;
  };

  const checkDeleteAccess = (user: AuthUser, table: string, id: number): string | null => {
    if (user.readOnly || !user.canDelete) {
      return 'Su perfil no posee permisos para eliminar registros.';
    }
    const existing = db.prepare(`SELECT delegacionId FROM ${table} WHERE id = ?`).get(id) as { delegacionId?: number } | undefined;
    if (existing && !canAccessDelegacion(user, existing.delegacionId)) {
      return 'No posee autorización para eliminar registros de otra delegación.';
    }
    return null;
  };

  // Healthcheck (without leaking internal file system DB_PATH)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      engine: 'S.I.S.D.I.F. SQLite Central Server',
      timestamp: new Date().toISOString()
    });
  });

  // Delegaciones
  app.get('/api/delegaciones', requireAuth, (_req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM delegaciones ORDER BY id ASC').all();
    res.json(rows);
  });

  app.post('/api/delegaciones', requireSuperuser, (req: AuthedRequest, res: Response) => {
    try {
      const { codigo, nombre, ciudad } = req.body || {};
      const cleanCodigo = String(codigo || '').trim().toUpperCase();
      const cleanNombre = String(nombre || '').trim();
      const cleanCiudad = String(ciudad || '').trim();

      if (!cleanCodigo || !cleanNombre || !cleanCiudad) {
        return res.status(400).json({ error: 'Código, nombre y ciudad/localidad de la delegación son obligatorios.' });
      }

      const dup = db.prepare('SELECT id FROM delegaciones WHERE LOWER(codigo) = LOWER(?)').get(cleanCodigo) as { id: number } | undefined;
      if (dup) {
        return res.status(400).json({ error: `Ya existe una delegación con el código "${cleanCodigo}".` });
      }

      const createTx = db.transaction(() => {
        const info = db.prepare('INSERT INTO delegaciones (codigo, nombre, ciudad) VALUES (?, ?, ?)').run(cleanCodigo, cleanNombre, cleanCiudad);
        const newId = Number(info.lastInsertRowid);

        // Seed default numerario series for the new delegation
        const insertSerie = db.prepare(`
          INSERT INTO series_numerario (nombre, prefijo, anio, limiteFolios, columnas, color, delegacionId)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        const currentYear = new Date().getFullYear() || 2026;
        const defaultSeries = [
          { nombre: 'Oficios Jefatura', prefijo: 'OF-JEF', anio: currentYear, limiteFolios: 1000, columnas: 20, color: 'blue' },
          { nombre: 'Oficios Vicedirección', prefijo: 'OF-VIC', anio: currentYear, limiteFolios: 1000, columnas: 20, color: 'indigo' },
          { nombre: 'Memorándums', prefijo: 'MEMO', anio: currentYear, limiteFolios: 1000, columnas: 20, color: 'emerald' },
          { nombre: 'Circulares', prefijo: 'CIRC', anio: currentYear, limiteFolios: 1000, columnas: 20, color: 'amber' },
          { nombre: 'Dictámenes Técnicos Forenses', prefijo: 'DICT-TEC', anio: currentYear, limiteFolios: 1000, columnas: 20, color: 'purple' }
        ];
        for (const s of defaultSeries) {
          insertSerie.run(s.nombre, s.prefijo, s.anio, s.limiteFolios, s.columnas, s.color, newId);
        }

        // Seed customized institutional config for the new delegation
        const customConfig = {
          ...initialInstitutionalConfig,
          delegacionId: newId,
          subdivision: cleanNombre.toUpperCase(),
          unitLocation: `${cleanCiudad} - Provincia de Formosa`,
          headerTitle: `POLICÍA DE LA PROVINCIA DE FORMOSA - ${cleanNombre.toUpperCase()}`,
          siglasDependencia: cleanCodigo,
          textoPiePaginaPdf: `Documento Reservado de Uso Oficial Interno - ${cleanNombre}.`,
          headerLines: [
            { id: 'line-1', text: 'POLICÍA DE LA PROVINCIA DE FORMOSA', bold: true, underline: false, size: 'XL', color: 'AZUL_POLICIAL' },
            { id: 'line-2', text: 'DIRECCIÓN GENERAL POLICÍA CIENTÍFICA', bold: true, underline: false, size: 'LG', color: 'AZUL_POLICIAL' },
            { id: 'line-3', text: cleanNombre.toUpperCase(), bold: true, underline: true, size: 'LG', color: 'AZUL_POLICIAL' },
            { id: 'line-4', text: `${cleanCiudad} - Provincia de Formosa`, bold: false, underline: false, size: 'SM', color: 'GRIS_SUAVE' }
          ]
        };
        db.prepare(`
          INSERT INTO institutional_configs (delegacionId, configJson)
          VALUES (?, ?)
          ON CONFLICT(delegacionId) DO UPDATE SET configJson = excluded.configJson
        `).run(newId, JSON.stringify(customConfig));

        // Keep superusuario allowedDelegacionIds updated
        const superRows = db.prepare("SELECT id, allowedDelegacionIds FROM users WHERE rol = 'superusuario'").all() as { id: number; allowedDelegacionIds: string }[];
        const updateUserDels = db.prepare('UPDATE users SET allowedDelegacionIds = ? WHERE id = ?');
        for (const su of superRows) {
          const parsed = parseJsonSafe<number[]>(su.allowedDelegacionIds, [1]);
          if (!parsed.includes(newId)) {
            parsed.push(newId);
            updateUserDels.run(JSON.stringify(parsed), su.id);
          }
        }

        return newId;
      });

      const createdId = createTx();
      res.json({ id: createdId, codigo: cleanCodigo, nombre: cleanNombre, ciudad: cleanCiudad, success: true });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Error al crear la delegación.' });
    }
  });

  app.put('/api/delegaciones/:id', requireSuperuser, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID de delegación inválido.' });

      const existing = db.prepare('SELECT * FROM delegaciones WHERE id = ?').get(id) as SisPolDelegacion | undefined;
      if (!existing) return res.status(404).json({ error: 'Delegación no encontrada.' });

      const { codigo, nombre, ciudad } = req.body || {};
      const cleanCodigo = String(codigo || '').trim().toUpperCase();
      const cleanNombre = String(nombre || '').trim();
      const cleanCiudad = String(ciudad || '').trim();

      if (!cleanCodigo || !cleanNombre || !cleanCiudad) {
        return res.status(400).json({ error: 'Código, nombre y ciudad/localidad son obligatorios.' });
      }

      const dup = db.prepare('SELECT id FROM delegaciones WHERE LOWER(codigo) = LOWER(?) AND id != ?').get(cleanCodigo, id) as { id: number } | undefined;
      if (dup) {
        return res.status(400).json({ error: `Ya existe otra delegación con el código "${cleanCodigo}".` });
      }

      db.prepare('UPDATE delegaciones SET codigo = ?, nombre = ?, ciudad = ? WHERE id = ?').run(cleanCodigo, cleanNombre, cleanCiudad, id);
      res.json({ id, codigo: cleanCodigo, nombre: cleanNombre, ciudad: cleanCiudad, success: true });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Error al actualizar la delegación.' });
    }
  });

  app.delete('/api/delegaciones/:id', requireSuperuser, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID de delegación inválido.' });
      if (id === 1) {
        return res.status(400).json({ error: 'No es posible eliminar la delegación principal del sistema.' });
      }

      const existing = db.prepare('SELECT * FROM delegaciones WHERE id = ?').get(id) as SisPolDelegacion | undefined;
      if (!existing) return res.status(404).json({ error: 'Delegación no encontrada.' });

      const userCount = (db.prepare('SELECT count(*) as c FROM users WHERE delegacionId = ?').get(id) as { c: number }).c;
      if (userCount > 0) {
        return res.status(400).json({ error: `No se puede eliminar: existen ${userCount} usuario(s) asignados a esta delegación.` });
      }

      const dataTables = [
        { table: 'expedientes', label: 'expediente(s)' },
        { table: 'denuncias', label: 'denuncia(s) / expediente(s) judicial(es)' },
        { table: 'personal', label: 'legajo(s) de personal' },
        { table: 'moviles', label: 'móvil(es)' },
        { table: 'reparaciones', label: 'reparación(es)' },
        { table: 'recargos', label: 'recargo(s)' },
        { table: 'charlas', label: 'charla(s)' },
        { table: 'licencias', label: 'licencia(s)' },
        { table: 'folios_numerario', label: 'folio(s) de numerario' },
        { table: 'personas', label: 'persona(s)' }
      ];
      for (const dt of dataTables) {
        const cnt = (db.prepare(`SELECT count(*) as c FROM ${dt.table} WHERE delegacionId = ?`).get(id) as { c: number }).c;
        if (cnt > 0) {
          return res.status(400).json({ error: `No se puede eliminar: existen ${cnt} ${dt.label} vinculados a esta delegación.` });
        }
      }

      const delTx = db.transaction(() => {
        db.prepare('DELETE FROM series_numerario WHERE delegacionId = ?').run(id);
        db.prepare('DELETE FROM institutional_configs WHERE delegacionId = ?').run(id);

        const allUsers = db.prepare('SELECT id, allowedDelegacionIds FROM users').all() as { id: number; allowedDelegacionIds: string }[];
        const upd = db.prepare('UPDATE users SET allowedDelegacionIds = ? WHERE id = ?');
        for (const u of allUsers) {
          const parsed = parseJsonSafe<number[]>(u.allowedDelegacionIds, []);
          if (parsed.includes(id)) {
            upd.run(JSON.stringify(parsed.filter((d) => d !== id)), u.id);
          }
        }

        db.prepare('DELETE FROM delegaciones WHERE id = ?').run(id);
      });
      delTx();

      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Error al eliminar la delegación.' });
    }
  });

  // Institutional Config
  app.get('/api/institutional-config/:delegacionId', requireAuth, (req: AuthedRequest, res: Response) => {
    const delId = parsePositiveId(req.params.delegacionId);
    if (!delId) return res.status(400).json({ error: 'ID de delegación inválido' });
    if (!canAccessDelegacion(req.authUser!, delId)) {
      return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    }
    const row = db.prepare('SELECT configJson FROM institutional_configs WHERE delegacionId = ?').get(delId) as { configJson: string } | undefined;
    if (row) {
      try {
        return res.json(JSON.parse(row.configJson));
      } catch {
        return res.json(initialInstitutionalConfig);
      }
    }
    res.json({ ...initialInstitutionalConfig, delegacionId: delId });
  });

  app.post('/api/institutional-config/:delegacionId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const delId = parsePositiveId(req.params.delegacionId);
    if (!delId) return res.status(400).json({ error: 'ID de delegación inválido' });
    const hasPlazosPerm = user.rol === 'superusuario' || (!user.readOnly && Boolean(user.canConfigurePlazos));
    if (
      user.readOnly ||
      (!user.canCreate && !user.canEdit && !hasPlazosPerm) ||
      (user.rol !== 'superusuario' && !user.allowedModules.includes('membrete') && !user.allowedModules.includes('catalogos'))
    ) {
      return res.status(403).json({ error: 'Sin permisos para modificar la configuración institucional.' });
    }
    if (!canAccessDelegacion(user, delId)) {
      return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    }

    const existingRow = db.prepare('SELECT configJson FROM institutional_configs WHERE delegacionId = ?').get(delId) as
      | { configJson: string }
      | undefined;
    let prevConfig: Record<string, any> = { ...initialInstitutionalConfig, delegacionId: delId };
    if (existingRow?.configJson) {
      try {
        prevConfig = { ...prevConfig, ...JSON.parse(existingRow.configJson) };
      } catch {}
    }
    const prevInforme = Math.max(1, Math.min(365, Math.round(Number(prevConfig.diasParaInforme ?? 10) || 10)));
    const prevProximo = Math.max(0, Math.min(prevInforme, Math.round(Number(prevConfig.diasAlertaProximo ?? 3))));

    const incoming = req.body && typeof req.body === 'object' ? { ...req.body } : {};
    const incomingHasInforme = incoming.diasParaInforme !== undefined && incoming.diasParaInforme !== null;
    const incomingHasProximo = incoming.diasAlertaProximo !== undefined && incoming.diasAlertaProximo !== null;
    const nextInforme = incomingHasInforme
      ? Math.max(1, Math.min(365, Math.round(Number(incoming.diasParaInforme) || 10)))
      : prevInforme;
    const nextProximo = incomingHasProximo
      ? Math.max(0, Math.min(nextInforme, Math.round(Number(incoming.diasAlertaProximo) ?? 3)))
      : prevProximo;

    const plazosChanged = nextInforme !== prevInforme || nextProximo !== prevProximo;

    if (plazosChanged && !hasPlazosPerm) {
      return res.status(403).json({
        error: 'No posee permiso para modificar los plazos de confección de informes y semáforo de vencimientos.'
      });
    }

    const sanitizedConfig = {
      ...prevConfig,
      ...incoming,
      delegacionId: delId,
      diasParaInforme: hasPlazosPerm ? nextInforme : prevInforme,
      diasAlertaProximo: hasPlazosPerm ? nextProximo : prevProximo
    };

    const stmt = db.prepare(`
      INSERT INTO institutional_configs (delegacionId, configJson)
      VALUES (?, ?)
      ON CONFLICT(delegacionId) DO UPDATE SET configJson = excluded.configJson
    `);
    stmt.run(delId, JSON.stringify(sanitizedConfig));

    if (plazosChanged && hasPlazosPerm) {
      recordAuditLog({
        categoria: 'MODIFICACION',
        operacion: 'CONFIG_PLAZOS_ACTUALIZADA',
        modulo: 'Configuración',
        entidad: 'institutional_configs',
        entidadId: String(delId),
        descripcion: `Actualización de plazos de informes (${prevInforme}d → ${nextInforme}d; alerta próxima ${prevProximo}d → ${nextProximo}d) por ${user.username}`,
        usuario: user.username,
        usuarioNombre: user.nombreApellido,
        usuarioRol: user.rol,
        delegacionId: delId,
        ipAddress: getClientIp(req)
      });
    }

    res.json({ success: true });
  });

  // Auth: Login, Session Check, Logout & Password Change
  app.post('/api/auth/login', loginLimiter, (req: Request, res: Response) => {
    const { username, password } = req.body || {};
    if (!username || !String(username).trim()) {
      return res.status(400).json({ error: 'Ingrese su nombre de usuario.' });
    }
    const cleanUser = String(username).trim();
    const cleanPass = password !== undefined && password !== null ? String(password).trim() : '';
    if (!cleanPass) {
      return res.status(400).json({ error: 'Ingrese su usuario y contraseña.' });
    }
    const actorIp = getClientIp(req);
    const attemptKey = `user:${cleanUser.toLowerCase()}`;
    const now = Date.now();

    // Check temporary lockout
    const attemptRow = db.prepare('SELECT * FROM login_attempts WHERE key = ?').get(attemptKey) as
      | { key: string; count: number; lockedUntil: number | null; updatedAt: number }
      | undefined;

    if (attemptRow?.lockedUntil && attemptRow.lockedUntil > now) {
      const minsLeft = Math.max(1, Math.ceil((attemptRow.lockedUntil - now) / 60000));
      recordAuditLog({
        categoria: 'ACCESO',
        operacion: 'LOGIN_BLOQUEADO',
        modulo: 'Autenticación',
        entidad: 'users',
        descripcion: `Intento bloqueado por exceso de fallos para "${cleanUser}" (${minsLeft} min restantes)`,
        detalles: { usernameIntentado: cleanUser, minsLeft },
        usuario: cleanUser || 'desconocido',
        delegacionId: 1,
        ipAddress: actorIp
      });
      return res.status(429).json({
        error: `Cuenta temporalmente bloqueada por múltiples intentos fallidos. Reintente en ${minsLeft} minuto(s).`
      });
    }

    const userRow = db.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)').get(cleanUser) as any;
    const isCredentialValid = Boolean(
      userRow && userRow.password && verifyPassword(cleanPass, String(userRow.password || ''))
    );

    if (!userRow || !isCredentialValid) {
      const prevCount = attemptRow && now - attemptRow.updatedAt < LOGIN_LOCK_MS ? attemptRow.count : 0;
      const newCount = prevCount + 1;
      const lockedUntil = newCount >= MAX_LOGIN_FAILURES ? now + LOGIN_LOCK_MS : null;

      db.prepare(`
        INSERT INTO login_attempts (key, count, lockedUntil, updatedAt)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET count = excluded.count, lockedUntil = excluded.lockedUntil, updatedAt = excluded.updatedAt
      `).run(attemptKey, newCount, lockedUntil, now);

      recordAuditLog({
        categoria: 'ACCESO',
        operacion: lockedUntil ? 'LOGIN_BLOQUEADO' : 'LOGIN_FALLIDO',
        modulo: 'Autenticación',
        entidad: 'users',
        descripcion: lockedUntil
          ? `Bloqueo temporal aplicado a "${cleanUser}" tras ${newCount} intentos fallidos`
          : `Intento de inicio de sesión fallido para usuario "${cleanUser}" (${newCount}/${MAX_LOGIN_FAILURES})`,
        detalles: { usernameIntentado: cleanUser, intentos: newCount },
        usuario: cleanUser || 'desconocido',
        delegacionId: 1,
        ipAddress: actorIp
      });

      if (lockedUntil) {
        return res.status(429).json({
          error: 'Demasiados intentos fallidos. Acceso bloqueado temporalmente durante 15 minutos.'
        });
      }
      return res.status(401).json({ error: 'Credenciales inválidas. Verifique usuario y contraseña.' });
    }

    // Clear failed attempts on success
    try {
      db.prepare('DELETE FROM login_attempts WHERE key = ?').run(attemptKey);
    } catch {}

    // Upgrade legacy plaintext hash if somehow present
    if (userRow.password && !String(userRow.password).startsWith('scrypt$')) {
      try {
        db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hashPassword(cleanPass), userRow.id);
      } catch {}
    }

    const authUser = sanitizeUserRow(userRow);

    // Check 2FA (Google Authenticator) & Trusted Devices (7-day inactivity expiry)
    if (userRow.totpEnabled && userRow.totpSecretEnc) {
      const trustedResult = validateAndTouchTrustedDevice(authUser.id, req, res);
      if (!trustedResult.valid) {
        const challengeToken = createTwoFactorChallengeToken(authUser.id, authUser.username);
        return res.json({
          requires2FA: true,
          challengeToken,
          username: authUser.username,
          nombreApellido: authUser.nombreApellido,
          trustedDeviceExpired: Boolean(trustedResult.expired)
        });
      }

      const signedSessionToken = createSessionForUser(authUser, req);
      setSessionCookie(req, res, signedSessionToken);

      recordAuditLog({
        categoria: 'ACCESO',
        operacion: 'LOGIN_EXITOSO',
        modulo: 'Autenticación',
        entidad: 'users',
        entidadId: String(authUser.id),
        descripcion: `Inicio de sesión exitoso (Dispositivo de confianza: ${trustedResult.deviceLabel}): ${authUser.nombreApellido} (${authUser.username}) — Rol: ${authUser.rol}`,
        detalles: { delegacionId: authUser.delegacionId, rol: authUser.rol, readOnly: authUser.readOnly, viaTrustedDevice: true, deviceLabel: trustedResult.deviceLabel },
        usuario: authUser.username,
        usuarioNombre: authUser.nombreApellido,
        usuarioRol: authUser.rol,
        delegacionId: authUser.delegacionId || 1,
        ipAddress: actorIp
      });

      return res.json({
        ...authUser,
        sessionToken: signedSessionToken,
        trustedDeviceUsed: true,
        trustedDeviceToken: trustedResult.signedToken
      });
    }

    const signedSessionToken = createSessionForUser(authUser, req);
    setSessionCookie(req, res, signedSessionToken);

    recordAuditLog({
      categoria: 'ACCESO',
      operacion: 'LOGIN_EXITOSO',
      modulo: 'Autenticación',
      entidad: 'users',
      entidadId: String(authUser.id),
      descripcion: `Inicio de sesión exitoso: ${authUser.nombreApellido} (${authUser.username}) — Rol: ${authUser.rol}`,
      detalles: { delegacionId: authUser.delegacionId, rol: authUser.rol, readOnly: authUser.readOnly },
      usuario: authUser.username,
      usuarioNombre: authUser.nombreApellido,
      usuarioRol: authUser.rol,
      delegacionId: authUser.delegacionId || 1,
      ipAddress: actorIp
    });

    res.json({
      ...authUser,
      sessionToken: signedSessionToken
    });
  });

  // Auth Step 2: Verify Google Authenticator TOTP (or Backup Code) + Optional Trusted Device (7 days)
  app.post('/api/auth/login/2fa', loginLimiter, (req: Request, res: Response) => {
    const { challengeToken, code, trustDevice, deviceLabel } = req.body || {};
    if (!challengeToken || !code) {
      return res.status(400).json({ error: 'Token de desafío y código 2FA requeridos.' });
    }

    const challenge = verifyTwoFactorChallengeToken(String(challengeToken));
    if (!challenge) {
      return res.status(401).json({ error: 'El desafío de verificación expiró. Vuelva a ingresar usuario y contraseña.' });
    }

    const actorIp = getClientIp(req);
    const attemptKey = `user:${challenge.username.toLowerCase()}`;
    const now = Date.now();

    const attemptRow = db.prepare('SELECT * FROM login_attempts WHERE key = ?').get(attemptKey) as
      | { key: string; count: number; lockedUntil: number | null; updatedAt: number }
      | undefined;

    if (attemptRow?.lockedUntil && attemptRow.lockedUntil > now) {
      const minsLeft = Math.max(1, Math.ceil((attemptRow.lockedUntil - now) / 60000));
      return res.status(429).json({
        error: `Cuenta temporalmente bloqueada por múltiples intentos fallidos. Reintente en ${minsLeft} minuto(s).`
      });
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(challenge.userId) as any;
    if (!userRow || !userRow.totpEnabled || !userRow.totpSecretEnc) {
      return res.status(401).json({ error: 'Configuración 2FA inválida o usuario inexistente.' });
    }

    const secretBase32 = decryptTotpSecret(userRow.totpSecretEnc);
    if (!secretBase32) {
      return res.status(500).json({ error: 'No se pudo descifrar el secreto TOTP del usuario.' });
    }

    const totpCheck = verifyTotpCode(secretBase32, String(code), userRow.totpLastStep);
    let usedBackupCode = false;
    if (!totpCheck.valid) {
      usedBackupCode = consumeBackupCode(userRow, String(code));
    }

    if (!totpCheck.valid && !usedBackupCode) {
      const prevCount = attemptRow && now - attemptRow.updatedAt < LOGIN_LOCK_MS ? attemptRow.count : 0;
      const newCount = prevCount + 1;
      const lockedUntil = newCount >= MAX_LOGIN_FAILURES ? now + LOGIN_LOCK_MS : null;

      db.prepare(`
        INSERT INTO login_attempts (key, count, lockedUntil, updatedAt)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET count = excluded.count, lockedUntil = excluded.lockedUntil, updatedAt = excluded.updatedAt
      `).run(attemptKey, newCount, lockedUntil, now);

      recordAuditLog({
        categoria: 'SEGURIDAD',
        operacion: lockedUntil ? 'LOGIN_BLOQUEADO' : 'LOGIN_2FA_FALLIDO',
        modulo: 'Autenticación',
        entidad: 'users',
        entidadId: String(userRow.id),
        descripcion: lockedUntil
          ? `Bloqueo temporal aplicado a "${userRow.username}" tras ${newCount} intentos 2FA fallidos`
          : `Código Google Authenticator incorrecto para "${userRow.username}" (${newCount}/${MAX_LOGIN_FAILURES})`,
        detalles: { intentos: newCount },
        usuario: userRow.username,
        usuarioNombre: userRow.nombreApellido,
        usuarioRol: userRow.rol,
        delegacionId: userRow.delegacionId || 1,
        ipAddress: actorIp
      });

      if (lockedUntil) {
        return res.status(429).json({
          error: 'Demasiados códigos incorrectos. Acceso bloqueado temporalmente durante 15 minutos.'
        });
      }
      return res.status(401).json({ error: 'Código de verificación incorrecto o ya utilizado.' });
    }

    try {
      db.prepare('DELETE FROM login_attempts WHERE key = ?').run(attemptKey);
    } catch {}

    if (totpCheck.valid && typeof totpCheck.step === 'number') {
      try {
        db.prepare('UPDATE users SET totpLastStep = ? WHERE id = ?').run(totpCheck.step, userRow.id);
      } catch {}
    }

    const authUser = sanitizeUserRow(userRow);
    const signedSessionToken = createSessionForUser(authUser, req);
    setSessionCookie(req, res, signedSessionToken);

    let trustedDeviceToken: string | undefined;
    let trustedDeviceLabel: string | undefined;
    if (trustDevice === true) {
      const td = createTrustedDevice(authUser.id, req, res, deviceLabel);
      trustedDeviceToken = td.signedToken;
      trustedDeviceLabel = td.deviceLabel;
      recordAuditLog({
        categoria: 'SEGURIDAD',
        operacion: 'DISPOSITIVO_CONFIANZA_AGREGADO',
        modulo: 'Autenticación',
        entidad: 'trusted_devices',
        entidadId: String(authUser.id),
        descripcion: `Dispositivo de confianza registrado (${td.deviceLabel}) para ${authUser.username} (vigencia 7 días de inactividad)`,
        detalles: { deviceLabel: td.deviceLabel },
        usuario: authUser.username,
        usuarioNombre: authUser.nombreApellido,
        usuarioRol: authUser.rol,
        delegacionId: authUser.delegacionId || 1,
        ipAddress: actorIp
      });
    }

    recordAuditLog({
      categoria: 'ACCESO',
      operacion: 'LOGIN_EXITOSO',
      modulo: 'Autenticación',
      entidad: 'users',
      entidadId: String(authUser.id),
      descripcion: `Inicio de sesión exitoso con Google Authenticator${usedBackupCode ? ' (código de respaldo)' : ''}: ${authUser.nombreApellido} (${authUser.username}) — Rol: ${authUser.rol}`,
      detalles: { delegacionId: authUser.delegacionId, rol: authUser.rol, via2FA: true, usedBackupCode, trustedDeviceAdded: Boolean(trustedDeviceToken), deviceLabel: trustedDeviceLabel },
      usuario: authUser.username,
      usuarioNombre: authUser.nombreApellido,
      usuarioRol: authUser.rol,
      delegacionId: authUser.delegacionId || 1,
      ipAddress: actorIp
    });

    res.json({
      ...authUser,
      sessionToken: signedSessionToken,
      trustedDeviceToken,
      usedBackupCode
    });
  });

  // 2FA Status & Trusted Devices Management
  app.get('/api/auth/2fa/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const now = Date.now();
    try {
      db.prepare('DELETE FROM trusted_devices WHERE expiresAt <= ?').run(now);
    } catch {}

    const userRow = db.prepare('SELECT totpEnabled, totpBackupCodesJson FROM users WHERE id = ?').get(actor.id) as any;
    const backupHashes = parseJsonSafe<string[]>(userRow?.totpBackupCodesJson, []);
    const candidate = extractTrustedDeviceCandidate(req);
    const currentRaw = candidate ? verifySignedToken(candidate) : null;
    const currentHash = currentRaw ? hashToken(currentRaw) : null;

    const devices = (db.prepare('SELECT id, tokenHash, deviceLabel, userAgent, ipAddress, createdAt, lastUsedAt, expiresAt FROM trusted_devices WHERE userId = ? ORDER BY lastUsedAt DESC').all(actor.id) as any[])
      .map((d) => ({
        id: d.id,
        deviceLabel: d.deviceLabel,
        ipAddress: d.ipAddress,
        createdAt: d.createdAt,
        lastUsedAt: d.lastUsedAt,
        expiresAt: d.expiresAt,
        isCurrent: Boolean(currentHash && d.tokenHash === currentHash)
      }));

    res.json({
      totpEnabled: Boolean(userRow?.totpEnabled),
      backupCodesRemaining: Array.isArray(backupHashes) ? backupHashes.length : 0,
      trustedDevices: devices
    });
  });

  app.post('/api/auth/2fa/setup', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const manualSecret = generateBase32Secret(20);
      const pendingEnc = encryptTotpSecret(manualSecret);
      db.prepare('UPDATE users SET totpPendingSecretEnc = ? WHERE id = ?').run(pendingEnc, actor.id);

      const issuer = 'S.I.S.D.I.F.';
      const accountLabel = `${issuer}:${actor.username}`;
      const otpauthUri = `otpauth://totp/${encodeURIComponent(accountLabel)}?secret=${manualSecret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
      const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 240, margin: 1 });

      res.json({ qrDataUrl, manualSecret, otpauthUri });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al generar configuración 2FA.' });
    }
  });

  app.post('/api/auth/2fa/enable', passwordLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const { password, code, trustCurrentDevice, deviceLabel } = req.body || {};
    if (!code) {
      return res.status(400).json({ error: 'Debe ingresar el código de 6 dígitos de Google Authenticator.' });
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(actor.id) as any;
    if (!userRow) {
      return res.status(403).json({ error: 'Usuario inválido.' });
    }
    if (userRow.rol === 'superusuario' || userRow.password) {
      if (!password || !verifyPassword(String(password), String(userRow.password || ''))) {
        return res.status(403).json({ error: 'La contraseña actual es incorrecta.' });
      }
    }

    const pendingSecret = decryptTotpSecret(userRow.totpPendingSecretEnc);
    if (!pendingSecret) {
      return res.status(400).json({ error: 'No hay una vinculación 2FA pendiente. Genere un nuevo código QR.' });
    }

    const check = verifyTotpCode(pendingSecret, String(code));
    if (!check.valid) {
      return res.status(400).json({ error: 'El código de Google Authenticator no coincide. Verifique la hora de su dispositivo.' });
    }

    const { plainCodes, hashedCodes } = generateBackupCodes(8);
    const activeEnc = encryptTotpSecret(pendingSecret);

    db.prepare(`
      UPDATE users
      SET totpEnabled = 1,
          totpSecretEnc = ?,
          totpPendingSecretEnc = NULL,
          totpBackupCodesJson = ?,
          totpLastStep = ?
      WHERE id = ?
    `).run(activeEnc, JSON.stringify(hashedCodes), check.step ?? null, actor.id);

    let trustedDeviceToken: string | undefined;
    if (trustCurrentDevice === true) {
      const td = createTrustedDevice(actor.id, req, res, deviceLabel);
      trustedDeviceToken = td.signedToken;
    }

    recordAuditLog({
      categoria: 'SEGURIDAD',
      operacion: '2FA_ACTIVADO',
      modulo: 'Autenticación',
      entidad: 'users',
      entidadId: String(actor.id),
      descripcion: `Verificación en dos pasos (Google Authenticator) activada para ${actor.username}`,
      detalles: { trustCurrentDevice: Boolean(trustCurrentDevice) },
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: actor.delegacionId || 1,
      ipAddress: getClientIp(req)
    });

    res.json({
      success: true,
      backupCodes: plainCodes,
      trustedDeviceToken
    });
  });

  app.post('/api/auth/2fa/disable', passwordLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const { password, code } = req.body || {};
    if (!code) {
      return res.status(400).json({ error: 'Debe ingresar un código 2FA o de respaldo válido.' });
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(actor.id) as any;
    if (!userRow) {
      return res.status(403).json({ error: 'Usuario inválido.' });
    }
    if (userRow.rol === 'superusuario' || userRow.password) {
      if (!password || !verifyPassword(String(password), String(userRow.password || ''))) {
        return res.status(403).json({ error: 'La contraseña actual es incorrecta.' });
      }
    }
    if (!userRow.totpEnabled || !userRow.totpSecretEnc) {
      return res.status(400).json({ error: 'La verificación en dos pasos no se encuentra activa.' });
    }

    const secret = decryptTotpSecret(userRow.totpSecretEnc);
    const check = secret ? verifyTotpCode(secret, String(code), userRow.totpLastStep) : { valid: false };
    const backupOk = !check.valid ? consumeBackupCode(userRow, String(code)) : false;
    if (!check.valid && !backupOk) {
      return res.status(400).json({ error: 'Código de Google Authenticator o respaldo incorrecto.' });
    }

    db.prepare(`
      UPDATE users
      SET totpEnabled = 0,
          totpSecretEnc = NULL,
          totpPendingSecretEnc = NULL,
          totpBackupCodesJson = NULL,
          totpLastStep = NULL
      WHERE id = ?
    `).run(actor.id);
    db.prepare('DELETE FROM trusted_devices WHERE userId = ?').run(actor.id);
    clearTrustedDeviceCookie(req, res);

    recordAuditLog({
      categoria: 'SEGURIDAD',
      operacion: '2FA_DESACTIVADO',
      modulo: 'Autenticación',
      entidad: 'users',
      entidadId: String(actor.id),
      descripcion: `Verificación en dos pasos desactivada por el usuario ${actor.username}`,
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: actor.delegacionId || 1,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true });
  });

  app.post('/api/auth/2fa/trusted-devices/current', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const { code, deviceLabel } = req.body || {};
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(actor.id) as any;
    if (!userRow?.totpEnabled || !userRow?.totpSecretEnc) {
      return res.status(400).json({ error: 'Debe activar Google Authenticator antes de registrar dispositivos de confianza.' });
    }

    const secret = decryptTotpSecret(userRow.totpSecretEnc);
    const check = secret ? verifyTotpCode(secret, String(code || ''), userRow.totpLastStep) : { valid: false };
    if (!check.valid) {
      return res.status(400).json({ error: 'Ingrese un código actual válido de Google Authenticator para confirmar este dispositivo.' });
    }
    if (typeof check.step === 'number') {
      try {
        db.prepare('UPDATE users SET totpLastStep = ? WHERE id = ?').run(check.step, userRow.id);
      } catch {}
    }

    const td = createTrustedDevice(actor.id, req, res, deviceLabel);
    recordAuditLog({
      categoria: 'SEGURIDAD',
      operacion: 'DISPOSITIVO_CONFIANZA_AGREGADO',
      modulo: 'Autenticación',
      entidad: 'trusted_devices',
      entidadId: String(actor.id),
      descripcion: `Dispositivo de confianza agregado manualmente (${td.deviceLabel}) por ${actor.username}`,
      detalles: { deviceLabel: td.deviceLabel },
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: actor.delegacionId || 1,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true, trustedDeviceToken: td.signedToken, deviceLabel: td.deviceLabel, expiresAt: td.expiresAt });
  });

  app.delete('/api/auth/2fa/trusted-devices/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de dispositivo inválido.' });

    const existing = db.prepare('SELECT * FROM trusted_devices WHERE id = ? AND userId = ?').get(id, actor.id) as any;
    if (!existing) return res.status(404).json({ error: 'Dispositivo no encontrado.' });

    const candidate = extractTrustedDeviceCandidate(req);
    const currentRaw = candidate ? verifySignedToken(candidate) : null;
    if (currentRaw && hashToken(currentRaw) === existing.tokenHash) {
      clearTrustedDeviceCookie(req, res);
    }

    db.prepare('DELETE FROM trusted_devices WHERE id = ? AND userId = ?').run(id, actor.id);

    recordAuditLog({
      categoria: 'SEGURIDAD',
      operacion: 'DISPOSITIVO_CONFIANZA_REVOCADO',
      modulo: 'Autenticación',
      entidad: 'trusted_devices',
      entidadId: String(id),
      descripcion: `Dispositivo de confianza revocado (${existing.deviceLabel}) por ${actor.username}`,
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: actor.delegacionId || 1,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true });
  });

  app.delete('/api/auth/2fa/trusted-devices', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const info = db.prepare('DELETE FROM trusted_devices WHERE userId = ?').run(actor.id);
    clearTrustedDeviceCookie(req, res);

    recordAuditLog({
      categoria: 'SEGURIDAD',
      operacion: 'DISPOSITIVOS_CONFIANZA_REVOCADOS',
      modulo: 'Autenticación',
      entidad: 'trusted_devices',
      entidadId: String(actor.id),
      descripcion: `Revocación masiva de dispositivos de confianza (${info.changes || 0}) por ${actor.username}`,
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: actor.delegacionId || 1,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true, count: info.changes || 0 });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json(req.authUser);
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res: Response) => {
    const authUser = resolveAuthenticatedUser(req);
    if (req.sessionTokenHash) {
      try {
        db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(req.sessionTokenHash);
      } catch {}
    }
    clearSessionCookie(req, res);
    if (authUser) {
      recordAuditLog({
        categoria: 'ACCESO',
        operacion: 'LOGOUT',
        modulo: 'Autenticación',
        entidad: 'users',
        entidadId: String(authUser.id),
        descripcion: `Cierre de sesión de ${authUser.username} (${authUser.nombreApellido})`,
        usuario: authUser.username,
        usuarioNombre: authUser.nombreApellido,
        usuarioRol: authUser.rol,
        delegacionId: authUser.delegacionId || 1,
        ipAddress: getClientIp(req)
      });
    }
    res.json({ success: true });
  });

  app.post('/api/auth/change-password', passwordLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const { userId, oldPassword, newPassword } = req.body || {};
    const targetUserId = userId ? Number(userId) : actor.id;

    if (targetUserId !== actor.id && actor.rol !== 'superusuario' && (actor.readOnly || !actor.canChangeUserPasswords)) {
      return res.status(403).json({ error: 'No posee permisos para cambiar la contraseña de otros usuarios.' });
    }

    const strengthError = validatePasswordStrength(String(newPassword || ''));
    if (strengthError) {
      return res.status(400).json({ error: strengthError });
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as any;
    if (!userRow) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }
    if (userRow.rol === 'superusuario' && actor.rol !== 'superusuario') {
      return res.status(403).json({ error: 'Solo el Superusuario puede modificar la contraseña de una cuenta Superusuario.' });
    }
    if (targetUserId !== actor.id && !canAccessDelegacion(actor, userRow.delegacionId)) {
      return res.status(403).json({ error: 'No posee autorización sobre usuarios de otra delegación.' });
    }
    if (!userRow.password || !verifyPassword(String(oldPassword || ''), String(userRow.password || ''))) {
      return res.status(400).json({ error: 'La contraseña actual no es correcta.' });
    }

    const newHash = hashPassword(String(newPassword));
    db.prepare('UPDATE users SET password = ? WHERE id = ?').run(newHash, targetUserId);
    // Invalidate all other active sessions for security
    revokeUserSessions(targetUserId, req.sessionTokenHash);

    recordAuditLog({
      categoria: 'SEGURIDAD',
      operacion: 'CAMBIO_CLAVE',
      modulo: 'Autenticación',
      entidad: 'users',
      entidadId: String(userRow.id),
      descripcion: `Actualización de contraseña del usuario ${userRow.username} (${userRow.nombreApellido})`,
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: userRow.delegacionId || actor.delegacionId || 1,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true, message: 'Contraseña actualizada exitosamente' });
  });

  app.get('/api/users', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!canManageUsers(actor)) {
      return res.status(403).json({ error: 'No posee permisos para consultar la nómina de usuarios.' });
    }
    const rows = db.prepare('SELECT * FROM users ORDER BY id ASC').all() as any[];
    const parsed = rows
      .filter((u) => actor.rol === 'superusuario' || (u.rol !== 'superusuario' && canAccessDelegacion(actor, u.delegacionId)))
      .map((u) => sanitizeUserRow(u));
    res.json(parsed);
  });

  app.post('/api/users', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.readOnly || !actor.canCreate || !canManageUsers(actor)) {
      return res.status(403).json({ error: 'Sin permisos para crear usuarios.' });
    }

    const u = req.body || {};
    const cleanUsername = String(u.username || '').trim();
    const cleanPassword = String(u.password || '').trim();
    const cleanEmail = String(u.email || '').trim();
    const cleanName = String(u.nombreApellido || '').trim();
    const targetRol = String(u.rol || 'Operador').trim();
    const isSuper = targetRol === 'superusuario';

    if (!cleanUsername || !cleanEmail || !cleanName) {
      return res.status(400).json({ error: 'Nombre, correo y usuario son obligatorios.' });
    }
    if (isSuper && actor.rol !== 'superusuario') {
      return res.status(403).json({ error: 'Solo el Superusuario puede crear cuentas de Superusuario.' });
    }
    if (!cleanPassword) {
      return res.status(400).json({ error: 'Debe asignar una contraseña inicial para el usuario.' });
    }
    const pwErr = validatePasswordStrength(cleanPassword);
    if (pwErr) {
      return res.status(400).json({ error: pwErr });
    }

    const isReadOnly = isSuper ? false : Boolean(u.readOnly);
    const targetDelId = Number(u.delegacionId) || actor.delegacionId || 1;
    if (!canAccessDelegacion(actor, targetDelId)) {
      return res.status(403).json({ error: 'No puede crear usuarios en una delegación no asignada.' });
    }

    const rawMods = Array.isArray(u.allowedModules) ? u.allowedModules : [];
    const safeMods = isSuper ? rawMods : rawMods.filter((m: string) => m !== 'auditoria' && (actor.rol === 'superusuario' || m !== 'modulos'));
    const rawDelIds = Array.isArray(u.allowedDelegacionIds) ? u.allowedDelegacionIds.map(Number) : [targetDelId];
    const safeDelIds = actor.rol === 'superusuario' ? rawDelIds : rawDelIds.filter((d: number) => canAccessDelegacion(actor, d));
    if (!safeDelIds.includes(targetDelId)) safeDelIds.push(targetDelId);

    const canGrantChangePw = actor.rol === 'superusuario' || actor.canChangeUserPasswords;
    const canGrantManage2FA = actor.rol === 'superusuario' || actor.canManageUser2FA;
    const canGrantConfigurePlazos = actor.rol === 'superusuario' || actor.canConfigurePlazos;
    const canGrantSeguimiento = actor.rol === 'superusuario' || actor.canManageSeguimientoExpedientes;
    const grantedChangePw = isSuper ? 1 : (isReadOnly ? 0 : (canGrantChangePw && u.canChangeUserPasswords ? 1 : 0));
    const grantedManage2FA = isSuper ? 1 : (isReadOnly ? 0 : (canGrantManage2FA && u.canManageUser2FA ? 1 : 0));
    const grantedConfigurePlazos = isSuper ? 1 : (isReadOnly ? 0 : (canGrantConfigurePlazos && u.canConfigurePlazos ? 1 : 0));
    const grantedSeguimiento = isSuper ? 1 : (isReadOnly ? 0 : (canGrantSeguimiento && u.canManageSeguimientoExpedientes ? 1 : 0));

    try {
      const stmt = db.prepare(`
        INSERT INTO users (username, email, password, nombreApellido, rol, delegacionId, canCreate, canEdit, canDelete, readOnly, canExport, canResetCounters, canChangeUserPasswords, canManageUser2FA, canConfigurePlazos, canManageSeguimientoExpedientes, allowedModules, allowedDelegacionIds, canAdminModules)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        cleanUsername,
        cleanEmail,
        hashPassword(cleanPassword),
        cleanName,
        targetRol,
        targetDelId,
        isSuper ? 1 : (isReadOnly ? 0 : (u.canCreate !== false ? 1 : 0)),
        isSuper ? 1 : (isReadOnly ? 0 : (u.canEdit !== false ? 1 : 0)),
        isSuper ? 1 : (isReadOnly ? 0 : (u.canDelete ? 1 : 0)),
        isReadOnly ? 1 : 0,
        isSuper ? 1 : (u.canExport !== false ? 1 : 0),
        isSuper ? 1 : (isReadOnly ? 0 : (u.canResetCounters ? 1 : 0)),
        grantedChangePw,
        grantedManage2FA,
        grantedConfigurePlazos,
        grantedSeguimiento,
        JSON.stringify(safeMods),
        JSON.stringify(safeDelIds),
        isSuper ? 1 : (isReadOnly ? 0 : (actor.rol === 'superusuario' && u.canAdminModules ? 1 : 0))
      );
      res.json({ id: info.lastInsertRowid, success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.put('/api/users/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de usuario inválido' });
    if (actor.readOnly || !actor.canEdit || !canManageUsers(actor)) {
      return res.status(403).json({ error: 'Sin permisos para modificar usuarios.' });
    }

    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
    if (!existing) return res.status(404).json({ error: 'Usuario no encontrado' });

    const u = req.body || {};
    const targetRol = String(u.rol || existing.rol).trim();
    const isSuper = targetRol === 'superusuario';
    if ((existing.rol === 'superusuario' || isSuper) && actor.rol !== 'superusuario') {
      return res.status(403).json({ error: 'Solo el Superusuario puede administrar cuentas de Superusuario.' });
    }
    if (!canAccessDelegacion(actor, existing.delegacionId)) {
      return res.status(403).json({ error: 'No posee autorización sobre usuarios de otra delegación.' });
    }

    const newPlainPass = u.password ? String(u.password).trim() : '';
    let finalPasswordHash = existing.password || '';
    if (newPlainPass) {
      if (id !== actor.id && actor.rol !== 'superusuario' && !actor.canChangeUserPasswords) {
        return res.status(403).json({ error: 'No posee permiso para modificar la contraseña de otros usuarios.' });
      }
      const pwErr = validatePasswordStrength(newPlainPass);
      if (pwErr) return res.status(400).json({ error: pwErr });
      finalPasswordHash = hashPassword(newPlainPass);
    } else if (!finalPasswordHash) {
      return res.status(400).json({ error: 'Debe asignar una contraseña para el usuario.' });
    }
    const isReadOnly = isSuper ? false : Boolean(u.readOnly);
    const targetDelId = Number(u.delegacionId) || existing.delegacionId || 1;
    if (!canAccessDelegacion(actor, targetDelId)) {
      return res.status(403).json({ error: 'No puede reasignar a una delegación no autorizada.' });
    }

    const rawMods = Array.isArray(u.allowedModules) ? u.allowedModules : parseJsonSafe<string[]>(existing.allowedModules, []);
    const safeMods = isSuper ? rawMods : rawMods.filter((m: string) => m !== 'auditoria' && (actor.rol === 'superusuario' || m !== 'modulos'));
    const rawDelIds = Array.isArray(u.allowedDelegacionIds) ? u.allowedDelegacionIds.map(Number) : [targetDelId];
    const safeDelIds = actor.rol === 'superusuario' ? rawDelIds : rawDelIds.filter((d: number) => canAccessDelegacion(actor, d));
    if (!safeDelIds.includes(targetDelId)) safeDelIds.push(targetDelId);

    const canGrantChangePw = actor.rol === 'superusuario' || actor.canChangeUserPasswords;
    const canGrantManage2FA = actor.rol === 'superusuario' || actor.canManageUser2FA;
    const canGrantConfigurePlazos = actor.rol === 'superusuario' || actor.canConfigurePlazos;
    const canGrantSeguimiento = actor.rol === 'superusuario' || actor.canManageSeguimientoExpedientes;
    const nextChangePw = isSuper ? 1 : (isReadOnly ? 0 : (canGrantChangePw ? (u.canChangeUserPasswords ? 1 : 0) : (existing.canChangeUserPasswords ? 1 : 0)));
    const nextManage2FA = isSuper ? 1 : (isReadOnly ? 0 : (canGrantManage2FA ? (u.canManageUser2FA ? 1 : 0) : (existing.canManageUser2FA ? 1 : 0)));
    const nextConfigurePlazos = isSuper ? 1 : (isReadOnly ? 0 : (canGrantConfigurePlazos ? (u.canConfigurePlazos ? 1 : 0) : (existing.canConfigurePlazos ? 1 : 0)));
    const nextSeguimiento = isSuper ? 1 : (isReadOnly ? 0 : (canGrantSeguimiento ? (u.canManageSeguimientoExpedientes ? 1 : 0) : (existing.canManageSeguimientoExpedientes ? 1 : 0)));

    try {
      const stmt = db.prepare(`
        UPDATE users SET
          username = ?,
          email = ?,
          password = ?,
          nombreApellido = ?,
          rol = ?,
          delegacionId = ?,
          canCreate = ?,
          canEdit = ?,
          canDelete = ?,
          readOnly = ?,
          canExport = ?,
          canResetCounters = ?,
          canChangeUserPasswords = ?,
          canManageUser2FA = ?,
          canConfigurePlazos = ?,
          canManageSeguimientoExpedientes = ?,
          allowedModules = ?,
          allowedDelegacionIds = ?,
          canAdminModules = ?
        WHERE id = ?
      `);
      stmt.run(
        String(u.username || existing.username).trim(),
        String(u.email || existing.email).trim(),
        finalPasswordHash,
        String(u.nombreApellido || existing.nombreApellido).trim(),
        targetRol,
        targetDelId,
        isSuper ? 1 : (isReadOnly ? 0 : (u.canCreate !== false ? 1 : 0)),
        isSuper ? 1 : (isReadOnly ? 0 : (u.canEdit !== false ? 1 : 0)),
        isSuper ? 1 : (isReadOnly ? 0 : (u.canDelete ? 1 : 0)),
        isReadOnly ? 1 : 0,
        isSuper ? 1 : (u.canExport !== false ? 1 : 0),
        isSuper ? 1 : (isReadOnly ? 0 : (u.canResetCounters ? 1 : 0)),
        nextChangePw,
        nextManage2FA,
        nextConfigurePlazos,
        nextSeguimiento,
        JSON.stringify(safeMods),
        JSON.stringify(safeDelIds),
        isSuper ? 1 : (isReadOnly ? 0 : (actor.rol === 'superusuario' ? (u.canAdminModules ? 1 : 0) : (existing.canAdminModules ? 1 : 0))),
        id
      );

      // Revoke existing sessions if credentials or permissions were changed for another user
      if (id !== actor.id || newPlainPass) {
        revokeUserSessions(id, id === actor.id ? req.sessionTokenHash : undefined);
      }

      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/users/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de usuario inválido' });
    if (actor.readOnly || !actor.canDelete || !canManageUsers(actor)) {
      return res.status(403).json({ error: 'Sin permisos para eliminar usuarios.' });
    }
    if (id === actor.id) {
      return res.status(400).json({ error: 'No puede eliminar su propio usuario con sesión activa.' });
    }
    const existing = db.prepare('SELECT rol, delegacionId FROM users WHERE id = ?').get(id) as { rol: string; delegacionId: number } | undefined;
    if (!existing) return res.status(404).json({ error: 'Usuario no encontrado' });
    if (existing.rol === 'superusuario') {
      return res.status(403).json({ error: 'No es posible eliminar cuentas de Superusuario.' });
    }
    if (!canAccessDelegacion(actor, existing.delegacionId)) {
      return res.status(403).json({ error: 'Sin autorización para eliminar usuarios de otra delegación.' });
    }
    revokeUserSessions(id);
    db.prepare('DELETE FROM trusted_devices WHERE userId = ?').run(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    res.json({ success: true });
  });

  // Delegated: Change another user's password (Superuser or canChangeUserPasswords)
  app.post('/api/users/:id/change-password', passwordLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.rol !== 'superusuario' && (actor.readOnly || !actor.canChangeUserPasswords)) {
      return res.status(403).json({ error: 'No posee permisos para cambiar contraseñas de otros usuarios.' });
    }
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de usuario inválido.' });

    const { newPassword, confirmPassword } = req.body || {};
    if (!newPassword) {
      return res.status(400).json({ error: 'Debe ingresar la nueva contraseña.' });
    }

    const strengthError = validatePasswordStrength(String(newPassword));
    if (strengthError) {
      return res.status(400).json({ error: strengthError });
    }

    const actorRow = db.prepare('SELECT rol, password FROM users WHERE id = ?').get(actor.id) as { rol?: string; password?: string } | undefined;
    if (!actorRow) {
      return res.status(403).json({ error: 'Usuario operador inválido.' });
    }
    if (actorRow.rol === 'superusuario' || actorRow.password) {
      if (!confirmPassword || !verifyPassword(String(confirmPassword), String(actorRow.password || ''))) {
        return res.status(403).json({ error: 'Su contraseña de confirmación es incorrecta.' });
      }
    }

    const targetRow = db.prepare('SELECT id, username, nombreApellido, rol, delegacionId FROM users WHERE id = ?').get(id) as any;
    if (!targetRow) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (targetRow.rol === 'superusuario' && actor.rol !== 'superusuario') {
      return res.status(403).json({ error: 'Solo el Superusuario puede modificar la contraseña de una cuenta Superusuario.' });
    }
    if (!canAccessDelegacion(actor, targetRow.delegacionId)) {
      return res.status(403).json({ error: 'No posee autorización sobre usuarios de otra delegación.' });
    }

    db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hashPassword(String(newPassword)), id);
    revokeUserSessions(id, id === actor.id ? req.sessionTokenHash : undefined);

    recordAuditLog({
      categoria: 'SEGURIDAD',
      operacion: 'CAMBIO_CLAVE_ADMIN',
      modulo: 'Gestión de Usuarios',
      entidad: 'users',
      entidadId: String(targetRow.id),
      descripcion: `Cambio administrativo de contraseña para ${targetRow.username} (${targetRow.nombreApellido}) ejecutado por ${actor.username}`,
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: targetRow.delegacionId || actor.delegacionId || 1,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true, message: 'Contraseña actualizada exitosamente.' });
  });

  // Delegated: Setup Google Authenticator (2FA) for another user
  app.post('/api/users/:id/2fa/setup', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (actor.rol !== 'superusuario' && (actor.readOnly || !actor.canManageUser2FA)) {
        return res.status(403).json({ error: 'No posee permisos para activar o desactivar 2FA de otros usuarios.' });
      }
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID de usuario inválido.' });

      const targetRow = db.prepare('SELECT id, username, rol, delegacionId FROM users WHERE id = ?').get(id) as any;
      if (!targetRow) return res.status(404).json({ error: 'Usuario no encontrado.' });
      if (targetRow.rol === 'superusuario' && actor.rol !== 'superusuario') {
        return res.status(403).json({ error: 'Solo el Superusuario puede gestionar el 2FA de una cuenta Superusuario.' });
      }
      if (!canAccessDelegacion(actor, targetRow.delegacionId)) {
        return res.status(403).json({ error: 'No posee autorización sobre usuarios de otra delegación.' });
      }

      const manualSecret = generateBase32Secret(20);
      const pendingEnc = encryptTotpSecret(manualSecret);
      db.prepare('UPDATE users SET totpPendingSecretEnc = ? WHERE id = ?').run(pendingEnc, targetRow.id);

      const issuer = 'S.I.S.D.I.F.';
      const accountLabel = `${issuer}:${targetRow.username}`;
      const otpauthUri = `otpauth://totp/${encodeURIComponent(accountLabel)}?secret=${manualSecret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
      const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 240, margin: 1 });

      res.json({ qrDataUrl, manualSecret, otpauthUri });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al generar configuración 2FA para el usuario.' });
    }
  });

  // Delegated: Confirm & Enable Google Authenticator (2FA) for another user
  app.post('/api/users/:id/2fa/enable', passwordLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.rol !== 'superusuario' && (actor.readOnly || !actor.canManageUser2FA)) {
      return res.status(403).json({ error: 'No posee permisos para activar 2FA de otros usuarios.' });
    }
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de usuario inválido.' });

    const { confirmPassword, code } = req.body || {};
    if (!code) {
      return res.status(400).json({ error: 'Debe ingresar el código de 6 dígitos de Google Authenticator.' });
    }

    const actorRow = db.prepare('SELECT rol, password FROM users WHERE id = ?').get(actor.id) as { rol?: string; password?: string } | undefined;
    if (!actorRow) {
      return res.status(403).json({ error: 'Usuario operador inválido.' });
    }
    if (actorRow.rol === 'superusuario' || actorRow.password) {
      if (!confirmPassword || !verifyPassword(String(confirmPassword), String(actorRow.password || ''))) {
        return res.status(403).json({ error: 'Su contraseña de confirmación es incorrecta.' });
      }
    }

    const targetRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
    if (!targetRow) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (targetRow.rol === 'superusuario' && actor.rol !== 'superusuario') {
      return res.status(403).json({ error: 'Solo el Superusuario puede gestionar el 2FA de una cuenta Superusuario.' });
    }
    if (!canAccessDelegacion(actor, targetRow.delegacionId)) {
      return res.status(403).json({ error: 'No posee autorización sobre usuarios de otra delegación.' });
    }

    const pendingSecret = decryptTotpSecret(targetRow.totpPendingSecretEnc);
    if (!pendingSecret) {
      return res.status(400).json({ error: 'No hay una vinculación 2FA pendiente para este usuario. Genere un nuevo QR.' });
    }

    const check = verifyTotpCode(pendingSecret, String(code));
    if (!check.valid) {
      return res.status(400).json({ error: 'El código de Google Authenticator no coincide. Verifique la hora del dispositivo.' });
    }

    const { plainCodes, hashedCodes } = generateBackupCodes(8);
    const activeEnc = encryptTotpSecret(pendingSecret);

    db.prepare(`
      UPDATE users
      SET totpEnabled = 1,
          totpSecretEnc = ?,
          totpPendingSecretEnc = NULL,
          totpBackupCodesJson = ?,
          totpLastStep = ?
      WHERE id = ?
    `).run(activeEnc, JSON.stringify(hashedCodes), check.step ?? null, targetRow.id);

    recordAuditLog({
      categoria: 'SEGURIDAD',
      operacion: '2FA_ACTIVADO_ADMIN',
      modulo: 'Gestión de Usuarios',
      entidad: 'users',
      entidadId: String(targetRow.id),
      descripcion: `Activación administrativa de Google Authenticator (2FA) para ${targetRow.username} (${targetRow.nombreApellido}) por ${actor.username}`,
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: targetRow.delegacionId || actor.delegacionId || 1,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true, backupCodes: plainCodes });
  });

  // Delegated: Disable / Reset Google Authenticator (2FA) for another user
  const handleAdminDisable2FA = (req: AuthedRequest, res: Response, auditOp: '2FA_DESACTIVADO_ADMIN' | '2FA_RESET_ADMIN') => {
    const actor = req.authUser!;
    if (actor.rol !== 'superusuario' && (actor.readOnly || !actor.canManageUser2FA)) {
      return res.status(403).json({ error: 'No posee permisos para desactivar 2FA de otros usuarios.' });
    }
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de usuario inválido.' });
    const { confirmPassword } = req.body || {};
    const actorRow = db.prepare('SELECT rol, password FROM users WHERE id = ?').get(actor.id) as { rol?: string; password?: string } | undefined;
    if (!actorRow) {
      return res.status(403).json({ error: 'Usuario operador inválido.' });
    }
    if (actorRow.rol === 'superusuario' || actorRow.password) {
      if (!confirmPassword || !verifyPassword(String(confirmPassword), String(actorRow.password || ''))) {
        return res.status(403).json({ error: 'Contraseña de confirmación incorrecta.' });
      }
    }
    const targetRow = db.prepare('SELECT id, username, nombreApellido, rol, delegacionId FROM users WHERE id = ?').get(id) as any;
    if (!targetRow) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (targetRow.rol === 'superusuario' && actor.rol !== 'superusuario') {
      return res.status(403).json({ error: 'Solo el Superusuario puede desactivar el 2FA de una cuenta Superusuario.' });
    }
    if (!canAccessDelegacion(actor, targetRow.delegacionId)) {
      return res.status(403).json({ error: 'No posee autorización sobre usuarios de otra delegación.' });
    }

    db.prepare(`
      UPDATE users
      SET totpEnabled = 0,
          totpSecretEnc = NULL,
          totpPendingSecretEnc = NULL,
          totpBackupCodesJson = NULL,
          totpLastStep = NULL
      WHERE id = ?
    `).run(id);
    db.prepare('DELETE FROM trusted_devices WHERE userId = ?').run(id);

    recordAuditLog({
      categoria: 'SEGURIDAD',
      operacion: auditOp,
      modulo: 'Gestión de Usuarios',
      entidad: 'users',
      entidadId: String(targetRow.id),
      descripcion: `Desactivación administrativa de Google Authenticator (2FA) y dispositivos de confianza de ${targetRow.username} (${targetRow.nombreApellido}) por ${actor.username}`,
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: targetRow.delegacionId || actor.delegacionId || 1,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true });
  };

  app.post('/api/users/:id/2fa/disable', passwordLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    handleAdminDisable2FA(req, res, '2FA_DESACTIVADO_ADMIN');
  });

  app.post('/api/users/:id/reset-2fa', passwordLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    handleAdminDisable2FA(req, res, '2FA_RESET_ADMIN');
  });

  // Roles y Perfiles de Permisos
  app.get('/api/roles', requireAuth, (_req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM custom_roles ORDER BY id ASC').all() as any[];
    const parsed = rows.map((r) => {
      const isSuper = r.nombre === 'superusuario';
      const isReadOnly = isSuper ? false : Boolean(r.readOnly);
      return {
        id: r.id,
        nombre: r.nombre,
        descripcion: r.descripcion,
        canCreate: isSuper ? true : (isReadOnly ? false : (r.canCreate !== undefined ? Boolean(r.canCreate) : true)),
        canEdit: isSuper ? true : (isReadOnly ? false : (r.canEdit !== undefined ? Boolean(r.canEdit) : true)),
        canDelete: isSuper ? true : (isReadOnly ? false : Boolean(r.canDelete)),
        readOnly: isReadOnly,
        canExport: isSuper ? true : (r.canExport !== undefined ? Boolean(r.canExport) : true),
        canResetCounters: isSuper ? true : (isReadOnly ? false : Boolean(r.canResetCounters)),
        canChangeUserPasswords: isSuper ? true : (isReadOnly ? false : Boolean(r.canChangeUserPasswords)),
        canManageUser2FA: isSuper ? true : (isReadOnly ? false : Boolean(r.canManageUser2FA)),
        canConfigurePlazos: isSuper ? true : (isReadOnly ? false : Boolean(r.canConfigurePlazos)),
        canManageSeguimientoExpedientes: isSuper ? true : (isReadOnly ? false : Boolean(r.canManageSeguimientoExpedientes)),
        allowedModules: typeof r.allowedModules === 'string'
          ? (() => { try { return JSON.parse(r.allowedModules); } catch { return []; } })()
          : (Array.isArray(r.allowedModules) ? r.allowedModules : []),
        allDelegacionesAccess: Boolean(r.allDelegacionesAccess),
        canAdminModules: isSuper ? true : (isReadOnly ? false : Boolean(r.canAdminModules)),
        isSystem: Boolean(r.isSystem),
        createdAt: r.createdAt
      };
    });
    res.json(parsed);
  });

  app.post('/api/roles', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.readOnly || !actor.canCreate || !canManageUsers(actor)) {
      return res.status(403).json({ error: 'Sin permisos para crear roles.' });
    }
    const r = req.body || {};
    const roleName = String(r.nombre || '').trim();
    if (!roleName) return res.status(400).json({ error: 'El nombre del rol es obligatorio.' });
    if (roleName === 'superusuario' && actor.rol !== 'superusuario') {
      return res.status(403).json({ error: 'Rol reservado exclusivamente al Superusuario.' });
    }
    const isReadOnly = Boolean(r.readOnly);
    const rawMods = Array.isArray(r.allowedModules) ? r.allowedModules : [];
    const safeMods = roleName === 'superusuario' ? rawMods : rawMods.filter((m: string) => m !== 'auditoria');
    const canGrantChangePw = actor.rol === 'superusuario' || actor.canChangeUserPasswords;
    const canGrantManage2FA = actor.rol === 'superusuario' || actor.canManageUser2FA;
    const canGrantConfigurePlazos = actor.rol === 'superusuario' || actor.canConfigurePlazos;
    const canGrantSeguimiento = actor.rol === 'superusuario' || actor.canManageSeguimientoExpedientes;
    try {
      const stmt = db.prepare(`
        INSERT INTO custom_roles (nombre, descripcion, canCreate, canEdit, canDelete, readOnly, canExport, canResetCounters, canChangeUserPasswords, canManageUser2FA, canConfigurePlazos, canManageSeguimientoExpedientes, allowedModules, allDelegacionesAccess, canAdminModules, isSystem, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `);
      const info = stmt.run(
        roleName,
        String(r.descripcion || ''),
        isReadOnly ? 0 : (r.canCreate !== false ? 1 : 0),
        isReadOnly ? 0 : (r.canEdit !== false ? 1 : 0),
        isReadOnly ? 0 : (r.canDelete ? 1 : 0),
        isReadOnly ? 1 : 0,
        r.canExport !== false ? 1 : 0,
        isReadOnly ? 0 : (r.canResetCounters ? 1 : 0),
        isReadOnly ? 0 : (canGrantChangePw && r.canChangeUserPasswords ? 1 : 0),
        isReadOnly ? 0 : (canGrantManage2FA && r.canManageUser2FA ? 1 : 0),
        isReadOnly ? 0 : (canGrantConfigurePlazos && r.canConfigurePlazos ? 1 : 0),
        isReadOnly ? 0 : (canGrantSeguimiento && r.canManageSeguimientoExpedientes ? 1 : 0),
        JSON.stringify(safeMods),
        actor.rol === 'superusuario' && r.allDelegacionesAccess ? 1 : 0,
        isReadOnly ? 0 : (actor.rol === 'superusuario' && r.canAdminModules ? 1 : 0),
        0
      );
      res.json({ id: info.lastInsertRowid, success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.put('/api/roles/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de rol inválido' });
    if (actor.readOnly || !actor.canEdit || !canManageUsers(actor)) {
      return res.status(403).json({ error: 'Sin permisos para editar roles.' });
    }
    const existing = db.prepare('SELECT * FROM custom_roles WHERE id = ?').get(id) as any;
    if (!existing) return res.status(404).json({ error: 'Rol no encontrado' });

    const r = req.body || {};
    const targetName = String(r.nombre || existing.nombre).trim();
    if ((existing.nombre === 'superusuario' || targetName === 'superusuario') && actor.rol !== 'superusuario') {
      return res.status(403).json({ error: 'Solo el Superusuario puede modificar el rol Superusuario.' });
    }
    const isSuper = targetName === 'superusuario';
    const isReadOnly = isSuper ? false : Boolean(r.readOnly);
    const rawMods = Array.isArray(r.allowedModules) ? r.allowedModules : [];
    const safeMods = isSuper ? rawMods : rawMods.filter((m: string) => m !== 'auditoria');
    const canGrantChangePw = actor.rol === 'superusuario' || actor.canChangeUserPasswords;
    const canGrantManage2FA = actor.rol === 'superusuario' || actor.canManageUser2FA;
    const canGrantConfigurePlazos = actor.rol === 'superusuario' || actor.canConfigurePlazos;
    const canGrantSeguimiento = actor.rol === 'superusuario' || actor.canManageSeguimientoExpedientes;

    try {
      const stmt = db.prepare(`
        UPDATE custom_roles SET
          nombre = ?,
          descripcion = ?,
          canCreate = ?,
          canEdit = ?,
          canDelete = ?,
          readOnly = ?,
          canExport = ?,
          canResetCounters = ?,
          canChangeUserPasswords = ?,
          canManageUser2FA = ?,
          canConfigurePlazos = ?,
          canManageSeguimientoExpedientes = ?,
          allowedModules = ?,
          allDelegacionesAccess = ?,
          canAdminModules = ?
        WHERE id = ?
      `);
      stmt.run(
        targetName,
        String(r.descripcion || ''),
        isSuper ? 1 : (isReadOnly ? 0 : (r.canCreate !== false ? 1 : 0)),
        isSuper ? 1 : (isReadOnly ? 0 : (r.canEdit !== false ? 1 : 0)),
        isSuper ? 1 : (isReadOnly ? 0 : (r.canDelete ? 1 : 0)),
        isReadOnly ? 1 : 0,
        isSuper ? 1 : (r.canExport !== false ? 1 : 0),
        isSuper ? 1 : (isReadOnly ? 0 : (r.canResetCounters ? 1 : 0)),
        isSuper ? 1 : (isReadOnly ? 0 : (canGrantChangePw ? (r.canChangeUserPasswords ? 1 : 0) : (existing.canChangeUserPasswords ? 1 : 0))),
        isSuper ? 1 : (isReadOnly ? 0 : (canGrantManage2FA ? (r.canManageUser2FA ? 1 : 0) : (existing.canManageUser2FA ? 1 : 0))),
        isSuper ? 1 : (isReadOnly ? 0 : (canGrantConfigurePlazos ? (r.canConfigurePlazos ? 1 : 0) : (existing.canConfigurePlazos ? 1 : 0))),
        isSuper ? 1 : (isReadOnly ? 0 : (canGrantSeguimiento ? (r.canManageSeguimientoExpedientes ? 1 : 0) : (existing.canManageSeguimientoExpedientes ? 1 : 0))),
        JSON.stringify(safeMods),
        isSuper ? 1 : (actor.rol === 'superusuario' ? (r.allDelegacionesAccess ? 1 : 0) : (existing.allDelegacionesAccess ? 1 : 0)),
        isSuper ? 1 : (isReadOnly ? 0 : (actor.rol === 'superusuario' ? (r.canAdminModules ? 1 : 0) : (existing.canAdminModules ? 1 : 0))),
        id
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/roles/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de rol inválido' });
    if (actor.readOnly || !actor.canDelete || !canManageUsers(actor)) {
      return res.status(403).json({ error: 'Sin permisos para eliminar roles.' });
    }
    const existing = db.prepare('SELECT isSystem FROM custom_roles WHERE id = ?').get(id) as { isSystem?: number } | undefined;
    if (existing?.isSystem) {
      return res.status(400).json({ error: 'No es posible eliminar roles base del sistema' });
    }
    db.prepare('DELETE FROM custom_roles WHERE id = ?').run(id);
    res.json({ success: true });
  });

  // Expedientes
  app.get('/api/expedientes', requireAuth, (req: AuthedRequest, res: Response) => {
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    const filter = buildDelegacionFilter(req.authUser!, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = (db.prepare(`SELECT * FROM expedientes ${filter.clause} ORDER BY id DESC`).all(...filter.params) as any[]).map((row) => ({
      ...row,
      anio: row.anio !== undefined && row.anio !== null ? String(row.anio) : '',
      nroExpediente: String(row.nroExpediente ?? '')
    }));
    res.json(rows);
  });

  app.post('/api/expedientes', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const e = req.body || {};
      const targetDelId = Number(e.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'expedientes', e.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const customFieldsJson = typeof e.customFieldsJson === 'object' ? JSON.stringify(e.customFieldsJson) : (e.customFieldsJson || '{}');
      const stmt = db.prepare(`
        INSERT OR REPLACE INTO expedientes (
          id, anio, nroExpediente, fechaIngreso, fechaVencimiento, tipoRequerimiento,
          juzgado, caratula, estado, tipoOficio, dependencia, dependenciaSolicitante, plazoDias,
          personalAsignado, prioridad, fechaElevacion, horaElevacion, nroNotaElevacion,
          personalRecibeAjeno, observaciones, customFieldsJson, delegacionId
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        e.id || null,
        Number(e.anio) || new Date().getFullYear(),
        e.nroExpediente || '',
        e.fechaIngreso || '',
        e.fechaVencimiento || null,
        e.tipoRequerimiento || 'Pericia Informática',
        e.juzgado || '',
        e.caratula || '',
        e.estado || 'En Trámite',
        e.tipoOficio || '',
        e.dependencia || '',
        e.dependenciaSolicitante || '',
        e.plazoDias !== undefined && e.plazoDias !== null ? Number(e.plazoDias) : null,
        e.personalAsignado || '',
        e.prioridad || 'Normal',
        e.fechaElevacion || '',
        e.horaElevacion || '',
        e.nroNotaElevacion || '',
        e.personalRecibeAjeno || '',
        e.observaciones || '',
        customFieldsJson,
        targetDelId
      );
      const savedId = Number(e.id || info.lastInsertRowid);
      res.json({ id: savedId, success: true });
    } catch (err: any) {
      console.error('[POST /api/expedientes error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/expedientes/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const e = req.body || {};
      const targetDelId = Number(e.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpdateAccess(req.authUser!, 'expedientes', id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const customFieldsJson = typeof e.customFieldsJson === 'object' ? JSON.stringify(e.customFieldsJson) : (e.customFieldsJson || '{}');
      const stmt = db.prepare(`
        UPDATE expedientes SET
          anio = ?, nroExpediente = ?, fechaIngreso = ?, fechaVencimiento = ?,
          tipoRequerimiento = ?, juzgado = ?, caratula = ?, estado = ?,
          tipoOficio = ?, dependencia = ?, dependenciaSolicitante = ?, plazoDias = ?, personalAsignado = ?,
          prioridad = ?, fechaElevacion = ?, horaElevacion = ?, nroNotaElevacion = ?,
          personalRecibeAjeno = ?, observaciones = ?,
          customFieldsJson = ?, delegacionId = ?
        WHERE id = ?
      `);
      const info = stmt.run(
        Number(e.anio) || new Date().getFullYear(),
        e.nroExpediente || '',
        e.fechaIngreso || '',
        e.fechaVencimiento || null,
        e.tipoRequerimiento || 'Pericia Informática',
        e.juzgado || '',
        e.caratula || '',
        e.estado || 'En Trámite',
        e.tipoOficio || '',
        e.dependencia || '',
        e.dependenciaSolicitante || '',
        e.plazoDias !== undefined && e.plazoDias !== null ? Number(e.plazoDias) : null,
        e.personalAsignado || '',
        e.prioridad || 'Normal',
        e.fechaElevacion || '',
        e.horaElevacion || '',
        e.nroNotaElevacion || '',
        e.personalRecibeAjeno || '',
        e.observaciones || '',
        customFieldsJson,
        targetDelId,
        id
      );
      if (info.changes === 0) {
        return res.status(404).json({ error: 'Expediente no encontrado en la base de datos.' });
      }
      res.json({ id, success: true });
    } catch (err: any) {
      console.error('[PUT /api/expedientes error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/expedientes/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'expedientes', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM elementos_peritados WHERE expedienteId = ?').run(id);
      db.prepare('DELETE FROM expedientes WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/expedientes error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Elementos Peritados
  app.get('/api/elementos', requireAuth, (req: AuthedRequest, res: Response) => {
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    const filter = buildDelegacionFilter(req.authUser!, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = (db.prepare(`SELECT * FROM elementos_peritados ${filter.clause} ORDER BY id DESC`).all(...filter.params) as any[]).map((row) => ({
      ...row,
      anio: row.anio !== undefined && row.anio !== null ? String(row.anio) : '',
      expedienteNro: String(row.expedienteNro ?? '')
    }));
    res.json(rows);
  });

  app.post('/api/elementos', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const el = req.body || {};
      const targetDelId = Number(el.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'elementos_peritados', el.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const existing = el.id
        ? (db.prepare('SELECT custodiaEstado, custodiaUsuarioId, custodiaUsuarioNombre, custodiaPendienteParaUserId, custodiaPendienteParaNombre, custodiaDesde, custodiaDepositoUbicacion, custodiaDepositoFecha, custodiaUltimoMotivo, custodiaDestinoExterno, custodiaNotaOficio, custodiaRecibeNombre, custodiaCargoAceptadoAt, custodiaCargoAceptadoPor FROM elementos_peritados WHERE id = ?').get(Number(el.id)) as any)
        : null;

      const nowIso = new Date().toISOString();
      const stmt = db.prepare(`
        INSERT OR REPLACE INTO elementos_peritados (
          id, expedienteId, expedienteNro, anio, caratula, fechaIngreso, fechaPericia,
          informeTecnicoNro, personalDiligenciamiento, peritoFirmante, operador, elemento, marca, modelo,
          serie, imei, tareaRealizada, capacidad, color, estadoFisico, colorEstado, precinto, stant, claveAcceso,
          estadoPericia, resultadoDetalle, observaciones, createdAt, updatedAt, delegacionId,
          custodiaEstado, custodiaUsuarioId, custodiaUsuarioNombre, custodiaPendienteParaUserId,
          custodiaPendienteParaNombre, custodiaDesde, custodiaDepositoUbicacion, custodiaDepositoFecha, custodiaUltimoMotivo,
          custodiaDestinoExterno, custodiaNotaOficio, custodiaRecibeNombre, custodiaCargoAceptadoAt, custodiaCargoAceptadoPor
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        el.id || null,
        Number(el.expedienteId) || 0,
        el.expedienteNro || '',
        el.anio || '',
        el.caratula || '',
        el.fechaIngreso || '',
        el.fechaPericia || '',
        el.informeTecnicoNro || '',
        el.personalDiligenciamiento || '',
        el.peritoFirmante || '',
        el.operador || '',
        el.elemento || '',
        el.marca || '',
        el.modelo || '',
        el.serie || '',
        el.imei || '',
        el.tareaRealizada || '',
        el.capacidad || '',
        el.color || '',
        el.estadoFisico || '',
        el.colorEstado || '',
        el.precinto || '',
        el.stant || '',
        el.claveAcceso || '',
        el.estadoPericia || 'Pendiente',
        el.resultadoDetalle || '',
        el.observaciones || '',
        el.createdAt || nowIso,
        nowIso,
        targetDelId,
        el.custodiaEstado || existing?.custodiaEstado || 'SIN_ASIGNAR',
        el.custodiaUsuarioId !== undefined ? el.custodiaUsuarioId : (existing?.custodiaUsuarioId ?? null),
        el.custodiaUsuarioNombre !== undefined ? el.custodiaUsuarioNombre : (existing?.custodiaUsuarioNombre ?? null),
        el.custodiaPendienteParaUserId !== undefined ? el.custodiaPendienteParaUserId : (existing?.custodiaPendienteParaUserId ?? null),
        el.custodiaPendienteParaNombre !== undefined ? el.custodiaPendienteParaNombre : (existing?.custodiaPendienteParaNombre ?? null),
        el.custodiaDesde !== undefined ? el.custodiaDesde : (existing?.custodiaDesde ?? null),
        el.custodiaDepositoUbicacion !== undefined ? el.custodiaDepositoUbicacion : (existing?.custodiaDepositoUbicacion ?? null),
        el.custodiaDepositoFecha !== undefined ? el.custodiaDepositoFecha : (existing?.custodiaDepositoFecha ?? null),
        el.custodiaUltimoMotivo !== undefined ? el.custodiaUltimoMotivo : (existing?.custodiaUltimoMotivo ?? null),
        el.custodiaDestinoExterno !== undefined ? el.custodiaDestinoExterno : (existing?.custodiaDestinoExterno ?? null),
        el.custodiaNotaOficio !== undefined ? el.custodiaNotaOficio : (existing?.custodiaNotaOficio ?? null),
        el.custodiaRecibeNombre !== undefined ? el.custodiaRecibeNombre : (existing?.custodiaRecibeNombre ?? null),
        el.custodiaCargoAceptadoAt !== undefined ? el.custodiaCargoAceptadoAt : (existing?.custodiaCargoAceptadoAt ?? null),
        el.custodiaCargoAceptadoPor !== undefined ? el.custodiaCargoAceptadoPor : (existing?.custodiaCargoAceptadoPor ?? null)
      );
      res.json({ id: el.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/elementos error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/elementos/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const el = req.body || {};
      const targetDelId = Number(el.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpdateAccess(req.authUser!, 'elementos_peritados', id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const nowIso = new Date().toISOString();
      const stmt = db.prepare(`
        UPDATE elementos_peritados SET
          expedienteId = ?, expedienteNro = ?, anio = ?, caratula = ?, fechaIngreso = ?, fechaPericia = ?,
          informeTecnicoNro = ?, personalDiligenciamiento = ?, peritoFirmante = ?, operador = ?, elemento = ?, marca = ?, modelo = ?,
          serie = ?, imei = ?, tareaRealizada = ?, capacidad = ?, color = ?, estadoFisico = ?, colorEstado = ?, precinto = ?, stant = ?, claveAcceso = ?,
          estadoPericia = ?, resultadoDetalle = ?, observaciones = ?, updatedAt = ?, delegacionId = ?
        WHERE id = ?
      `);
      const info = stmt.run(
        Number(el.expedienteId) || 0,
        el.expedienteNro || '',
        el.anio || '',
        el.caratula || '',
        el.fechaIngreso || '',
        el.fechaPericia || '',
        el.informeTecnicoNro || '',
        el.personalDiligenciamiento || '',
        el.peritoFirmante || '',
        el.operador || '',
        el.elemento || '',
        el.marca || '',
        el.modelo || '',
        el.serie || '',
        el.imei || '',
        el.tareaRealizada || '',
        el.capacidad || '',
        el.color || '',
        el.estadoFisico || '',
        el.colorEstado || '',
        el.precinto || '',
        el.stant || '',
        el.claveAcceso || '',
        el.estadoPericia || 'Pendiente',
        el.resultadoDetalle || '',
        el.observaciones || '',
        nowIso,
        targetDelId,
        id
      );
      if (info.changes === 0) {
        return res.status(404).json({ error: 'Elemento no encontrado en el servidor.' });
      }
      res.json({ id, success: true });
    } catch (err: any) {
      console.error('[PUT /api/elementos error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/elementos/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'elementos_peritados', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM custodia_movimientos WHERE elementoId = ?').run(id);
      db.prepare('DELETE FROM elementos_peritados WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/elementos error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Directorio liviano de usuarios (sin contraseñas ni emails) para asignación de custodia y avisos
  app.get('/api/users/directory', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const rows = db
        .prepare('SELECT id, username, nombreApellido, rol, delegacionId FROM users ORDER BY nombreApellido ASC, id ASC')
        .all() as { id: number; username: string; nombreApellido: string; rol: string; delegacionId: number }[];
      const visible = rows.filter(
        (u) => actor.rol === 'superusuario' || canAccessDelegacion(actor, u.delegacionId)
      );
      res.json(visible);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // -------------------------------------------------------------
  // Cadena de Custodia / Seguimiento de Elementos Secuestrados
  // -------------------------------------------------------------
  app.get('/api/custodia/movimientos', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const filter = buildDelegacionFilter(actor, null);
      if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación.' });

      const conditions: string[] = [];
      const params: any[] = [];
      if (filter.clause) {
        conditions.push(filter.clause.replace(/^WHERE\s+/i, ''));
        params.push(...filter.params);
      }

      if (req.query.elementoId) {
        const elId = parsePositiveId(String(req.query.elementoId));
        if (elId) {
          conditions.push('elementoId = ?');
          params.push(elId);
        }
      }
      if (req.query.expedienteId) {
        const expId = parsePositiveId(String(req.query.expedienteId));
        if (expId) {
          conditions.push('expedienteId = ?');
          params.push(expId);
        }
      }
      if (req.query.informeTecnicoNro) {
        conditions.push('informeTecnicoNro = ?');
        params.push(String(req.query.informeTecnicoNro).trim());
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rows = db
        .prepare(`SELECT * FROM custodia_movimientos ${whereSql} ORDER BY id DESC LIMIT 300`)
        .all(...params);
      res.json(rows);
    } catch (err: any) {
      console.error('[GET /api/custodia/movimientos error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/custodia/accion', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = req.body || {};
      const accion = String(body.accion || '').toUpperCase().trim();
      const validAcciones = [
        'DESIGNACION',
        'ACEPTAR',
        'RECHAZAR',
        'TRANSFERIR',
        'DEPOSITO',
        'RETIRAR_DEPOSITO',
        'ELEVAR_CON_SECUESTROS',
        'DEVOLVER_SIN_PERITAR'
      ];
      if (!validAcciones.includes(accion)) {
        return res.status(400).json({ error: 'Acción de custodia inválida.' });
      }

      const rawIds: any[] = Array.isArray(body.elementoIds)
        ? body.elementoIds
        : body.elementoId
        ? [body.elementoId]
        : [];
      const elementoIds = Array.from(
        new Set(rawIds.map((v) => parsePositiveId(String(v))).filter((n): n is number => Boolean(n)))
      );

      const expedienteId = body.expedienteId ? parsePositiveId(String(body.expedienteId)) : null;
      const informeTecnicoNro = String(body.informeTecnicoNro || '').trim();
      const targetUserId = body.targetUserId ? parsePositiveId(String(body.targetUserId)) : null;
      const ubicacionDeposito = String(body.ubicacionDeposito || '').trim().slice(0, 300);
      const destinoExterno = String(body.destinoExterno || '').trim().slice(0, 300);
      const notaOficio = String(body.notaOficio || '').trim().slice(0, 120);
      const recibeNombre = String(body.recibeNombre || '').trim().slice(0, 200);
      const fechaMovimiento = String(body.fechaMovimiento || '').trim().slice(0, 30);
      const horaMovimiento = String(body.horaMovimiento || '').trim().slice(0, 20);
      const marcarInformeElevado = body.marcarInformeElevado !== false;
      const aceptarCargo = body.aceptarCargo !== false;
      const observaciones = String(body.observaciones || '').trim().slice(0, 1000);
      const notifyTarget = body.notifyTarget !== false;

      if (elementoIds.length === 0 && !expedienteId) {
        return res.status(400).json({ error: 'Debe indicar al menos un elemento o un expediente.' });
      }

      const targetUser = targetUserId
        ? (db.prepare('SELECT id, username, nombreApellido, delegacionId FROM users WHERE id = ?').get(targetUserId) as any)
        : null;

      if ((accion === 'TRANSFERIR' || accion === 'DESIGNACION') && !targetUser && !String(body.targetUserLabel || '').trim()) {
        return res.status(400).json({ error: 'Debe seleccionar el usuario destinatario.' });
      }
      if (accion === 'ACEPTAR' && !aceptarCargo) {
        return res.status(400).json({ error: 'Debe confirmar la aceptación expresa del cargo para recibir los elementos.' });
      }
      if (accion === 'RECHAZAR' && !observaciones) {
        return res.status(400).json({ error: 'Debe indicar el motivo del rechazo.' });
      }
      if (accion === 'DEPOSITO' && !ubicacionDeposito) {
        return res.status(400).json({ error: 'Debe indicar la ubicación en Depósito de Secuestro.' });
      }
      if (accion === 'ELEVAR_CON_SECUESTROS') {
        if (!destinoExterno) {
          return res.status(400).json({ error: 'Debe indicar el Juzgado o Dependencia de destino.' });
        }
        if (!recibeNombre) {
          return res.status(400).json({ error: 'Debe indicar el personal que recibe o retira el informe y los secuestros.' });
        }
      }
      if (accion === 'DEVOLVER_SIN_PERITAR') {
        if (!destinoExterno) {
          return res.status(400).json({ error: 'Debe indicar el Juzgado o Dependencia a la que se devuelve el elemento.' });
        }
        if (!recibeNombre) {
          return res.status(400).json({ error: 'Debe indicar quién recibe o retira el elemento devuelto.' });
        }
        if (!observaciones) {
          return res.status(400).json({ error: 'Debe indicar el motivo por el cual se devuelve sin realizar la pericia.' });
        }
      }

      // Check permissions: Read-only users can still ACCEPT/REJECT items assigned specifically to them
      const isReadOnlyUser = Boolean(actor.readOnly) && actor.rol !== 'superusuario';
      if (isReadOnlyUser && accion !== 'ACEPTAR' && accion !== 'RECHAZAR') {
        return res.status(403).json({ error: 'Su usuario es de solo lectura y no puede realizar esta acción de custodia.' });
      }

      const nowIso = new Date().toISOString();
      const nowD = new Date();
      const fechaSoloHoy = `${String(nowD.getDate()).padStart(2, '0')}/${String(nowD.getMonth() + 1).padStart(2, '0')}/${nowD.getFullYear()}`;
      const horaSoloHoy = `${String(nowD.getHours()).padStart(2, '0')}:${String(nowD.getMinutes()).padStart(2, '0')}`;
      const fechaHoyStr = `${fechaSoloHoy} ${horaSoloHoy}`;
      const effFechaMov = fechaMovimiento || fechaSoloHoy;
      const effHoraMov = horaMovimiento || horaSoloHoy;
      const actorName = String(actor.nombreApellido || actor.username || 'Usuario');
      const targetName = targetUser
        ? String(targetUser.nombreApellido || targetUser.username)
        : String(body.targetUserLabel || '').trim();
      const isSuper = actor.rol === 'superusuario';
      const isAdminOrSuper = isSuper || actor.rol === 'Administrador' || actor.rol === 'Jefe de Turno';

      const elems: any[] =
        elementoIds.length > 0
          ? (db
              .prepare(`SELECT * FROM elementos_peritados WHERE id IN (${elementoIds.map(() => '?').join(',')})`)
              .all(...elementoIds) as any[])
          : (db.prepare('SELECT * FROM elementos_peritados WHERE expedienteId = ?').all(expedienteId) as any[]);

      for (const el of elems) {
        if (!canAccessDelegacion(actor, el.delegacionId || 1)) {
          return res.status(403).json({ error: 'Sin acceso a elementos de otra delegación.' });
        }
        if (accion === 'ACEPTAR' || accion === 'RECHAZAR') {
          const hasSpecificRecipient = Boolean(el.custodiaPendienteParaUserId);
          const isPendingRecipient = Number(el.custodiaPendienteParaUserId) === Number(actor.id);
          if (hasSpecificRecipient) {
            if (!isPendingRecipient && !isSuper) {
              return res.status(403).json({
                error: `Solo el usuario receptor designado (${el.custodiaPendienteParaNombre || 'destinatario'}) debe aceptar o rechazar el cargo de estos elementos.`
              });
            }
          } else if (!isAdminOrSuper) {
            return res.status(403).json({
              error: 'Solo el usuario destinatario designado o un Administrador/Superusuario puede aceptar o rechazar estos elementos.'
            });
          }
        }
      }

      const resolvedDelId = elems[0]?.delegacionId || actor.delegacionId || 1;
      const resolvedExpId = expedienteId || elems[0]?.expedienteId || null;
      const resolvedInfNro = informeTecnicoNro || String(elems[0]?.informeTecnicoNro || '').trim();
      const elemResumen = elems.length > 0
        ? elems
            .slice(0, 4)
            .map((e) => `${e.elemento}${e.marca ? ` ${e.marca}` : ''}${e.modelo ? ` ${e.modelo}` : ''}`.trim())
            .join(', ') + (elems.length > 4 ? ` (+${elems.length - 4} más)` : '')
        : 'Sin elementos físicos registrados aún';

      const tx = db.transaction(() => {
        const insMov = db.prepare(`
          INSERT INTO custodia_movimientos (
            elementoId, expedienteId, informeTecnicoNro, tipoEvento,
            deUsuarioId, deUsuarioNombre, aUsuarioId, aUsuarioNombre,
            ubicacionDeposito, observaciones, realizadoPorUserId, realizadoPorNombre,
            delegacionId, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const notifiedSenderIds = new Set<number>();

        for (const el of elems) {
          const prevHolderId = el.custodiaUsuarioId ? Number(el.custodiaUsuarioId) : null;
          const prevHolderName = String(el.custodiaUsuarioNombre || el.personalDiligenciamiento || '');

          if (accion === 'DESIGNACION') {
            db.prepare(`
              UPDATE elementos_peritados SET
                custodiaEstado = 'EN_ESPERA_RECEPCION',
                custodiaPendienteParaUserId = ?,
                custodiaPendienteParaNombre = ?,
                custodiaDesde = ?,
                custodiaUltimoMotivo = ?,
                updatedAt = ?
              WHERE id = ?
            `).run(targetUser?.id || null, targetName, nowIso, observaciones || 'Designado para confección de informe', nowIso, el.id);

            insMov.run(
              el.id,
              el.expedienteId || resolvedExpId,
              resolvedInfNro || el.informeTecnicoNro || '',
              'DESIGNACION',
              actor.id,
              actorName,
              targetUser?.id || null,
              targetName,
              null,
              observaciones || 'Designación con elementos pendientes de aceptación',
              actor.id,
              actorName,
              el.delegacionId || resolvedDelId,
              nowIso
            );
          } else if (accion === 'ACEPTAR') {
            db.prepare(`
              UPDATE elementos_peritados SET
                custodiaEstado = 'EN_PODER_PERITO',
                custodiaUsuarioId = ?,
                custodiaUsuarioNombre = ?,
                custodiaPendienteParaUserId = NULL,
                custodiaPendienteParaNombre = NULL,
                custodiaDesde = ?,
                custodiaDepositoUbicacion = NULL,
                custodiaDepositoFecha = NULL,
                custodiaCargoAceptadoAt = ?,
                custodiaCargoAceptadoPor = ?,
                custodiaUltimoMotivo = ?,
                updatedAt = ?
              WHERE id = ?
            `).run(actor.id, actorName, nowIso, nowIso, actorName, observaciones || 'Cargo y recepción aceptados conforme', nowIso, el.id);

            insMov.run(
              el.id,
              el.expedienteId || resolvedExpId,
              resolvedInfNro || el.informeTecnicoNro || '',
              'ACEPTACION',
              prevHolderId,
              prevHolderName || String(el.custodiaPendienteParaNombre || ''),
              actor.id,
              actorName,
              null,
              observaciones ? `Cargo aceptado. ${observaciones}` : 'Cargo y recepción física aceptados bajo custodia activa',
              actor.id,
              actorName,
              el.delegacionId || resolvedDelId,
              nowIso
            );

            // Look up who initiated the pending assignment/transfer
            const lastMov = db
              .prepare("SELECT realizadoPorUserId FROM custodia_movimientos WHERE elementoId = ? AND tipoEvento IN ('DESIGNACION', 'TRANSFERENCIA') ORDER BY id DESC LIMIT 1")
              .get(el.id) as { realizadoPorUserId?: number } | undefined;
            if (lastMov?.realizadoPorUserId && Number(lastMov.realizadoPorUserId) !== Number(actor.id)) {
              notifiedSenderIds.add(Number(lastMov.realizadoPorUserId));
            }
          } else if (accion === 'RECHAZAR') {
            db.prepare(`
              UPDATE elementos_peritados SET
                custodiaEstado = 'RECHAZADO',
                custodiaPendienteParaUserId = NULL,
                custodiaPendienteParaNombre = NULL,
                custodiaDesde = ?,
                custodiaUltimoMotivo = ?,
                updatedAt = ?
              WHERE id = ?
            `).run(nowIso, observaciones, nowIso, el.id);

            insMov.run(
              el.id,
              el.expedienteId || resolvedExpId,
              resolvedInfNro || el.informeTecnicoNro || '',
              'RECHAZO',
              actor.id,
              actorName,
              prevHolderId,
              prevHolderName,
              null,
              observaciones,
              actor.id,
              actorName,
              el.delegacionId || resolvedDelId,
              nowIso
            );

            const lastMov = db
              .prepare("SELECT realizadoPorUserId FROM custodia_movimientos WHERE elementoId = ? AND tipoEvento IN ('DESIGNACION', 'TRANSFERENCIA') ORDER BY id DESC LIMIT 1")
              .get(el.id) as { realizadoPorUserId?: number } | undefined;
            if (lastMov?.realizadoPorUserId && Number(lastMov.realizadoPorUserId) !== Number(actor.id)) {
              notifiedSenderIds.add(Number(lastMov.realizadoPorUserId));
            }
          } else if (accion === 'TRANSFERIR') {
            db.prepare(`
              UPDATE elementos_peritados SET
                custodiaEstado = 'TRANSFERIDO_PENDIENTE',
                custodiaPendienteParaUserId = ?,
                custodiaPendienteParaNombre = ?,
                custodiaDesde = ?,
                custodiaUltimoMotivo = ?,
                updatedAt = ?
              WHERE id = ?
            `).run(targetUser?.id || null, targetName, nowIso, observaciones || 'Transferido a otro usuario', nowIso, el.id);

            insMov.run(
              el.id,
              el.expedienteId || resolvedExpId,
              resolvedInfNro || el.informeTecnicoNro || '',
              'TRANSFERENCIA',
              prevHolderId || actor.id,
              prevHolderName || actorName,
              targetUser?.id || null,
              targetName,
              null,
              observaciones || 'Transferencia de custodia pendiente de aceptación',
              actor.id,
              actorName,
              el.delegacionId || resolvedDelId,
              nowIso
            );
          } else if (accion === 'DEPOSITO') {
            db.prepare(`
              UPDATE elementos_peritados SET
                custodiaEstado = 'EN_DEPOSITO',
                custodiaUsuarioId = NULL,
                custodiaUsuarioNombre = NULL,
                custodiaPendienteParaUserId = NULL,
                custodiaPendienteParaNombre = NULL,
                custodiaDesde = ?,
                custodiaDepositoUbicacion = ?,
                custodiaDepositoFecha = ?,
                custodiaUltimoMotivo = ?,
                updatedAt = ?
              WHERE id = ?
            `).run(nowIso, ubicacionDeposito, fechaHoyStr, observaciones || 'Guardado en Depósito de Secuestro', nowIso, el.id);

            insMov.run(
              el.id,
              el.expedienteId || resolvedExpId,
              resolvedInfNro || el.informeTecnicoNro || '',
              'DEPOSITO',
              prevHolderId || actor.id,
              prevHolderName || actorName,
              null,
              'Depósito de Secuestro',
              ubicacionDeposito,
              observaciones || 'Resguardado en Depósito de Secuestro',
              actor.id,
              actorName,
              el.delegacionId || resolvedDelId,
              nowIso
            );
          } else if (accion === 'RETIRAR_DEPOSITO') {
            if (targetUser) {
              db.prepare(`
                UPDATE elementos_peritados SET
                  custodiaEstado = 'EN_ESPERA_RECEPCION',
                  custodiaPendienteParaUserId = ?,
                  custodiaPendienteParaNombre = ?,
                  custodiaDesde = ?,
                  custodiaDepositoUbicacion = NULL,
                  custodiaDepositoFecha = NULL,
                  custodiaUltimoMotivo = ?,
                  updatedAt = ?
                WHERE id = ?
              `).run(targetUser.id, targetName, nowIso, observaciones || 'Retirado de Depósito — pendiente de aceptar', nowIso, el.id);
            } else {
              db.prepare(`
                UPDATE elementos_peritados SET
                  custodiaEstado = 'EN_PODER_PERITO',
                  custodiaUsuarioId = ?,
                  custodiaUsuarioNombre = ?,
                  custodiaPendienteParaUserId = NULL,
                  custodiaPendienteParaNombre = NULL,
                  custodiaDesde = ?,
                  custodiaDepositoUbicacion = NULL,
                  custodiaDepositoFecha = NULL,
                  custodiaUltimoMotivo = ?,
                  updatedAt = ?
                WHERE id = ?
              `).run(actor.id, actorName, nowIso, observaciones || 'Retirado de Depósito de Secuestro', nowIso, el.id);
            }

            insMov.run(
              el.id,
              el.expedienteId || resolvedExpId,
              resolvedInfNro || el.informeTecnicoNro || '',
              'RETIRO_DEPOSITO',
              null,
              'Depósito de Secuestro',
              targetUser?.id || actor.id,
              targetUser ? targetName : actorName,
              el.custodiaDepositoUbicacion || null,
              observaciones || 'Retiro de elemento del Depósito de Secuestro',
              actor.id,
              actorName,
              el.delegacionId || resolvedDelId,
              nowIso
            );
          } else if (accion === 'ELEVAR_CON_SECUESTROS') {
            const destLabel = recibeNombre ? `${destinoExterno} (Recibe: ${recibeNombre})` : destinoExterno;
            const detailObs = [
              notaOficio ? `Nota/Oficio: ${notaOficio}` : '',
              `Fecha: ${effFechaMov} ${effHoraMov}`,
              observaciones || 'Informe técnico elevado junto con los elementos secuestrados'
            ]
              .filter(Boolean)
              .join(' • ');

            db.prepare(`
              UPDATE elementos_peritados SET
                custodiaEstado = 'ELEVADO_JUZGADO',
                custodiaUsuarioId = NULL,
                custodiaUsuarioNombre = NULL,
                custodiaPendienteParaUserId = NULL,
                custodiaPendienteParaNombre = NULL,
                custodiaDesde = ?,
                custodiaDepositoUbicacion = NULL,
                custodiaDepositoFecha = NULL,
                custodiaDestinoExterno = ?,
                custodiaNotaOficio = ?,
                custodiaRecibeNombre = ?,
                estadoPericia = CASE WHEN estadoPericia = 'Devuelto sin peritar' THEN estadoPericia ELSE 'Entregado' END,
                custodiaUltimoMotivo = ?,
                updatedAt = ?
              WHERE id = ?
            `).run(nowIso, destinoExterno, notaOficio || null, recibeNombre, detailObs, nowIso, el.id);

            insMov.run(
              el.id,
              el.expedienteId || resolvedExpId,
              resolvedInfNro || el.informeTecnicoNro || '',
              'ELEVACION_SECUESTROS',
              prevHolderId || actor.id,
              prevHolderName || actorName,
              null,
              destLabel,
              null,
              detailObs,
              actor.id,
              actorName,
              el.delegacionId || resolvedDelId,
              nowIso
            );
          } else if (accion === 'DEVOLVER_SIN_PERITAR') {
            const destLabel = recibeNombre ? `${destinoExterno} (Recibe: ${recibeNombre})` : destinoExterno;
            const detailObs = [
              notaOficio ? `Nota/Oficio: ${notaOficio}` : '',
              `Fecha: ${effFechaMov} ${effHoraMov}`,
              `Motivo s/peritar: ${observaciones}`
            ]
              .filter(Boolean)
              .join(' • ');

            db.prepare(`
              UPDATE elementos_peritados SET
                custodiaEstado = 'DEVUELTO_SIN_PERITAR',
                estadoPericia = 'Devuelto sin peritar',
                custodiaUsuarioId = NULL,
                custodiaUsuarioNombre = NULL,
                custodiaPendienteParaUserId = NULL,
                custodiaPendienteParaNombre = NULL,
                custodiaDesde = ?,
                custodiaDepositoUbicacion = NULL,
                custodiaDepositoFecha = NULL,
                custodiaDestinoExterno = ?,
                custodiaNotaOficio = ?,
                custodiaRecibeNombre = ?,
                custodiaUltimoMotivo = ?,
                updatedAt = ?
              WHERE id = ?
            `).run(nowIso, destinoExterno, notaOficio || null, recibeNombre, detailObs, nowIso, el.id);

            insMov.run(
              el.id,
              el.expedienteId || resolvedExpId,
              resolvedInfNro || el.informeTecnicoNro || '',
              'DEVOLUCION_SIN_PERITAR',
              prevHolderId || actor.id,
              prevHolderName || actorName,
              null,
              destLabel,
              null,
              detailObs,
              actor.id,
              actorName,
              el.delegacionId || resolvedDelId,
              nowIso
            );
          }
        }

        // If elevated with seized items, update the linked expediente status & metadata too
        if (accion === 'ELEVAR_CON_SECUESTROS' && resolvedExpId && marcarInformeElevado) {
          const expRow = db.prepare('SELECT id, customFieldsJson, nroNotaElevacion FROM expedientes WHERE id = ?').get(resolvedExpId) as any;
          if (expRow) {
            const customObj = parseJsonSafe<Record<string, any>>(expRow.customFieldsJson, {});
            customObj.condicionElevacion = 'Entregado';
            customObj.horaElevacion = effHoraMov;
            customObj.personalRecibeAjeno = recibeNombre;
            customObj.destinoElevacion = destinoExterno;
            customObj.secuestrosElevados = true;
            db.prepare(`
              UPDATE expedientes SET
                estado = 'Elevado',
                fechaElevacion = ?,
                horaElevacion = ?,
                nroNotaElevacion = ?,
                personalRecibeAjeno = ?,
                customFieldsJson = ?
              WHERE id = ?
            `).run(
              effFechaMov,
              effHoraMov,
              notaOficio || expRow.nroNotaElevacion || '',
              recibeNombre,
              JSON.stringify(customObj),
              resolvedExpId
            );
          }
        }

        // Generate Notifications
        const insNotif = db.prepare(`
          INSERT INTO notificaciones (
            userId, usuarioNombre, tipo, prioridad, titulo, mensaje,
            moduloDestino, expedienteId, informeTecnicoNro, elementoIdsJson,
            leida, creadoPorUserId, creadoPorNombre, delegacionId, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
        `);
        const elIdsJson = JSON.stringify(elems.map((e) => e.id));
        const infLabel = resolvedInfNro ? `Inf. Téc. N° ${resolvedInfNro}` : resolvedExpId ? `Expte. ID #${resolvedExpId}` : 'Elementos';

        if (notifyTarget) {
          if (accion === 'DESIGNACION') {
            insNotif.run(
              targetUser?.id || null,
              targetName || 'Todos',
              elems.length > 0 ? 'CUSTODIA_RECEPCION' : 'DESIGNACION_INFORME',
              'IMPORTANTE',
              elems.length > 0
                ? `Designación y elementos por aceptar — ${infLabel}`
                : `Designación para confeccionar informe — ${infLabel}`,
              elems.length > 0
                ? `${actorName} te designó para confeccionar ${infLabel} con ${elems.length} elemento(s): ${elemResumen}. Debes aceptar el cargo y la recepción física.${observaciones ? ` Motivo: ${observaciones}` : ''}`
                : `${actorName} te designó para confeccionar ${infLabel}.${observaciones ? ` Detalle: ${observaciones}` : ''}`,
              'informes_tecnicos',
              resolvedExpId,
              resolvedInfNro,
              elIdsJson,
              actor.id,
              actorName,
              resolvedDelId,
              nowIso
            );
          } else if (accion === 'TRANSFERIR') {
            insNotif.run(
              targetUser?.id || null,
              targetName,
              'CUSTODIA_TRANSFERENCIA',
              'URGENTE',
              `Cargo y transferencia pendiente — ${infLabel}`,
              `${actorName} te envió ${elems.length} elemento(s) (${elemResumen}) correspondiente(s) a ${infLabel}. Debes aceptar el cargo o rechazar la recepción.${observaciones ? ` Motivo: ${observaciones}` : ''}`,
              'informes_tecnicos',
              resolvedExpId,
              resolvedInfNro,
              elIdsJson,
              actor.id,
              actorName,
              resolvedDelId,
              nowIso
            );
          } else if (accion === 'ACEPTAR') {
            for (const senderId of notifiedSenderIds) {
              const sUser = db.prepare('SELECT nombreApellido, username FROM users WHERE id = ?').get(senderId) as any;
              insNotif.run(
                senderId,
                sUser?.nombreApellido || sUser?.username || '',
                'CUSTODIA_ACEPTADA',
                'NORMAL',
                `Recepción aceptada — ${infLabel}`,
                `${actorName} aceptó la recepción de ${elems.length} elemento(s) (${elemResumen}) de ${infLabel}.${observaciones ? ` Nota: ${observaciones}` : ''}`,
                'informes_tecnicos',
                resolvedExpId,
                resolvedInfNro,
                elIdsJson,
                actor.id,
                actorName,
                resolvedDelId,
                nowIso
              );
            }
          } else if (accion === 'RECHAZAR') {
            for (const senderId of notifiedSenderIds) {
              const sUser = db.prepare('SELECT nombreApellido, username FROM users WHERE id = ?').get(senderId) as any;
              insNotif.run(
                senderId,
                sUser?.nombreApellido || sUser?.username || '',
                'CUSTODIA_RECHAZADA',
                'URGENTE',
                `Recepción rechazada — ${infLabel}`,
                `${actorName} rechazó la recepción de ${elems.length} elemento(s) (${elemResumen}) de ${infLabel}. Motivo: ${observaciones}`,
                'informes_tecnicos',
                resolvedExpId,
                resolvedInfNro,
                elIdsJson,
                actor.id,
                actorName,
                resolvedDelId,
                nowIso
              );
            }
          } else if (accion === 'DEPOSITO') {
            insNotif.run(
              null,
              'División',
              'CUSTODIA_DEPOSITO',
              'NORMAL',
              `Guardado en Depósito de Secuestro — ${infLabel}`,
              `${actorName} guardó ${elems.length} elemento(s) (${elemResumen}) en Depósito de Secuestro. Ubicación: ${ubicacionDeposito}.${observaciones ? ` Obs.: ${observaciones}` : ''}`,
              'informes_tecnicos',
              resolvedExpId,
              resolvedInfNro,
              elIdsJson,
              actor.id,
              actorName,
              resolvedDelId,
              nowIso
            );
          } else if (accion === 'RETIRAR_DEPOSITO' && targetUser && targetUser.id !== actor.id) {
            insNotif.run(
              targetUser.id,
              targetName,
              'CUSTODIA_RECEPCION',
              'IMPORTANTE',
              `Retiro de Depósito asignado — ${infLabel}`,
              `${actorName} retiró ${elems.length} elemento(s) (${elemResumen}) del Depósito de Secuestro y los asignó a tu custodia. Debes aceptar la recepción.`,
              'informes_tecnicos',
              resolvedExpId,
              resolvedInfNro,
              elIdsJson,
              actor.id,
              actorName,
              resolvedDelId,
              nowIso
            );
          } else if (accion === 'ELEVAR_CON_SECUESTROS') {
            insNotif.run(
              null,
              'División',
              'CUSTODIA_ELEVADA',
              'NORMAL',
              `Elevado con secuestros al Juzgado/Dep. — ${infLabel}`,
              `${actorName} elevó ${infLabel} con ${elems.length} elemento(s) (${elemResumen}) a ${destinoExterno}. Recibió: ${recibeNombre}.${notaOficio ? ` Nota/Oficio: ${notaOficio}.` : ''}`,
              'informes_tecnicos',
              resolvedExpId,
              resolvedInfNro,
              elIdsJson,
              actor.id,
              actorName,
              resolvedDelId,
              nowIso
            );
          } else if (accion === 'DEVOLVER_SIN_PERITAR') {
            insNotif.run(
              null,
              'División',
              'CUSTODIA_DEVUELTA_SIN_PERITAR',
              'IMPORTANTE',
              `Elemento devuelto sin peritar — ${infLabel}`,
              `${actorName} devolvió ${elems.length} elemento(s) (${elemResumen}) sin realizar la pericia a ${destinoExterno}. Recibió: ${recibeNombre}. Motivo: ${observaciones}`,
              'informes_tecnicos',
              resolvedExpId,
              resolvedInfNro,
              elIdsJson,
              actor.id,
              actorName,
              resolvedDelId,
              nowIso
            );
          }
        }
      });

      tx();

      recordAuditLog({
        categoria: 'MODIFICACION',
        operacion: `CUSTODIA_${accion}`,
        modulo: 'Cadena de Custodia',
        entidad: 'elementos_peritados',
        entidadId: elems.map((e) => e.id).join(',') || String(resolvedExpId || ''),
        descripcion: `${actorName} ejecutó ${accion} sobre ${elems.length} elemento(s) (${resolvedInfNro || 'sin N°'})${targetName ? ` → ${targetName}` : ''}${destinoExterno ? ` → ${destinoExterno}` : ''}${ubicacionDeposito ? ` [${ubicacionDeposito}]` : ''}`,
        detalles: { accion, elementoIds: elems.map((e) => e.id), informeTecnicoNro: resolvedInfNro, targetUserId, ubicacionDeposito, destinoExterno, notaOficio, recibeNombre, observaciones },
        usuario: actor.username,
        usuarioNombre: actor.nombreApellido,
        usuarioRol: actor.rol,
        delegacionId: resolvedDelId,
        ipAddress: getClientIp(req)
      });

      res.json({ success: true, updatedCount: elems.length });
    } catch (err: any) {
      console.error('[POST /api/custodia/accion error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Administración de Seguimiento de Expedientes (rol específico Encargado de Seguimiento / superusuario / permiso)
  app.post('/api/seguimiento/accion', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const canManage =
        actor.rol === 'superusuario' ||
        (!actor.readOnly && Boolean(actor.canManageSeguimientoExpedientes));
      if (!canManage) {
        return res.status(403).json({
          error: 'No posee el rol o permiso de Encargado de Seguimiento de Expedientes para realizar esta acción.'
        });
      }

      const body = req.body || {};
      const expedienteId = parsePositiveId(String(body.expedienteId || ''));
      if (!expedienteId) {
        return res.status(400).json({ error: 'Expediente inválido.' });
      }
      const accion = String(body.accion || '').toUpperCase().trim();
      const validAcciones = ['ACTUALIZAR_ESTADO', 'REGISTRAR_NOVEDAD', 'ASIGNAR_CONTROL', 'TOGGLE_ALERTA'];
      if (!validAcciones.includes(accion)) {
        return res.status(400).json({ error: 'Acción de seguimiento inválida.' });
      }

      const exp = db.prepare('SELECT * FROM expedientes WHERE id = ?').get(expedienteId) as any;
      if (!exp) {
        return res.status(404).json({ error: 'Expediente no encontrado.' });
      }
      if (!canAccessDelegacion(actor, exp.delegacionId || 1)) {
        return res.status(403).json({ error: 'Sin acceso a expedientes de otra delegación.' });
      }

      const validEstados = ['Iniciado', 'En Trámite', 'Diligenciado', 'Elevado', 'Archivado'];
      const validPrioridades = ['Normal', 'Urgente', 'Muy Urgente'];
      const notaTexto = String(body.nota || '').trim().slice(0, 1200);
      const customObj = parseJsonSafe<Record<string, any>>(exp.customFieldsJson, {});
      const prevNotas: any[] = Array.isArray(customObj.seguimientoNotas) ? customObj.seguimientoNotas : [];
      const nowIso = new Date().toISOString();
      const nowD = new Date();
      const fechaHoyStr = `${String(nowD.getDate()).padStart(2, '0')}/${String(nowD.getMonth() + 1).padStart(2, '0')}/${nowD.getFullYear()} ${String(nowD.getHours()).padStart(2, '0')}:${String(nowD.getMinutes()).padStart(2, '0')}`;
      const actorName = String(actor.nombreApellido || actor.username || 'Usuario');

      let nextEstado = exp.estado;
      let nextPrioridad = exp.prioridad || 'Normal';
      let noteType: 'NOVEDAD' | 'ESTADO' | 'CONTROL' | 'ALERTA' = 'NOVEDAD';
      let summaryText = '';

      if (accion === 'ACTUALIZAR_ESTADO') {
        const requestedEstado = String(body.estado || '').trim();
        if (requestedEstado && !validEstados.includes(requestedEstado)) {
          return res.status(400).json({ error: 'Estado de expediente inválido.' });
        }
        if (requestedEstado) nextEstado = requestedEstado;
        const requestedPrio = String(body.prioridad || '').trim();
        if (requestedPrio && validPrioridades.includes(requestedPrio)) {
          nextPrioridad = requestedPrio;
        }
        noteType = 'ESTADO';
        summaryText = `Estado actualizado: ${exp.estado} → ${nextEstado}${nextPrioridad !== exp.prioridad ? ` • Prioridad: ${nextPrioridad}` : ''}${notaTexto ? `. ${notaTexto}` : ''}`;
      } else if (accion === 'REGISTRAR_NOVEDAD') {
        if (!notaTexto) {
          return res.status(400).json({ error: 'Debe ingresar el detalle de la novedad de seguimiento.' });
        }
        noteType = 'NOVEDAD';
        summaryText = notaTexto;
      } else if (accion === 'ASIGNAR_CONTROL') {
        const segResp = String(body.seguimientoResponsable || '').trim().slice(0, 200);
        const segPaso = String(body.seguimientoProximoPaso || '').trim().slice(0, 400);
        const segFecha = String(body.seguimientoFechaProximoControl || '').trim().slice(0, 30);
        const requestedPrio = String(body.prioridad || '').trim();
        if (requestedPrio && validPrioridades.includes(requestedPrio)) {
          nextPrioridad = requestedPrio;
        }
        customObj.seguimientoResponsable = segResp;
        customObj.seguimientoProximoPaso = segPaso;
        customObj.seguimientoFechaProximoControl = segFecha;
        if (typeof body.seguimientoAlerta === 'boolean') {
          customObj.seguimientoAlerta = body.seguimientoAlerta;
        }
        noteType = 'CONTROL';
        summaryText = [
          segResp ? `Responsable de control: ${segResp}` : '',
          segPaso ? `Próximo paso: ${segPaso}` : '',
          segFecha ? `Fecha control: ${segFecha}` : '',
          notaTexto || ''
        ]
          .filter(Boolean)
          .join(' • ') || 'Control de seguimiento actualizado';
      } else if (accion === 'TOGGLE_ALERTA') {
        const nextAlert = typeof body.seguimientoAlerta === 'boolean' ? body.seguimientoAlerta : !Boolean(customObj.seguimientoAlerta);
        customObj.seguimientoAlerta = nextAlert;
        noteType = 'ALERTA';
        summaryText = `${nextAlert ? 'Alerta de seguimiento ACTIVADA' : 'Alerta de seguimiento DESACTIVADA'}${notaTexto ? `: ${notaTexto}` : ''}`;
      }

      const newNote = {
        id: `seg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        fecha: fechaHoyStr,
        autor: actorName,
        tipo: noteType,
        texto: summaryText,
        ...(accion === 'ACTUALIZAR_ESTADO' ? { etapaAnterior: exp.estado, etapaNueva: nextEstado } : {})
      };
      customObj.seguimientoNotas = [newNote, ...prevNotas].slice(0, 100);

      db.prepare(`
        UPDATE expedientes SET
          estado = ?,
          prioridad = ?,
          customFieldsJson = ?
        WHERE id = ?
      `).run(nextEstado, nextPrioridad, JSON.stringify(customObj), expedienteId);

      // Optional division notification when alert is enabled or estado updated
      if (body.notifyResponsable && (accion === 'TOGGLE_ALERTA' || accion === 'ASIGNAR_CONTROL' || accion === 'ACTUALIZAR_ESTADO')) {
        const expLabel = customObj.isFaltaOficio ? `Causa sin Oficio #${expedienteId}` : `Expte. ${exp.nroExpediente}/${exp.anio}`;
        db.prepare(`
          INSERT INTO notificaciones (
            userId, usuarioNombre, tipo, prioridad, titulo, mensaje,
            moduloDestino, expedienteId, informeTecnicoNro, elementoIdsJson,
            leida, creadoPorUserId, creadoPorNombre, delegacionId, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
        `).run(
          null,
          customObj.seguimientoResponsable || 'División',
          'SEGUIMIENTO_ACTUALIZADO',
          customObj.seguimientoAlerta ? 'URGENTE' : 'NORMAL',
          `Seguimiento actualizado — ${expLabel}`,
          `${actorName}: ${summaryText}`,
          'seguimiento_expedientes',
          expedienteId,
          customObj.informeTecnicoNro || '',
          '[]',
          actor.id,
          actorName,
          exp.delegacionId || 1,
          nowIso
        );
      }

      recordAuditLog({
        categoria: 'MODIFICACION',
        operacion: `SEGUIMIENTO_${accion}`,
        modulo: 'Seguimiento de Expedientes',
        entidad: 'expedientes',
        entidadId: String(expedienteId),
        descripcion: `${actorName} ejecutó ${accion} en Expte. ${exp.nroExpediente || 'S/N'}/${exp.anio || ''}: ${summaryText.slice(0, 200)}`,
        detalles: { accion, estado: nextEstado, prioridad: nextPrioridad, seguimientoAlerta: customObj.seguimientoAlerta },
        usuario: actor.username,
        usuarioNombre: actor.nombreApellido,
        usuarioRol: actor.rol,
        delegacionId: exp.delegacionId || 1,
        ipAddress: getClientIp(req)
      });

      res.json({ success: true });
    } catch (err: any) {
      console.error('[POST /api/seguimiento/accion error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // -------------------------------------------------------------
  // Módulo de Notificaciones y Avisos del Sistema
  // -------------------------------------------------------------
  app.get('/api/notificaciones', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const scopeAll = req.query.scope === 'all' && (actor.rol === 'superusuario' || actor.rol === 'Administrador');
      const filter = buildDelegacionFilter(actor, null);
      if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación.' });

      const conditions: string[] = [];
      const params: any[] = [];
      if (filter.clause) {
        conditions.push(filter.clause.replace(/^WHERE\s+/i, ''));
        params.push(...filter.params);
      }
      if (!scopeAll) {
        conditions.push('(userId = ? OR userId IS NULL)');
        params.push(actor.id);
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rows = (
        db.prepare(`SELECT * FROM notificaciones ${whereSql} ORDER BY id DESC LIMIT 250`).all(...params) as any[]
      ).map((r) => ({
        ...r,
        leida: Boolean(r.leida),
        elementoIds: (() => {
          try {
            const p = JSON.parse(r.elementoIdsJson || '[]');
            return Array.isArray(p) ? p : [];
          } catch {
            return [];
          }
        })()
      }));

      // Unread count specifically for current user (personal + division general notices)
      const unreadParams: any[] = [actor.id];
      let unreadDelClause = '';
      if (filter.clause) {
        unreadDelClause = `AND ${filter.clause.replace(/^WHERE\s+/i, '')}`;
        unreadParams.push(...filter.params);
      }
      const unreadRow = db
        .prepare(`SELECT COUNT(*) as cnt FROM notificaciones WHERE leida = 0 AND (userId = ? OR userId IS NULL) ${unreadDelClause}`)
        .get(...unreadParams) as { cnt: number };

      res.json({ items: rows, unreadCount: unreadRow?.cnt || 0 });
    } catch (err: any) {
      console.error('[GET /api/notificaciones error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/notificaciones', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (actor.readOnly && actor.rol !== 'superusuario') {
        return res.status(403).json({ error: 'Su usuario es de solo lectura.' });
      }
      const body = req.body || {};
      const titulo = String(body.titulo || '').trim().slice(0, 180);
      const mensaje = String(body.mensaje || '').trim().slice(0, 2000);
      if (!titulo || !mensaje) {
        return res.status(400).json({ error: 'Título y mensaje son obligatorios.' });
      }

      const validPrioridades = ['NORMAL', 'IMPORTANTE', 'URGENTE'];
      const prioridad = validPrioridades.includes(String(body.prioridad || '').toUpperCase())
        ? String(body.prioridad).toUpperCase()
        : 'NORMAL';
      const validTipos = [
        'DESIGNACION_INFORME',
        'CUSTODIA_RECEPCION',
        'CUSTODIA_TRANSFERENCIA',
        'CUSTODIA_ACEPTADA',
        'CUSTODIA_RECHAZADA',
        'CUSTODIA_DEPOSITO',
        'AVISO_GENERAL'
      ];
      const tipo = validTipos.includes(String(body.tipo || '').toUpperCase())
        ? String(body.tipo).toUpperCase()
        : 'AVISO_GENERAL';

      const targetUserId = body.userId ? parsePositiveId(String(body.userId)) : null;
      let targetUserName = body.usuarioNombre ? String(body.usuarioNombre).trim() : 'Todos';
      if (targetUserId) {
        const u = db.prepare('SELECT id, nombreApellido, username FROM users WHERE id = ?').get(targetUserId) as any;
        if (!u) return res.status(404).json({ error: 'Usuario destinatario no encontrado.' });
        targetUserName = String(u.nombreApellido || u.username);
      }

      const nowIso = new Date().toISOString();
      const delId = Number(body.delegacionId) || actor.delegacionId || 1;
      const elIdsJson = Array.isArray(body.elementoIds) ? JSON.stringify(body.elementoIds) : '[]';
      const info = db
        .prepare(`
          INSERT INTO notificaciones (
            userId, usuarioNombre, tipo, prioridad, titulo, mensaje,
            moduloDestino, expedienteId, informeTecnicoNro, elementoIdsJson,
            leida, creadoPorUserId, creadoPorNombre, delegacionId, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
        `)
        .run(
          targetUserId,
          targetUserName,
          tipo,
          prioridad,
          titulo,
          mensaje,
          body.moduloDestino ? String(body.moduloDestino).trim() : null,
          body.expedienteId ? parsePositiveId(String(body.expedienteId)) : null,
          body.informeTecnicoNro ? String(body.informeTecnicoNro).trim() : null,
          elIdsJson,
          actor.id,
          String(actor.nombreApellido || actor.username),
          delId,
          nowIso
        );

      res.json({ id: info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/notificaciones error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/notificaciones/:id/leer', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const row = db.prepare('SELECT * FROM notificaciones WHERE id = ?').get(id) as any;
      if (!row) return res.status(404).json({ error: 'Notificación no encontrada.' });

      const isAdminOrSuper = actor.rol === 'superusuario' || actor.rol === 'Administrador';
      if (row.userId !== null && Number(row.userId) !== Number(actor.id) && !isAdminOrSuper) {
        return res.status(403).json({ error: 'Sin permiso para modificar esta notificación.' });
      }

      const leida = req.body?.leida !== undefined ? (req.body.leida ? 1 : 0) : 1;
      const fechaLeida = leida ? new Date().toISOString() : null;
      db.prepare('UPDATE notificaciones SET leida = ?, fechaLeida = ? WHERE id = ?').run(leida, fechaLeida, id);
      res.json({ success: true, leida: Boolean(leida) });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/notificaciones/leer-todas', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const filter = buildDelegacionFilter(actor, null)!;
      const params: any[] = [new Date().toISOString(), actor.id];
      let delClause = '';
      if (filter.clause) {
        delClause = `AND ${filter.clause.replace(/^WHERE\s+/i, '')}`;
        params.push(...filter.params);
      }
      db.prepare(`UPDATE notificaciones SET leida = 1, fechaLeida = ? WHERE leida = 0 AND (userId = ? OR userId IS NULL) ${delClause}`).run(...params);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/notificaciones/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const row = db.prepare('SELECT * FROM notificaciones WHERE id = ?').get(id) as any;
      if (!row) return res.status(404).json({ error: 'Notificación no encontrada.' });

      const isAdminOrSuper = actor.rol === 'superusuario' || actor.rol === 'Administrador';
      const isOwner = row.userId !== null && Number(row.userId) === Number(actor.id);
      const isCreator = Number(row.creadoPorUserId) === Number(actor.id);
      if (!isAdminOrSuper && !isOwner && !isCreator) {
        return res.status(403).json({ error: 'Sin permiso para eliminar esta notificación.' });
      }
      db.prepare('DELETE FROM notificaciones WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Personal
  app.get('/api/personal', requireAuth, (req: AuthedRequest, res: Response) => {
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    const filter = buildDelegacionFilter(req.authUser!, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = db.prepare(`SELECT * FROM personal ${filter.clause} ORDER BY id ASC`).all(...filter.params);
    res.json(rows.map((p: any) => ({ ...p, disponible: Boolean(p.disponible), esPeritoFirmante: Boolean(p.esPeritoFirmante) })));
  });

  app.post('/api/personal', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const p = req.body || {};
      const targetDelId = Number(p.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'personal', p.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const customFieldsJson = typeof p.customFieldsJson === 'object' ? JSON.stringify(p.customFieldsJson) : (p.customFieldsJson || null);
      const stmt = db.prepare(`
        INSERT OR REPLACE INTO personal (id, jerarquia, plaza, apellidoNombre, dni, fechaNacimiento, cumpleanos, fechaIngreso, grupo, contactoEmergencia, disponible, esPeritoFirmante, motivoNoDisponible, customFieldsJson, delegacionId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        p.id || null,
        p.jerarquia || '',
        p.plaza || '',
        p.apellidoNombre || '',
        p.dni || '',
        p.fechaNacimiento || '',
        p.cumpleanos || '',
        p.fechaIngreso || '',
        p.grupo || '',
        p.contactoEmergencia || null,
        p.disponible !== false ? 1 : 0,
        p.esPeritoFirmante ? 1 : 0,
        p.motivoNoDisponible || null,
        customFieldsJson,
        targetDelId
      );
      res.json({ id: p.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/personal error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/personal/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const p = req.body || {};
      const targetDelId = Number(p.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpdateAccess(req.authUser!, 'personal', id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const customFieldsJson = typeof p.customFieldsJson === 'object' ? JSON.stringify(p.customFieldsJson) : (p.customFieldsJson || null);
      const stmt = db.prepare(`
        UPDATE personal SET
          jerarquia = ?, plaza = ?, apellidoNombre = ?, dni = ?,
          fechaNacimiento = ?, cumpleanos = ?, fechaIngreso = ?, grupo = ?, contactoEmergencia = ?,
          disponible = ?, esPeritoFirmante = ?, motivoNoDisponible = ?, customFieldsJson = ?, delegacionId = ?
        WHERE id = ?
      `);
      const info = stmt.run(
        p.jerarquia || '',
        p.plaza || '',
        p.apellidoNombre || '',
        p.dni || '',
        p.fechaNacimiento || '',
        p.cumpleanos || '',
        p.fechaIngreso || '',
        p.grupo || '',
        p.contactoEmergencia || null,
        p.disponible !== false ? 1 : 0,
        p.esPeritoFirmante ? 1 : 0,
        p.motivoNoDisponible || null,
        customFieldsJson,
        targetDelId,
        id
      );
      if (info.changes === 0) {
        return res.status(404).json({ error: 'Personal no encontrado en el servidor.' });
      }
      res.json({ id, success: true });
    } catch (err: any) {
      console.error('[PUT /api/personal error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/personal/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'personal', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM personal WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/personal error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Moviles & Reparaciones
  app.get('/api/moviles', requireAuth, (req: AuthedRequest, res: Response) => {
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    const filter = buildDelegacionFilter(req.authUser!, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = db.prepare(`SELECT * FROM moviles ${filter.clause} ORDER BY id ASC`).all(...filter.params);
    res.json(rows);
  });

  app.post('/api/moviles', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const m = req.body || {};
      const targetDelId = Number(m.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'moviles', m.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        INSERT OR REPLACE INTO moviles (id, identificador, marca, modelo, tipo, dominio, chasis, motor, condicion, kmActual, kmUltimoService, kmProximoService, vencimientoRto, vencimientoSeguro, companiaSeguro, numeroPoliza, observaciones, delegacionId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        m.id || null,
        m.identificador || '',
        m.marca || '',
        m.modelo || '',
        m.tipo || '',
        m.dominio || '',
        m.chasis || null,
        m.motor || null,
        m.condicion || 'En Servicio',
        m.kmActual || null,
        m.kmUltimoService || null,
        m.kmProximoService || null,
        m.vencimientoRto || null,
        m.vencimientoSeguro || null,
        m.companiaSeguro || null,
        m.numeroPoliza || null,
        m.observaciones || null,
        targetDelId
      );
      res.json({ id: m.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/moviles error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/moviles/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const m = req.body || {};
      const targetDelId = Number(m.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpdateAccess(req.authUser!, 'moviles', id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        UPDATE moviles SET
          identificador = ?, marca = ?, modelo = ?, tipo = ?, dominio = ?,
          chasis = ?, motor = ?, condicion = ?, kmActual = ?, kmUltimoService = ?,
          kmProximoService = ?, vencimientoRto = ?, vencimientoSeguro = ?,
          companiaSeguro = ?, numeroPoliza = ?, observaciones = ?, delegacionId = ?
        WHERE id = ?
      `);
      stmt.run(
        m.identificador || '',
        m.marca || '',
        m.modelo || '',
        m.tipo || '',
        m.dominio || '',
        m.chasis || null,
        m.motor || null,
        m.condicion || 'En Servicio',
        m.kmActual || null,
        m.kmUltimoService || null,
        m.kmProximoService || null,
        m.vencimientoRto || null,
        m.vencimientoSeguro || null,
        m.companiaSeguro || null,
        m.numeroPoliza || null,
        m.observaciones || null,
        targetDelId,
        id
      );
      res.json({ success: true });
    } catch (err: any) {
      console.error('[PUT /api/moviles error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/moviles/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'moviles', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM reparaciones WHERE movilId = ?').run(id);
      db.prepare('DELETE FROM moviles WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/moviles error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/reparaciones', requireAuth, (req: AuthedRequest, res: Response) => {
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    const filter = buildDelegacionFilter(req.authUser!, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = db.prepare(`SELECT * FROM reparaciones ${filter.clause} ORDER BY id DESC`).all(...filter.params);
    res.json(rows);
  });

  app.post('/api/reparaciones', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const r = req.body || {};
      const targetDelId = Number(r.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'reparaciones', r.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        INSERT OR REPLACE INTO reparaciones (id, movilId, fecha, tallerMecanico, descripcion, repuestosCambiados, costoTotal, kmMomento, observaciones, delegacionId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        r.id || null,
        r.movilId || 1,
        r.fecha || '',
        r.tallerMecanico || null,
        r.descripcion || '',
        r.repuestosCambiados || null,
        r.costoTotal || null,
        r.kmMomento || null,
        r.observaciones || null,
        targetDelId
      );
      res.json({ id: r.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/reparaciones error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/reparaciones/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const r = req.body || {};
      const targetDelId = Number(r.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpdateAccess(req.authUser!, 'reparaciones', id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        UPDATE reparaciones SET
          movilId = ?, fecha = ?, tallerMecanico = ?, descripcion = ?,
          repuestosCambiados = ?, costoTotal = ?, kmMomento = ?, observaciones = ?, delegacionId = ?
        WHERE id = ?
      `);
      stmt.run(
        r.movilId || 1,
        r.fecha || '',
        r.tallerMecanico || null,
        r.descripcion || '',
        r.repuestosCambiados || null,
        r.costoTotal || null,
        r.kmMomento || null,
        r.observaciones || null,
        targetDelId,
        id
      );
      res.json({ success: true });
    } catch (err: any) {
      console.error('[PUT /api/reparaciones error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/reparaciones/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'reparaciones', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM reparaciones WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/reparaciones error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Recargos de Servicio
  app.get('/api/recargos', requireAuth, (req: AuthedRequest, res: Response) => {
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    const filter = buildDelegacionFilter(req.authUser!, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = db.prepare(`SELECT * FROM recargos ${filter.clause} ORDER BY id DESC`).all(...filter.params);
    res.json(rows);
  });

  app.post('/api/recargos', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const rc = req.body || {};
      const targetDelId = Number(rc.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'recargos', rc.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        INSERT OR REPLACE INTO recargos (id, personalId, personalNombre, personalJerarquia, fecha, horarioDesde, horarioHasta, totalHoras, tipoRecargo, lugarDestino, observaciones, delegacionId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        rc.id || null,
        rc.personalId || 1,
        rc.personalNombre || '',
        rc.personalJerarquia || '',
        rc.fecha || '',
        rc.horarioDesde || '',
        rc.horarioHasta || '',
        rc.totalHoras || '',
        rc.tipoRecargo || 'Servicio Ordinario',
        rc.lugarDestino || '',
        rc.observaciones || '',
        targetDelId
      );
      res.json({ id: rc.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/recargos error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/recargos/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const rc = req.body || {};
      const targetDelId = Number(rc.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpdateAccess(req.authUser!, 'recargos', id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        UPDATE recargos SET
          personalId = ?, personalNombre = ?, personalJerarquia = ?, fecha = ?,
          horarioDesde = ?, horarioHasta = ?, totalHoras = ?, tipoRecargo = ?,
          lugarDestino = ?, observaciones = ?, delegacionId = ?
        WHERE id = ?
      `);
      stmt.run(
        rc.personalId || 1,
        rc.personalNombre || '',
        rc.personalJerarquia || '',
        rc.fecha || '',
        rc.horarioDesde || '',
        rc.horarioHasta || '',
        rc.totalHoras || '',
        rc.tipoRecargo || 'Servicio Ordinario',
        rc.lugarDestino || '',
        rc.observaciones || '',
        targetDelId,
        id
      );
      res.json({ success: true });
    } catch (err: any) {
      console.error('[PUT /api/recargos error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/recargos/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'recargos', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM recargos WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/recargos error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Charlas y Prevención
  app.get('/api/charlas', requireAuth, (req: AuthedRequest, res: Response) => {
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    const filter = buildDelegacionFilter(req.authUser!, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = db.prepare(`SELECT * FROM charlas ${filter.clause} ORDER BY id DESC`).all(...filter.params);
    res.json(rows);
  });

  app.post('/api/charlas', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const ch = req.body || {};
      const targetDelId = Number(ch.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'charlas', ch.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        INSERT OR REPLACE INTO charlas (id, fecha, hora, lugarInstitucion, localidad, temaTratado, personalDesignado, observaciones, delegacionId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        ch.id || null,
        ch.fecha || '',
        ch.hora || '',
        ch.lugarInstitucion || '',
        ch.localidad || '',
        ch.temaTratado || '',
        ch.personalDesignado || '',
        ch.observaciones || '',
        targetDelId
      );
      res.json({ id: ch.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/charlas error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/charlas/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const ch = req.body || {};
      const targetDelId = Number(ch.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpdateAccess(req.authUser!, 'charlas', id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        UPDATE charlas SET
          fecha = ?, hora = ?, lugarInstitucion = ?, localidad = ?,
          temaTratado = ?, personalDesignado = ?, observaciones = ?, delegacionId = ?
        WHERE id = ?
      `);
      stmt.run(
        ch.fecha || '',
        ch.hora || '',
        ch.lugarInstitucion || '',
        ch.localidad || '',
        ch.temaTratado || '',
        ch.personalDesignado || '',
        ch.observaciones || '',
        targetDelId,
        id
      );
      res.json({ success: true });
    } catch (err: any) {
      console.error('[PUT /api/charlas error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/charlas/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'charlas', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM charlas WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/charlas error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Licencias y Cuatrimestres
  app.get('/api/licencias', requireAuth, (req: AuthedRequest, res: Response) => {
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    const filter = buildDelegacionFilter(req.authUser!, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = db.prepare(`SELECT * FROM licencias ${filter.clause} ORDER BY id DESC`).all(...filter.params);
    res.json(rows.map((l: any) => ({
      ...l,
      sumaDiasViaje: Boolean(l.sumaDiasViaje),
      fueInterrumpida: Boolean(l.fueInterrumpida)
    })));
  });

  app.post('/api/licencias', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const l = req.body || {};
      const targetDelId = Number(l.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'licencias', l.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const periodosDetalleJson = typeof l.periodosDetalleJson === 'object' ? JSON.stringify(l.periodosDetalleJson) : (l.periodosDetalleJson || null);
      const stmt = db.prepare(`
        INSERT OR REPLACE INTO licencias (id, personalId, jerarquia, plaza, apellidoNombre, dni, fechaIngreso, tipoLicencia, anioPeriodo, diasHabilesTomados, sumaDiasViaje, disposicionViaje, diasPermitidosViaje, fueInterrumpida, fechaInterrupcion, motivoInterrupcion, diasRestantesDevueltos, observaciones, periodosDetalleJson, fechaSalida, delegacionId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        l.id || null,
        l.personalId || 1,
        l.jerarquia || null,
        l.plaza || null,
        l.apellidoNombre || null,
        l.dni || null,
        l.fechaIngreso || null,
        l.tipoLicencia || 'Anual',
        l.anioPeriodo || new Date().getFullYear(),
        l.diasHabilesTomados || 0,
        l.sumaDiasViaje ? 1 : 0,
        l.disposicionViaje || null,
        l.diasPermitidosViaje || 0,
        l.fueInterrumpida ? 1 : 0,
        l.fechaInterrupcion || null,
        l.motivoInterrupcion || null,
        l.diasRestantesDevueltos || 0,
        l.observaciones || null,
        periodosDetalleJson,
        l.fechaSalida || null,
        targetDelId
      );
      res.json({ id: l.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/licencias error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/licencias/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const l = req.body || {};
      const targetDelId = Number(l.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpdateAccess(req.authUser!, 'licencias', id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const periodosDetalleJson = typeof l.periodosDetalleJson === 'object' ? JSON.stringify(l.periodosDetalleJson) : (l.periodosDetalleJson || null);
      const stmt = db.prepare(`
        UPDATE licencias SET
          personalId = ?, jerarquia = ?, plaza = ?, apellidoNombre = ?, dni = ?,
          fechaIngreso = ?, tipoLicencia = ?, anioPeriodo = ?, diasHabilesTomados = ?,
          sumaDiasViaje = ?, disposicionViaje = ?, diasPermitidosViaje = ?,
          fueInterrumpida = ?, fechaInterrupcion = ?, motivoInterrupcion = ?,
          diasRestantesDevueltos = ?, observaciones = ?, periodosDetalleJson = ?,
          fechaSalida = ?, delegacionId = ?
        WHERE id = ?
      `);
      stmt.run(
        l.personalId || 1,
        l.jerarquia || null,
        l.plaza || null,
        l.apellidoNombre || null,
        l.dni || null,
        l.fechaIngreso || null,
        l.tipoLicencia || 'Anual',
        l.anioPeriodo || new Date().getFullYear(),
        l.diasHabilesTomados || 0,
        l.sumaDiasViaje ? 1 : 0,
        l.disposicionViaje || null,
        l.diasPermitidosViaje || 0,
        l.fueInterrumpida ? 1 : 0,
        l.fechaInterrupcion || null,
        l.motivoInterrupcion || null,
        l.diasRestantesDevueltos || 0,
        l.observaciones || null,
        periodosDetalleJson,
        l.fechaSalida || null,
        targetDelId,
        id
      );
      res.json({ success: true });
    } catch (err: any) {
      console.error('[PUT /api/licencias error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/licencias/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'licencias', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM licencias WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/licencias error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Numerario & Folios
  app.get('/api/numerario/series', requireAuth, (req: AuthedRequest, res: Response) => {
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    const filter = buildDelegacionFilter(req.authUser!, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = db.prepare(`SELECT * FROM series_numerario ${filter.clause} ORDER BY id ASC`).all(...filter.params);
    res.json(rows);
  });

  app.post('/api/numerario/series', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const s = req.body || {};
    const targetDelId = Number(s.delegacionId) || user.delegacionId || 1;
    if (user.readOnly || !user.canCreate || !canAccessDelegacion(user, targetDelId)) {
      return res.status(403).json({ error: 'Sin permisos para crear series de numerario.' });
    }
    const stmt = db.prepare(`
      INSERT INTO series_numerario (nombre, prefijo, anio, limiteFolios, columnas, color, delegacionId)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(s.nombre, s.prefijo, s.anio, s.limiteFolios || 1000, s.columnas || 20, s.color || 'blue', targetDelId);
    res.json({ id: info.lastInsertRowid, success: true });
  });

  app.put('/api/numerario/series/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    const s = req.body || {};
    const targetDelId = Number(s.delegacionId) || req.authUser!.delegacionId || 1;
    const errMsg = checkUpdateAccess(req.authUser!, 'series_numerario', id, targetDelId);
    if (errMsg) return res.status(403).json({ error: errMsg });

    const stmt = db.prepare(`
      UPDATE series_numerario SET
        nombre = ?, prefijo = ?, anio = ?, limiteFolios = ?, columnas = ?, color = ?, delegacionId = ?
      WHERE id = ?
    `);
    stmt.run(s.nombre, s.prefijo, s.anio, s.limiteFolios, s.columnas, s.color, targetDelId, id);
    res.json({ success: true });
  });

  app.delete('/api/numerario/series/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    const errMsg = checkDeleteAccess(req.authUser!, 'series_numerario', id);
    if (errMsg) return res.status(403).json({ error: errMsg });

    db.prepare('DELETE FROM folios_numerario WHERE serieId = ?').run(id);
    db.prepare('DELETE FROM series_numerario WHERE id = ?').run(id);
    res.json({ success: true });
  });

  app.post('/api/numerario/series/:id/reset', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de serie inválido' });
    if (actor.readOnly || (!actor.canResetCounters && !actor.canDelete && actor.rol !== 'superusuario')) {
      return res.status(403).json({ error: 'No posee permiso para reiniciar contadores de series.' });
    }
    const serie = db.prepare('SELECT * FROM series_numerario WHERE id = ?').get(id) as any;
    if (!serie) return res.status(404).json({ error: 'Serie no encontrada' });
    if (!canAccessDelegacion(actor, serie.delegacionId)) {
      return res.status(403).json({ error: 'Sin autorización sobre la delegación de esta serie.' });
    }

    const countRow = db.prepare('SELECT count(*) as total FROM folios_numerario WHERE serieId = ?').get(id) as { total: number };
    db.prepare('DELETE FROM folios_numerario WHERE serieId = ?').run(id);

    recordAuditLog({
      categoria: 'RESETEO',
      operacion: 'REINICIAR_SERIE_NUMERARIO',
      modulo: 'Numerario & Control de Folios',
      entidad: 'series_numerario',
      entidadId: String(id),
      descripcion: `Reinicio de contador de serie "${serie?.nombre || `#${id}`}" (${serie?.prefijo || '-'} · Año ${serie?.anio || '-'}). Folios liberados: ${countRow?.total || 0}`,
      detalles: { serieId: id, serieNombre: serie?.nombre, prefijo: serie?.prefijo, anio: serie?.anio, foliosEliminados: countRow?.total || 0 },
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: serie?.delegacionId || actor.delegacionId,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true, message: 'Serie reiniciada exitosamente' });
  });

  app.get('/api/numerario/folios', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const serieId = req.query.serieId ? parseInt(req.query.serieId as string, 10) : null;
    const requestedDel = req.query.delegacionId ? parseInt(req.query.delegacionId as string, 10) : null;
    if (serieId) {
      const serie = db.prepare('SELECT delegacionId FROM series_numerario WHERE id = ?').get(serieId) as { delegacionId?: number } | undefined;
      if (serie && !canAccessDelegacion(user, serie.delegacionId)) {
        return res.status(403).json({ error: 'Sin acceso a la serie solicitada.' });
      }
      const rows = db.prepare('SELECT * FROM folios_numerario WHERE serieId = ? ORDER BY numero ASC').all(serieId);
      return res.json(rows);
    }
    const filter = buildDelegacionFilter(user, requestedDel);
    if (!filter) return res.status(403).json({ error: 'Sin acceso a la delegación solicitada.' });
    const rows = db.prepare(`SELECT * FROM folios_numerario ${filter.clause} ORDER BY id DESC`).all(...filter.params);
    res.json(rows);
  });

  app.post('/api/numerario/folios', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const f = req.body || {};
      const targetDelId = Number(f.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'folios_numerario', f.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const anioVal = Number(f.anio) || new Date().getFullYear();
      const caratulaVal = f.caratula || `Folio N° ${f.numero}/${anioVal}`;
      const stmt = db.prepare(`
        INSERT OR REPLACE INTO folios_numerario (id, serieId, numero, rangoId, anio, caratula, asunto, destinatario, solicitante, observaciones, tipoDocumento, fecha, hora, usuarioAsigno, delegacionId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        f.id || null,
        f.serieId,
        f.numero,
        f.rangoId || null,
        anioVal,
        caratulaVal,
        f.asunto || '',
        f.destinatario || '',
        f.solicitante || null,
        f.observaciones || null,
        f.tipoDocumento || 'Oficio',
        f.fecha || new Date().toLocaleDateString('es-AR'),
        f.hora || new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
        f.usuarioAsigno || req.authUser!.username,
        targetDelId
      );
      res.json({ id: f.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/numerario/folios error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/numerario/folios/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    const errMsg = checkUpdateAccess(req.authUser!, 'folios_numerario', id);
    if (errMsg) return res.status(403).json({ error: errMsg });

    const f = req.body || {};
    db.prepare(`
      UPDATE folios_numerario
      SET asunto = COALESCE(?, asunto),
          destinatario = COALESCE(?, destinatario),
          solicitante = COALESCE(?, solicitante),
          observaciones = COALESCE(?, observaciones)
      WHERE id = ?
    `).run(f.asunto, f.destinatario, f.solicitante, f.observaciones, id);
    res.json({ success: true });
  });

  app.post('/api/numerario/folios/range', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.readOnly || !user.canCreate) {
      return res.status(403).json({ error: 'Su perfil no posee permisos para asignar folios.' });
    }
    const { folios } = req.body as { folios: any[] };
    if (!Array.isArray(folios) || folios.length === 0) {
      return res.status(400).json({ error: 'Array de folios requerido' });
    }
    for (const f of folios) {
      const targetDelId = Number(f.delegacionId) || user.delegacionId || 1;
      if (!canAccessDelegacion(user, targetDelId)) {
        return res.status(403).json({ error: 'Sin autorización sobre la delegación seleccionada.' });
      }
    }

    const insertStmt = db.prepare(`
      INSERT INTO folios_numerario (serieId, numero, rangoId, anio, caratula, asunto, destinatario, solicitante, observaciones, tipoDocumento, fecha, hora, usuarioAsigno, delegacionId)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertedIds: number[] = [];
    const tx = db.transaction((list: any[]) => {
      for (const f of list) {
        const anioVal = Number(f.anio) || new Date().getFullYear();
        const caratulaVal = f.caratula || `Folio N° ${f.numero}/${anioVal}`;
        const info = insertStmt.run(
          f.serieId,
          f.numero,
          f.rangoId || null,
          anioVal,
          caratulaVal,
          f.asunto || '',
          f.destinatario || '',
          f.solicitante || null,
          f.observaciones || null,
          f.tipoDocumento || 'Oficio',
          f.fecha || new Date().toLocaleDateString('es-AR'),
          f.hora || new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
          f.usuarioAsigno || user.username,
          Number(f.delegacionId) || user.delegacionId || 1
        );
        insertedIds.push(Number(info.lastInsertRowid));
      }
    });

    tx(folios);
    res.json({ success: true, count: folios.length, ids: insertedIds });
  });

  app.delete('/api/numerario/folios/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    const errMsg = checkDeleteAccess(req.authUser!, 'folios_numerario', id);
    if (errMsg) return res.status(403).json({ error: errMsg });

    const liberarRango = req.query.liberarRango === 'true';
    if (liberarRango) {
      const target = db.prepare('SELECT rangoId FROM folios_numerario WHERE id = ?').get(id) as { rangoId?: string } | undefined;
      if (target?.rangoId) {
        db.prepare('DELETE FROM folios_numerario WHERE rangoId = ?').run(target.rangoId);
        return res.json({ success: true, message: 'Rango liberado completo' });
      }
    }

    db.prepare('DELETE FROM folios_numerario WHERE id = ?').run(id);
    res.json({ success: true });
  });

  // Personas Investigadas / Imputadas en Evidencias
  app.get('/api/personas', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rows = db.prepare('SELECT * FROM personas ORDER BY id DESC').all() as any[];
    const parsed = rows
      .filter((p) => !p.delegacionId || canAccessDelegacion(user, p.delegacionId))
      .map((p) => ({
        ...p,
        expedientesVinculados: typeof p.expedientesVinculados === 'string'
          ? (() => { try { return JSON.parse(p.expedientesVinculados); } catch { return []; } })()
          : (Array.isArray(p.expedientesVinculados) ? p.expedientesVinculados : [])
      }));
    res.json(parsed);
  });

  app.post('/api/personas', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const p = req.body || {};
      const targetDelId = Number(p.delegacionId) || req.authUser!.delegacionId || 1;
      const errMsg = checkUpsertAccess(req.authUser!, 'personas', p.id, targetDelId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        INSERT OR REPLACE INTO personas (id, apellidoNombre, dni, observaciones, fechaRegistro, expedientesVinculados, delegacionId)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(
        p.id || null,
        p.apellidoNombre || '',
        p.dni || '',
        p.observaciones || null,
        p.fechaRegistro || new Date().toLocaleDateString('es-AR'),
        JSON.stringify(Array.isArray(p.expedientesVinculados) ? p.expedientesVinculados : []),
        p.delegacionId || null
      );
      res.json({ id: p.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/personas error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/personas/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const p = req.body || {};
      const errMsg = checkUpdateAccess(req.authUser!, 'personas', id, p.delegacionId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const stmt = db.prepare(`
        UPDATE personas SET
          apellidoNombre = ?, dni = ?, observaciones = ?, expedientesVinculados = ?, delegacionId = ?
        WHERE id = ?
      `);
      stmt.run(
        p.apellidoNombre || '',
        p.dni || '',
        p.observaciones || null,
        JSON.stringify(Array.isArray(p.expedientesVinculados) ? p.expedientesVinculados : []),
        p.delegacionId || null,
        id
      );
      res.json({ success: true });
    } catch (err: any) {
      console.error('[PUT /api/personas error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/personas/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'personas', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM personas WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/personas error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Denuncias y Expedientes (Sumarios de Prevención / Expedientes Judiciales)
  const parseDenunciaRow = (row: any) => {
    let denunciante = { apellido: '', nombre: '', dni: '', ocupacion: '', domicilio: '' };
    let denunciados: any[] = [];
    let delitos: string[] = [];
    let reglamentaciones: any[] = [];
    try {
      const parsed = typeof row.denuncianteJson === 'string' ? JSON.parse(row.denuncianteJson) : row.denuncianteJson;
      if (parsed && typeof parsed === 'object') {
        denunciante = {
          apellido: String(parsed.apellido || ''),
          nombre: String(parsed.nombre || ''),
          dni: String(parsed.dni || ''),
          ocupacion: String(parsed.ocupacion || ''),
          domicilio: String(parsed.domicilio || '')
        };
      }
    } catch {}
    try {
      const parsedList = typeof row.denunciadosJson === 'string' ? JSON.parse(row.denunciadosJson) : row.denunciadosJson;
      if (Array.isArray(parsedList)) {
        denunciados = parsedList;
      }
    } catch {}
    try {
      const parsedDelitos = typeof row.delitosJson === 'string' ? JSON.parse(row.delitosJson) : row.delitosJson;
      if (Array.isArray(parsedDelitos)) {
        delitos = parsedDelitos.map((x: any) => String(x || '').trim()).filter(Boolean);
      }
    } catch {}
    try {
      const parsedRegs = typeof row.reglamentacionesJson === 'string' ? JSON.parse(row.reglamentacionesJson) : row.reglamentacionesJson;
      if (Array.isArray(parsedRegs)) {
        reglamentaciones = parsedRegs;
      }
    } catch {}
    const isExpteJud = row.tipoDiligencia === 'Expediente Judicial';
    return {
      id: row.id,
      fecha: row.fecha || '',
      tipoDiligencia: isExpteJud ? 'Expediente Judicial' : 'Sumario de Prevención',
      nroActuacion: row.nroActuacion || '',
      anio: row.anio || '',
      letras: row.letras || '',
      delitos: isExpteJud ? [] : delitos,
      caratula: isExpteJud ? '' : (row.caratula || ''),
      juzgado: row.juzgado || '',
      denunciante,
      denunciados,
      resumen: row.resumen || '',
      contenidoDenuncia: row.contenidoDenuncia || '',
      reglamentaciones,
      aiEncuadreLegal: row.aiEncuadreLegal || '',
      hasPpi: Boolean(row.hasPpi) || denunciados.some((d: any) => Boolean(d?.esPersonalPolicial)),
      delegacionId: Number(row.delegacionId) || 1,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  };

  const normalizeDenunciaPayload = (body: any, fallbackDelId: number) => {
    const tipoDiligencia = body?.tipoDiligencia === 'Expediente Judicial'
      ? 'Expediente Judicial'
      : body?.tipoDiligencia === 'Sumario de Prevención'
        ? 'Sumario de Prevención'
        : null;
    if (!tipoDiligencia) {
      return { error: 'Tipo de diligencia inválido. Debe seleccionar Sumario de Prevención o Expediente Judicial.' };
    }
    const fecha = String(body?.fecha || '').trim();
    const nroActuacion = String(body?.nroActuacion || '').trim();
    const anio = String(body?.anio || '').trim();
    const letras = String(body?.letras || '').trim();
    const juzgado = String(body?.juzgado || '').trim();
    if (!fecha || !nroActuacion || !anio || !juzgado) {
      return { error: 'Fecha, N°, Año y Juzgado son campos obligatorios.' };
    }

    const rawDelitos = Array.isArray(body?.delitos) ? body.delitos : [];
    const delitos: string[] = tipoDiligencia === 'Expediente Judicial'
      ? []
      : Array.from(new Set(rawDelitos.map((x: any) => String(x || '').trim()).filter(Boolean)));

    const caratula = tipoDiligencia === 'Expediente Judicial' ? '' : String(body?.caratula || '').trim();
    if (tipoDiligencia === 'Sumario de Prevención' && !caratula) {
      return { error: 'La Carátula es obligatoria para Sumarios de Prevención.' };
    }

    const rawDen = body?.denunciante || {};
    const denunciante = {
      apellido: String(rawDen.apellido || '').trim(),
      nombre: String(rawDen.nombre || '').trim(),
      dni: String(rawDen.dni || '').trim(),
      ocupacion: String(rawDen.ocupacion || '').trim(),
      domicilio: String(rawDen.domicilio || '').trim()
    };

    const rawDenunciados = Array.isArray(body?.denunciados) ? body.denunciados : [];
    const denunciados = rawDenunciados.map((d: any, idx: number) => {
      const autoresDesconocidos = Boolean(d?.autoresDesconocidos);
      const esPersonalPolicial = Boolean(d?.esPersonalPolicial);
      return {
        id: String(d?.id || `den-${idx + 1}`),
        autoresDesconocidos,
        apellido: autoresDesconocidos ? '' : String(d?.apellido || '').trim(),
        nombre: autoresDesconocidos ? '' : String(d?.nombre || '').trim(),
        dni: autoresDesconocidos ? '' : String(d?.dni || '').trim(),
        ocupacion: autoresDesconocidos ? '' : String(d?.ocupacion || '').trim(),
        domicilio: autoresDesconocidos ? '' : String(d?.domicilio || '').trim(),
        esPersonalPolicial,
        jerarquia: esPersonalPolicial ? String(d?.jerarquia || '').trim() : '',
        prestacionServicio: esPersonalPolicial ? String(d?.prestacionServicio || '').trim() : ''
      };
    });

    const hasPpi = denunciados.some((d: any) => d.esPersonalPolicial) ? 1 : 0;
    const resumen = String(body?.resumen || '').trim();
    const contenidoDenuncia = String(body?.contenidoDenuncia || '').trim().slice(0, 100_000);
    const delegacionId = Number(body?.delegacionId) || fallbackDelId || 1;

    return {
      data: {
        fecha,
        tipoDiligencia,
        nroActuacion,
        anio,
        letras,
        delitosJson: JSON.stringify(delitos),
        caratula,
        juzgado,
        denuncianteJson: JSON.stringify(denunciante),
        denunciadosJson: JSON.stringify(denunciados),
        resumen,
        contenidoDenuncia,
        reglamentacionesJson: '[]',
        aiEncuadreLegal: '',
        hasPpi,
        delegacionId
      }
    };
  };

  app.get('/api/denuncias', requireAuth, (req: AuthedRequest, res: Response) => {
    const reqDelId = req.query.delegacionId ? Number(req.query.delegacionId) : null;
    const filter = buildDelegacionFilter(req.authUser!, reqDelId);
    if (!filter) return res.status(403).json({ error: 'Acceso denegado a la delegación solicitada.' });
    const rows = db.prepare(`SELECT * FROM denuncias ${filter.clause} ORDER BY id DESC`).all(...filter.params) as any[];
    res.json(rows.map(parseDenunciaRow));
  });

  app.post('/api/denuncias', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const parsed = normalizeDenunciaPayload(req.body, req.authUser!.delegacionId || 1);
      if ('error' in parsed) {
        return res.status(400).json({ error: parsed.error });
      }
      const d = parsed.data;
      const errMsg = checkUpsertAccess(req.authUser!, 'denuncias', req.body?.id, d.delegacionId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const now = new Date().toISOString();
      const info = db.prepare(`
        INSERT OR REPLACE INTO denuncias (
          id, fecha, tipoDiligencia, nroActuacion, anio, letras, delitosJson, caratula, juzgado,
          denuncianteJson, denunciadosJson, resumen, contenidoDenuncia, reglamentacionesJson, aiEncuadreLegal,
          hasPpi, delegacionId, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        req.body?.id || null,
        d.fecha, d.tipoDiligencia, d.nroActuacion, d.anio, d.letras, d.delitosJson, d.caratula, d.juzgado,
        d.denuncianteJson, d.denunciadosJson, d.resumen, d.contenidoDenuncia, d.reglamentacionesJson, d.aiEncuadreLegal,
        d.hasPpi, d.delegacionId,
        req.body?.createdAt || now,
        now
      );
      res.json({ id: req.body?.id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/denuncias error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/denuncias/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const parsed = normalizeDenunciaPayload(req.body, req.authUser!.delegacionId || 1);
      if ('error' in parsed) {
        return res.status(400).json({ error: parsed.error });
      }
      const d = parsed.data;
      const errMsg = checkUpdateAccess(req.authUser!, 'denuncias', id, d.delegacionId);
      if (errMsg) return res.status(403).json({ error: errMsg });

      const now = new Date().toISOString();
      db.prepare(`
        UPDATE denuncias SET
          fecha = ?, tipoDiligencia = ?, nroActuacion = ?, anio = ?, letras = ?, delitosJson = ?, caratula = ?, juzgado = ?,
          denuncianteJson = ?, denunciadosJson = ?, resumen = ?, contenidoDenuncia = ?, reglamentacionesJson = ?, aiEncuadreLegal = ?,
          hasPpi = ?, delegacionId = ?, updatedAt = ?
        WHERE id = ?
      `).run(
        d.fecha, d.tipoDiligencia, d.nroActuacion, d.anio, d.letras, d.delitosJson, d.caratula, d.juzgado,
        d.denuncianteJson, d.denunciadosJson, d.resumen, d.contenidoDenuncia, d.reglamentacionesJson, d.aiEncuadreLegal,
        d.hasPpi, d.delegacionId, now, id
      );
      res.json({ success: true });
    } catch (err: any) {
      console.error('[PUT /api/denuncias error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/denuncias/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID inválido' });
      const errMsg = checkDeleteAccess(req.authUser!, 'denuncias', id);
      if (errMsg) return res.status(403).json({ error: errMsg });

      db.prepare('DELETE FROM denuncias WHERE id = ?').run(id);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[DELETE /api/denuncias error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Catálogos Dinámicos Compartidos
  app.get('/api/dynamic-catalogs', requireAuth, (_req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM dynamic_catalogs ORDER BY category ASC, value ASC').all();
    res.json(rows);
  });

  app.post('/api/dynamic-catalogs', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      if (user.readOnly || !user.canCreate) {
        return res.status(403).json({ error: 'Sin permisos para modificar catálogos.' });
      }
      const { id, delegacionId } = req.body || {};
      const cleanCategory = String(req.body?.category || '').trim();
      const cleanValue = String(req.body?.value || '').trim().replace(/\s+/g, ' ');
      if (!cleanCategory || !cleanValue) {
        return res.status(400).json({ error: 'Categoría y valor son obligatorios.' });
      }
      const normalizedTarget = cleanValue.toLowerCase();
      const existingRows = db
        .prepare('SELECT id, value FROM dynamic_catalogs WHERE category = ?')
        .all(cleanCategory) as { id: number; value: string }[];
      const dup = existingRows.find(
        (r) =>
          (!id || Number(r.id) !== Number(id)) &&
          String(r.value || '').trim().replace(/\s+/g, ' ').toLowerCase() === normalizedTarget
      );
      if (dup) {
        return res.status(409).json({
          error: `La opción "${dup.value}" ya se encuentra cargada en ${cleanCategory} (sin distinción de mayúsculas/minúsculas).`,
          existingId: dup.id,
          duplicate: true
        });
      }
      const stmt = db.prepare('INSERT OR REPLACE INTO dynamic_catalogs (id, category, value, delegacionId) VALUES (?, ?, ?, ?)');
      const info = stmt.run(id || null, cleanCategory, cleanValue, delegacionId || null);
      res.json({ id: id || info.lastInsertRowid, success: true });
    } catch (err: any) {
      console.error('[POST /api/dynamic-catalogs error]:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/dynamic-catalogs/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.readOnly || !user.canDelete) {
      return res.status(403).json({ error: 'Sin permisos para eliminar opciones de catálogo.' });
    }
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    db.prepare('DELETE FROM dynamic_catalogs WHERE id = ?').run(id);
    res.json({ success: true });
  });

  // Sync All / Full State Endpoint (with Delegation Isolation!)
  app.get('/api/sync/all', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const filter = buildDelegacionFilter(user, null)!;
    const delClause = filter.clause;
    const delParams = filter.params;

    const expedientes = (db.prepare(`SELECT * FROM expedientes ${delClause} ORDER BY id ASC`).all(...delParams) as any[]).map((row) => ({
      ...row,
      anio: row.anio !== undefined && row.anio !== null ? String(row.anio) : '',
      nroExpediente: String(row.nroExpediente ?? '')
    }));
    const elementosPeritados = (db.prepare(`SELECT * FROM elementos_peritados ${delClause} ORDER BY id DESC`).all(...delParams) as any[]).map((row) => ({
      ...row,
      anio: row.anio !== undefined && row.anio !== null ? String(row.anio) : '',
      expedienteNro: String(row.expedienteNro ?? '')
    }));
    const personal = db.prepare(`SELECT * FROM personal ${delClause} ORDER BY id ASC`).all(...delParams).map((p: any) => ({ ...p, disponible: Boolean(p.disponible), esPeritoFirmante: Boolean(p.esPeritoFirmante) }));
    const moviles = db.prepare(`SELECT * FROM moviles ${delClause} ORDER BY id ASC`).all(...delParams);
    const reparaciones = db.prepare(`SELECT * FROM reparaciones ${delClause} ORDER BY id ASC`).all(...delParams);
    const recargos = db.prepare(`SELECT * FROM recargos ${delClause} ORDER BY id ASC`).all(...delParams);
    const charlas = db.prepare(`SELECT * FROM charlas ${delClause} ORDER BY id ASC`).all(...delParams);
    const licencias = db.prepare(`SELECT * FROM licencias ${delClause} ORDER BY id ASC`).all(...delParams);
    const personas = (db.prepare('SELECT * FROM personas ORDER BY id ASC').all() as any[])
      .filter((p) => !p.delegacionId || canAccessDelegacion(user, p.delegacionId))
      .map((p: any) => ({
        ...p,
        expedientesVinculados: typeof p.expedientesVinculados === 'string'
          ? (() => { try { return JSON.parse(p.expedientesVinculados); } catch { return []; } })()
          : (Array.isArray(p.expedientesVinculados) ? p.expedientesVinculados : [])
      }));
    const dynamicCatalogs = db.prepare('SELECT * FROM dynamic_catalogs ORDER BY id ASC').all();
    const delegaciones = db.prepare('SELECT * FROM delegaciones ORDER BY id ASC').all();
    const seriesNumerario = db.prepare(`SELECT * FROM series_numerario ${delClause} ORDER BY id ASC`).all(...delParams);
    const foliosNumerario = db.prepare(`SELECT * FROM folios_numerario ${delClause} ORDER BY id ASC`).all(...delParams);
    const denuncias = (db.prepare(`SELECT * FROM denuncias ${delClause} ORDER BY id DESC`).all(...delParams) as any[]).map(parseDenunciaRow);
    const roles = db.prepare('SELECT * FROM custom_roles ORDER BY id ASC').all().map((r: any) => {
      const isSuper = r.nombre === 'superusuario';
      const isReadOnly = isSuper ? false : Boolean(r.readOnly);
      return {
        ...r,
        canCreate: isSuper ? true : (isReadOnly ? false : (r.canCreate !== undefined ? Boolean(r.canCreate) : true)),
        canEdit: isSuper ? true : (isReadOnly ? false : (r.canEdit !== undefined ? Boolean(r.canEdit) : true)),
        canDelete: isSuper ? true : (isReadOnly ? false : Boolean(r.canDelete)),
        readOnly: isReadOnly,
        canExport: isSuper ? true : (r.canExport !== undefined ? Boolean(r.canExport) : true),
        canResetCounters: isSuper ? true : (isReadOnly ? false : Boolean(r.canResetCounters)),
        canChangeUserPasswords: isSuper ? true : (isReadOnly ? false : Boolean(r.canChangeUserPasswords)),
        canManageUser2FA: isSuper ? true : (isReadOnly ? false : Boolean(r.canManageUser2FA)),
        canConfigurePlazos: isSuper ? true : (isReadOnly ? false : Boolean(r.canConfigurePlazos)),
        canManageSeguimientoExpedientes: isSuper ? true : (isReadOnly ? false : Boolean(r.canManageSeguimientoExpedientes)),
        allDelegacionesAccess: Boolean(r.allDelegacionesAccess),
        canAdminModules: isSuper ? true : (isReadOnly ? false : Boolean(r.canAdminModules)),
        isSystem: Boolean(r.isSystem),
        allowedModules: typeof r.allowedModules === 'string'
          ? (() => { try { return JSON.parse(r.allowedModules); } catch { return []; } })()
          : (Array.isArray(r.allowedModules) ? r.allowedModules : [])
      };
    });

    const navModulesRow = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
    const navModulesConfig = navModulesRow?.valueJson ? JSON.parse(navModulesRow.valueJson) : null;

    const institutionalConfigs = db.prepare('SELECT * FROM institutional_configs').all();

    res.json({
      expedientes,
      elementosPeritados,
      denuncias,
      personal,
      moviles,
      reparaciones,
      recargos,
      charlas,
      licencias,
      personas,
      dynamicCatalogs,
      delegaciones,
      seriesNumerario,
      foliosNumerario,
      roles,
      navModulesConfig,
      institutionalConfigs
    });
  });

  // Nav Modules Configuration Endpoints
  app.get('/api/settings/nav-modules', requireAuth, (_req: Request, res: Response) => {
    try {
      const row = db.prepare("SELECT valueJson FROM app_settings WHERE key = 'nav_modules'").get() as { valueJson: string } | undefined;
      if (row && row.valueJson) {
        return res.json(JSON.parse(row.valueJson));
      }
      return res.json([]);
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/settings/nav-modules', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.readOnly || (!actor.canAdminModules && actor.rol !== 'superusuario')) {
      return res.status(403).json({ error: 'Sin permisos para personalizar la estructura de módulos.' });
    }
    try {
      const modules = req.body;
      db.prepare("INSERT INTO app_settings (key, valueJson) VALUES ('nav_modules', ?) ON CONFLICT(key) DO UPDATE SET valueJson = excluded.valueJson").run(JSON.stringify(modules));
      return res.json({ success: true });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  // Full Database Backup Export (Never exports password hashes!)
  app.get('/api/backup/export', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!actor.canExport || (actor.rol !== 'superusuario' && !actor.allowedModules.includes('respaldos'))) {
      return res.status(403).json({ error: 'Sin permisos para exportar respaldos de la base de datos.' });
    }
    const filter = buildDelegacionFilter(actor, null)!;
    const delClause = filter.clause;
    const delParams = filter.params;

    const sanitizedUsers = actor.rol === 'superusuario'
      ? (db.prepare('SELECT id, username, email, nombreApellido, rol, delegacionId, canCreate, canEdit, canDelete, readOnly, canExport, canResetCounters, canConfigurePlazos, canManageSeguimientoExpedientes, allowedModules, allowedDelegacionIds, canAdminModules FROM users').all())
      : [];

    const backup = {
      version: 6,
      timestamp: new Date().toISOString(),
      delegaciones: db.prepare('SELECT * FROM delegaciones').all(),
      institutionalConfigs: db.prepare('SELECT * FROM institutional_configs').all(),
      users: sanitizedUsers,
      expedientes: (db.prepare(`SELECT * FROM expedientes ${delClause}`).all(...delParams) as any[]).map((row) => ({
        ...row,
        anio: row.anio !== undefined && row.anio !== null ? String(row.anio) : '',
        nroExpediente: String(row.nroExpediente ?? '')
      })),
      elementosPeritados: (db.prepare(`SELECT * FROM elementos_peritados ${delClause}`).all(...delParams) as any[]).map((row) => ({
        ...row,
        anio: row.anio !== undefined && row.anio !== null ? String(row.anio) : '',
        expedienteNro: String(row.expedienteNro ?? '')
      })),
      personal: db.prepare(`SELECT * FROM personal ${delClause}`).all(...delParams).map((p: any) => ({ ...p, disponible: Boolean(p.disponible), esPeritoFirmante: Boolean(p.esPeritoFirmante) })),
      licencias: db.prepare(`SELECT * FROM licencias ${delClause}`).all(...delParams),
      personas: (db.prepare('SELECT * FROM personas').all() as any[]).filter((p) => !p.delegacionId || canAccessDelegacion(actor, p.delegacionId)),
      dynamicCatalogs: db.prepare('SELECT * FROM dynamic_catalogs').all(),
      seriesNumerario: db.prepare(`SELECT * FROM series_numerario ${delClause}`).all(...delParams),
      foliosNumerario: db.prepare(`SELECT * FROM folios_numerario ${delClause}`).all(...delParams)
    };

    recordAuditLog({
      categoria: 'RESPALDO',
      operacion: 'EXPORTAR_RESPALDO_CENTRAL',
      modulo: 'Respaldos & Depuración',
      entidad: 'backup',
      descripcion: `Exportación completa de base de datos central SQLite`,
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: actor.delegacionId,
      ipAddress: getClientIp(req)
    });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=sispol_backup_${new Date().toISOString().slice(0, 10)}.json`);
    res.json(backup);
  });

  // Helper function to parse dates to timestamp
  function parseDateToTimeServer(val: any): number | null {
    if (val === undefined || val === null) return null;
    if (typeof val === 'number') {
      if (val >= 1970 && val <= 2100) return new Date(val, 0, 1).getTime();
      return val;
    }
    const str = String(val).trim();
    if (!str) return null;
    if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}/.test(str)) {
      const sep = str.includes('/') ? '/' : '-';
      const [d, m, y] = str.split(sep);
      const parsed = new Date(Number(y), Number(m) - 1, Number(d));
      return isNaN(parsed.getTime()) ? null : parsed.getTime();
    }
    if (/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/.test(str)) {
      const sep = str.includes('/') ? '/' : '-';
      const parts = str.split('T')[0].split(sep);
      const parsed = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return isNaN(parsed.getTime()) ? null : parsed.getTime();
    }
    const timestamp = Date.parse(str);
    return isNaN(timestamp) ? null : timestamp;
  }

  // Maintenance: Purge / Delete by Period
  app.post('/api/maintenance/purge-period', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (actor.readOnly || (!actor.canResetCounters && !actor.canDelete && actor.rol !== 'superusuario') || (actor.rol !== 'superusuario' && !actor.allowedModules.includes('respaldos'))) {
        return res.status(403).json({ error: 'No posee permisos para depurar registros por período.' });
      }
      const { startTime, endTime, entities = {}, delegacionId, confirmPassword } = req.body || {};
      if (!startTime || !endTime) {
        return res.status(400).json({ error: 'startTime and endTime are required' });
      }
      const actorRow = db.prepare('SELECT rol, password FROM users WHERE id = ?').get(actor.id) as { rol?: string; password?: string } | undefined;
      if (!actorRow) {
        return res.status(403).json({ error: 'Usuario operador inválido.' });
      }
      if (actorRow.rol === 'superusuario' || actorRow.password) {
        if (!confirmPassword || !verifyPassword(String(confirmPassword), String(actorRow.password || ''))) {
          return res.status(403).json({ error: 'Contraseña de confirmación incorrecta. Operación cancelada.' });
        }
      }

      const effectiveDelId = actor.rol === 'superusuario' || actor.allDelegacionesAccess
        ? (delegacionId ? Number(delegacionId) : null)
        : (delegacionId ? Number(delegacionId) : actor.delegacionId);
      if (effectiveDelId && !canAccessDelegacion(actor, effectiveDelId)) {
        return res.status(403).json({ error: 'Sin autorización sobre la delegación seleccionada.' });
      }

      const deletedCounts: Record<string, number> = {
        expedientes: 0,
        elementosPeritados: 0,
        foliosNumerario: 0,
        personas: 0,
        licencias: 0,
        recargos: 0,
        reparaciones: 0,
        charlas: 0,
        total: 0
      };

      const purgeTx = db.transaction(() => {
        if (entities.expedientes) {
          const rows = db.prepare('SELECT id, fechaIngreso, delegacionId FROM expedientes').all();
          const ids = rows
            .filter((r: any) => {
              if (effectiveDelId && r.delegacionId && r.delegacionId !== effectiveDelId) return false;
              const t = parseDateToTimeServer(r.fechaIngreso);
              return t !== null && t >= startTime && t <= endTime;
            })
            .map((r: any) => r.id);
          if (ids.length > 0) {
            db.prepare(`DELETE FROM expedientes WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
            deletedCounts.expedientes = ids.length;
          }
        }

        if (entities.elementosPeritados) {
          const rows = db.prepare('SELECT id, fechaPericia, fechaIngreso, createdAt, delegacionId FROM elementos_peritados').all();
          const ids = rows
            .filter((r: any) => {
              if (effectiveDelId && r.delegacionId && r.delegacionId !== effectiveDelId) return false;
              const t = parseDateToTimeServer(r.fechaPericia || r.fechaIngreso || r.createdAt);
              return t !== null && t >= startTime && t <= endTime;
            })
            .map((r: any) => r.id);
          if (ids.length > 0) {
            db.prepare(`DELETE FROM elementos_peritados WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
            deletedCounts.elementosPeritados = ids.length;
          }
        }

        if (entities.foliosNumerario) {
          const rows = db.prepare('SELECT id, fecha, anio, delegacionId FROM folios_numerario').all();
          const ids = rows
            .filter((r: any) => {
              if (effectiveDelId && r.delegacionId && r.delegacionId !== effectiveDelId) return false;
              const t = parseDateToTimeServer(r.fecha) || (r.anio ? parseDateToTimeServer(r.anio) : null);
              return t !== null && t >= startTime && t <= endTime;
            })
            .map((r: any) => r.id);
          if (ids.length > 0) {
            db.prepare(`DELETE FROM folios_numerario WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
            deletedCounts.foliosNumerario = ids.length;
          }
        }

        if (entities.personas) {
          const rows = db.prepare('SELECT id, fechaRegistro, delegacionId FROM personas').all();
          const ids = rows
            .filter((r: any) => {
              if (effectiveDelId && r.delegacionId && r.delegacionId !== effectiveDelId) return false;
              const t = parseDateToTimeServer(r.fechaRegistro);
              return t !== null && t >= startTime && t <= endTime;
            })
            .map((r: any) => r.id);
          if (ids.length > 0) {
            db.prepare(`DELETE FROM personas WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
            deletedCounts.personas = ids.length;
          }
        }

        if (entities.licencias) {
          const rows = db.prepare('SELECT id, fechaSalida, fechaIngreso, anioPeriodo, delegacionId FROM licencias').all();
          const ids = rows
            .filter((r: any) => {
              if (effectiveDelId && r.delegacionId && r.delegacionId !== effectiveDelId) return false;
              const t = parseDateToTimeServer(r.fechaSalida) || parseDateToTimeServer(r.fechaIngreso) || (r.anioPeriodo ? parseDateToTimeServer(r.anioPeriodo) : null);
              return t !== null && t >= startTime && t <= endTime;
            })
            .map((r: any) => r.id);
          if (ids.length > 0) {
            db.prepare(`DELETE FROM licencias WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
            deletedCounts.licencias = ids.length;
          }
        }

        if (entities.recargos) {
          const rows = db.prepare('SELECT id, fecha, delegacionId FROM recargos').all();
          const ids = rows
            .filter((r: any) => {
              if (effectiveDelId && r.delegacionId && r.delegacionId !== effectiveDelId) return false;
              const t = parseDateToTimeServer(r.fecha);
              return t !== null && t >= startTime && t <= endTime;
            })
            .map((r: any) => r.id);
          if (ids.length > 0) {
            db.prepare(`DELETE FROM recargos WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
            deletedCounts.recargos = ids.length;
          }
        }

        if (entities.reparaciones) {
          const rows = db.prepare('SELECT id, fecha, delegacionId FROM reparaciones').all();
          const ids = rows
            .filter((r: any) => {
              if (effectiveDelId && r.delegacionId && r.delegacionId !== effectiveDelId) return false;
              const t = parseDateToTimeServer(r.fecha);
              return t !== null && t >= startTime && t <= endTime;
            })
            .map((r: any) => r.id);
          if (ids.length > 0) {
            db.prepare(`DELETE FROM reparaciones WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
            deletedCounts.reparaciones = ids.length;
          }
        }

        if (entities.charlas) {
          const rows = db.prepare('SELECT id, fecha, delegacionId FROM charlas').all();
          const ids = rows
            .filter((r: any) => {
              if (effectiveDelId && r.delegacionId && r.delegacionId !== effectiveDelId) return false;
              const t = parseDateToTimeServer(r.fecha);
              return t !== null && t >= startTime && t <= endTime;
            })
            .map((r: any) => r.id);
          if (ids.length > 0) {
            db.prepare(`DELETE FROM charlas WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
            deletedCounts.charlas = ids.length;
          }
        }
      });

      purgeTx();

      deletedCounts.total = deletedCounts.expedientes + deletedCounts.elementosPeritados + deletedCounts.foliosNumerario +
        deletedCounts.personas + deletedCounts.licencias + deletedCounts.recargos + deletedCounts.reparaciones + deletedCounts.charlas;

      try { db.pragma('optimize'); } catch {}

      recordAuditLog({
        categoria: 'RESETEO',
        operacion: 'DEPURACION_PERIODO',
        modulo: 'Respaldos & Depuración',
        entidad: 'maintenance',
        descripcion: `Depuración selectiva por período (${new Date(startTime).toLocaleDateString('es-AR')} - ${new Date(endTime).toLocaleDateString('es-AR')}): ${deletedCounts.total} registros eliminados`,
        detalles: { startTime, endTime, entities, deletedCounts, delegacionId: effectiveDelId },
        usuario: actor.username,
        usuarioNombre: actor.nombreApellido,
        usuarioRol: actor.rol,
        delegacionId: effectiveDelId || actor.delegacionId,
        ipAddress: getClientIp(req)
      });

      res.json({ success: true, deletedCounts });
    } catch (err: any) {
      console.error('[Purge Period Error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // Maintenance: Clear / Wipe All Data (Re-authentication required)
  app.post('/api/maintenance/clear-all', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (actor.readOnly || (!actor.canResetCounters && !actor.canDelete && actor.rol !== 'superusuario') || (actor.rol !== 'superusuario' && !actor.allowedModules.includes('respaldos'))) {
        return res.status(403).json({ error: 'No posee permisos para vaciar tablas del sistema.' });
      }

      const {
        confirmPassword,
        clearExpedientes = true,
        clearElementos = true,
        clearDenuncias = true,
        clearPersonal = true,
        clearFolios = true,
        clearPersonas = true,
        clearMoviles = true,
        clearReparaciones = true,
        clearRecargos = true,
        clearCharlas = true,
        clearLicencias = true,
        clearSeriesNumerario = false,
        clearDynamicCatalogs = false,
        clearDynamicFields = false
      } = req.body || {};

      const actorRow = db.prepare('SELECT rol, password FROM users WHERE id = ?').get(actor.id) as { rol?: string; password?: string } | undefined;
      if (!actorRow) {
        return res.status(403).json({ error: 'Usuario operador inválido.' });
      }
      if (actorRow.rol === 'superusuario' || actorRow.password) {
        if (!confirmPassword || !verifyPassword(String(confirmPassword), String(actorRow.password || ''))) {
          return res.status(403).json({ error: 'Contraseña de confirmación incorrecta. Operación cancelada.' });
        }
      }

      const clearTx = db.transaction(() => {
        if (clearExpedientes) db.exec('DELETE FROM expedientes');
        if (clearElementos) db.exec('DELETE FROM elementos_peritados');
        if (clearDenuncias) db.exec('DELETE FROM denuncias');
        if (clearFolios) db.exec('DELETE FROM folios_numerario');
        if (clearPersonas) db.exec('DELETE FROM personas');
        if (clearLicencias) db.exec('DELETE FROM licencias');
        if (clearPersonal) db.exec('DELETE FROM personal');
        if (clearMoviles) db.exec('DELETE FROM moviles');
        if (clearReparaciones) db.exec('DELETE FROM reparaciones');
        if (clearRecargos) db.exec('DELETE FROM recargos');
        if (clearCharlas) db.exec('DELETE FROM charlas');
        if (clearSeriesNumerario) db.exec('DELETE FROM series_numerario');
        if (clearDynamicCatalogs) db.exec('DELETE FROM dynamic_catalogs');
        if (clearDynamicFields) db.exec('DELETE FROM dynamic_fields');

        try { db.pragma('optimize'); } catch {}
      });

      clearTx();

      recordAuditLog({
        categoria: 'RESETEO',
        operacion: 'VACIADO_BASE_DATOS',
        modulo: 'Respaldos & Depuración',
        entidad: 'maintenance',
        descripcion: `Vaciado de tablas operativas para reinicio limpio del sistema`,
        detalles: {
          clearExpedientes,
          clearPersonal,
          clearFolios,
          clearPersonas,
          clearMoviles,
          clearReparaciones,
          clearRecargos,
          clearCharlas,
          clearLicencias,
          clearSeriesNumerario,
          clearDynamicCatalogs,
          clearDynamicFields
        },
        usuario: actor.username,
        usuarioNombre: actor.nombreApellido,
        usuarioRol: actor.rol,
        delegacionId: actor.delegacionId,
        ipAddress: getClientIp(req)
      });

      res.json({
        success: true,
        message: 'Base de datos vaciada con éxito para carga de datos limpios.'
      });
    } catch (err: any) {
      console.error('[Clear All Error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // Maintenance: Restore by Period
  app.post('/api/maintenance/restore-period', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (actor.readOnly || (!actor.canCreate && !actor.canEdit) || (actor.rol !== 'superusuario' && !actor.allowedModules.includes('respaldos'))) {
        return res.status(403).json({ error: 'No posee permisos para restaurar respaldos.' });
      }
      const { startTime, endTime, entities = {}, mode = 'merge', data = {}, delegacionId } = req.body || {};
      if (!startTime || !endTime) {
        return res.status(400).json({ error: 'startTime and endTime are required' });
      }
      if (delegacionId && !canAccessDelegacion(actor, Number(delegacionId))) {
        return res.status(403).json({ error: 'Sin autorización para restaurar sobre otra delegación.' });
      }

      const restoredCounts: Record<string, number> = {
        expedientes: 0,
        elementosPeritados: 0,
        foliosNumerario: 0,
        personas: 0,
        licencias: 0,
        recargos: 0,
        reparaciones: 0,
        charlas: 0,
        total: 0
      };

      const restoreTx = db.transaction(() => {
        // If mode is replace, delete target range first
        if (mode === 'replace') {
          if (entities.expedientes) {
            const rows = db.prepare('SELECT id, fechaIngreso FROM expedientes').all();
            const ids = rows.filter((r: any) => {
              const t = parseDateToTimeServer(r.fechaIngreso);
              return t !== null && t >= startTime && t <= endTime;
            }).map((r: any) => r.id);
            if (ids.length > 0) db.prepare(`DELETE FROM expedientes WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
          }
          if (entities.elementosPeritados) {
            const rows = db.prepare('SELECT id, fechaPericia, fechaIngreso, createdAt FROM elementos_peritados').all();
            const ids = rows.filter((r: any) => {
              const t = parseDateToTimeServer(r.fechaPericia || r.fechaIngreso || r.createdAt);
              return t !== null && t >= startTime && t <= endTime;
            }).map((r: any) => r.id);
            if (ids.length > 0) db.prepare(`DELETE FROM elementos_peritados WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
          }
          if (entities.foliosNumerario) {
            const rows = db.prepare('SELECT id, fecha, anio FROM folios_numerario').all();
            const ids = rows.filter((r: any) => {
              const t = parseDateToTimeServer(r.fecha) || (r.anio ? parseDateToTimeServer(r.anio) : null);
              return t !== null && t >= startTime && t <= endTime;
            }).map((r: any) => r.id);
            if (ids.length > 0) db.prepare(`DELETE FROM folios_numerario WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
          }
          if (entities.personas) {
            const rows = db.prepare('SELECT id, fechaRegistro FROM personas').all();
            const ids = rows.filter((r: any) => {
              const t = parseDateToTimeServer(r.fechaRegistro);
              return t !== null && t >= startTime && t <= endTime;
            }).map((r: any) => r.id);
            if (ids.length > 0) db.prepare(`DELETE FROM personas WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
          }
          if (entities.licencias) {
            const rows = db.prepare('SELECT id, fechaSalida, fechaIngreso, anioPeriodo FROM licencias').all();
            const ids = rows.filter((r: any) => {
              const t = parseDateToTimeServer(r.fechaSalida) || parseDateToTimeServer(r.fechaIngreso) || (r.anioPeriodo ? parseDateToTimeServer(r.anioPeriodo) : null);
              return t !== null && t >= startTime && t <= endTime;
            }).map((r: any) => r.id);
            if (ids.length > 0) db.prepare(`DELETE FROM licencias WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
          }
          if (entities.recargos) {
            const rows = db.prepare('SELECT id, fecha FROM recargos').all();
            const ids = rows.filter((r: any) => {
              const t = parseDateToTimeServer(r.fecha);
              return t !== null && t >= startTime && t <= endTime;
            }).map((r: any) => r.id);
            if (ids.length > 0) db.prepare(`DELETE FROM recargos WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
          }
          if (entities.reparaciones) {
            const rows = db.prepare('SELECT id, fecha FROM reparaciones').all();
            const ids = rows.filter((r: any) => {
              const t = parseDateToTimeServer(r.fecha);
              return t !== null && t >= startTime && t <= endTime;
            }).map((r: any) => r.id);
            if (ids.length > 0) db.prepare(`DELETE FROM reparaciones WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
          }
          if (entities.charlas) {
            const rows = db.prepare('SELECT id, fecha FROM charlas').all();
            const ids = rows.filter((r: any) => {
              const t = parseDateToTimeServer(r.fecha);
              return t !== null && t >= startTime && t <= endTime;
            }).map((r: any) => r.id);
            if (ids.length > 0) db.prepare(`DELETE FROM charlas WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
          }
        }

        // Insert / Upsert records
        if (entities.expedientes && Array.isArray(data.expedientes)) {
          const insertStmt = db.prepare(`
            INSERT OR REPLACE INTO expedientes (
              id, anio, nroExpediente, fechaIngreso, fechaVencimiento, tipoRequerimiento,
              juzgado, caratula, estado, tipoOficio, dependencia, plazoDias,
              personalAsignado, prioridad, fechaElevacion, horaElevacion, nroNotaElevacion,
              personalRecibeAjeno, observaciones, customFieldsJson, delegacionId
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const item of data.expedientes) {
            const t = parseDateToTimeServer(item.fechaIngreso);
            if (t !== null && t >= startTime && t <= endTime) {
              insertStmt.run(
                item.id || null,
                item.anio || new Date().getFullYear(),
                item.nroExpediente || '',
                item.fechaIngreso || '',
                item.fechaVencimiento || null,
                item.tipoRequerimiento || '',
                item.juzgado || '',
                item.caratula || '',
                item.estado || 'En Trámite',
                item.tipoOficio || '',
                item.dependencia || '',
                item.plazoDias !== undefined && item.plazoDias !== null ? Number(item.plazoDias) : null,
                item.personalAsignado || '',
                item.prioridad || 'Normal',
                item.fechaElevacion || '',
                item.horaElevacion || '',
                item.nroNotaElevacion || '',
                item.personalRecibeAjeno || '',
                item.observaciones || '',
                typeof item.customFieldsJson === 'object' ? JSON.stringify(item.customFieldsJson) : (item.customFieldsJson || null),
                item.delegacionId || delegacionId || 1
              );
              restoredCounts.expedientes++;
            }
          }
        }

        if (entities.elementosPeritados && Array.isArray(data.elementosPeritados)) {
          const insertElem = db.prepare(`
            INSERT OR REPLACE INTO elementos_peritados (
              id, expedienteId, expedienteNro, anio, caratula, fechaIngreso, fechaPericia,
              informeTecnicoNro, personalDiligenciamiento, peritoFirmante, operador, elemento, marca, modelo,
              serie, imei, tareaRealizada, capacidad, color, estadoFisico, colorEstado, precinto, stant, claveAcceso,
              estadoPericia, resultadoDetalle, observaciones, createdAt, updatedAt, delegacionId
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const item of data.elementosPeritados) {
            const t = parseDateToTimeServer(item.fechaPericia || item.fechaIngreso || item.createdAt);
            if (t !== null && t >= startTime && t <= endTime) {
              insertElem.run(
                item.id || null,
                Number(item.expedienteId) || 0,
                item.expedienteNro || '',
                item.anio || '',
                item.caratula || '',
                item.fechaIngreso || '',
                item.fechaPericia || '',
                item.informeTecnicoNro || '',
                item.personalDiligenciamiento || '',
                item.peritoFirmante || '',
                item.operador || '',
                item.elemento || '',
                item.marca || '',
                item.modelo || '',
                item.serie || '',
                item.imei || '',
                item.tareaRealizada || '',
                item.capacidad || '',
                item.color || '',
                item.estadoFisico || '',
                item.colorEstado || '',
                item.precinto || '',
                item.stant || '',
                item.claveAcceso || '',
                item.estadoPericia || 'Pendiente',
                item.resultadoDetalle || '',
                item.observaciones || '',
                item.createdAt || new Date().toISOString(),
                item.updatedAt || new Date().toISOString(),
                item.delegacionId || delegacionId || 1
              );
              restoredCounts.elementosPeritados++;
            }
          }
        }

        if (entities.foliosNumerario && Array.isArray(data.foliosNumerario)) {
          const insertFolio = db.prepare(`
            INSERT OR REPLACE INTO folios_numerario (id, serieId, numero, rangoId, anio, caratula, asunto, destinatario, solicitante, observaciones, tipoDocumento, fecha, hora, usuarioAsigno, delegacionId)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const item of data.foliosNumerario) {
            const folioFecha = item.fecha || (item as any).fechaAsignacion || new Date().toISOString().slice(0, 10);
            const t = parseDateToTimeServer(folioFecha) || (item.anio ? parseDateToTimeServer(item.anio) : null);
            if (t !== null && t >= startTime && t <= endTime) {
              insertFolio.run(
                item.id || null,
                item.serieId || 1,
                item.numero || (item as any).numeroFolio || 1,
                item.rangoId || null,
                Number(item.anio) || new Date().getFullYear(),
                item.caratula || (item as any).caratulaExpediente || '',
                item.asunto || '',
                item.destinatario || '',
                item.solicitante || (item as any).causante || '',
                item.observaciones || null,
                item.tipoDocumento || 'Oficio Judicial',
                folioFecha,
                item.hora || '08:00',
                item.usuarioAsigno || (item as any).usuarioAsignado || 'Sistema',
                item.delegacionId || delegacionId || 1
              );
              restoredCounts.foliosNumerario++;
            }
          }
        }

        if (entities.personas && Array.isArray(data.personas)) {
          const insertPersona = db.prepare(`
            INSERT OR REPLACE INTO personas (id, apellidoNombre, dni, observaciones, fechaRegistro, expedientesVinculados, delegacionId)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `);
          for (const item of data.personas) {
            const t = parseDateToTimeServer(item.fechaRegistro);
            if (t !== null && t >= startTime && t <= endTime) {
              insertPersona.run(
                item.id || null,
                item.apellidoNombre || '',
                item.dni || '',
                item.observaciones || null,
                item.fechaRegistro || null,
                typeof item.expedientesVinculados === 'object' ? JSON.stringify(item.expedientesVinculados) : (item.expedientesVinculados || null),
                item.delegacionId || delegacionId || 1
              );
              restoredCounts.personas++;
            }
          }
        }

        if (entities.licencias && Array.isArray(data.licencias)) {
          const insertLic = db.prepare(`
            INSERT OR REPLACE INTO licencias (id, personalId, jerarquia, plaza, apellidoNombre, dni, fechaIngreso, tipoLicencia, anioPeriodo, diasHabilesTomados, sumaDiasViaje, disposicionViaje, diasPermitidosViaje, fueInterrumpida, fechaInterrupcion, motivoInterrupcion, diasRestantesDevueltos, observaciones, periodosDetalleJson, fechaSalida, delegacionId)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const item of data.licencias) {
            const t = parseDateToTimeServer(item.fechaSalida) || parseDateToTimeServer(item.fechaIngreso) || (item.anioPeriodo ? parseDateToTimeServer(item.anioPeriodo) : null);
            if (t !== null && t >= startTime && t <= endTime) {
              insertLic.run(
                item.id || null,
                item.personalId || 1,
                item.jerarquia || '',
                item.plaza || '',
                item.apellidoNombre || '',
                item.dni || '',
                item.fechaIngreso || null,
                item.tipoLicencia || '',
                item.anioPeriodo || new Date().getFullYear(),
                item.diasHabilesTomados || 0,
                item.sumaDiasViaje || 0,
                item.disposicionViaje || null,
                item.diasPermitidosViaje || 0,
                item.fueInterrumpida ? 1 : 0,
                item.fechaInterrupcion || null,
                item.motivoInterrupcion || null,
                item.diasRestantesDevueltos || 0,
                item.observaciones || null,
                typeof item.periodosDetalleJson === 'object' ? JSON.stringify(item.periodosDetalleJson) : (item.periodosDetalleJson || null),
                item.fechaSalida || null,
                item.delegacionId || delegacionId || 1
              );
              restoredCounts.licencias++;
            }
          }
        }

        if (entities.recargos && Array.isArray(data.recargos)) {
          const insertRec = db.prepare(`
            INSERT OR REPLACE INTO recargos (id, personalId, personalNombre, personalJerarquia, fecha, horarioDesde, horarioHasta, totalHoras, tipoRecargo, lugarDestino, observaciones, delegacionId)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const item of data.recargos) {
            const t = parseDateToTimeServer(item.fecha);
            if (t !== null && t >= startTime && t <= endTime) {
              insertRec.run(
                item.id || null,
                item.personalId || 1,
                item.personalNombre || '',
                item.personalJerarquia || '',
                item.fecha || '',
                item.horarioDesde || '',
                item.horarioHasta || '',
                item.totalHoras || '',
                item.tipoRecargo || '',
                item.lugarDestino || '',
                item.observaciones || '',
                item.delegacionId || delegacionId || 1
              );
              restoredCounts.recargos++;
            }
          }
        }

        if (entities.reparaciones && Array.isArray(data.reparaciones)) {
          const insertRep = db.prepare(`
            INSERT OR REPLACE INTO reparaciones (id, movilId, fecha, tallerMecanico, descripcion, repuestosCambiados, costoTotal, kmMomento, observaciones, delegacionId)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const item of data.reparaciones) {
            const t = parseDateToTimeServer(item.fecha);
            if (t !== null && t >= startTime && t <= endTime) {
              insertRep.run(
                item.id || null,
                item.movilId || 1,
                item.fecha || '',
                item.tallerMecanico || '',
                item.descripcion || '',
                item.repuestosCambiados || '',
                item.costoTotal || 0,
                item.kmMomento || '',
                item.observaciones || '',
                item.delegacionId || delegacionId || 1
              );
              restoredCounts.reparaciones++;
            }
          }
        }

        if (entities.charlas && Array.isArray(data.charlas)) {
          const insertCh = db.prepare(`
            INSERT OR REPLACE INTO charlas (id, fecha, hora, lugarInstitucion, localidad, temaTratado, personalDesignado, observaciones, delegacionId)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const item of data.charlas) {
            const t = parseDateToTimeServer(item.fecha);
            if (t !== null && t >= startTime && t <= endTime) {
              insertCh.run(
                item.id || null,
                item.fecha || '',
                item.hora || '',
                item.lugarInstitucion || '',
                item.localidad || '',
                item.temaTratado || '',
                item.personalDesignado || '',
                item.observaciones || '',
                item.delegacionId || delegacionId || 1
              );
              restoredCounts.charlas++;
            }
          }
        }
      });

      restoreTx();

      restoredCounts.total = restoredCounts.expedientes + restoredCounts.elementosPeritados + restoredCounts.foliosNumerario + restoredCounts.personas +
        restoredCounts.licencias + restoredCounts.recargos + restoredCounts.reparaciones + restoredCounts.charlas;

      const auditActor = getAuditActorFromReq(req);
      recordAuditLog({
        categoria: 'RESPALDO',
        operacion: 'RESTAURACION_PERIODO',
        modulo: 'Respaldos & Depuración',
        entidad: 'maintenance',
        descripcion: `Restauración de respaldo por período (modo: ${mode}): ${restoredCounts.total} registros incorporados`,
        detalles: { startTime, endTime, mode, entities, restoredCounts, delegacionId },
        usuario: auditActor.usuario,
        usuarioNombre: auditActor.usuarioNombre,
        usuarioRol: auditActor.usuarioRol,
        delegacionId: delegacionId || auditActor.delegacionId,
        ipAddress: auditActor.ipAddress
      });

      res.json({ success: true, restoredCounts });
    } catch (err: any) {
      console.error('[Restore Period Error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // -------------------------------------------------------------
  // Audit & Traceability Endpoints (Exclusivo Superusuario, 30-day retention)
  // -------------------------------------------------------------
  app.get('/api/audit-logs', requireSuperuser, (req: AuthedRequest, res: Response) => {
    // Enforce 30-day retention automatically on every query
    purgeOldAuditLogs();

    const { fechaDesde, fechaHasta, categoria, modulo, usuario, q, order = 'DESC', limit = '500' } = req.query as Record<string, string>;
    const conditions: string[] = [];
    const params: any[] = [];

    if (fechaDesde) {
      conditions.push('fechaDia >= ?');
      params.push(fechaDesde);
    }
    if (fechaHasta) {
      conditions.push('fechaDia <= ?');
      params.push(fechaHasta);
    }
    if (categoria && categoria !== 'TODAS') {
      conditions.push('categoria = ?');
      params.push(categoria);
    }
    if (modulo && modulo !== 'TODOS') {
      conditions.push('modulo = ?');
      params.push(modulo);
    }
    if (usuario && usuario !== 'TODOS') {
      conditions.push('LOWER(usuario) = LOWER(?)');
      params.push(usuario);
    }
    if (q && q.trim()) {
      const term = `%${q.trim().toLowerCase()}%`;
      conditions.push('(LOWER(operacion) LIKE ? OR LOWER(descripcion) LIKE ? OR LOWER(modulo) LIKE ? OR LOWER(usuario) LIKE ? OR LOWER(COALESCE(usuarioNombre, \'\')) LIKE ? OR LOWER(COALESCE(entidadId, \'\')) LIKE ?)');
      params.push(term, term, term, term, term, term);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sortDir = String(order).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    const maxLimit = Math.min(Math.max(parseInt(limit || '500', 10) || 500, 1), 2000);

    const logs = db
      .prepare(`SELECT * FROM audit_logs ${whereClause} ORDER BY timestamp ${sortDir}, id ${sortDir} LIMIT ?`)
      .all(...params, maxLimit);

    const statsRows = db
      .prepare('SELECT categoria, count(*) as count FROM audit_logs GROUP BY categoria')
      .all() as { categoria: string; count: number }[];
    const stats: Record<string, number> = { TOTAL: 0 };
    for (const row of statsRows) {
      stats[row.categoria] = row.count;
      stats.TOTAL += row.count;
    }

    const oldestRow = db.prepare('SELECT MIN(timestamp) as oldest FROM audit_logs').get() as { oldest: string | null };
    const usersList = db.prepare('SELECT DISTINCT usuario FROM audit_logs ORDER BY usuario ASC').all().map((r: any) => r.usuario);
    const modulesList = db.prepare('SELECT DISTINCT modulo FROM audit_logs ORDER BY modulo ASC').all().map((r: any) => r.modulo);

    res.json({
      logs,
      total: stats.TOTAL,
      stats,
      retentionDays: AUDIT_RETENTION_DAYS,
      oldestTimestamp: oldestRow?.oldest || null,
      usersList,
      modulesList
    });
  });

  app.post('/api/audit-logs', requireAuth, (req: AuthedRequest, res: Response) => {
    purgeOldAuditLogs();
    const actor = req.authUser!;
    const b = req.body || {};
    if (!b.operacion || !b.descripcion) {
      return res.status(400).json({ error: 'operacion y descripcion son requeridos' });
    }
    recordAuditLog({
      categoria: b.categoria || 'MODIFICACION',
      operacion: b.operacion,
      modulo: b.modulo || 'Sistema',
      entidad: b.entidad,
      entidadId: b.entidadId ? String(b.entidadId) : undefined,
      descripcion: b.descripcion,
      detalles: b.detalles,
      usuario: actor.username,
      usuarioNombre: actor.nombreApellido,
      usuarioRol: actor.rol,
      delegacionId: b.delegacionId && canAccessDelegacion(actor, Number(b.delegacionId)) ? Number(b.delegacionId) : actor.delegacionId,
      ipAddress: getClientIp(req)
    });
    res.json({ success: true });
  });

  app.post('/api/audit-logs/purge-expired', requireSuperuser, (_req: AuthedRequest, res: Response) => {
    const deleted = purgeOldAuditLogs();
    res.json({ success: true, deleted, retentionDays: AUDIT_RETENTION_DAYS });
  });
}

// -------------------------------------------------------------
// Server Bootstrap & Vite / Static Middleware Mount
// -------------------------------------------------------------
async function startServer() {
  const app = express();
  const PORT = parseInt(process.env.PORT || '3000', 10);
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);

  // HTTP Security Headers (iframe & Vite dev/PDF blob compatible)
  app.use(helmet({
    frameguard: false,
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  }));

  // Enable gzip / deflate compression to make the system lightweight
  app.use(compression({
    threshold: 1024
  }));

  app.use(cookieParser());

  // Restricted CORS with credentials (same-origin + optional ALLOWED_ORIGINS)
  const allowedOriginsEnv = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      let allowed = false;
      try {
        const originUrl = new URL(origin);
        const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
        if (
          (reqHost && originUrl.host === reqHost) ||
          allowedOriginsEnv.includes(origin) ||
          originUrl.hostname === 'localhost' ||
          originUrl.hostname === '127.0.0.1'
        ) {
          allowed = true;
        }
      } catch {
        allowed = false;
      }

      if (!allowed) {
        if (req.path.startsWith('/api')) {
          return res.status(403).json({ error: 'Origen no autorizado (CORS).' });
        }
      } else {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Sispol-Session, X-Sispol-Device');
      }
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Scoped JSON payload limits (50mb for routes with PDF/DOCX/image attachments & backups, 2mb default)
  const largeJsonParser = express.json({ limit: '50mb' });
  const standardJsonParser = express.json({ limit: '2mb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      req.path.startsWith('/api/expedientes') ||
      req.path.startsWith('/api/elementos') ||
      req.path.startsWith('/api/personal') ||
      req.path.startsWith('/api/institutional-config') ||
      req.path.startsWith('/api/maintenance/restore-period')
    ) {
      return largeJsonParser(req, res, next);
    }
    return standardJsonParser(req, res, next);
  });
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Initialize SQLite tables & seed
  initializeSchema();

  // Setup REST API routes
  setupApiRoutes(app);

  // Serve static files from public directory directly with caching headers
  const staticHeaders = (res: Response, filePath: string) => {
    if (filePath.endsWith('.mjs') || filePath.endsWith('.js')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    }
  };
  const publicPath = path.join(__dirname, 'public');
  if (fs.existsSync(publicPath)) {
    app.use(express.static(publicPath, {
      maxAge: '7d',
      etag: true,
      setHeaders: staticHeaders
    }));
  }

  if (!isProd) {
    // Development mode: Vite middleware
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    // Production mode: Serve dist folder
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath, { setHeaders: staticHeaders }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SisPol Central Server] Servidor activo en http://0.0.0.0:${PORT}`);
    console.log(`[SisPol Database] Base de datos SQLite activa en: ${DB_PATH}`);
  });
}

startServer().catch((err) => {
  console.error('[SisPol Server Error]:', err);
  process.exit(1);
});
