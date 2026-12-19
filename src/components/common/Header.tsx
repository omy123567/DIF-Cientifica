import React, { useState, useEffect } from 'react';
import {
  Menu,
  Clock,
  Building2,
  ChevronDown,
  LogOut,
  KeyRound,
  SlidersHorizontal,
  Plus,
  Printer,
  RefreshCw,
  Smartphone,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Bell
} from 'lucide-react';
import { InstitutionalConfig, SisPolUser, SisPolDelegacion } from '../../types/sgp';
import { syncWithServer } from '../../db/dexieDb';
import { resolveUserPermissions } from '../../context/PermissionsContext';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

interface HeaderProps {
  onToggleSidebar: () => void;
  sidebarCollapsed?: boolean;
  onToggleDesktopSidebar?: () => void;
  institutionalConfig: InstitutionalConfig;
  onOpenQuickNew?: () => void;
  currentUser: SisPolUser;
  delegaciones: SisPolDelegacion[];
  activeDelegacionId: number;
  onOpenChangePassword: () => void;
  onOpenTwoFactor?: () => void;
  onLogout: () => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenModuleAdmin?: () => void;
  unreadNotificationsCount?: number;
  onOpenNotifications?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onToggleSidebar,
  sidebarCollapsed = false,
  onToggleDesktopSidebar,
  institutionalConfig,
  onOpenQuickNew,
  currentUser,
  delegaciones,
  activeDelegacionId,
  onOpenChangePassword,
  onOpenTwoFactor,
  onLogout,
  isDarkMode,
  onToggleDarkMode,
  onOpenModuleAdmin,
  unreadNotificationsCount = 0,
  onOpenNotifications
}) => {
  const [currentDateTime, setCurrentDateTime] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const dateStr = now.toLocaleDateString('es-AR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
      const timeStr = now.toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      setCurrentDateTime(`${dateStr} • ${timeStr}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Periodic health check and auto-sync
  useEffect(() => {
    let isMounted = true;
    const checkServer = async () => {
      try {
        const res = await fetch('/api/health');
        if (isMounted) {
          setIsOnline(res.ok);
        }
      } catch {
        if (isMounted) {
          setIsOnline(false);
        }
      }
    };

    checkServer();
    const serverInterval = setInterval(checkServer, 15000);
    return () => {
      isMounted = false;
      clearInterval(serverInterval);
    };
  }, []);

  const handleManualSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const ok = await syncWithServer();
      setIsOnline(ok);
      setLastSyncTime(new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }));
    } catch {
      setIsOnline(false);
    } finally {
      setTimeout(() => setIsSyncing(false), 800);
    }
  };

  const activeDel = delegaciones.find((d) => d.id === activeDelegacionId);
  const perms = resolveUserPermissions(currentUser);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-6 py-2.5 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 text-white shadow-xs max-w-full">
      {/* Zone 1: Wordmark & Division Title */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
        <button
          onClick={onToggleSidebar}
          className="lg:hidden p-1.5 sm:p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          aria-label="Abrir menú"
        >
          <Menu className="w-5 h-5" />
        </button>

        {onToggleDesktopSidebar && (
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            className="hidden lg:inline-flex p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
            title={sidebarCollapsed ? 'Mostrar barra lateral de módulos' : 'Ocultar barra lateral para ampliar pantalla'}
            aria-label={sidebarCollapsed ? 'Mostrar menú lateral' : 'Ocultar menú lateral'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
          </button>
        )}

        <div className="flex items-center gap-2 min-w-0">
          <img
            src={institutionalConfig.logoDataUrl || '/assets/aistudio/DIF-nuevo_5b9e9f84.png'}
            alt="Escudo S.I.S.D.I.F. - División Informática Forense"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover ring-2 ring-blue-500/40 bg-slate-950 shrink-0"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/assets/aistudio/DIF-nuevo_5b9e9f84.png';
            }}
          />
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="text-xs sm:text-sm font-black tracking-tight text-white truncate">
                {institutionalConfig.systemName || 'S.I.S.D.I.F.'}
              </span>
              <span className="hidden sm:inline-block text-[10px] px-2 py-0.2 rounded-full font-bold bg-blue-600/30 text-blue-300 border border-blue-500/30 shrink-0">
                {activeDel?.codigo || 'D.I.F.'}
              </span>
            </div>
            <span className="text-[9px] sm:text-[10px] text-slate-300 font-semibold truncate max-w-[160px] sm:max-w-md md:max-w-sm lg:max-w-md">
              POLICÍA DE LA PROVINCIA DE FORMOSA - DIVISIÓN INFORMÁTICA FORENSE
            </span>
          </div>
        </div>
      </div>

      {/* Zone 2: Date & Time + Division Label */}
      <div className="hidden xl:flex flex-col items-center justify-center text-center shrink-0">
        <div className="flex items-center gap-1.5 text-xs text-blue-300 font-medium">
          <Clock className="w-3.5 h-3.5 text-blue-400" />
          <span className="font-mono tracking-tight capitalize">{currentDateTime}</span>
        </div>
        <div className="flex items-center gap-1.5 mt-0.5">
          <Building2 className="w-3 h-3 text-slate-400" />
          <span className="text-[11px] font-semibold text-slate-300 bg-slate-800/60 px-2 py-0.5 rounded border border-slate-700">
            División Informática Forense • Dirección General Policía Científica
          </span>
        </div>
      </div>

      {/* Zone 3: Online Status, Actions, Dark Mode & User Profile */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Real-time Online / Sync Indicator */}
        <button
          onClick={handleManualSync}
          disabled={isSyncing}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
            isOnline
              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/80 hover:bg-emerald-900/50'
              : 'bg-amber-950/60 text-amber-300 border-amber-800/80 hover:bg-amber-900/50'
          }`}
          title={
            isOnline
              ? `Sistema Online conectado a BD Central SQLite. Clic para forzar sincronización manual.${lastSyncTime ? ` (Última: ${lastSyncTime})` : ''}`
              : 'Modo Local Offline. Servidor no alcanzable momentáneamente. Clic para reintentar sincronizar.'
          }
        >
          <span className="relative flex h-2 w-2">
            {isOnline && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            )}
            <span
              className={`relative inline-flex rounded-full h-2 w-2 ${
                isOnline ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            ></span>
          </span>
          <span className="hidden sm:inline text-[11px] font-bold">
            {isOnline ? 'En Línea (Central)' : 'Modo Local'}
          </span>
          <RefreshCw
            className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-white' : isOnline ? 'text-emerald-400' : 'text-amber-400'}`}
          />
        </button>

        {/* Dark/Light mode toggle */}
        <button
          onClick={onToggleDarkMode}
          className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors border border-slate-700/60"
          title={isDarkMode ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
        >
          {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-300" />}
        </button>

        {/* Notifications Bell (badge shown ONLY when unread > 0) */}
        {onOpenNotifications && (
          <button
            type="button"
            onClick={onOpenNotifications}
            className="relative p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors border border-slate-700/60"
            title={
              unreadNotificationsCount > 0
                ? `Notificaciones y Avisos (${unreadNotificationsCount} sin leer)`
                : 'Notificaciones y Avisos'
            }
            aria-label="Abrir Notificaciones y Avisos"
          >
            <Bell className={`w-4 h-4 ${unreadNotificationsCount > 0 ? 'text-amber-400' : 'text-slate-300'}`} />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black font-mono tabular-nums flex items-center justify-center ring-2 ring-slate-900">
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            )}
          </button>
        )}

        {/* PWA Multi-Platform Install Button */}
        <PWAInstallButton />

        {/* Quick Admin Modules Button */}
        {perms.canAdminModules && onOpenModuleAdmin && (
          <button
            onClick={onOpenModuleAdmin}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-amber-300 bg-amber-950/40 hover:bg-amber-900/60 border border-amber-600/40 rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0"
            title="Personalizar orden, nombres y carpetas de módulos"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
            <span>Personalizar Módulos</span>
          </button>
        )}

        {/* Quick New Case */}
        {onOpenQuickNew && (
          <button
            onClick={onOpenQuickNew}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Carga</span>
          </button>
        )}

        {/* User Profile dropdown */}
        <div className="relative">
          <button
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            className="flex items-center gap-2 p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-xs transition-all"
          >
            <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center font-bold text-white text-[11px]">
              {currentUser.nombreApellido?.charAt(0) || 'U'}
            </div>
            <div className="hidden sm:flex flex-col text-left">
              <span className="font-bold text-white leading-tight truncate max-w-[110px]">
                {currentUser.nombreApellido}
              </span>
              <span className="text-[9px] font-mono text-blue-300 leading-tight">
                {currentUser.rol}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {userMenuOpen && (
            <div
              className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-800 rounded-2xl p-2 shadow-2xl z-50 text-xs space-y-1"
              onClick={() => setUserMenuOpen(false)}
            >
              <div className="p-2.5 border-b border-slate-800">
                <div className="font-bold text-white text-xs">{currentUser.nombreApellido}</div>
                <div className="text-[11px] text-slate-400 truncate">{currentUser.email}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold px-2 py-0.2 rounded-full bg-blue-600/30 text-blue-400 border border-blue-500/30">
                    Rol: {currentUser.rol}
                  </span>
                  {perms.readOnly ? (
                    <span className="text-[9px] text-amber-300 font-semibold">• Solo Lectura</span>
                  ) : (
                    <>
                      {perms.canCreate && <span className="text-[9px] text-emerald-400 font-semibold">• Carga</span>}
                      {perms.canEdit && <span className="text-[9px] text-sky-400 font-semibold">• Edición</span>}
                      {perms.canDelete && <span className="text-[9px] text-rose-400 font-semibold">• Borrado</span>}
                    </>
                  )}
                </div>

              </div>

              {/* Action: Change Password */}
              <button
                onClick={onOpenChangePassword}
                className="w-full flex items-center gap-2 px-3 py-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors text-left"
              >
                <KeyRound className="w-4 h-4 text-blue-400" />
                <span>Cambiar Mi Contraseña</span>
              </button>

              {/* Action: 2FA Google Authenticator & Trusted Devices */}
              {onOpenTwoFactor && (
                <button
                  onClick={onOpenTwoFactor}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors text-left"
                >
                  <span className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-400" />
                    <span>Google Authenticator (2FA)</span>
                  </span>
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                      currentUser.totpEnabled
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {currentUser.totpEnabled ? 'Activo' : 'Inactivo'}
                  </span>
                </button>
              )}

              {/* Action: Admin Modules if authorized */}
              {perms.canAdminModules && onOpenModuleAdmin && (
                <button
                  onClick={onOpenModuleAdmin}
                  className="w-full flex items-center gap-2 px-3 py-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors text-left"
                >
                  <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                  <span>Personalizar Módulos y Carpetas</span>
                </button>
              )}

              {/* Action: Print */}
              <button
                onClick={() => window.print()}
                className="w-full flex items-center gap-2 px-3 py-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors text-left"
              >
                <Printer className="w-4 h-4 text-slate-400" />
                <span>Imprimir Pantalla</span>
              </button>

              {/* Action: Logout */}
              <div className="pt-1 border-t border-slate-800">
                <button
                  onClick={onLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 text-red-400 hover:text-red-300 hover:bg-red-950/40 rounded-xl transition-colors text-left font-bold"
                >
                  <LogOut className="w-4 h-4 text-red-400" />
                  <span>Cerrar Sesión</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
