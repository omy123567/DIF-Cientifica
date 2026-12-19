import Dexie, { Table } from 'dexie';
import {
  Expediente,
  Personal,
  Movil,
  Reparacion,
  Recargo,
  Charla,
  Licencia,
  DynamicCatalog,
  DynamicField,
  AttachmentRecord,
  SgpBackupData,
  InstitutionalConfig,
  PersonaInvestigada,
  SisPolUser,
  SisPolDelegacion,
  NumerarioSerie,
  FolioRegistro,
  CustomRoleDefinition,
  AuditCategory,
  TwoFactorStatusResponse,
  DenunciaRegistro,
  ElementoPeritado,
  DirectoryUser,
  CustodiaMovimiento,
  NotificacionSistema,
  TipoNotificacion,
  PrioridadNotificacion
} from '../types/sgp';
import { initialSgpBackup, initialInstitutionalConfig } from './sgpInitialData';

const SESSION_TOKEN_KEY = 'sispol_session_token';
const TRUSTED_DEVICES_MAP_KEY = 'sispol_trusted_devices_v1';

export function getStoredTrustedDeviceToken(username?: string | null): string | null {
  if (typeof window === 'undefined' || !username) return null;
  try {
    const raw = localStorage.getItem(TRUSTED_DEVICES_MAP_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const val = map?.[username.trim().toLowerCase()];
    return typeof val === 'string' && val ? val : null;
  } catch {
    return null;
  }
}

export function setStoredTrustedDeviceToken(username: string | undefined | null, token: string | null): void {
  if (typeof window === 'undefined' || !username) return;
  try {
    const raw = localStorage.getItem(TRUSTED_DEVICES_MAP_KEY);
    const map = raw ? JSON.parse(raw) : {};
    const key = username.trim().toLowerCase();
    if (token) {
      map[key] = token;
    } else {
      delete map[key];
    }
    localStorage.setItem(TRUSTED_DEVICES_MAP_KEY, JSON.stringify(map));
  } catch {}
}

export function detectBrowserDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Navegador Web';
  const ua = navigator.userAgent || '';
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

export function getSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const ss = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (ss) return ss;
    const ls = localStorage.getItem(SESSION_TOKEN_KEY);
    if (ls) {
      try { sessionStorage.setItem(SESSION_TOKEN_KEY, ls); } catch {}
      return ls;
    }
    return null;
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {}
}

export function getSessionHeaders(): Record<string, string> {
  const token = getSessionToken();
  return token ? { 'X-Sispol-Session': token } : {};
}

export function sanitizeClientUser<T extends Record<string, any>>(u: T): T {
  if (!u || typeof u !== 'object') return u;
  const { password: _pw, sessionToken: _st, trustedDeviceToken: _td, trustedDeviceUsed: _tu, usedBackupCode: _ub, ...rest } = u;
  return rest as T;
}

export function getAuditHeaders(): Record<string, string> {
  return getSessionHeaders();
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || undefined);
  const sessionHeaders = getSessionHeaders();
  Object.entries(sessionHeaders).forEach(([k, v]) => {
    if (!headers.has(k)) headers.set(k, v);
  });

  const res = await fetch(input, {
    ...init,
    credentials: 'include',
    headers
  });

  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (res.status === 401 && !urlStr.includes('/api/auth/login') && !urlStr.includes('/api/auth/logout')) {
    setSessionToken(null);
    try { localStorage.removeItem('sispol_current_user'); } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sispol:unauthorized'));
    }
  }

  return res;
}
import {
  PeriodDateRange,
  EntitySelection,
  parseDateToTime,
  isTimestampInPeriod,
  PeriodCounts
} from '../utils/periodFilter';

export class SisPolDatabase extends Dexie {
  expedientes!: Table<Expediente, number>;
  personal!: Table<Personal, number>;
  moviles!: Table<Movil, number>;
  reparaciones!: Table<Reparacion, number>;
  recargos!: Table<Recargo, number>;
  charlas!: Table<Charla, number>;
  licencias!: Table<Licencia, number>;
  personas!: Table<PersonaInvestigada, number>;
  dynamicCatalogs!: Table<DynamicCatalog, number>;
  dynamicFields!: Table<DynamicField, number>;
  attachments!: Table<AttachmentRecord, string>;
  settings!: Table<{ key: string; value: any }, string>;
  users!: Table<SisPolUser, number>;
  delegaciones!: Table<SisPolDelegacion, number>;
  seriesNumerario!: Table<NumerarioSerie, number>;
  foliosNumerario!: Table<FolioRegistro, number>;
  customRoles!: Table<CustomRoleDefinition, number>;
  denuncias!: Table<DenunciaRegistro, number>;
  elementosPeritados!: Table<ElementoPeritado, number>;

  constructor() {
    super('SisPolDB_Formosa');

    this.version(1).stores({
      expedientes: '++id, anio, nroExpediente, estado, tipoRequerimiento, juzgado, fechaIngreso, fechaVencimiento, delegacionId',
      personal: '++id, jerarquia, apellidoNombre, dni, grupo, disponible, delegacionId',
      moviles: '++id, identificador, dominio, condicion, delegacionId',
      reparaciones: '++id, movilId, fecha, delegacionId',
      recargos: '++id, personalId, fecha, delegacionId',
      charlas: '++id, fecha, localidad, delegacionId',
      licencias: '++id, personalId, anioPeriodo, tipoLicencia, delegacionId',
      personas: '++id, dni, apellidoNombre, delegacionId',
      dynamicCatalogs: '++id, category, value, delegacionId',
      dynamicFields: '++id, entity, fieldKey',
      attachments: 'key, mimeType, name, updatedAt',
      settings: 'key'
    });

    this.version(2).stores({
      expedientes: '++id, anio, nroExpediente, estado, tipoRequerimiento, juzgado, fechaIngreso, fechaVencimiento, delegacionId',
      personal: '++id, jerarquia, apellidoNombre, dni, grupo, disponible, delegacionId',
      moviles: '++id, identificador, dominio, condicion, delegacionId',
      reparaciones: '++id, movilId, fecha, delegacionId',
      recargos: '++id, personalId, fecha, delegacionId',
      charlas: '++id, fecha, localidad, delegacionId',
      licencias: '++id, personalId, anioPeriodo, tipoLicencia, delegacionId',
      personas: '++id, dni, apellidoNombre, delegacionId',
      dynamicCatalogs: '++id, category, value, delegacionId',
      dynamicFields: '++id, entity, fieldKey',
      attachments: 'key, mimeType, name, updatedAt',
      settings: 'key'
    });

    this.version(3).stores({
      expedientes: '++id, anio, nroExpediente, estado, tipoRequerimiento, juzgado, fechaIngreso, fechaVencimiento, delegacionId',
      personal: '++id, jerarquia, apellidoNombre, dni, grupo, disponible, delegacionId',
      moviles: '++id, identificador, dominio, condicion, delegacionId',
      reparaciones: '++id, movilId, fecha, delegacionId',
      recargos: '++id, personalId, fecha, delegacionId',
      charlas: '++id, fecha, localidad, delegacionId',
      licencias: '++id, personalId, anioPeriodo, tipoLicencia, delegacionId',
      personas: '++id, dni, apellidoNombre, delegacionId',
      dynamicCatalogs: '++id, category, value, delegacionId',
      dynamicFields: '++id, entity, fieldKey',
      attachments: 'key, mimeType, name, updatedAt',
      settings: 'key',
      users: '++id, &username, email, rol, delegacionId',
      delegaciones: '++id, &codigo, nombre'
    });

    this.version(4).stores({
      expedientes: '++id, anio, nroExpediente, estado, tipoRequerimiento, juzgado, fechaIngreso, fechaVencimiento, delegacionId',
      personal: '++id, jerarquia, apellidoNombre, dni, grupo, disponible, delegacionId',
      moviles: '++id, identificador, dominio, condicion, delegacionId',
      reparaciones: '++id, movilId, fecha, delegacionId',
      recargos: '++id, personalId, fecha, delegacionId',
      charlas: '++id, fecha, localidad, delegacionId',
      licencias: '++id, personalId, anioPeriodo, tipoLicencia, delegacionId',
      personas: '++id, dni, apellidoNombre, delegacionId',
      dynamicCatalogs: '++id, category, value, delegacionId',
      dynamicFields: '++id, entity, fieldKey',
      attachments: 'key, mimeType, name, updatedAt',
      settings: 'key',
      users: '++id, &username, email, rol, delegacionId',
      delegaciones: '++id, &codigo, nombre',
      seriesNumerario: '++id, nombre, prefijo, anio, delegacionId',
      foliosNumerario: '++id, serieId, numero, rangoId, delegacionId, fecha, destinatario, tipoDocumento'
    });

    this.version(5).stores({
      expedientes: '++id, anio, nroExpediente, estado, tipoRequerimiento, juzgado, fechaIngreso, fechaVencimiento, delegacionId',
      personal: '++id, jerarquia, apellidoNombre, dni, grupo, disponible, delegacionId',
      moviles: '++id, identificador, dominio, condicion, delegacionId',
      reparaciones: '++id, movilId, fecha, delegacionId',
      recargos: '++id, personalId, fecha, delegacionId',
      charlas: '++id, fecha, localidad, delegacionId',
      licencias: '++id, personalId, anioPeriodo, tipoLicencia, delegacionId',
      personas: '++id, dni, apellidoNombre, delegacionId',
      dynamicCatalogs: '++id, category, value, delegacionId',
      dynamicFields: '++id, entity, fieldKey',
      attachments: 'key, mimeType, name, updatedAt',
      settings: 'key',
      users: '++id, &username, email, rol, delegacionId',
      delegaciones: '++id, &codigo, nombre',
      seriesNumerario: '++id, nombre, prefijo, anio, delegacionId',
      foliosNumerario: '++id, serieId, numero, rangoId, delegacionId, fecha, destinatario, tipoDocumento',
      customRoles: '++id, &nombre, canDelete'
    });

    this.version(6).stores({
      expedientes: '++id, anio, nroExpediente, estado, tipoRequerimiento, juzgado, fechaIngreso, fechaVencimiento, delegacionId',
      personal: '++id, jerarquia, apellidoNombre, dni, grupo, disponible, delegacionId',
      moviles: '++id, identificador, dominio, condicion, delegacionId',
      reparaciones: '++id, movilId, fecha, delegacionId',
      recargos: '++id, personalId, fecha, delegacionId',
      charlas: '++id, fecha, localidad, delegacionId',
      licencias: '++id, personalId, anioPeriodo, tipoLicencia, delegacionId',
      personas: '++id, dni, apellidoNombre, delegacionId',
      dynamicCatalogs: '++id, category, value, delegacionId',
      dynamicFields: '++id, entity, fieldKey',
      attachments: 'key, mimeType, name, updatedAt',
      settings: 'key',
      users: '++id, &username, email, rol, delegacionId',
      delegaciones: '++id, &codigo, nombre',
      seriesNumerario: '++id, nombre, prefijo, anio, delegacionId',
      foliosNumerario: '++id, serieId, numero, rangoId, delegacionId, fecha, destinatario, tipoDocumento',
      customRoles: '++id, &nombre, canDelete',
      denuncias: '++id, fecha, tipoDiligencia, nroActuacion, anio, letras, juzgado, hasPpi, delegacionId'
    });

    this.version(7).stores({
      expedientes: '++id, anio, nroExpediente, estado, tipoRequerimiento, juzgado, fechaIngreso, fechaVencimiento, delegacionId',
      personal: '++id, jerarquia, apellidoNombre, dni, grupo, disponible, delegacionId',
      moviles: '++id, identificador, dominio, condicion, delegacionId',
      reparaciones: '++id, movilId, fecha, delegacionId',
      recargos: '++id, personalId, fecha, delegacionId',
      charlas: '++id, fecha, localidad, delegacionId',
      licencias: '++id, personalId, anioPeriodo, tipoLicencia, delegacionId',
      personas: '++id, dni, apellidoNombre, delegacionId',
      dynamicCatalogs: '++id, category, value, delegacionId',
      dynamicFields: '++id, entity, fieldKey',
      attachments: 'key, mimeType, name, updatedAt',
      settings: 'key',
      users: '++id, &username, email, rol, delegacionId',
      delegaciones: '++id, &codigo, nombre',
      seriesNumerario: '++id, nombre, prefijo, anio, delegacionId',
      foliosNumerario: '++id, serieId, numero, rangoId, delegacionId, fecha, destinatario, tipoDocumento',
      customRoles: '++id, &nombre, canDelete',
      denuncias: '++id, fecha, tipoDiligencia, nroActuacion, anio, letras, juzgado, hasPpi, delegacionId',
      elementosPeritados: '++id, expedienteId, elemento, marca, modelo, serie, imei, informeTecnicoNro, delegacionId'
    });
  }
}



export const db = new SisPolDatabase();

class SgpManager {
  private isInitialized = false;
  private subscribers: Set<() => void> = new Set();

  public subscribe(cb: () => void): () => void {
    this.subscribers.add(cb);
    return () => this.subscribers.delete(cb);
  }

  public notify() {
    this.subscribers.forEach((cb) => {
      try {
        cb();
      } catch (err) {
        console.error('Error notifying subscriber:', err);
      }
    });
  }

  public async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      await db.open();
      // Do not auto-seed test records on empty tables to allow clean user data entry

      // Ensure default delegations exist
      const delCount = await db.delegaciones.count();
      if (delCount === 0) {
        await this.seedDefaultDelegaciones();
      }

      // Ensure default users exist (Superadmin only)
      const userCount = await db.users.count();
      if (userCount === 0) {
        await this.seedDefaultUsers();
      } else if (typeof window !== 'undefined' && !localStorage.getItem('sispol_cleanup_only_superadmin_v1')) {
        await db.users.where('username').anyOf(['admin.lb', 'operador.lb', 'admin.clorinda', 'admin']).delete();
        localStorage.setItem('sispol_cleanup_only_superadmin_v1', '1');
      }

      // Ensure default numerario series exist
      const seriesCount = await db.seriesNumerario.count();
      if (seriesCount === 0) {
        await this.seedDefaultNumerario();
      }

      this.isInitialized = true;

      // Setup synchronization with central SQLite server
      if (!this.hooksConfigured) {
        this.setupServerSyncHooks();
        this.hooksConfigured = true;
      }

      // Initial pull from central SQLite server
      await this.syncWithServer();
    } catch (err) {
      console.error('Failed to open Dexie database:', err);
    }
  }

  private hooksConfigured = false;
  private isSyncingFromServer = false;

  private hasActiveClientSession(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return Boolean(localStorage.getItem('sispol_current_user') || getSessionToken());
    } catch {
      return Boolean(getSessionToken());
    }
  }

  public async syncWithServer(): Promise<boolean> {
    if (this.isSyncingFromServer) return false;
    if (!this.hasActiveClientSession()) return false;
    this.isSyncingFromServer = true;
    try {
      const res = await apiFetch('/api/sync/all');
      if (!res.ok) return false;
      const data = await res.json();

      await db.transaction('rw', [
        db.expedientes,
        db.elementosPeritados,
        db.denuncias,
        db.personal,
        db.moviles,
        db.reparaciones,
        db.recargos,
        db.charlas,
        db.licencias,
        db.personas,
        db.dynamicCatalogs,
        db.delegaciones,
        db.seriesNumerario,
        db.foliosNumerario,
        db.customRoles,
        db.settings
      ], async () => {
        if (data.expedientes && Array.isArray(data.expedientes)) {
          const normalizedExpedientes = data.expedientes.map((e: any) => ({
            ...e,
            anio: e.anio !== undefined && e.anio !== null ? String(e.anio) : '',
            nroExpediente: String(e.nroExpediente ?? '')
          }));
          await db.expedientes.clear();
          await db.expedientes.bulkAdd(normalizedExpedientes);
        }
        if (data.elementosPeritados && Array.isArray(data.elementosPeritados)) {
          const normalizedElementos = data.elementosPeritados.map((el: any) => ({
            ...el,
            anio: el.anio !== undefined && el.anio !== null ? String(el.anio) : '',
            expedienteNro: String(el.expedienteNro ?? '')
          }));
          await db.elementosPeritados.clear();
          await db.elementosPeritados.bulkAdd(normalizedElementos);
        }
        if (data.denuncias && Array.isArray(data.denuncias)) {
          await db.denuncias.clear();
          await db.denuncias.bulkAdd(data.denuncias);
        }
        if (data.personal && Array.isArray(data.personal)) {
          const normalizedPersonal = data.personal.map((p: any) => ({
            ...p,
            dni: String(p.dni ?? ''),
            apellidoNombre: String(p.apellidoNombre ?? ''),
            jerarquia: String(p.jerarquia ?? '')
          }));
          await db.personal.clear();
          await db.personal.bulkAdd(normalizedPersonal);
        }
        if (data.moviles && Array.isArray(data.moviles)) {
          await db.moviles.clear();
          await db.moviles.bulkAdd(data.moviles);
        }
        if (data.reparaciones && Array.isArray(data.reparaciones)) {
          await db.reparaciones.clear();
          await db.reparaciones.bulkAdd(data.reparaciones);
        }
        if (data.recargos && Array.isArray(data.recargos)) {
          await db.recargos.clear();
          await db.recargos.bulkAdd(data.recargos);
        }
        if (data.charlas && Array.isArray(data.charlas)) {
          await db.charlas.clear();
          await db.charlas.bulkAdd(data.charlas);
        }
        if (data.licencias && Array.isArray(data.licencias)) {
          await db.licencias.clear();
          await db.licencias.bulkAdd(data.licencias);
        }
        if (data.personas && Array.isArray(data.personas)) {
          const parsedPersonas = data.personas.map((p: any) => ({
            ...p,
            expedientesVinculados: typeof p.expedientesVinculados === 'string'
              ? (() => { try { return JSON.parse(p.expedientesVinculados); } catch { return []; } })()
              : (Array.isArray(p.expedientesVinculados) ? p.expedientesVinculados : [])
          }));
          await db.personas.clear();
          await db.personas.bulkAdd(parsedPersonas);
        }
        if (data.dynamicCatalogs && Array.isArray(data.dynamicCatalogs)) {
          await db.dynamicCatalogs.clear();
          await db.dynamicCatalogs.bulkAdd(data.dynamicCatalogs);
        }
        if (data.delegaciones && Array.isArray(data.delegaciones)) {
          await db.delegaciones.clear();
          await db.delegaciones.bulkAdd(data.delegaciones);
        }
        if (data.seriesNumerario && Array.isArray(data.seriesNumerario)) {
          await db.seriesNumerario.clear();
          await db.seriesNumerario.bulkAdd(data.seriesNumerario);
        }
        if (data.foliosNumerario && Array.isArray(data.foliosNumerario)) {
          await db.foliosNumerario.clear();
          await db.foliosNumerario.bulkAdd(data.foliosNumerario);
        }
        if (data.roles && Array.isArray(data.roles)) {
          await db.customRoles.clear();
          await db.customRoles.bulkAdd(data.roles);
        }
        if (data.institutionalConfigs && Array.isArray(data.institutionalConfigs)) {
          for (const cfgRow of data.institutionalConfigs) {
            try {
              const delId = Number(cfgRow.delegacionId) || 1;
              const parsed = typeof cfgRow.configJson === 'string' ? JSON.parse(cfgRow.configJson) : cfgRow.configJson;
              if (parsed && typeof parsed === 'object') {
                const merged: InstitutionalConfig = {
                  ...initialInstitutionalConfig,
                  ...parsed,
                  delegacionId: delId,
                  diasParaInforme: parsed.diasParaInforme ?? initialInstitutionalConfig.diasParaInforme ?? 10,
                  diasAlertaProximo: parsed.diasAlertaProximo ?? initialInstitutionalConfig.diasAlertaProximo ?? 3
                };
                await db.settings.put({ key: `institutionalConfig_${delId}`, value: merged });
                if (delId === 1) {
                  await db.settings.put({ key: 'institutionalConfig', value: merged });
                }
              }
            } catch {}
          }
        }
      });

      // Sync users only if current session has user-management privileges
      try {
        const storedRaw = localStorage.getItem('sispol_current_user');
        const cu = storedRaw ? JSON.parse(storedRaw) : null;
        const canPullUsers = cu && (
          cu.rol === 'superusuario' ||
          cu.rol === 'Administrador' ||
          (Array.isArray(cu.allowedModules) && cu.allowedModules.includes('usuarios'))
        );
        if (canPullUsers) {
          const uRes = await apiFetch('/api/users');
          if (uRes.ok) {
            const uList = await uRes.json();
            if (Array.isArray(uList) && uList.length > 0) {
              await db.users.clear();
              await db.users.bulkAdd(uList.map((u: any) => sanitizeClientUser(u)));
            }
          }
        }
      } catch {
        // ignore offline users pull
      }

      this.notify();
      return true;
    } catch (err) {
      console.warn('Sync with server error:', err);
      return false;
    } finally {
      this.isSyncingFromServer = false;
    }
  }

  private setupServerSyncHooks() {
    if (typeof window === 'undefined') return;

    const sendMutation = (endpoint: string, method: string, body?: any) => {
      if (this.isSyncingFromServer) return; // Prevent mutation storms during server sync
      if (!this.hasActiveClientSession()) return;
      apiFetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: body ? JSON.stringify(body) : undefined
      })
        .then(async (res) => {
          if (!res.ok) {
            const errBody = await res.json().catch(() => ({}));
            console.warn(`[Sync mutation ${method} ${endpoint} HTTP ${res.status}]:`, errBody.error || res.statusText);
          }
        })
        .catch((err) => {
          console.warn(`[Sync mutation ${method} ${endpoint} failed]:`, err);
        });
    };

    const hookCreate = (table: Table<any, any>, endpoint: string) => {
      table.hook('creating', function (primKey, obj) {
        const currentObj = { ...obj };
        if (primKey != null) {
          sendMutation(endpoint, 'POST', { ...currentObj, id: primKey });
          return;
        }
        this.onsuccess = (createdKey) => {
          sendMutation(endpoint, 'POST', { ...currentObj, id: createdKey ?? currentObj.id });
        };
      });
    };

    // Expedientes
    hookCreate(db.expedientes, '/api/expedientes');
    db.expedientes.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/expedientes/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.expedientes.hook('deleting', (primKey) => {
      sendMutation(`/api/expedientes/${primKey}`, 'DELETE');
    });

    // Elementos Peritados
    db.elementosPeritados.hook('creating', (primKey, obj) => {
      sendMutation('/api/elementos', 'POST', { ...obj, id: primKey || obj.id });
    });
    db.elementosPeritados.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/elementos/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.elementosPeritados.hook('deleting', (primKey) => {
      sendMutation(`/api/elementos/${primKey}`, 'DELETE');
    });

    // Denuncias y Expedientes Judiciales
    db.denuncias.hook('creating', (primKey, obj) => {
      sendMutation('/api/denuncias', 'POST', { ...obj, id: primKey || obj.id });
    });
    db.denuncias.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/denuncias/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.denuncias.hook('deleting', (primKey) => {
      sendMutation(`/api/denuncias/${primKey}`, 'DELETE');
    });

    // Personal
    db.personal.hook('creating', (primKey, obj) => {
      sendMutation('/api/personal', 'POST', { ...obj, id: primKey || obj.id });
    });
    db.personal.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/personal/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.personal.hook('deleting', (primKey) => {
      sendMutation(`/api/personal/${primKey}`, 'DELETE');
    });

    // Moviles
    db.moviles.hook('creating', (primKey, obj) => {
      sendMutation('/api/moviles', 'POST', { ...obj, id: primKey || obj.id });
    });
    db.moviles.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/moviles/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.moviles.hook('deleting', (primKey) => {
      sendMutation(`/api/moviles/${primKey}`, 'DELETE');
    });

    // Reparaciones
    db.reparaciones.hook('creating', (primKey, obj) => {
      sendMutation('/api/reparaciones', 'POST', { ...obj, id: primKey || obj.id });
    });
    db.reparaciones.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/reparaciones/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.reparaciones.hook('deleting', (primKey) => {
      sendMutation(`/api/reparaciones/${primKey}`, 'DELETE');
    });

    // Recargos
    db.recargos.hook('creating', (primKey, obj) => {
      sendMutation('/api/recargos', 'POST', { ...obj, id: primKey || obj.id });
    });
    db.recargos.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/recargos/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.recargos.hook('deleting', (primKey) => {
      sendMutation(`/api/recargos/${primKey}`, 'DELETE');
    });

    // Charlas
    db.charlas.hook('creating', (primKey, obj) => {
      sendMutation('/api/charlas', 'POST', { ...obj, id: primKey || obj.id });
    });
    db.charlas.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/charlas/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.charlas.hook('deleting', (primKey) => {
      sendMutation(`/api/charlas/${primKey}`, 'DELETE');
    });

    // Licencias
    db.licencias.hook('creating', (primKey, obj) => {
      sendMutation('/api/licencias', 'POST', { ...obj, id: primKey || obj.id });
    });
    db.licencias.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/licencias/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.licencias.hook('deleting', (primKey) => {
      sendMutation(`/api/licencias/${primKey}`, 'DELETE');
    });

    // Folios
    db.foliosNumerario.hook('creating', function (primKey, obj) {
      const folioToSend = {
        ...obj,
        anio: Number(obj.anio) || new Date().getFullYear()
      };
      if (primKey != null) {
        sendMutation('/api/numerario/folios', 'POST', { ...folioToSend, id: primKey });
        return;
      }
      this.onsuccess = (createdKey) => {
        sendMutation('/api/numerario/folios', 'POST', { ...folioToSend, id: createdKey ?? folioToSend.id });
      };
    });
    db.foliosNumerario.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/numerario/folios/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.foliosNumerario.hook('deleting', (primKey) => {
      sendMutation(`/api/numerario/folios/${primKey}`, 'DELETE');
    });

    // Series de Numerario
    hookCreate(db.seriesNumerario, '/api/numerario/series');
    db.seriesNumerario.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/numerario/series/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.seriesNumerario.hook('deleting', (primKey) => {
      sendMutation(`/api/numerario/series/${primKey}`, 'DELETE');
    });

    // Personas Investigadas
    hookCreate(db.personas, '/api/personas');
    db.personas.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/personas/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.personas.hook('deleting', (primKey) => {
      sendMutation(`/api/personas/${primKey}`, 'DELETE');
    });

    // Catálogos Dinámicos
    hookCreate(db.dynamicCatalogs, '/api/dynamic-catalogs');
    db.dynamicCatalogs.hook('updating', (modifications, primKey, obj) => {
      sendMutation('/api/dynamic-catalogs', 'POST', { ...obj, ...modifications, id: primKey });
    });
    db.dynamicCatalogs.hook('deleting', (primKey) => {
      sendMutation(`/api/dynamic-catalogs/${primKey}`, 'DELETE');
    });

    // Custom Roles
    hookCreate(db.customRoles, '/api/roles');
    db.customRoles.hook('updating', (modifications, primKey, obj) => {
      sendMutation(`/api/roles/${primKey}`, 'PUT', { ...obj, ...modifications, id: primKey });
    });
    db.customRoles.hook('deleting', (primKey) => {
      sendMutation(`/api/roles/${primKey}`, 'DELETE');
    });

    // Periodical background pull every 20 seconds when authenticated
    setInterval(() => {
      if (this.hasActiveClientSession()) {
        this.syncWithServer();
      }
    }, 20000);

    // Pull immediately when user refocuses window when authenticated
    window.addEventListener('focus', () => {
      if (this.hasActiveClientSession()) {
        this.syncWithServer();
      }
    });
  }


  public async seedDefaultDelegaciones(): Promise<void> {
    const defaultDelegaciones: SisPolDelegacion[] = [
      {
        id: 1,
        nombre: 'División Informática Forense',
        codigo: 'DIF',
        ciudad: 'Formosa Capital'
      }
    ];
    await db.delegaciones.bulkAdd(defaultDelegaciones);
  }

  public async seedDefaultUsers(): Promise<void> {
    const allModules = [
      'dashboard',
      'tareas',
      'expedientes',
      'sin_oficio',
      'elementos',
      'informes_tecnicos',
      'notificaciones',
      'calendario',
      'numerario',
      'ppi',
      'personal',
      'membrete',
      'catalogos',
      'respaldos',
      'usuarios',
      'roles',
      'modulos',
      'auditoria'
    ];

    const defaultUsers: SisPolUser[] = [
      {
        id: 1,
        nombreApellido: 'Jefatura División Informática Forense',
        email: 'superadmin.dif@formosa.gov.ar',
        username: 'superadmin',
        rol: 'superusuario',
        delegacionId: 1,
        canCreate: true,
        canEdit: true,
        canDelete: true,
        readOnly: false,
        canExport: true,
        canResetCounters: true,
        canConfigurePlazos: true,
        allowedModules: allModules,
        allowedDelegacionIds: [1],
        canAdminModules: true
      }
    ];

    await db.users.bulkAdd(defaultUsers);
  }

  public async seedInitial(): Promise<void> {
    await db.transaction('rw', [
      db.expedientes,
      db.personal,
      db.moviles,
      db.reparaciones,
      db.recargos,
      db.charlas,
      db.licencias,
      db.personas,
      db.dynamicCatalogs,
      db.dynamicFields,
      db.settings,
      db.delegaciones,
      db.users
    ], async () => {
      await db.expedientes.clear();
      await db.personal.clear();
      await db.moviles.clear();
      await db.reparaciones.clear();
      await db.recargos.clear();
      await db.charlas.clear();
      await db.licencias.clear();
      await db.personas.clear();
      await db.dynamicCatalogs.clear();
      await db.dynamicFields.clear();
      await db.delegaciones.clear();
      await db.users.clear();

      await db.expedientes.bulkAdd(initialSgpBackup.expedientes);
      await db.personal.bulkAdd(initialSgpBackup.personal);
      await db.moviles.bulkAdd(initialSgpBackup.moviles);
      await db.reparaciones.bulkAdd(initialSgpBackup.reparaciones);
      await db.recargos.bulkAdd(initialSgpBackup.recargos);
      await db.charlas.bulkAdd(initialSgpBackup.charlas);
      await db.licencias.bulkAdd(initialSgpBackup.licencias);
      if (initialSgpBackup.personas?.length) {
        await db.personas.bulkAdd(initialSgpBackup.personas);
      }
      await db.dynamicCatalogs.bulkAdd(initialSgpBackup.dynamicCatalogs);
      await db.settings.put({ key: 'institutionalConfig', value: initialInstitutionalConfig });
      await db.settings.put({ key: 'institutionalConfig_1', value: initialInstitutionalConfig });

      await this.seedDefaultDelegaciones();
      await this.seedDefaultUsers();
    });
    this.notify();
  }

  // --- Attachments / Images in IndexedDB ---
  public async saveAttachment(key: string, dataUrl: string, name: string, mimeType = 'image/jpeg'): Promise<string> {
    await db.attachments.put({
      key,
      dataUrl,
      mimeType,
      name,
      updatedAt: new Date().toISOString()
    });
    return key;
  }

  public async getAttachment(key: string): Promise<string | undefined> {
    if (!key) return undefined;
    if (key.startsWith('data:image')) return key;
    const item = await db.attachments.get(key);
    return item?.dataUrl;
  }

  // --- Settings per Delegation ---
  public async getInstitutionalConfig(delegacionId: number = 1): Promise<InstitutionalConfig> {
    const key = `institutionalConfig_${delegacionId}`;
    const specificItem = await db.settings.get(key);
    if (specificItem?.value) {
      return {
        ...initialInstitutionalConfig,
        ...specificItem.value,
        diasParaInforme: specificItem.value.diasParaInforme ?? initialInstitutionalConfig.diasParaInforme ?? 10,
        diasAlertaProximo: specificItem.value.diasAlertaProximo ?? initialInstitutionalConfig.diasAlertaProximo ?? 3
      };
    }

    if (delegacionId === 1) {
      const generalItem = await db.settings.get('institutionalConfig');
      const base = generalItem?.value || initialInstitutionalConfig;
      return {
        ...initialInstitutionalConfig,
        ...base,
        diasParaInforme: base.diasParaInforme ?? initialInstitutionalConfig.diasParaInforme ?? 10,
        diasAlertaProximo: base.diasAlertaProximo ?? initialInstitutionalConfig.diasAlertaProximo ?? 3
      };
    }

    // Generate specific customized config for other delegations
    const del = await db.delegaciones.get(delegacionId);
    const delNombre = del?.nombre || `Delegación Policía Científica ${del?.ciudad || ''}`;
    const delCodigo = del?.codigo || 'DPC';
    const ciudad = del?.ciudad || 'Formosa';

    const customConfig: InstitutionalConfig = {
      ...initialInstitutionalConfig,
      delegacionId,
      subdivision: delNombre.toUpperCase(),
      unitLocation: `${ciudad} - Provincia de Formosa`,
      headerTitle: `POLICÍA DE LA PROVINCIA DE FORMOSA - ${delNombre.toUpperCase()}`,
      siglasDependencia: delCodigo,
      textoPiePaginaPdf: `Documento Reservado de Uso Oficial Interno - ${delNombre}.`,
      headerLines: [
        {
          id: 'line-1',
          text: 'POLICÍA DE LA PROVINCIA DE FORMOSA',
          bold: true,
          underline: false,
          size: 'XL',
          color: 'AZUL_POLICIAL'
        },
        {
          id: 'line-2',
          text: 'DIRECCIÓN GENERAL POLICÍA CIENTÍFICA',
          bold: true,
          underline: false,
          size: 'LG',
          color: 'AZUL_POLICIAL'
        },
        {
          id: 'line-3',
          text: delNombre.toUpperCase(),
          bold: true,
          underline: true,
          size: 'LG',
          color: 'AZUL_POLICIAL'
        },
        {
          id: 'line-4',
          text: `${ciudad} - Provincia de Formosa`,
          bold: false,
          underline: false,
          size: 'SM',
          color: 'GRIS_SUAVE'
        }
      ]
    };

    await db.settings.put({ key, value: customConfig });
    return customConfig;
  }

  public async saveInstitutionalConfig(config: InstitutionalConfig, delegacionId: number = 1): Promise<void> {
    const merged: InstitutionalConfig = {
      ...initialInstitutionalConfig,
      ...config,
      delegacionId,
      diasParaInforme: config.diasParaInforme ?? initialInstitutionalConfig.diasParaInforme ?? 10,
      diasAlertaProximo: config.diasAlertaProximo ?? initialInstitutionalConfig.diasAlertaProximo ?? 3
    };
    const key = `institutionalConfig_${delegacionId}`;
    await db.settings.put({ key, value: merged });
    if (delegacionId === 1) {
      await db.settings.put({ key: 'institutionalConfig', value: merged });
    }
    if (this.hasActiveClientSession()) {
      try {
        const res = await apiFetch(`/api/institutional-config/${delegacionId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(merged)
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'No se pudo guardar la configuración institucional en el servidor.');
        }
      } catch (err: any) {
        if (err?.message && !String(err.message).includes('Failed to fetch')) {
          throw err;
        }
      }
    }
    this.notify();
  }

  // --- Multi-User Management ---
  public async getUsers(): Promise<SisPolUser[]> {
    await this.initialize();
    try {
      const res = await apiFetch('/api/users');
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) {
          const sanitized = list.map((u: any) => sanitizeClientUser(u));
          await db.users.clear();
          await db.users.bulkAdd(sanitized);
          return sanitized;
        }
      }
    } catch {
      // Fallback to cached local users when offline
    }
    const local = await db.users.toArray();
    return local.map((u) => sanitizeClientUser(u));
  }

  public async addUser(user: SisPolUser): Promise<number> {
    await this.initialize();
    const res = await apiFetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(user)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo registrar el usuario.');
    }
    const newId = Number(body.id) || user.id;
    const sanitized = sanitizeClientUser({ ...user, id: newId });
    const storedId = await db.users.put(sanitized);
    this.notify();
    return Number(newId || storedId);
  }

  public async updateUser(id: number, changes: Partial<SisPolUser>): Promise<void> {
    await this.initialize();
    const existing = await db.users.get(id);
    const payload = { ...existing, ...changes, id };
    const res = await apiFetch(`/api/users/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo actualizar el usuario.');
    }
    const sanitized = sanitizeClientUser(changes);
    await db.users.update(id, sanitized);
    this.notify();
  }

  public async deleteUser(id: number): Promise<void> {
    await this.initialize();
    const res = await apiFetch(`/api/users/${id}`, {
      method: 'DELETE'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo eliminar el usuario.');
    }
    await db.users.delete(id);
    this.notify();
  }

  public async logAudit(entry: {
    categoria: AuditCategory;
    operacion: string;
    modulo: string;
    entidad?: string;
    entidadId?: string;
    descripcion: string;
    detalles?: any;
    delegacionId?: number;
  }): Promise<void> {
    if (!this.hasActiveClientSession()) return;
    try {
      await apiFetch('/api/audit-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry)
      });
    } catch {
      // ignore if offline
    }
  }

  public async authenticate(
    username: string,
    pass: string
  ): Promise<{
    user?: SisPolUser;
    requires2FA?: boolean;
    challengeToken?: string;
    username?: string;
    nombreApellido?: string;
    trustedDeviceExpired?: boolean;
    error?: string;
  }> {
    const cleanUser = username.trim();
    const storedDeviceToken = getStoredTrustedDeviceToken(cleanUser);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedDeviceToken) {
        headers['X-Sispol-Device'] = storedDeviceToken;
      }
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          username: cleanUser,
          password: pass,
          trustedDeviceToken: storedDeviceToken || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          error: data.error || 'Credenciales inválidas. Verifique usuario y contraseña.'
        };
      }
      if (data.requires2FA && data.challengeToken) {
        if (data.trustedDeviceExpired) {
          setStoredTrustedDeviceToken(cleanUser, null);
        }
        return {
          requires2FA: true,
          challengeToken: String(data.challengeToken),
          username: String(data.username || cleanUser),
          nombreApellido: String(data.nombreApellido || ''),
          trustedDeviceExpired: Boolean(data.trustedDeviceExpired)
        };
      }
      if (data.sessionToken) {
        setSessionToken(String(data.sessionToken));
      }
      if (data.trustedDeviceToken) {
        setStoredTrustedDeviceToken(data.username || cleanUser, String(data.trustedDeviceToken));
      }
      const cleanObj = sanitizeClientUser(data) as SisPolUser;
      if (typeof cleanObj.allowedModules === 'string') {
        try { cleanObj.allowedModules = JSON.parse(cleanObj.allowedModules); } catch { cleanObj.allowedModules = []; }
      }
      if (typeof cleanObj.allowedDelegacionIds === 'string') {
        try { cleanObj.allowedDelegacionIds = JSON.parse(cleanObj.allowedDelegacionIds); } catch { cleanObj.allowedDelegacionIds = [cleanObj.delegacionId || 1]; }
      }
      if (cleanObj && cleanObj.id) {
        try {
          await db.open();
          await db.users.put(cleanObj);
        } catch {}
      }
      return { user: cleanObj };
    } catch {
      return {
        error: 'No se pudo conectar con el servidor de autenticación central.'
      };
    }
  }

  public async verifyTwoFactorLogin(
    challengeToken: string,
    code: string,
    trustDevice: boolean,
    deviceLabel?: string
  ): Promise<{ user?: SisPolUser; usedBackupCode?: boolean; error?: string }> {
    try {
      const res = await fetch('/api/auth/login/2fa', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken,
          code: code.trim(),
          trustDevice,
          deviceLabel: deviceLabel?.trim() || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { error: data.error || 'Código de verificación inválido.' };
      }
      if (data.sessionToken) {
        setSessionToken(String(data.sessionToken));
      }
      if (data.trustedDeviceToken && data.username) {
        setStoredTrustedDeviceToken(String(data.username), String(data.trustedDeviceToken));
      }
      const cleanObj = sanitizeClientUser(data) as SisPolUser;
      if (typeof cleanObj.allowedModules === 'string') {
        try { cleanObj.allowedModules = JSON.parse(cleanObj.allowedModules); } catch { cleanObj.allowedModules = []; }
      }
      if (typeof cleanObj.allowedDelegacionIds === 'string') {
        try { cleanObj.allowedDelegacionIds = JSON.parse(cleanObj.allowedDelegacionIds); } catch { cleanObj.allowedDelegacionIds = [cleanObj.delegacionId || 1]; }
      }
      if (cleanObj && cleanObj.id) {
        try {
          await db.open();
          await db.users.put(cleanObj);
        } catch {}
      }
      return { user: cleanObj, usedBackupCode: Boolean(data.usedBackupCode) };
    } catch {
      return { error: 'No se pudo conectar con el servidor de autenticación central.' };
    }
  }

  public async getTwoFactorStatus(username?: string): Promise<TwoFactorStatusResponse> {
    const headers: Record<string, string> = {};
    const td = getStoredTrustedDeviceToken(username);
    if (td) headers['X-Sispol-Device'] = td;
    const res = await apiFetch('/api/auth/2fa/status', { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo consultar el estado 2FA.');
    }
    return data as TwoFactorStatusResponse;
  }

  public async setupTwoFactor(): Promise<{ qrDataUrl: string; manualSecret: string; otpauthUri: string }> {
    const res = await apiFetch('/api/auth/2fa/setup', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo iniciar la configuración de Google Authenticator.');
    }
    return data;
  }

  public async enableTwoFactor(
    username: string,
    password: string,
    code: string,
    trustCurrentDevice: boolean,
    deviceLabel?: string
  ): Promise<{ backupCodes: string[] }> {
    const res = await apiFetch('/api/auth/2fa/enable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        password,
        code: code.trim(),
        trustCurrentDevice,
        deviceLabel: deviceLabel?.trim() || undefined
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo activar Google Authenticator.');
    }
    if (data.trustedDeviceToken) {
      setStoredTrustedDeviceToken(username, String(data.trustedDeviceToken));
    }
    return { backupCodes: Array.isArray(data.backupCodes) ? data.backupCodes : [] };
  }

  public async disableTwoFactor(username: string, password: string, code: string): Promise<void> {
    const res = await apiFetch('/api/auth/2fa/disable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, code: code.trim() })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo desactivar Google Authenticator.');
    }
    setStoredTrustedDeviceToken(username, null);
  }

  public async trustCurrentDevice(
    username: string,
    code: string,
    deviceLabel?: string
  ): Promise<{ deviceLabel: string; expiresAt: number }> {
    const res = await apiFetch('/api/auth/2fa/trusted-devices/current', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code.trim(), deviceLabel: deviceLabel?.trim() || undefined })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo registrar el dispositivo de confianza.');
    }
    if (data.trustedDeviceToken) {
      setStoredTrustedDeviceToken(username, String(data.trustedDeviceToken));
    }
    return { deviceLabel: data.deviceLabel, expiresAt: data.expiresAt };
  }

  public async revokeTrustedDevice(deviceId: number, username?: string, isCurrent?: boolean): Promise<void> {
    const headers: Record<string, string> = {};
    const td = getStoredTrustedDeviceToken(username);
    if (td) headers['X-Sispol-Device'] = td;
    const res = await apiFetch(`/api/auth/2fa/trusted-devices/${deviceId}`, {
      method: 'DELETE',
      headers
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo revocar el dispositivo.');
    }
    if (isCurrent && username) {
      setStoredTrustedDeviceToken(username, null);
    }
  }

  public async revokeAllTrustedDevices(username?: string): Promise<void> {
    const res = await apiFetch('/api/auth/2fa/trusted-devices', { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudieron revocar los dispositivos.');
    }
    if (username) {
      setStoredTrustedDeviceToken(username, null);
    }
  }

  public async adminChangeUserPassword(userId: number, newPassword: string, confirmPassword: string): Promise<void> {
    const res = await apiFetch(`/api/users/${userId}/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword, confirmPassword })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo cambiar la contraseña del usuario.');
    }
    this.notify();
  }

  public async adminSetupUserTwoFactor(userId: number): Promise<{ qrDataUrl: string; manualSecret: string; otpauthUri: string }> {
    const res = await apiFetch(`/api/users/${userId}/2fa/setup`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo generar el código QR para el usuario.');
    }
    return data;
  }

  public async adminEnableUserTwoFactor(
    userId: number,
    confirmPassword: string,
    code: string
  ): Promise<{ backupCodes: string[] }> {
    const res = await apiFetch(`/api/users/${userId}/2fa/enable`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmPassword, code: code.trim() })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo activar Google Authenticator para el usuario.');
    }
    try {
      await db.users.update(userId, { totpEnabled: true });
    } catch {}
    this.notify();
    return { backupCodes: Array.isArray(data.backupCodes) ? data.backupCodes : [] };
  }

  public async adminDisableUserTwoFactor(userId: number, confirmPassword: string): Promise<void> {
    const res = await apiFetch(`/api/users/${userId}/2fa/disable`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmPassword })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo desactivar el 2FA del usuario.');
    }
    try {
      await db.users.update(userId, { totpEnabled: false });
    } catch {}
    this.notify();
  }

  public async adminResetUserTwoFactor(userId: number, confirmPassword: string): Promise<void> {
    const res = await apiFetch(`/api/users/${userId}/reset-2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmPassword })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo restablecer el 2FA del usuario.');
    }
    try {
      await db.users.update(userId, { totpEnabled: false });
    } catch {}
    this.notify();
  }

  public async logoutServer(): Promise<void> {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network errors on logout
    } finally {
      setSessionToken(null);
      try { localStorage.removeItem('sispol_current_user'); } catch {}
    }
  }

  public async changePassword(userId: number, newPass: string, oldPass?: string): Promise<boolean> {
    await this.initialize();
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        userId,
        oldPassword: oldPass,
        newPassword: newPass
      })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'Error al actualizar la contraseña.');
    }
    try {
      await db.users.update(userId, { password: '' });
    } catch {}
    this.notify();
    return true;
  }

  // --- Delegaciones Management ---
  public async getDelegaciones(): Promise<SisPolDelegacion[]> {
    await this.initialize();
    if (this.hasActiveClientSession()) {
      try {
        const res = await apiFetch('/api/delegaciones');
        if (res.ok) {
          const list = await res.json();
          if (Array.isArray(list) && list.length > 0) {
            await db.delegaciones.clear();
            await db.delegaciones.bulkAdd(list);
            return list;
          }
        }
      } catch {
        // Fallback to local cache
      }
    }
    return await db.delegaciones.toArray();
  }

  public async addDelegacion(del: Omit<SisPolDelegacion, 'id'>): Promise<SisPolDelegacion> {
    await this.initialize();
    const res = await apiFetch('/api/delegaciones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(del)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo crear la delegación.');
    }
    const created: SisPolDelegacion = body;
    if (created.id) {
      await db.delegaciones.put(created);
    }
    try {
      const rawUser = localStorage.getItem('sispol_current_user');
      if (rawUser && created.id) {
        const parsed = JSON.parse(rawUser);
        if (parsed?.rol === 'superusuario') {
          const prevIds: number[] = Array.isArray(parsed.allowedDelegacionIds) ? parsed.allowedDelegacionIds : [];
          if (!prevIds.includes(created.id)) {
            parsed.allowedDelegacionIds = [...prevIds, created.id];
            localStorage.setItem('sispol_current_user', JSON.stringify(parsed));
          }
        }
      }
    } catch {}
    await this.syncWithServer();
    this.notify();
    return created;
  }

  public async updateDelegacion(id: number, changes: Partial<SisPolDelegacion>): Promise<SisPolDelegacion> {
    await this.initialize();
    const res = await apiFetch(`/api/delegaciones/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo actualizar la delegación.');
    }
    const updated: SisPolDelegacion = body;
    await db.delegaciones.put(updated);
    this.notify();
    return updated;
  }

  public async deleteDelegacion(id: number): Promise<void> {
    await this.initialize();
    const res = await apiFetch(`/api/delegaciones/${id}`, {
      method: 'DELETE'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo eliminar la delegación.');
    }
    await db.delegaciones.delete(id);
    try {
      const rawUser = localStorage.getItem('sispol_current_user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (Array.isArray(parsed?.allowedDelegacionIds)) {
          parsed.allowedDelegacionIds = parsed.allowedDelegacionIds.filter((dId: number) => dId !== id);
          localStorage.setItem('sispol_current_user', JSON.stringify(parsed));
        }
      }
    } catch {}
    await this.syncWithServer();
    this.notify();
  }

  // --- Independent Numbering for Expedientes ---
  public async getNextExpedienteNumber(delegacionId: number, anio: string = '2026'): Promise<string> {
    const targetAnio = String(anio ?? '2026');
    const exps = await db.expedientes
      .where('delegacionId')
      .equals(delegacionId)
      .toArray();

    const anioExps = exps.filter(e => String(e.anio ?? '') === targetAnio);
    let maxNum = 0;
    anioExps.forEach(e => {
      const match = String(e.nroExpediente ?? '').match(/\d+/);
      if (match) {
        const n = parseInt(match[0], 10);
        if (n > maxNum) maxNum = n;
      }
    });

    const next = maxNum + 1;
    return `${next}/${targetAnio.slice(-2)}`;
  }


  // --- Export Full Backup matching backup_data.json ---
  public async getBackupData(): Promise<SgpBackupData> {
    await this.initialize();
    const personal = await db.personal.toArray();
    const expedientes = await db.expedientes.toArray();
    const elementosPeritados = await db.elementosPeritados.toArray();
    const dynamicFields = await db.dynamicFields.toArray();
    const dynamicCatalogs = await db.dynamicCatalogs.toArray();
    const licencias = await db.licencias.toArray();
    const personas = await db.personas.toArray();

    return {
      personal,
      expedientes,
      elementosPeritados,
      dynamicFields,
      dynamicCatalogs,
      recargos: [],
      charlas: [],
      moviles: [],
      reparaciones: [],
      licencias,
      personas
    };
  }

  // --- Restore from SgpBackupData ---
  public async restoreBackupData(data: SgpBackupData): Promise<void> {
    if (!data.personal || !data.expedientes) {
      throw new Error('Estructura de respaldo no válida. Debe contener personal y expedientes.');
    }

    await db.transaction('rw', [
      db.expedientes,
      db.elementosPeritados,
      db.personal,
      db.licencias,
      db.personas,
      db.dynamicCatalogs,
      db.dynamicFields
    ], async () => {
      await db.personal.clear();
      await db.expedientes.clear();
      await db.elementosPeritados.clear();
      await db.licencias.clear();
      await db.personas.clear();
      await db.dynamicCatalogs.clear();
      await db.dynamicFields.clear();

      if (data.personal?.length) await db.personal.bulkAdd(data.personal);
      if (data.expedientes?.length) await db.expedientes.bulkAdd(data.expedientes);
      if (data.elementosPeritados?.length) await db.elementosPeritados.bulkAdd(data.elementosPeritados);
      if (data.licencias?.length) await db.licencias.bulkAdd(data.licencias);
      if (data.personas?.length) await db.personas.bulkAdd(data.personas);
      if (data.dynamicCatalogs?.length) await db.dynamicCatalogs.bulkAdd(data.dynamicCatalogs);
      if (data.dynamicFields?.length) await db.dynamicFields.bulkAdd(data.dynamicFields);
    });

    this.notify();
  }

  // --- Clear / Wipe All Operational Data (Fresh Start) ---
  public async clearAllData(
    options?: {
      clearPersonal?: boolean;
      clearExpedientes?: boolean;
      clearElementos?: boolean;
      clearFolios?: boolean;
      clearPersonas?: boolean;
      clearLicencias?: boolean;
      clearSeriesNumerario?: boolean;
      clearDynamicCatalogs?: boolean;
      clearDynamicFields?: boolean;
      clearNavModulesConfig?: boolean;
    },
    confirmPassword?: string
  ): Promise<void> {
    const opts = {
      clearPersonal: true,
      clearExpedientes: true,
      clearElementos: true,
      clearFolios: true,
      clearPersonas: true,
      clearLicencias: true,
      clearSeriesNumerario: false,
      clearDynamicCatalogs: false,
      clearDynamicFields: false,
      clearNavModulesConfig: false,
      ...options
    };

    const res = await apiFetch('/api/maintenance/clear-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...opts, confirmPassword })
    });
    const resBody = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(resBody.error || 'No se pudo vaciar la base de datos.');
    }

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.transaction('rw', [
        db.expedientes,
        db.elementosPeritados,
        db.personal,
        db.licencias,
        db.personas,
        db.foliosNumerario,
        db.seriesNumerario,
        db.dynamicCatalogs,
        db.dynamicFields
      ], async () => {
        if (opts.clearExpedientes) await db.expedientes.clear();
        if (opts.clearElementos) await db.elementosPeritados.clear();
        if (opts.clearPersonal) await db.personal.clear();
        if (opts.clearLicencias) await db.licencias.clear();
        if (opts.clearPersonas) await db.personas.clear();
        if (opts.clearFolios) await db.foliosNumerario.clear();
        if (opts.clearSeriesNumerario) await db.seriesNumerario.clear();
        if (opts.clearDynamicCatalogs) await db.dynamicCatalogs.clear();
        if (opts.clearDynamicFields) await db.dynamicFields.clear();
      });
    } finally {
      this.isSyncingFromServer = prevSync;
    }

    if (opts.clearNavModulesConfig) {
      localStorage.removeItem('sispol_nav_modules');
    }

    this.notify();
  }

  private async purgeLocalDexieByPeriod(
    range: PeriodDateRange,
    entities: EntitySelection,
    delegacionId?: number
  ): Promise<PeriodCounts> {
    const startTime = range.startDate.getTime();
    const endTime = range.endDate.getTime();
    const deletedCounts: PeriodCounts = {
      expedientes: 0,
      elementosPeritados: 0,
      foliosNumerario: 0,
      personas: 0,
      licencias: 0,
      total: 0
    };

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.transaction('rw', [
        db.expedientes,
        db.elementosPeritados,
        db.foliosNumerario,
        db.personas,
        db.licencias
      ], async () => {
        if (entities.expedientes) {
          const allExp = await db.expedientes.toArray();
          const toDelete = allExp.filter(e => {
            if (delegacionId && e.delegacionId && e.delegacionId !== delegacionId) return false;
            return isTimestampInPeriod(parseDateToTime(e.fechaIngreso), startTime, endTime);
          });
          if (toDelete.length > 0) {
            await db.expedientes.bulkDelete(toDelete.map(e => e.id!));
            deletedCounts.expedientes = toDelete.length;
          }
        }

        if (entities.elementosPeritados) {
          const allEl = await db.elementosPeritados.toArray();
          const toDelete = allEl.filter(el => {
            if (delegacionId && el.delegacionId && el.delegacionId !== delegacionId) return false;
            return isTimestampInPeriod(parseDateToTime(el.fechaPericia || el.fechaIngreso || el.createdAt), startTime, endTime);
          });
          if (toDelete.length > 0) {
            await db.elementosPeritados.bulkDelete(toDelete.map(el => el.id!));
            deletedCounts.elementosPeritados = toDelete.length;
          }
        }

        if (entities.foliosNumerario) {
          const allFolios = await db.foliosNumerario.toArray();
          const toDelete = allFolios.filter(f => {
            const t = parseDateToTime(f.fecha || f.fechaAsignacion) || (f.anio ? parseDateToTime(f.anio) : null);
            return isTimestampInPeriod(t, startTime, endTime);
          });
          if (toDelete.length > 0) {
            await db.foliosNumerario.bulkDelete(toDelete.map(f => f.id!));
            deletedCounts.foliosNumerario = toDelete.length;
          }
        }

        if (entities.personas) {
          const allPersonas = await db.personas.toArray();
          const toDelete = allPersonas.filter(p => {
            if (delegacionId && p.delegacionId && p.delegacionId !== delegacionId) return false;
            return isTimestampInPeriod(parseDateToTime(p.fechaRegistro), startTime, endTime);
          });
          if (toDelete.length > 0) {
            await db.personas.bulkDelete(toDelete.map(p => p.id!));
            deletedCounts.personas = toDelete.length;
          }
        }

        if (entities.licencias) {
          const allLic = await db.licencias.toArray();
          const toDelete = allLic.filter(l => {
            if (delegacionId && l.delegacionId && l.delegacionId !== delegacionId) return false;
            const t = parseDateToTime(l.fechaSalida) || parseDateToTime(l.fechaIngreso) || (l.anioPeriodo ? parseDateToTime(l.anioPeriodo) : null);
            return isTimestampInPeriod(t, startTime, endTime);
          });
          if (toDelete.length > 0) {
            await db.licencias.bulkDelete(toDelete.map(l => l.id!));
            deletedCounts.licencias = toDelete.length;
          }
        }
      });
    } finally {
      this.isSyncingFromServer = prevSync;
    }

    deletedCounts.total = deletedCounts.expedientes + deletedCounts.elementosPeritados + deletedCounts.foliosNumerario +
      deletedCounts.personas + deletedCounts.licencias;
    return deletedCounts;
  }

  // --- Purge Data by Period ---
  public async purgeDataByPeriod(
    range: PeriodDateRange,
    entities: EntitySelection,
    delegacionId?: number,
    confirmPassword?: string
  ): Promise<PeriodCounts> {
    const startTime = range.startDate.getTime();
    const endTime = range.endDate.getTime();

    const res = await apiFetch('/api/maintenance/purge-period', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        startTime,
        endTime,
        entities,
        delegacionId,
        confirmPassword
      })
    });
    const resBody = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(resBody.error || 'No se pudo depurar los registros del período.');
    }

    const deletedCounts = await this.purgeLocalDexieByPeriod(range, entities, delegacionId);

    this.notify();
    return deletedCounts;
  }

  // --- Restore Data by Period ---
  public async restoreDataByPeriod(
    data: Partial<SgpBackupData>,
    range: PeriodDateRange,
    entities: EntitySelection,
    mode: 'merge' | 'replace',
    delegacionId?: number
  ): Promise<PeriodCounts> {
    const startTime = range.startDate.getTime();
    const endTime = range.endDate.getTime();

    const res = await apiFetch('/api/maintenance/restore-period', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        startTime,
        endTime,
        entities,
        mode,
        data,
        delegacionId
      })
    });
    const resBody = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(resBody.error || 'No se pudo restaurar los datos del período en el servidor.');
    }

    if (mode === 'replace') {
      await this.purgeLocalDexieByPeriod(range, entities, delegacionId);
    }

    const restoredCounts: PeriodCounts = {
      expedientes: 0,
      elementosPeritados: 0,
      foliosNumerario: 0,
      personas: 0,
      licencias: 0,
      total: 0
    };

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.transaction('rw', [
        db.expedientes,
        db.elementosPeritados,
        db.foliosNumerario,
        db.personas,
        db.licencias
      ], async () => {
        if (entities.expedientes && data.expedientes?.length) {
          const toAdd = data.expedientes.filter(e => isTimestampInPeriod(parseDateToTime(e.fechaIngreso), startTime, endTime));
          if (toAdd.length > 0) {
            for (const item of toAdd) {
              await db.expedientes.put(item);
            }
            restoredCounts.expedientes = toAdd.length;
          }
        }

        if (entities.elementosPeritados && data.elementosPeritados?.length) {
          const toAdd = data.elementosPeritados.filter(el => isTimestampInPeriod(parseDateToTime(el.fechaPericia || el.fechaIngreso || el.createdAt), startTime, endTime));
          if (toAdd.length > 0) {
            for (const item of toAdd) {
              await db.elementosPeritados.put(item);
            }
            restoredCounts.elementosPeritados = toAdd.length;
          }
        }

        if (entities.foliosNumerario && data.foliosNumerario?.length) {
          const toAdd = data.foliosNumerario.filter((f: any) => {
            const t = parseDateToTime(f.fecha || f.fechaAsignacion) || (f.anio ? parseDateToTime(f.anio) : null);
            return isTimestampInPeriod(t, startTime, endTime);
          });
          if (toAdd.length > 0) {
            for (const item of toAdd) {
              await db.foliosNumerario.put(item);
            }
            restoredCounts.foliosNumerario = toAdd.length;
          }
        }

        if (entities.personas && data.personas?.length) {
          const toAdd = data.personas.filter(p => isTimestampInPeriod(parseDateToTime(p.fechaRegistro), startTime, endTime));
          if (toAdd.length > 0) {
            for (const item of toAdd) {
              await db.personas.put(item);
            }
            restoredCounts.personas = toAdd.length;
          }
        }

        if (entities.licencias && data.licencias?.length) {
          const toAdd = data.licencias.filter(l => {
            const t = parseDateToTime(l.fechaSalida) || parseDateToTime(l.fechaIngreso) || (l.anioPeriodo ? parseDateToTime(l.anioPeriodo) : null);
            return isTimestampInPeriod(t, startTime, endTime);
          });
          if (toAdd.length > 0) {
            for (const item of toAdd) {
              await db.licencias.put(item);
            }
            restoredCounts.licencias = toAdd.length;
          }
        }
      });
    } finally {
      this.isSyncingFromServer = prevSync;
    }

    restoredCounts.total = restoredCounts.expedientes + restoredCounts.elementosPeritados + restoredCounts.foliosNumerario +
      restoredCounts.personas + restoredCounts.licencias;

    this.notify();
    return restoredCounts;
  }

  // --- Personas Investigadas / Imputadas Helpers ---
  public async findPersonaByDni(dni: string): Promise<PersonaInvestigada | undefined> {
    const clean = String(dni ?? '').trim().replace(/\D/g, '');
    if (!clean) return undefined;
    return await db.personas.where('dni').equals(clean).first();
  }

  public async upsertPersona(persona: PersonaInvestigada): Promise<number> {
    const cleanDni = String(persona.dni ?? '').trim().replace(/\D/g, '');
    const cleanName = String(persona.apellidoNombre ?? '').trim();
    if (!cleanDni && !cleanName) return 0;

    let existing = cleanDni ? await db.personas.where('dni').equals(cleanDni).first() : undefined;
    if (existing && existing.id) {
      await db.personas.update(existing.id, {
        apellidoNombre: cleanName || existing.apellidoNombre,
        observaciones: persona.observaciones || existing.observaciones,
        expedientesVinculados: Array.from(new Set([
          ...(existing.expedientesVinculados || []),
          ...(persona.expedientesVinculados || [])
        ]))
      });
      return existing.id;
    } else {
      const newId = await db.personas.add({
        ...persona,
        dni: cleanDni,
        apellidoNombre: cleanName,
        fechaRegistro: persona.fechaRegistro || new Date().toLocaleDateString('es-AR'),
        delegacionId: persona.delegacionId || 1
      });
      return newId;
    }
  }

  // --- Combinar Expedientes Registrados y Depuración ---
  public async combineExpedientes(
    sourceIds: number[],
    consolidatedCase: Omit<Expediente, 'id'>,
    personsToSave: PersonaInvestigada[] = []
  ): Promise<number> {
    return await db.transaction('rw', [db.expedientes, db.personas], async () => {
      // 1. Insert single consolidated case
      const createdId = await db.expedientes.add(consolidatedCase);

      // 2. Depurate: Delete source cases from database to prevent redundant records
      await db.expedientes.bulkDelete(sourceIds);

      // 3. Upsert unified persons
      for (const p of personsToSave) {
        if (p.dni || p.apellidoNombre) {
          const expRef = `${consolidatedCase.nroExpediente}/${consolidatedCase.anio}`;
          const cleanDni = String(p.dni ?? '').replace(/\D/g, '');
          const existing = cleanDni ? await db.personas.where('dni').equals(cleanDni).first() : undefined;
          if (existing && existing.id) {
            const vinculados = Array.from(new Set([...(existing.expedientesVinculados || []), expRef]));
            await db.personas.update(existing.id, { expedientesVinculados: vinculados });
          } else {
            await db.personas.add({
              ...p,
              fechaRegistro: new Date().toLocaleDateString('es-AR'),
              expedientesVinculados: [expRef],
              delegacionId: consolidatedCase.delegacionId || 1
            });
          }
        }
      }

      this.notify();
      return createdId;
    });
  }

  // --- Roles y Perfiles de Permisos ---
  public async getRoles(): Promise<CustomRoleDefinition[]> {
    await this.initialize();
    const list = await db.customRoles.toArray();
    if (list.length === 0) {
      return [
        {
          id: 1,
          nombre: 'Solo Lectura',
          descripcion: 'Consulta visual de módulos autorizados sin permisos de carga, edición ni eliminación',
          canCreate: false,
          canEdit: false,
          canDelete: false,
          readOnly: true,
          canExport: true,
          canResetCounters: false,
          allowedModules: ['dashboard', 'expedientes', 'sin_oficio', 'elementos', 'calendario', 'numerario', 'ppi', 'personal'],
          allDelegacionesAccess: false,
          canAdminModules: false,
          isSystem: true
        },
        {
          id: 2,
          nombre: 'Cargador de Datos',
          descripcion: 'Alta de nuevos registros operativos sin editar ni eliminar existentes',
          canCreate: true,
          canEdit: false,
          canDelete: false,
          readOnly: false,
          canExport: true,
          canResetCounters: false,
          allowedModules: ['dashboard', 'expedientes', 'sin_oficio', 'elementos', 'calendario', 'numerario', 'ppi', 'personal'],
          allDelegacionesAccess: false,
          canAdminModules: false,
          isSystem: true
        },
        {
          id: 3,
          nombre: 'Operador',
          descripcion: 'Carga y modificación de datos operativos, registro de expedientes, elementos, personal y consultas',
          canCreate: true,
          canEdit: true,
          canDelete: false,
          readOnly: false,
          canExport: true,
          canResetCounters: false,
          allowedModules: ['dashboard', 'expedientes', 'sin_oficio', 'elementos', 'calendario', 'numerario', 'ppi', 'personal'],
          allDelegacionesAccess: false,
          canAdminModules: false,
          isSystem: true
        },
        {
          id: 4,
          nombre: 'Perito Forense',
          descripcion: 'Especialista de laboratorio con carga y edición de pericias, elementos informáticos, informes y numerario',
          canCreate: true,
          canEdit: true,
          canDelete: false,
          readOnly: false,
          canExport: true,
          canResetCounters: false,
          allowedModules: ['dashboard', 'expedientes', 'sin_oficio', 'elementos', 'calendario', 'numerario', 'ppi'],
          allDelegacionesAccess: false,
          canAdminModules: false,
          isSystem: false
        },
        {
          id: 5,
          nombre: 'Jefe de Turno',
          descripcion: 'Supervisión de guardia, asignación de folios, elementos peritados y reinicio controlado de series',
          canCreate: true,
          canEdit: true,
          canDelete: false,
          readOnly: false,
          canExport: true,
          canResetCounters: true,
          allowedModules: ['dashboard', 'expedientes', 'sin_oficio', 'elementos', 'calendario', 'numerario', 'ppi', 'personal'],
          allDelegacionesAccess: false,
          canAdminModules: false,
          isSystem: false
        },
        {
          id: 6,
          nombre: 'Auditor',
          descripcion: 'Supervisión institucional en modo solo lectura y exportación de reportes',
          canCreate: false,
          canEdit: false,
          canDelete: false,
          readOnly: true,
          canExport: true,
          canResetCounters: false,
          allowedModules: ['dashboard', 'tareas', 'expedientes', 'sin_oficio', 'elementos', 'calendario', 'numerario', 'ppi', 'personal'],
          allDelegacionesAccess: true,
          canAdminModules: false,
          isSystem: false
        },
        {
          id: 7,
          nombre: 'Administrador',
          descripcion: 'Gestión completa de la División Informática Forense, reportes, usuarios y eliminación de registros',
          canCreate: true,
          canEdit: true,
          canDelete: true,
          readOnly: false,
          canExport: true,
          canResetCounters: true,
          canConfigurePlazos: true,
          allowedModules: ['dashboard', 'tareas', 'expedientes', 'sin_oficio', 'elementos', 'calendario', 'numerario', 'ppi', 'personal', 'membrete', 'catalogos', 'respaldos', 'usuarios'],
          allDelegacionesAccess: false,
          canAdminModules: true,
          isSystem: true
        },
        {
          id: 8,
          nombre: 'superusuario',
          descripcion: 'Acceso irrestricto total al sistema, auditoría de acciones, roles, permisos y orden de módulos',
          canCreate: true,
          canEdit: true,
          canDelete: true,
          readOnly: false,
          canExport: true,
          canResetCounters: true,
          canConfigurePlazos: true,
          allowedModules: ['dashboard', 'tareas', 'expedientes', 'sin_oficio', 'elementos', 'calendario', 'numerario', 'ppi', 'personal', 'membrete', 'catalogos', 'respaldos', 'usuarios', 'modulos', 'auditoria'],
          allDelegacionesAccess: true,
          canAdminModules: true,
          isSystem: true
        }
      ];
    }
    return list;
  }

  public async addRole(role: CustomRoleDefinition): Promise<number> {
    await this.initialize();
    const res = await apiFetch('/api/roles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(role)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo crear el rol.');
    }
    const newId = Number(body.id) || role.id;
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    let storedId: number;
    try {
      storedId = await db.customRoles.put({
        ...role,
        ...(newId ? { id: newId } : {}),
        createdAt: new Date().toISOString()
      });
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
    return Number(newId || storedId);
  }

  public async updateRole(id: number, changes: Partial<CustomRoleDefinition>): Promise<void> {
    await this.initialize();
    const existing = await db.customRoles.get(id);
    const payload = { ...existing, ...changes, id };
    const res = await apiFetch(`/api/roles/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo actualizar el rol.');
    }
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.customRoles.update(id, changes);
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  public async deleteRole(id: number): Promise<void> {
    await this.initialize();
    const r = await db.customRoles.get(id);
    if (r?.isSystem) {
      throw new Error('No es posible eliminar roles base del sistema.');
    }
    const res = await apiFetch(`/api/roles/${id}`, {
      method: 'DELETE'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo eliminar el rol.');
    }
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.customRoles.delete(id);
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  // =========================================================================
  // --- Módulo de Numerario y Control de Folios ---
  // =========================================================================

  public async seedDefaultNumerario(delegacionId: number = 1): Promise<void> {
    const defaultSeries: NumerarioSerie[] = [
      {
        nombre: 'Oficios Jefatura',
        prefijo: 'OF-JEF',
        anio: '2026',
        color: 'blue',
        limiteFolios: 1000,
        columnas: 20,
        delegacionId,
        descripcion: 'Numerario correlativo para oficios emitidos por Jefatura de Delegación',
        createdAt: new Date().toISOString()
      },
      {
        nombre: 'Oficios Vicedirección',
        prefijo: 'OF-VIC',
        anio: '2026',
        color: 'indigo',
        limiteFolios: 1000,
        columnas: 20,
        delegacionId,
        descripcion: 'Oficios y comunicaciones de Segunda Jefatura / Subdirección',
        createdAt: new Date().toISOString()
      },
      {
        nombre: 'Memorándums',
        prefijo: 'MEMO',
        anio: '2026',
        color: 'emerald',
        limiteFolios: 1000,
        columnas: 20,
        delegacionId,
        descripcion: 'Memorándums de afectación, comisión y servicios internos',
        createdAt: new Date().toISOString()
      },
      {
        nombre: 'Circulares',
        prefijo: 'CIRC',
        anio: '2026',
        color: 'amber',
        limiteFolios: 1000,
        columnas: 20,
        delegacionId,
        descripcion: 'Circulares informativas y radiomensajes generales',
        createdAt: new Date().toISOString()
      },
      {
        nombre: 'Dictámenes Técnicos Forenses',
        prefijo: 'DICT-TEC',
        anio: '2026',
        color: 'purple',
        limiteFolios: 1000,
        columnas: 20,
        delegacionId,
        descripcion: 'Dictámenes e informes periciales técnicos forenses',
        createdAt: new Date().toISOString()
      }
    ];

    const insertedSeriesIds: number[] = [];
    for (const s of defaultSeries) {
      const id = await db.seriesNumerario.add(s);
      insertedSeriesIds.push(id);
    }

    // Seed sample initial folios in first serie (Oficio Jefatura)
    const serieJefId = insertedSeriesIds[0];
    if (serieJefId) {
      const initialFolios: Omit<FolioRegistro, 'id'>[] = [
        {
          serieId: serieJefId,
          numero: 1,
          anio: 2026,
          caratula: 'Oficio Jefatura N° 01/2026',
          tipoDocumento: 'Oficio Judicial',
          asunto: 'Remisión de Informe Pericial Balístico en Causa N° 121/26',
          destinatario: 'Juzgado de Instrucción N° 1 - Clorinda',
          solicitante: 'Crio. Insp. Gómez, Roberto',
          observaciones: 'Entregado con nota de elevación y firma de recibido.',
          fecha: '15/01/2026',
          hora: '09:30',
          usuarioAsigno: 'admin.lb',
          delegacionId
        },
        {
          serieId: serieJefId,
          numero: 2,
          anio: 2026,
          caratula: 'Oficio Jefatura N° 02/2026',
          tipoDocumento: 'Oficio Judicial',
          asunto: 'Solicitud de Resguardo Fílmico de Cámaras de Seguridad en Vía Pública',
          destinatario: 'Municipalidad de Laguna Blanca',
          solicitante: 'Of. Ppal. Fernández, Esteban',
          observaciones: 'Expediente preliminar por ilícito contra la propiedad.',
          fecha: '20/01/2026',
          hora: '11:15',
          usuarioAsigno: 'admin.lb',
          delegacionId
        },
        {
          serieId: serieJefId,
          numero: 3,
          anio: 2026,
          caratula: 'Oficio Jefatura N° 03/2026',
          tipoDocumento: 'Comunicación Oficial',
          asunto: 'Informe Técnico de Extracción Forense Celular UFED con Hash SHA-256',
          destinatario: 'Fiscalía de Instrucción y Correccional',
          solicitante: 'Of. Ppal. Fernández, Esteban',
          observaciones: 'Evidencia resguardada en sobre lacrado con precinto de seguridad.',
          fecha: '28/01/2026',
          hora: '10:45',
          usuarioAsigno: 'admin.lb',
          delegacionId
        },
        // Range folios 10 to 13
        {
          serieId: serieJefId,
          numero: 10,
          anio: 2026,
          rangoId: 'rng-sample-1',
          rangoInicio: 10,
          rangoFin: 13,
          caratula: 'Oficio Jefatura N° 10/2026 a 13/2026 (Bloque)',
          tipoDocumento: 'Expediente Extenso',
          asunto: 'Expediente Completo y Anexos Periciales de Ciberdelito (Piezas 1 a 4)',
          destinatario: 'Juzgado Federal N° 1 de Formosa',
          solicitante: 'D.G.P.C. Formosa',
          observaciones: 'Rango continuo de 4 folios asignados a la misma causa judicial.',
          fecha: '05/02/2026',
          hora: '08:20',
          usuarioAsigno: 'superadmin',
          delegacionId
        },
        {
          serieId: serieJefId,
          numero: 11,
          anio: 2026,
          rangoId: 'rng-sample-1',
          rangoInicio: 10,
          rangoFin: 13,
          caratula: 'Oficio Jefatura N° 10/2026 a 13/2026 (Bloque)',
          tipoDocumento: 'Expediente Extenso',
          asunto: 'Expediente Completo y Anexos Periciales de Ciberdelito (Pieza 2)',
          destinatario: 'Juzgado Federal N° 1 de Formosa',
          solicitante: 'D.G.P.C. Formosa',
          observaciones: 'Rango continuo de 4 folios asignados a la misma causa judicial.',
          fecha: '05/02/2026',
          hora: '08:20',
          usuarioAsigno: 'superadmin',
          delegacionId
        },
        {
          serieId: serieJefId,
          numero: 12,
          anio: 2026,
          rangoId: 'rng-sample-1',
          rangoInicio: 10,
          rangoFin: 13,
          caratula: 'Oficio Jefatura N° 10/2026 a 13/2026 (Bloque)',
          tipoDocumento: 'Expediente Extenso',
          asunto: 'Expediente Completo y Anexos Periciales de Ciberdelito (Pieza 3)',
          destinatario: 'Juzgado Federal N° 1 de Formosa',
          solicitante: 'D.G.P.C. Formosa',
          observaciones: 'Rango continuo de 4 folios asignados a la misma causa judicial.',
          fecha: '05/02/2026',
          hora: '08:20',
          usuarioAsigno: 'superadmin',
          delegacionId
        },
        {
          serieId: serieJefId,
          numero: 13,
          anio: 2026,
          rangoId: 'rng-sample-1',
          rangoInicio: 10,
          rangoFin: 13,
          caratula: 'Oficio Jefatura N° 10/2026 a 13/2026 (Bloque)',
          tipoDocumento: 'Expediente Extenso',
          asunto: 'Expediente Completo y Anexos Periciales de Ciberdelito (Pieza 4)',
          destinatario: 'Juzgado Federal N° 1 de Formosa',
          solicitante: 'D.G.P.C. Formosa',
          observaciones: 'Rango continuo de 4 folios asignados a la misma causa judicial.',
          fecha: '05/02/2026',
          hora: '08:20',
          usuarioAsigno: 'superadmin',
          delegacionId
        }
      ];

      for (const fol of initialFolios) {
        await db.foliosNumerario.add(fol);
      }
    }
  }

  public async getSeriesNumerario(delegacionId: number = 1): Promise<NumerarioSerie[]> {
    await this.initialize();
    let series = await db.seriesNumerario.where('delegacionId').equals(delegacionId).toArray();
    if (series.length === 0) {
      await this.seedDefaultNumerario(delegacionId);
      series = await db.seriesNumerario.where('delegacionId').equals(delegacionId).toArray();
    }
    return series;
  }

  public async addSerieNumerario(serie: NumerarioSerie): Promise<number> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para crear series.');
    }
    const payload: NumerarioSerie = {
      ...serie,
      delegacionId: serie.delegacionId || 1,
      createdAt: serie.createdAt || new Date().toISOString()
    };
    const res = await apiFetch('/api/numerario/series', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo crear la serie de numerario.');
    }
    const newId = Number(body.id) || payload.id;
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    let storedId: number;
    try {
      storedId = await db.seriesNumerario.put({
        ...payload,
        ...(newId ? { id: newId } : {})
      });
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
    return Number(newId || storedId);
  }

  public async updateSerieNumerario(id: number, changes: Partial<NumerarioSerie>): Promise<void> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para editar series.');
    }
    const existing = await db.seriesNumerario.get(id);
    const payload = { ...existing, ...changes, id };
    const res = await apiFetch(`/api/numerario/series/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo actualizar la serie de numerario.');
    }
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.seriesNumerario.update(id, changes);
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  public async deleteSerieNumerario(id: number): Promise<void> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para eliminar series.');
    }
    const res = await apiFetch(`/api/numerario/series/${id}`, {
      method: 'DELETE'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) {
      throw new Error(body.error || 'No se pudo eliminar la serie de numerario.');
    }
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.transaction('rw', [db.seriesNumerario, db.foliosNumerario], async () => {
        await db.foliosNumerario.where('serieId').equals(id).delete();
        await db.seriesNumerario.delete(id);
      });
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  public async getFoliosBySerie(serieId: number): Promise<FolioRegistro[]> {
    await this.initialize();
    return await db.foliosNumerario.where('serieId').equals(serieId).toArray();
  }

  public async getAllFolios(delegacionId: number = 1): Promise<FolioRegistro[]> {
    await this.initialize();
    return await db.foliosNumerario.where('delegacionId').equals(delegacionId).toArray();
  }

  public async assignFolio(folio: Omit<FolioRegistro, 'id'>): Promise<number> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para asignar folios.');
    }
    const allInSerie = await db.foliosNumerario.where('serieId').equals(folio.serieId).toArray();
    const existing = allInSerie.find(f => f.numero === folio.numero);

    if (existing) {
      throw new Error(`El folio N° ${folio.numero} ya se encuentra ocupado en esta serie.`);
    }

    const folioToSave = {
      ...folio,
      anio: Number(folio.anio) || new Date().getFullYear(),
      delegacionId: folio.delegacionId || 1
    };
    const res = await apiFetch('/api/numerario/folios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(folioToSave)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo registrar el folio en el servidor.');
    }
    const newId = Number(body.id) || undefined;
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    let storedId: number;
    try {
      storedId = await db.foliosNumerario.put({
        ...folioToSave,
        ...(newId ? { id: newId } : {})
      });
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
    return Number(newId || storedId);
  }

  public async assignFoliosRange(folios: Omit<FolioRegistro, 'id'>[]): Promise<void> {
    await this.initialize();
    if (!folios.length) return;
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para asignar folios.');
    }
    const serieId = folios[0].serieId;

    const existing = await db.foliosNumerario.where('serieId').equals(serieId).toArray();
    const occupiedNumbers = new Set(existing.map(f => f.numero));

    const collisions = folios.filter(f => occupiedNumbers.has(f.numero));
    if (collisions.length > 0) {
      const numbersList = collisions.map(c => c.numero).join(', ');
      throw new Error(`Los siguientes folios ya están ocupados en esta serie: ${numbersList}`);
    }

    const foliosToSave = folios.map(f => ({
      ...f,
      anio: Number(f.anio) || new Date().getFullYear(),
      delegacionId: f.delegacionId || 1
    }));

    const res = await apiFetch('/api/numerario/folios/range', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folios: foliosToSave })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo registrar el rango de folios en el servidor.');
    }

    const returnedIds: number[] = Array.isArray(body.ids) ? body.ids : [];
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      const recordsWithIds = foliosToSave.map((f, idx) => ({
        ...f,
        ...(returnedIds[idx] ? { id: Number(returnedIds[idx]) } : {})
      }));
      await db.foliosNumerario.bulkPut(recordsWithIds);
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  public async updateFolio(id: number, changes: Partial<FolioRegistro>): Promise<void> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para editar el folio.');
    }
    const res = await apiFetch(`/api/numerario/folios/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo actualizar el folio en el servidor.');
    }
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.foliosNumerario.update(id, changes);
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  public async liberarFolio(folioId: number, liberarRangoCompleto: boolean = false): Promise<void> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para liberar el folio.');
    }
    const fol = await db.foliosNumerario.get(folioId);
    if (!fol) return;

    const query = liberarRangoCompleto ? '?liberarRango=true' : '';
    const res = await apiFetch(`/api/numerario/folios/${folioId}${query}`, {
      method: 'DELETE'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) {
      throw new Error(body.error || 'No se pudo liberar el folio en el servidor.');
    }

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      if (liberarRangoCompleto && fol.rangoId) {
        await db.foliosNumerario.where('rangoId').equals(fol.rangoId).delete();
      } else {
        await db.foliosNumerario.delete(folioId);
      }
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  public async reiniciarNumerarioSerie(serieId: number): Promise<void> {
    await this.initialize();
    const res = await apiFetch(`/api/numerario/series/${serieId}/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo reiniciar la serie.');
    }
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.foliosNumerario.where('serieId').equals(serieId).delete();
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  // =========================================================================
  // --- Persistencia Server-First Determinista (Expedientes, Elementos, Personal, Catálogos) ---
  // =========================================================================

  public async saveExpediente(expediente: Expediente): Promise<Expediente> {
    await this.initialize();
    const payload: Expediente = {
      ...expediente,
      delegacionId: expediente.delegacionId || 1
    };

    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para guardar el expediente.');
    }

    let savedId = payload.id;
    let res: Response;
    if (savedId) {
      res = await apiFetch(`/api/expedientes/${savedId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.status === 404) {
        res = await apiFetch('/api/expedientes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }
    } else {
      res = await apiFetch('/api/expedientes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || `Error al guardar expediente en el servidor (HTTP ${res.status}).`);
    }

    const resolvedId = Number(body.id || savedId);
    const savedRecord: Expediente = {
      ...payload,
      ...(resolvedId > 0 ? { id: resolvedId } : {})
    };

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      const localId = await db.expedientes.put(savedRecord);
      if (!savedRecord.id && localId) {
        savedRecord.id = localId;
      }
    } finally {
      this.isSyncingFromServer = prevSync;
    }

    this.notify();
    return savedRecord;
  }

  public async deleteExpediente(id: number): Promise<void> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para eliminar.');
    }
    const res = await apiFetch(`/api/expedientes/${id}`, {
      method: 'DELETE'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) {
      throw new Error(body.error || `Error al eliminar expediente (HTTP ${res.status}).`);
    }

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.expedientes.delete(id);
      await db.elementosPeritados.where('expedienteId').equals(id).delete();
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  public async saveElemento(elemento: ElementoPeritado): Promise<ElementoPeritado> {
    await this.initialize();
    const payload: ElementoPeritado = {
      ...elemento,
      delegacionId: elemento.delegacionId || 1
    };

    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para guardar el elemento.');
    }

    let savedId = payload.id;
    let res: Response;
    if (savedId) {
      res = await apiFetch(`/api/elementos/${savedId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.status === 404) {
        res = await apiFetch('/api/elementos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }
    } else {
      res = await apiFetch('/api/elementos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || `Error al guardar elemento peritado (HTTP ${res.status}).`);
    }

    const resolvedId = Number(body.id || savedId);
    const savedRecord: ElementoPeritado = {
      ...payload,
      ...(resolvedId > 0 ? { id: resolvedId } : {})
    };

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      const localId = await db.elementosPeritados.put(savedRecord);
      if (!savedRecord.id && localId) {
        savedRecord.id = localId;
      }
    } finally {
      this.isSyncingFromServer = prevSync;
    }

    this.notify();
    return savedRecord;
  }

  public async deleteElemento(id: number): Promise<void> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para eliminar.');
    }
    const res = await apiFetch(`/api/elementos/${id}`, {
      method: 'DELETE'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) {
      throw new Error(body.error || `Error al eliminar elemento peritado (HTTP ${res.status}).`);
    }

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.elementosPeritados.delete(id);
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  public async savePersonal(person: Personal): Promise<Personal> {
    await this.initialize();
    const payload: Personal = {
      ...person,
      delegacionId: person.delegacionId || 1
    };

    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para guardar el personal.');
    }

    let savedId = payload.id;
    let res: Response;
    if (savedId) {
      res = await apiFetch(`/api/personal/${savedId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.status === 404) {
        res = await apiFetch('/api/personal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }
    } else {
      res = await apiFetch('/api/personal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || `Error al guardar personal en el servidor (HTTP ${res.status}).`);
    }

    const resolvedId = Number(body.id || savedId);
    const savedRecord: Personal = {
      ...payload,
      ...(resolvedId > 0 ? { id: resolvedId } : {})
    };

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      const localId = await db.personal.put(savedRecord);
      if (!savedRecord.id && localId) {
        savedRecord.id = localId;
      }
    } finally {
      this.isSyncingFromServer = prevSync;
    }

    this.notify();
    return savedRecord;
  }

  public async deletePersonal(id: number): Promise<void> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión para eliminar.');
    }
    const res = await apiFetch(`/api/personal/${id}`, {
      method: 'DELETE'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) {
      throw new Error(body.error || `Error al eliminar personal (HTTP ${res.status}).`);
    }

    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.personal.delete(id);
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  public async addDynamicCatalog(item: Omit<DynamicCatalog, 'id'>): Promise<DynamicCatalog> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión.');
    }
    const cleanCategory = String(item.category ?? '').trim();
    const cleanValue = String(item.value ?? '').trim().replace(/\s+/g, ' ');
    if (!cleanCategory || !cleanValue) {
      throw new Error('Categoría y valor son obligatorios.');
    }
    const normalizedTarget = cleanValue.toLowerCase();
    const localItems = await db.dynamicCatalogs.where('category').equals(cleanCategory).toArray();
    const localDup = localItems.find(
      (c) => String(c.value ?? '').trim().replace(/\s+/g, ' ').toLowerCase() === normalizedTarget
    );
    if (localDup) {
      throw new Error(`La opción "${localDup.value}" ya se encuentra cargada en ${cleanCategory}.`);
    }
    const res = await apiFetch('/api/dynamic-catalogs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...item, category: cleanCategory, value: cleanValue })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || `Error al guardar opción en catálogo (HTTP ${res.status}).`);
    }
    const resolvedId = Number(body.id) || undefined;
    const savedRecord: DynamicCatalog = {
      ...item,
      category: cleanCategory,
      value: cleanValue,
      ...(resolvedId ? { id: resolvedId } : {})
    };
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      const localId = await db.dynamicCatalogs.put(savedRecord);
      if (!savedRecord.id && localId) savedRecord.id = localId;
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
    return savedRecord;
  }

  public async deleteDynamicCatalog(id: number): Promise<void> {
    await this.initialize();
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión.');
    }
    const res = await apiFetch(`/api/dynamic-catalogs/${id}`, {
      method: 'DELETE'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) {
      throw new Error(body.error || `Error al eliminar opción de catálogo (HTTP ${res.status}).`);
    }
    const prevSync = this.isSyncingFromServer;
    this.isSyncingFromServer = true;
    try {
      await db.dynamicCatalogs.delete(id);
    } finally {
      this.isSyncingFromServer = prevSync;
    }
    this.notify();
  }

  // --- Directorio liviano de usuarios (para custodia y avisos) ---
  public async getUsersDirectory(): Promise<DirectoryUser[]> {
    if (!this.hasActiveClientSession()) return [];
    try {
      const res = await apiFetch('/api/users/directory');
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  // --- Cadena de Custodia / Seguimiento de Elementos Secuestrados ---
  public async getCustodiaMovimientos(params?: {
    elementoId?: number;
    expedienteId?: number;
    informeTecnicoNro?: string;
  }): Promise<CustodiaMovimiento[]> {
    if (!this.hasActiveClientSession()) return [];
    const qs = new URLSearchParams();
    if (params?.elementoId) qs.set('elementoId', String(params.elementoId));
    if (params?.expedienteId) qs.set('expedienteId', String(params.expedienteId));
    if (params?.informeTecnicoNro) qs.set('informeTecnicoNro', params.informeTecnicoNro);
    const url = `/api/custodia/movimientos${qs.toString() ? `?${qs.toString()}` : ''}`;
    const res = await apiFetch(url);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'No se pudo cargar el historial de custodia.');
    }
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  }

  public async executeCustodiaAccion(payload: {
    accion:
      | 'DESIGNACION'
      | 'ACEPTAR'
      | 'RECHAZAR'
      | 'TRANSFERIR'
      | 'DEPOSITO'
      | 'RETIRAR_DEPOSITO'
      | 'ELEVAR_CON_SECUESTROS'
      | 'DEVOLVER_SIN_PERITAR';
    elementoIds?: number[];
    elementoId?: number;
    expedienteId?: number;
    informeTecnicoNro?: string;
    targetUserId?: number | null;
    targetUserLabel?: string;
    ubicacionDeposito?: string;
    destinoExterno?: string;
    notaOficio?: string;
    recibeNombre?: string;
    fechaMovimiento?: string;
    horaMovimiento?: string;
    marcarInformeElevado?: boolean;
    aceptarCargo?: boolean;
    observaciones?: string;
    notifyTarget?: boolean;
  }): Promise<{ success: boolean; updatedCount: number }> {
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión.');
    }
    const res = await apiFetch('/api/custodia/accion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || `Error al procesar la acción de custodia (HTTP ${res.status}).`);
    }
    await this.syncWithServer();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sispol:notificaciones-updated'));
    }
    return { success: true, updatedCount: Number(body.updatedCount || 0) };
  }

  public async executeSeguimientoAccion(payload: {
    expedienteId: number;
    accion: 'ACTUALIZAR_ESTADO' | 'REGISTRAR_NOVEDAD' | 'ASIGNAR_CONTROL' | 'TOGGLE_ALERTA';
    estado?: string;
    prioridad?: string;
    nota?: string;
    seguimientoResponsable?: string;
    seguimientoProximoPaso?: string;
    seguimientoFechaProximoControl?: string;
    seguimientoAlerta?: boolean;
    notifyResponsable?: boolean;
  }): Promise<{ success: boolean }> {
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión.');
    }
    const res = await apiFetch('/api/seguimiento/accion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || `Error al actualizar el seguimiento (HTTP ${res.status}).`);
    }
    await this.syncWithServer();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sispol:notificaciones-updated'));
    }
    return { success: true };
  }

  // --- Módulo de Notificaciones y Avisos ---
  public async getNotificaciones(scopeAll = false): Promise<{ items: NotificacionSistema[]; unreadCount: number }> {
    if (!this.hasActiveClientSession()) return { items: [], unreadCount: 0 };
    const url = scopeAll ? '/api/notificaciones?scope=all' : '/api/notificaciones';
    try {
      const res = await apiFetch(url);
      if (!res.ok) return { items: [], unreadCount: 0 };
      const data = await res.json();
      return {
        items: Array.isArray(data?.items) ? data.items : [],
        unreadCount: Number(data?.unreadCount || 0)
      };
    } catch {
      return { items: [], unreadCount: 0 };
    }
  }

  public async createNotificacion(payload: {
    userId?: number | null;
    usuarioNombre?: string;
    tipo?: TipoNotificacion;
    prioridad?: PrioridadNotificacion;
    titulo: string;
    mensaje: string;
    moduloDestino?: string;
    expedienteId?: number | null;
    informeTecnicoNro?: string;
    elementoIds?: number[];
    delegacionId?: number;
  }): Promise<number> {
    if (!this.hasActiveClientSession()) {
      throw new Error('La sesión expiró. Vuelva a iniciar sesión.');
    }
    const res = await apiFetch('/api/notificaciones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'No se pudo enviar el aviso.');
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sispol:notificaciones-updated'));
    }
    return Number(body.id || 0);
  }

  public async markNotificacionRead(id: number, leida = true): Promise<void> {
    const res = await apiFetch(`/api/notificaciones/${id}/leer`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leida })
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'No se pudo actualizar el estado de lectura.');
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sispol:notificaciones-updated'));
    }
  }

  public async markAllNotificacionesRead(): Promise<void> {
    const res = await apiFetch('/api/notificaciones/leer-todas', { method: 'POST' });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'No se pudieron marcar las notificaciones como leídas.');
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sispol:notificaciones-updated'));
    }
  }

  public async deleteNotificacion(id: number): Promise<void> {
    const res = await apiFetch(`/api/notificaciones/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'No se pudo eliminar la notificación.');
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sispol:notificaciones-updated'));
    }
  }
}

export const sgpManager = new SgpManager();
export const syncWithServer = () => sgpManager.syncWithServer();
