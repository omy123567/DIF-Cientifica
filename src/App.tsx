import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Header } from './components/common/Header';
import { Sidebar } from './components/common/Sidebar';
import { ExecutiveDashboard } from './components/dashboard/ExecutiveDashboard';
import { ExpedientesModule } from './components/expedientes/ExpedientesModule';
import { ExpedienteFormModal } from './components/expedientes/ExpedienteFormModal';
import { ElementosPeritadosModule } from './components/elementos/ElementosPeritadosModule';
import { SalaSecuestrosModule } from './components/secuestros/SalaSecuestrosModule';
import { CalendarioModule } from './components/calendario/CalendarioModule';
import { PersonalModule } from './components/personal/PersonalModule';
import { PpiModule } from './components/ppi/PpiModule';
import { CatalogsModule } from './components/settings/CatalogsModule';
import { MembreteEditorModule } from './components/settings/MembreteEditorModule';
import { BackupModule } from './components/backup/BackupModule';
import { UsersManagementModule } from './components/settings/UsersManagementModule';
import {
  ModuleOrderManagerModal,
  DEFAULT_NAV_MODULES,
  ensureBuiltInModules,
  REMOVED_MODULE_IDS
} from './components/settings/ModuleOrderManagerModal';
import { LoginView } from './components/auth/LoginView';
import { ChangePasswordModal } from './components/auth/ChangePasswordModal';
import { TwoFactorSettingsModal } from './components/auth/TwoFactorSettingsModal';
import { NumerarioModule } from './components/numerario/NumerarioModule';
import { TareasRealizadasModule } from './components/tareas/TareasRealizadasModule';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { CustomModuleView } from './components/common/CustomModuleView';
import { AuditoriaModule } from './components/auditoria/AuditoriaModule';
import { InformesTecnicosModule } from './components/informes/InformesTecnicosModule';
import { NotificacionesModule } from './components/notificaciones/NotificacionesModule';
import { SeguimientoExpedientesModule } from './components/seguimiento/SeguimientoExpedientesModule';
import { PermissionsProvider, resolveUserPermissions } from './context/PermissionsContext';
import { getExpedienteDeadlineStatus } from './utils/deadlineHelper';
import { getInformeTecnicoSerie } from './utils/informeTecnicoHelper';

import {
  SgpBackupData,
  InstitutionalConfig,
  Expediente,
  ElementoPeritado,
  Personal,
  DynamicCatalog,
  SisPolUser,
  SisPolDelegacion,
  NavModuleItem,
  FolioRegistro
} from './types/sgp';
import { initialInstitutionalConfig } from './db/sgpInitialData';
import { sgpManager, db, apiFetch, sanitizeClientUser, setSessionToken } from './db/dexieDb';
import { ShieldAlert } from 'lucide-react';

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const IDLE_WARNING_MS = 29 * 60 * 1000;

export default function App() {
  // Authentication & Session
  const [currentUser, setCurrentUser] = useState<SisPolUser | null>(() => {
    try {
      const stored = localStorage.getItem('sispol_current_user');
      if (!stored) return null;
      const parsed = sanitizeClientUser(JSON.parse(stored));
      if (typeof parsed.allowedModules === 'string') {
        try { parsed.allowedModules = JSON.parse(parsed.allowedModules); } catch { parsed.allowedModules = []; }
      }
      if (typeof parsed.allowedDelegacionIds === 'string') {
        try { parsed.allowedDelegacionIds = JSON.parse(parsed.allowedDelegacionIds); } catch { parsed.allowedDelegacionIds = [parsed.delegacionId || 1]; }
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [idleWarningSeconds, setIdleWarningSeconds] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  // Delegations & Active Delegation
  const [delegaciones, setDelegaciones] = useState<SisPolDelegacion[]>([]);
  const [activeDelegacionId, setActiveDelegacionId] = useState<number>(() => {
    return currentUser?.delegacionId || 1;
  });

  // Navigation & UI State
  const [currentModule, setCurrentModule] = useState<string>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sispol_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const mainRef = useRef<HTMLElement | null>(null);
  const [selectedYear, setSelectedYear] = useState<string>('2026');
  const [isQuickNewOpen, setIsQuickNewOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isTwoFactorOpen, setIsTwoFactorOpen] = useState(false);
  const [isModuleAdminOpen, setIsModuleAdminOpen] = useState(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);

  // Dark / Light Mode
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('sispol_theme');
    return saved !== 'light';
  });

  // Custom Navigation Modules Order (sanitizes removed modules and ensures built-in modules like 'elementos')
  const [navModulesConfig, setNavModulesConfig] = useState<NavModuleItem[]>(() => {
    try {
      const saved = localStorage.getItem('sispol_nav_modules');
      if (saved) {
        const parsed: NavModuleItem[] = JSON.parse(saved);
        const sanitized = ensureBuiltInModules(parsed);
        localStorage.setItem('sispol_nav_modules', JSON.stringify(sanitized));
        return sanitized;
      }
      return DEFAULT_NAV_MODULES;
    } catch {
      return DEFAULT_NAV_MODULES;
    }
  });

  // Database State
  const [allData, setAllData] = useState<SgpBackupData>({
    personal: [],
    expedientes: [],
    elementosPeritados: [],
    dynamicFields: [],
    dynamicCatalogs: [],
    recargos: [],
    charlas: [],
    moviles: [],
    reparaciones: [],
    licencias: [],
    personas: [],
    foliosNumerario: []
  });

  const [institutionalConfig, setInstitutionalConfig] = useState<InstitutionalConfig>(initialInstitutionalConfig);
  const [isLoading, setIsLoading] = useState(true);
  const [foliosCount, setFoliosCount] = useState<number>(0);
  const [foliosList, setFoliosList] = useState<FolioRegistro[]>([]);

  // Sync dark class on document element
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('sispol_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('sispol_theme', 'light');
    }
  }, [isDarkMode]);

  // Failsafe: never block interface indefinitely on loading
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 2000);
    return () => clearTimeout(timer);
  }, []);

  // Load database from Dexie
  const refreshData = useCallback(async (delId?: number) => {
    try {
      await sgpManager.initialize();
      const backup = await sgpManager.getBackupData();
      const dels = await sgpManager.getDelegaciones();
      setDelegaciones(dels);

      const targetDelId = delId || activeDelegacionId;
      const config = await sgpManager.getInstitutionalConfig(targetDelId);
      const folios = await sgpManager.getAllFolios(targetDelId);

      setAllData(backup);
      setInstitutionalConfig(config);
      setFoliosCount(folios.length);
      setFoliosList(folios);
    } catch (err) {
      console.error('Error refreshing data from Dexie:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeDelegacionId]);

  useEffect(() => {
    refreshData();
    const unsubscribe = sgpManager.subscribe(() => {
      refreshData();
    });
    return () => unsubscribe();
  }, [refreshData]);

  // Poll unread notifications count for current user
  useEffect(() => {
    if (!currentUser?.id) {
      setUnreadNotificationsCount(0);
      return;
    }
    let active = true;
    const fetchUnread = async () => {
      const res = await sgpManager.getNotificaciones(false);
      if (active) {
        setUnreadNotificationsCount(res.unreadCount);
      }
    };
    fetchUnread();
    const interval = setInterval(fetchUnread, 15000);
    const onUpdated = () => {
      fetchUnread();
    };
    const onFocus = () => {
      fetchUnread();
    };
    window.addEventListener('sispol:notificaciones-updated', onUpdated);
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('sispol:notificaciones-updated', onUpdated);
      window.removeEventListener('focus', onFocus);
    };
  }, [currentUser?.id]);

  // Single division (División Informática Forense) - fixed delegationId = 1

  // Handle User Login
  const handleLoginSuccess = async (user: SisPolUser) => {
    const clean = sanitizeClientUser(user);
    lastActivityRef.current = Date.now();
    setIdleWarningSeconds(null);
    setCurrentUser(clean);
    const initialDel = clean.delegacionId || 1;
    setActiveDelegacionId(initialDel);
    await sgpManager.syncWithServer();
    await refreshData(initialDel);
  };

  // Handle User Logout
  const handleLogout = useCallback(async (reason?: 'idle' | 'manual') => {
    if (reason === 'idle' && currentUser) {
      await sgpManager.logAudit({
        categoria: 'ACCESO',
        operacion: 'LOGOUT_INACTIVIDAD',
        modulo: 'Autenticación',
        entidad: 'users',
        entidadId: String(currentUser.id || ''),
        descripcion: `Cierre automático de sesión por inactividad de ${currentUser.username} (${currentUser.nombreApellido})`,
        delegacionId: activeDelegacionId
      });
    }
    await sgpManager.logoutServer();
    setIdleWarningSeconds(null);
    setCurrentUser(null);
    setCurrentModule('dashboard');
  }, [currentUser, activeDelegacionId]);

  // Listen to global 401 unauthorized events from apiFetch
  useEffect(() => {
    const onUnauthorized = () => {
      setSessionToken(null);
      try { localStorage.removeItem('sispol_current_user'); } catch {}
      setIdleWarningSeconds(null);
      setCurrentUser(null);
      setCurrentModule('dashboard');
    };
    window.addEventListener('sispol:unauthorized', onUnauthorized);
    return () => window.removeEventListener('sispol:unauthorized', onUnauthorized);
  }, []);

  // Verify persisted session against /api/auth/me on mount & sync authoritative permissions
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    apiFetch('/api/auth/me')
      .then(async (res) => {
        if (!res.ok) return;
        const freshUser = sanitizeClientUser(await res.json());
        if (cancelled || !freshUser?.id) return;
        localStorage.setItem('sispol_current_user', JSON.stringify(freshUser));
        setCurrentUser(freshUser);
        if (
          freshUser.rol !== 'superusuario' &&
          Array.isArray(freshUser.allowedDelegacionIds) &&
          freshUser.allowedDelegacionIds.length > 0 &&
          !freshUser.allowedDelegacionIds.includes(activeDelegacionId)
        ) {
          setActiveDelegacionId(freshUser.delegacionId || freshUser.allowedDelegacionIds[0]);
        }
      })
      .catch(() => {
        // offline gracefully keeps cached session
      });
    return () => {
      cancelled = true;
    };
    // Run only once per authenticated session hydration
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(currentUser)]);

  // Idle Auto-Logout (30 min inactivity with 60s countdown warning)
  useEffect(() => {
    if (!currentUser) {
      setIdleWarningSeconds(null);
      return;
    }

    lastActivityRef.current = Date.now();
    let lastTouchWrite = Date.now();

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastTouchWrite < 1000) return;
      lastTouchWrite = now;
      lastActivityRef.current = now;
      setIdleWarningSeconds((prev) => (prev !== null ? null : prev));
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, recordActivity, { passive: true }));

    const timer = setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        clearInterval(timer);
        handleLogout('idle');
      } else if (elapsed >= IDLE_WARNING_MS) {
        const secsLeft = Math.max(1, Math.ceil((IDLE_TIMEOUT_MS - elapsed) / 1000));
        setIdleWarningSeconds(secsLeft);
      } else {
        setIdleWarningSeconds((prev) => (prev !== null ? null : prev));
      }
    }, 1000);

    return () => {
      clearInterval(timer);
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
    };
  }, [currentUser, handleLogout]);

  // Handle Save Quick Expediente
  const handleSaveQuickExpediente = async (newExp: Expediente) => {
    await sgpManager.saveExpediente({
      ...newExp,
      delegacionId: activeDelegacionId
    });
    await refreshData();
  };

  // Pull server-stored nav modules configuration when authenticated
  useEffect(() => {
    if (!currentUser) return;
    apiFetch('/api/settings/nav-modules')
      .then((res) => (res.ok ? res.json() : null))
      .then((serverMods) => {
        if (Array.isArray(serverMods) && serverMods.length > 0) {
          const sanitized = ensureBuiltInModules(serverMods);
          setNavModulesConfig(sanitized);
          localStorage.setItem('sispol_nav_modules', JSON.stringify(sanitized));
        }
      })
      .catch(() => {});
  }, [Boolean(currentUser)]);

  // Handle Save Nav Modules Configuration
  const handleSaveNavModules = (modules: NavModuleItem[]) => {
    const sanitized = ensureBuiltInModules(modules);
    setNavModulesConfig(sanitized);
    localStorage.setItem('sispol_nav_modules', JSON.stringify(sanitized));
    apiFetch('/api/settings/nav-modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitized)
    }).catch((err) => {
      console.warn('Failed to sync nav-modules to server:', err);
    });
  };

  // Single-division data projection for División Informática Forense (D.I.F.)
  const filteredData = useMemo(() => {
    return {
      expedientes: allData.expedientes.filter((e) => (e.delegacionId || 1) === activeDelegacionId),
      elementosPeritados: (allData.elementosPeritados || []).filter((el) => (el.delegacionId || 1) === activeDelegacionId),
      personal: allData.personal.filter((p) => (p.delegacionId || 1) === activeDelegacionId),
      licencias: allData.licencias.filter((l) => (l.delegacionId || 1) === activeDelegacionId),
      personas: allData.personas || [],
      foliosNumerario: allData.foliosNumerario || [],
      recargos: [],
      charlas: [],
      moviles: [],
      reparaciones: [],
      dynamicCatalogs: allData.dynamicCatalogs,
      dynamicFields: allData.dynamicFields
    };
  }, [allData, activeDelegacionId]);

  // Access Guard: Ensure removed modules redirect safely and non-superusers cannot access unauthorized modules
  useEffect(() => {
    if (REMOVED_MODULE_IDS.includes(currentModule)) {
      setCurrentModule('dashboard');
      return;
    }
    if (currentUser && currentUser.rol !== 'superusuario') {
      if (currentModule === 'auditoria') {
        const allowed = currentUser.allowedModules || [];
        const fallback = allowed.includes('dashboard') ? 'dashboard' : allowed[0] || 'dashboard';
        setCurrentModule(fallback);
        return;
      }
      if (
        currentModule === 'usuarios' &&
        !currentUser.readOnly &&
        (currentUser.canChangeUserPasswords || currentUser.canManageUser2FA)
      ) {
        return;
      }
      const allowed = currentUser.allowedModules;
      if (Array.isArray(allowed) && allowed.length > 0) {
        const isStandardAllowed = allowed.includes(currentModule);
        const isCustomAllowed = navModulesConfig.some(
          (m) =>
            m.id === currentModule &&
            (allowed.includes(m.id) || (m.parentModuleId && allowed.includes(m.parentModuleId)))
        );
        if (!isStandardAllowed && !isCustomAllowed) {
          const fallback = allowed.includes('dashboard') ? 'dashboard' : allowed[0] || 'dashboard';
          setCurrentModule(fallback);
        }
      }
    }
  }, [currentUser, currentModule, navModulesConfig]);

  // Automatically tag wide data tables inside <main> with data-label attributes for horizontal-scroll-free mobile cards
  useEffect(() => {
    const root = mainRef.current;
    if (!root) return;

    const tagResponsiveTables = () => {
      const tables = root.querySelectorAll('table');
      tables.forEach((table) => {
        if (table.classList.contains('no-card-stack')) return;
        const headers = Array.from(table.querySelectorAll('thead th')).map((th) =>
          (th.textContent || '').replace(/\s+/g, ' ').trim()
        );
        if (headers.length < 4) return;
        table.classList.add('sispol-card-table');
        const rows = table.querySelectorAll('tbody tr');
        rows.forEach((tr) => {
          const cells = Array.from(tr.children).filter((el): el is HTMLElement => el.tagName === 'TD');
          cells.forEach((td, idx) => {
            if (td.hasAttribute('colspan')) return;
            const label = headers[idx] || '';
            if (label && td.getAttribute('data-label') !== label) {
              td.setAttribute('data-label', label);
            }
          });
        });
      });
    };

    tagResponsiveTables();
    const observer = new MutationObserver(() => {
      tagResponsiveTables();
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [currentUser, currentModule, isLoading]);

  // If user is not logged in, show official LoginView immediately (zero delay)
  if (!currentUser) {
    return <LoginView onLoginSuccess={handleLoginSuccess} delegaciones={delegaciones} />;
  }

  // Loading Screen only when logged in user data is syncing
  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-white space-y-3">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-semibold tracking-wide text-slate-300">
            Iniciando {institutionalConfig.systemName || 'S.I.S.D.I.F.'} (Policía de Formosa)...
          </span>
        </div>
      </div>
    );
  }

  const diasParaInfCfg = institutionalConfig?.diasParaInforme ?? 10;
  const diasAlertaCfg = institutionalConfig?.diasAlertaProximo ?? 3;

  const urgentExpedientesCount = filteredData.expedientes.filter((e) => {
    let custom: any = {};
    try {
      custom = e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {};
    } catch {}
    if (custom.condicionElevacion === 'Entregado' || e.estado === 'Elevado' || e.estado === 'Archivado') {
      return false;
    }
    const dl = getExpedienteDeadlineStatus(e, diasParaInfCfg, diasAlertaCfg);
    return dl.kind === 'overdue' || dl.kind === 'upcoming';
  }).length;

  const sinOficioCount = filteredData.expedientes.filter((e) => {
    try {
      return Boolean(JSON.parse(e.customFieldsJson).isFaltaOficio);
    } catch {
      return false;
    }
  }).length;

  const pendingElementosCount = (filteredData.elementosPeritados || []).filter((el) => {
    const est = el.estadoPericia || 'Pendiente';
    return est === 'Pendiente' || est === 'En Proceso';
  }).length;

  const pendingInformesCount = filteredData.expedientes.filter((e) => {
    let custom: any = {};
    try {
      custom = e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {};
    } catch {}
    const requiresInf = Boolean(
      custom.informeTecnicoNro ||
        custom.informeTecnicoSerie ||
        getInformeTecnicoSerie(e.tipoRequerimiento)
    );
    if (!requiresInf) return false;
    if (e.estado === 'Elevado' || e.estado === 'Archivado' || custom.condicionElevacion === 'Entregado') {
      return false;
    }
    return true;
  }).length;

  const counts = {
    tareas: 0,
    expedientes: urgentExpedientesCount,
    seguimiento_expedientes: 0,
    sin_oficio: sinOficioCount,
    elementos: pendingElementosCount,
    sala_secuestros: 0,
    informes_tecnicos: pendingInformesCount,
    notificaciones: unreadNotificationsCount,
    numerario: 0,
    ppi: 0,
    personal: 0
  };

  const perms = resolveUserPermissions(currentUser);
  const canDelete = perms.canDelete;
  const canAdminModules = perms.canAdminModules;
  const canQuickCreate = !perms.readOnly && perms.canCreate;
  const activeDelegacion = delegaciones.find((d) => d.id === activeDelegacionId);

  return (
    <PermissionsProvider user={currentUser}>
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200">
      {/* Top Header */}
      <Header
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarCollapsed={sidebarCollapsed}
        onToggleDesktopSidebar={() => {
          setSidebarCollapsed((prev) => {
            const next = !prev;
            try { localStorage.setItem('sispol_sidebar_collapsed', next ? '1' : '0'); } catch {}
            return next;
          });
        }}
        institutionalConfig={institutionalConfig}
        onOpenQuickNew={canQuickCreate ? () => setIsQuickNewOpen(true) : undefined}
        currentUser={currentUser}
        delegaciones={delegaciones}
        activeDelegacionId={activeDelegacionId}
        onOpenChangePassword={() => setIsChangePasswordOpen(true)}
        onOpenTwoFactor={() => setIsTwoFactorOpen(true)}
        onLogout={() => handleLogout('manual')}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
        onOpenModuleAdmin={canAdminModules ? () => setIsModuleAdminOpen(true) : undefined}
        unreadNotificationsCount={unreadNotificationsCount}
        onOpenNotifications={() => setCurrentModule('notificaciones')}
      />

      <div className="flex-1 flex flex-row w-full max-w-full min-w-0 overflow-x-hidden">
        {/* Navigation Sidebar */}
        <Sidebar
          currentModule={currentModule}
          onSelectModule={(mod) => {
            if (mod === 'modulos') {
              if (canAdminModules) {
                setIsModuleAdminOpen(true);
              }
            } else {
              setCurrentModule(mod);
            }
          }}
          isOpen={sidebarOpen}
          desktopCollapsed={sidebarCollapsed}
          onClose={() => setSidebarOpen(false)}
          institutionalConfig={institutionalConfig}
          currentUser={currentUser}
          activeDelegacion={activeDelegacion}
          navModulesConfig={navModulesConfig}
          onReorderModules={handleSaveNavModules}
          onOpenModuleAdmin={canAdminModules ? () => setIsModuleAdminOpen(true) : undefined}
          counts={counts}
        />

        {/* Main Content Area */}
        <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden sispol-main p-3 sm:p-5 lg:p-7 max-w-[1600px] mx-auto w-full">
          {currentModule === 'dashboard' && (
            <ExecutiveDashboard
              expedientes={filteredData.expedientes}
              elementosPeritados={filteredData.elementosPeritados || []}
              personalList={filteredData.personal}
              catalogs={filteredData.dynamicCatalogs}
              institutionalConfig={institutionalConfig}
              selectedYear={selectedYear}
              onSelectYear={setSelectedYear}
              onNavigate={(mod) => setCurrentModule(mod)}
            />
          )}

          {currentModule === 'tareas' && (
            <TareasRealizadasModule
              expedientes={filteredData.expedientes}
              elementosPeritados={filteredData.elementosPeritados || []}
              folios={foliosList}
              personalList={filteredData.personal}
              catalogs={filteredData.dynamicCatalogs}
              institutionalConfig={institutionalConfig}
              currentUser={currentUser}
              onNavigate={(mod) => setCurrentModule(mod)}
            />
          )}

          {currentModule === 'expedientes' && (
            <ExpedientesModule
              expedientes={filteredData.expedientes}
              elementosPeritados={filteredData.elementosPeritados || []}
              catalogs={filteredData.dynamicCatalogs}
              personalList={filteredData.personal}
              institutionalConfig={institutionalConfig}
              delegacionId={activeDelegacionId}
              onNavigate={(mod) => setCurrentModule(mod)}
              onRefresh={refreshData}
              canDelete={canDelete}
            />
          )}

          {currentModule === 'seguimiento_expedientes' && (
            <SeguimientoExpedientesModule
              expedientes={filteredData.expedientes}
              elementosPeritados={filteredData.elementosPeritados || []}
              personalList={filteredData.personal}
              catalogs={filteredData.dynamicCatalogs}
              institutionalConfig={institutionalConfig}
              onNavigate={(mod) => setCurrentModule(mod)}
              onRefresh={refreshData}
            />
          )}

          {currentModule === 'sin_oficio' && (
            <ExpedientesModule
              mode="sin_oficio"
              expedientes={filteredData.expedientes}
              elementosPeritados={filteredData.elementosPeritados || []}
              catalogs={filteredData.dynamicCatalogs}
              personalList={filteredData.personal}
              institutionalConfig={institutionalConfig}
              delegacionId={activeDelegacionId}
              onNavigate={(mod) => setCurrentModule(mod)}
              onRefresh={refreshData}
              canDelete={canDelete}
            />
          )}

          {currentModule === 'elementos' && (
            <ElementosPeritadosModule
              elementos={filteredData.elementosPeritados || []}
              expedientes={filteredData.expedientes}
              personalList={filteredData.personal}
              catalogs={filteredData.dynamicCatalogs}
              institutionalConfig={institutionalConfig}
              currentUser={currentUser}
              delegacionId={activeDelegacionId}
              onRefresh={refreshData}
              onNavigate={(mod) => setCurrentModule(mod)}
            />
          )}

          {currentModule === 'sala_secuestros' && (
            <SalaSecuestrosModule
              elementos={filteredData.elementosPeritados || []}
              expedientes={filteredData.expedientes}
              catalogs={filteredData.dynamicCatalogs}
              institutionalConfig={institutionalConfig}
              currentUser={currentUser}
              delegacionId={activeDelegacionId}
              onRefresh={refreshData}
              onNavigate={(mod) => setCurrentModule(mod)}
            />
          )}

          {currentModule === 'informes_tecnicos' && (
            <InformesTecnicosModule
              expedientes={filteredData.expedientes}
              elementosPeritados={filteredData.elementosPeritados || []}
              personalList={filteredData.personal}
              catalogs={filteredData.dynamicCatalogs}
              institutionalConfig={institutionalConfig}
              currentUser={currentUser}
              onRefresh={refreshData}
              onNavigate={(mod) => setCurrentModule(mod)}
            />
          )}

          {currentModule === 'notificaciones' && (
            <NotificacionesModule
              currentUser={currentUser}
              expedientes={filteredData.expedientes}
              elementosPeritados={filteredData.elementosPeritados || []}
              onRefresh={refreshData}
              onNavigate={(mod) => setCurrentModule(mod)}
            />
          )}

          {currentModule === 'calendario' && (
            <CalendarioModule
              expedientes={filteredData.expedientes}
              elementosPeritados={filteredData.elementosPeritados || []}
              personalList={filteredData.personal}
              institutionalConfig={institutionalConfig}
              onNavigate={(mod) => setCurrentModule(mod)}
            />
          )}

          {currentModule === 'numerario' && (
            <NumerarioModule
              currentUser={currentUser}
              delegacionId={activeDelegacionId}
              institutionalConfig={institutionalConfig}
              canDelete={canDelete}
            />
          )}

          {currentModule === 'ppi' && (
            <PpiModule
              expedientes={filteredData.expedientes}
              personalList={filteredData.personal}
              catalogs={filteredData.dynamicCatalogs}
              institutionalConfig={institutionalConfig}
              delegacionId={activeDelegacionId}
              onNavigate={(mod) => setCurrentModule(mod)}
              onRefresh={refreshData}
            />
          )}

          {currentModule === 'personal' && (
            <PersonalModule
              personalList={filteredData.personal}
              expedientes={filteredData.expedientes}
              catalogs={filteredData.dynamicCatalogs}
              institutionalConfig={institutionalConfig}
              delegacionId={activeDelegacionId}
              onNavigate={(mod) => setCurrentModule(mod)}
              onRefresh={refreshData}
              onNavigateToPpi={() => setCurrentModule('ppi')}
            />
          )}

          {currentModule === 'membrete' && (
            <MembreteEditorModule
              institutionalConfig={institutionalConfig}
              onRefresh={refreshData}
            />
          )}

          {currentModule === 'catalogos' && (
            <CatalogsModule
              catalogs={filteredData.dynamicCatalogs}
              institutionalConfig={institutionalConfig}
              delegacionId={activeDelegacionId}
              onNavigate={(mod) => setCurrentModule(mod)}
              onRefresh={refreshData}
            />
          )}

          {currentModule === 'respaldos' && (
            <BackupModule
              backupData={filteredData}
              onRefresh={refreshData}
            />
          )}

          {(currentModule === 'usuarios' || currentModule === 'roles') && (
            <UsersManagementModule
              currentUser={currentUser}
              delegaciones={delegaciones}
              onRefresh={refreshData}
              initialTab={currentModule === 'roles' ? 'roles' : 'users'}
            />
          )}

          {currentModule === 'auditoria' && currentUser.rol === 'superusuario' && (
            <AuditoriaModule
              currentUser={currentUser}
              delegaciones={delegaciones}
            />
          )}

          {/* Custom Module / Folder View fallback */}
          {[
            'dashboard',
            'tareas',
            'expedientes',
            'seguimiento_expedientes',
            'sin_oficio',
            'elementos',
            'sala_secuestros',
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
            'auditoria'
          ].includes(currentModule) === false && (
            <CustomModuleView
              currentModuleId={currentModule}
              navModulesConfig={navModulesConfig}
              currentUser={currentUser}
              delegacionId={activeDelegacionId}
              institutionalConfig={institutionalConfig}
              onNavigate={(mod) => setCurrentModule(mod)}
              onOpenModuleAdmin={() => setIsModuleAdminOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Global Quick Add Expediente Modal */}
      {canQuickCreate && (
        <ExpedienteFormModal
          isOpen={isQuickNewOpen}
          onClose={() => setIsQuickNewOpen(false)}
          onSave={handleSaveQuickExpediente}
          catalogs={filteredData.dynamicCatalogs}
          personalList={filteredData.personal}
          delegacionId={activeDelegacionId}
          existingExpedientes={filteredData.expedientes}
          institutionalConfig={institutionalConfig}
        />
      )}

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        currentUser={currentUser}
        onPasswordChanged={(updated) => setCurrentUser(updated)}
      />

      {/* Two-Factor Google Authenticator & Trusted Devices Modal */}
      <TwoFactorSettingsModal
        isOpen={isTwoFactorOpen}
        onClose={() => setIsTwoFactorOpen(false)}
        currentUser={currentUser}
        onUserUpdated={(updated) => setCurrentUser(updated)}
      />

      {/* Module Order & Submodules Manager Modal */}
      {canAdminModules && (
        <ModuleOrderManagerModal
          isOpen={isModuleAdminOpen}
          onClose={() => setIsModuleAdminOpen(false)}
          onSaveModules={handleSaveNavModules}
          currentModules={navModulesConfig}
          isSuperuser={currentUser.rol === 'superusuario'}
        />
      )}

      {/* Idle Session Timeout Warning Banner */}
      {idleWarningSeconds !== null && (
        <div className="fixed bottom-4 left-4 z-50 max-w-md w-[calc(100%-2rem)] bg-slate-900 border-2 border-amber-500 text-white rounded-2xl p-4 shadow-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="text-xs">
              <div className="font-bold text-amber-300">Sesión próxima a expirar por inactividad</div>
              <div className="text-slate-300">
                Cierre automático en <span className="font-mono font-bold text-white">{idleWarningSeconds}s</span>.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              lastActivityRef.current = Date.now();
              setIdleWarningSeconds(null);
              apiFetch('/api/auth/me').catch(() => {});
            }}
            className="px-3 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl shrink-0"
          >
            Continuar sesión
          </button>
        </div>
      )}

      {/* PWA / Cross-platform Offline Status Indicator */}
      <OfflineIndicator />
    </div>
    </PermissionsProvider>
  );
}
