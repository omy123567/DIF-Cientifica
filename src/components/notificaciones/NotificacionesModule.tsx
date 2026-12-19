import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  XCircle,
  Plus,
  Trash2,
  ExternalLink,
  UserCheck,
  Send,
  Search,
  RefreshCw,
  Mail,
  MailOpen,
  X,
  AlertTriangle,
  MoreVertical,
  ShieldAlert,
  Archive,
  FileCheck2
} from 'lucide-react';
import {
  NotificacionSistema,
  TipoNotificacion,
  PrioridadNotificacion,
  DirectoryUser,
  ElementoPeritado,
  Expediente,
  SisPolUser
} from '../../types/sgp';
import { sgpManager } from '../../db/dexieDb';
import {
  NOTIFICACION_TIPO_META,
  PRIORIDAD_NOTIFICACION_META,
  normalizeCustodiaEstado
} from '../../utils/custodiaHelper';
import { ConfirmDialog } from '../common/ConfirmDialog';
import {
  useViewModePagination,
  ViewModeToolbar,
  PaginationFooter
} from '../common/ViewModePagination';

interface NotificacionesModuleProps {
  currentUser: SisPolUser;
  expedientes: Expediente[];
  elementosPeritados: ElementoPeritado[];
  onRefresh: () => void;
  onNavigate?: (module: string) => void;
}

type FilterTab = 'TODAS' | 'NO_LEIDAS' | 'DESIGNACIONES' | 'CUSTODIA' | 'AVISOS';

const CUSTODIA_NOTIF_TYPES: TipoNotificacion[] = [
  'CUSTODIA_RECEPCION',
  'CUSTODIA_TRANSFERENCIA',
  'CUSTODIA_ACEPTADA',
  'CUSTODIA_RECHAZADA',
  'CUSTODIA_DEPOSITO'
];

function formatDateTime(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function parseElementoIds(raw?: string | number[]): number[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
    }
  } catch {
    return [];
  }
  return [];
}

export const NotificacionesModule: React.FC<NotificacionesModuleProps> = ({
  currentUser,
  expedientes,
  elementosPeritados,
  onRefresh,
  onNavigate
}) => {
  const isAdminOrSuper =
    currentUser.rol === 'superusuario' || currentUser.rol === 'Administrador';
  const canManageCustodiaOverride =
    isAdminOrSuper || currentUser.rol === 'Jefe de Turno';

  const [items, setItems] = useState<NotificacionSistema[]>([]);
  const [loading, setLoading] = useState(true);
  const [scopeAll, setScopeAll] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>('TODAS');
  const [searchTerm, setSearchTerm] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Create modal
  const [isNewOpen, setIsNewOpen] = useState(false);
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
  const [newRecipientId, setNewRecipientId] = useState<string>('ALL');
  const [newTipo, setNewTipo] = useState<TipoNotificacion>('AVISO_GENERAL');
  const [newPrioridad, setNewPrioridad] = useState<PrioridadNotificacion>('NORMAL');
  const [newTitulo, setNewTitulo] = useState('');
  const [newMensaje, setNewMensaje] = useState('');
  const [newModuloDestino, setNewModuloDestino] = useState('notificaciones');
  const [sendingNew, setSendingNew] = useState(false);
  const [newError, setNewError] = useState<string | null>(null);

  // Delete confirm
  const [confirmDelete, setConfirmDelete] = useState<NotificacionSistema | null>(null);

  // Right-click context menu
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    notif: NotificacionSistema;
  } | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await sgpManager.getNotificaciones(isAdminOrSuper && scopeAll);
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  }, [isAdminOrSuper, scopeAll]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    const handler = () => {
      loadNotifications();
    };
    window.addEventListener('sispol:notificaciones-updated', handler);
    return () => window.removeEventListener('sispol:notificaciones-updated', handler);
  }, [loadNotifications]);

  useEffect(() => {
    if (!isNewOpen) return;
    let active = true;
    sgpManager.getUsersDirectory().then((list) => {
      if (active) setDirectoryUsers(list);
    });
    return () => {
      active = false;
    };
  }, [isNewOpen]);

  useEffect(() => {
    if (!contextMenu) return;
    const onDown = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    const onScroll = () => setContextMenu(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [contextMenu]);

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setFeedback({ kind, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  // Resolve linked elements for each notification
  const getLinkedElementos = useCallback(
    (n: NotificacionSistema): ElementoPeritado[] => {
      const ids = parseElementoIds(n.elementoIdsJson);
      if (ids.length > 0) {
        return elementosPeritados.filter((el) => el.id && ids.includes(Number(el.id)));
      }
      if (n.expedienteId) {
        return elementosPeritados.filter((el) => Number(el.expedienteId) === Number(n.expedienteId));
      }
      if (n.informeTecnicoNro) {
        return elementosPeritados.filter(
          (el) => (el.informeTecnicoNro || '').trim() === n.informeTecnicoNro!.trim()
        );
      }
      return [];
    },
    [elementosPeritados]
  );

  // KPIs
  const kpis = useMemo(() => {
    const sinLeer = items.filter((n) => !n.leida).length;
    const designaciones = items.filter((n) => n.tipo === 'DESIGNACION_INFORME').length;
    const custodiaPendiente = items.filter((n) => {
      if (!CUSTODIA_NOTIF_TYPES.includes(n.tipo)) return false;
      const linked = getLinkedElementos(n);
      return linked.some((el) => {
        const st = normalizeCustodiaEstado(el.custodiaEstado);
        return st === 'EN_ESPERA_RECEPCION' || st === 'TRANSFERIDO_PENDIENTE';
      });
    }).length;
    const avisosGenerales = items.filter((n) => n.tipo === 'AVISO_GENERAL').length;
    return { sinLeer, designaciones, custodiaPendiente, avisosGenerales };
  }, [items, getLinkedElementos]);

  // Filtered notifications
  const filteredItems = useMemo(() => {
    return items.filter((n) => {
      if (activeTab === 'NO_LEIDAS' && n.leida) return false;
      if (activeTab === 'DESIGNACIONES' && n.tipo !== 'DESIGNACION_INFORME') return false;
      if (activeTab === 'CUSTODIA' && !CUSTODIA_NOTIF_TYPES.includes(n.tipo)) return false;
      if (activeTab === 'AVISOS' && n.tipo !== 'AVISO_GENERAL') return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const hay = [
          n.titulo,
          n.mensaje,
          n.informeTecnicoNro,
          n.usuarioNombre,
          n.creadoPorNombre
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [items, activeTab, searchTerm]);

  const viewPager = useViewModePagination('notificaciones', filteredItems, {
    defaultViewMode: 'lista',
    defaultPageSize: 20
  });

  const openContextMenuAt = (e: React.MouseEvent, notif: NotificacionSistema) => {
    e.preventDefault();
    e.stopPropagation();
    const w = 240;
    const h = 230;
    const x = Math.min(e.clientX, Math.max(8, window.innerWidth - w - 12));
    const y = Math.min(e.clientY, Math.max(8, window.innerHeight - h - 12));
    setContextMenu({ x, y, notif });
  };

  const handleToggleRead = async (n: NotificacionSistema) => {
    if (!n.id) return;
    try {
      await sgpManager.markNotificacionRead(n.id, !n.leida);
      setItems((prev) =>
        prev.map((it) => (it.id === n.id ? { ...it, leida: !n.leida } : it))
      );
    } catch (err: any) {
      showToast('err', err?.message || 'No se pudo actualizar la notificación.');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await sgpManager.markAllNotificacionesRead();
      setItems((prev) => prev.map((it) => ({ ...it, leida: true })));
      showToast('ok', 'Todas las notificaciones fueron marcadas como leídas.');
    } catch (err: any) {
      showToast('err', err?.message || 'No se pudieron marcar como leídas.');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete?.id) return;
    try {
      await sgpManager.deleteNotificacion(confirmDelete.id);
      setItems((prev) => prev.filter((it) => it.id !== confirmDelete.id));
      showToast('ok', 'Notificación eliminada.');
    } catch (err: any) {
      showToast('err', err?.message || 'No se pudo eliminar la notificación.');
    } finally {
      setConfirmDelete(null);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewError(null);
    if (!newTitulo.trim() || !newMensaje.trim()) {
      setNewError('Complete el título y el mensaje del aviso.');
      return;
    }
    setSendingNew(true);
    try {
      const recipient =
        newRecipientId === 'ALL'
          ? null
          : directoryUsers.find((u) => String(u.id) === String(newRecipientId)) || null;
      await sgpManager.createNotificacion({
        userId: recipient ? recipient.id : null,
        usuarioNombre: recipient ? recipient.nombreApellido : 'Todos los usuarios',
        tipo: newTipo,
        prioridad: newPrioridad,
        titulo: newTitulo.trim(),
        mensaje: newMensaje.trim(),
        moduloDestino: newModuloDestino,
        delegacionId: currentUser.delegacionId || 1
      });
      setIsNewOpen(false);
      setNewTitulo('');
      setNewMensaje('');
      setNewRecipientId('ALL');
      setNewPrioridad('NORMAL');
      setNewTipo('AVISO_GENERAL');
      setNewModuloDestino('notificaciones');
      showToast('ok', 'Aviso enviado correctamente.');
      await loadNotifications();
    } catch (err: any) {
      setNewError(err?.message || 'Error al enviar el aviso.');
    } finally {
      setSendingNew(false);
    }
  };

  const getPendingForUser = (n: NotificacionSistema): ElementoPeritado[] => {
    const linked = getLinkedElementos(n);
    return linked.filter((el) => {
      const st = normalizeCustodiaEstado(el.custodiaEstado);
      const isPending = st === 'EN_ESPERA_RECEPCION' || st === 'TRANSFERIDO_PENDIENTE';
      if (!isPending) return false;
      if (canManageCustodiaOverride) return true;
      return Boolean(currentUser.id) && Number(el.custodiaPendienteParaUserId) === Number(currentUser.id);
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400">
            <BellRing className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
              Notificaciones y Avisos
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Designaciones de informes técnicos, recepciones pendientes, transferencias de elementos y avisos de la división.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadNotifications()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>

          {kpis.sinLeer > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Marcar todas leídas</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setNewError(null);
              setIsNewOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Aviso</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between px-4 py-2.5 rounded-xl border text-xs font-semibold ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('NO_LEIDAS')}
          className={`text-left p-4 rounded-2xl border transition-all bg-white dark:bg-slate-900 ${
            activeTab === 'NO_LEIDAS'
              ? 'border-blue-500 ring-2 ring-blue-500/20'
              : 'border-slate-200 dark:border-slate-800 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Sin Leer</span>
            <Bell className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.sinLeer}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('DESIGNACIONES')}
          className={`text-left p-4 rounded-2xl border transition-all bg-white dark:bg-slate-900 ${
            activeTab === 'DESIGNACIONES'
              ? 'border-indigo-500 ring-2 ring-indigo-500/20'
              : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Designaciones</span>
            <FileCheck2 className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.designaciones}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('CUSTODIA')}
          className={`text-left p-4 rounded-2xl border transition-all bg-white dark:bg-slate-900 ${
            activeTab === 'CUSTODIA'
              ? 'border-amber-500 ring-2 ring-amber-500/20'
              : 'border-slate-200 dark:border-slate-800 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Custodia Pendiente</span>
            <Archive className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.custodiaPendiente}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('AVISOS')}
          className={`text-left p-4 rounded-2xl border transition-all bg-white dark:bg-slate-900 ${
            activeTab === 'AVISOS'
              ? 'border-slate-500 ring-2 ring-slate-500/20'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Avisos Generales</span>
            <ShieldAlert className="w-4 h-4 text-slate-500" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.avisosGenerales}
          </div>
        </button>
      </div>

      {/* Filters & Scope Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'TODAS', label: 'Todas' },
              { id: 'NO_LEIDAS', label: 'No leídas' },
              { id: 'DESIGNACIONES', label: 'Designaciones' },
              { id: 'CUSTODIA', label: 'Custodia' },
              { id: 'AVISOS', label: 'Avisos Generales' }
            ] as { id: FilterTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdminOrSuper && (
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 text-[11px] font-bold text-amber-800 dark:text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={scopeAll}
                onChange={(e) => setScopeAll(e.target.checked)}
                className="rounded border-amber-400 text-amber-600"
              />
              <span>Ver todas (Admin)</span>
            </label>
          )}

          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar título, informe, usuario..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </div>

      {/* View Mode & Pagination Toolbar */}
      <ViewModeToolbar
        viewMode={viewPager.viewMode}
        onChangeViewMode={viewPager.setViewMode}
        pageSize={viewPager.pageSize}
        onChangePageSize={viewPager.setPageSize}
        totalItems={viewPager.totalItems}
        startIndex={viewPager.startIndex}
        endIndex={viewPager.endIndex}
      />

      {/* Notifications View */}
      {loading && items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-500">
          Cargando notificaciones y avisos...
        </div>
      ) : viewPager.paginatedItems.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-2">
          <CheckCircle2 className="w-9 h-9 mx-auto text-emerald-500/70" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No hay notificaciones en esta vista
          </p>
          <p className="text-xs text-slate-500">
            Cuando se designe personal a un Informe Técnico o se transfieran elementos secuestrados aparecerán aquí.
          </p>
        </div>
      ) : viewPager.viewMode === 'tabla' || viewPager.viewMode === 'compacta' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className={`w-full text-left border-collapse ${viewPager.viewMode === 'compacta' ? 'text-[11px]' : 'text-xs'}`}>
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3">Título / Mensaje</th>
                  <th className="py-2.5 px-3">Inf. Técnico</th>
                  <th className="py-2.5 px-3">Fecha</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {viewPager.paginatedItems.map((n) => {
                  const tipoMeta = NOTIFICACION_TIPO_META[n.tipo] || NOTIFICACION_TIPO_META.AVISO_GENERAL;
                  const cellPad = viewPager.viewMode === 'compacta' ? 'py-1.5 px-2.5' : 'py-2.5 px-3';
                  return (
                    <tr
                      key={n.id}
                      onContextMenu={(e) => openContextMenuAt(e, n)}
                      className={`${tipoMeta.borderClass} ${!n.leida ? 'bg-indigo-50/30 dark:bg-indigo-950/15' : ''} hover:bg-slate-50 dark:hover:bg-slate-800/40`}
                    >
                      <td className={`${cellPad} whitespace-nowrap`}>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${tipoMeta.badgeClass}`}>
                          {tipoMeta.label}
                        </span>
                      </td>
                      <td className={`${cellPad} max-w-md`}>
                        <div className={`${!n.leida ? 'font-black' : 'font-semibold'} text-slate-900 dark:text-white truncate`}>
                          {n.titulo}
                        </div>
                        {viewPager.viewMode !== 'compacta' && (
                          <div className="text-[11px] text-slate-500 truncate">{n.mensaje}</div>
                        )}
                      </td>
                      <td className={`${cellPad} font-mono whitespace-nowrap`}>{n.informeTecnicoNro || '-'}</td>
                      <td className={`${cellPad} font-mono text-[11px] whitespace-nowrap`}>{formatDateTime(n.createdAt)}</td>
                      <td className={`${cellPad} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-1">
                          {onNavigate && n.moduloDestino && n.moduloDestino !== 'notificaciones' && (
                            <button
                              type="button"
                              onClick={() => onNavigate(n.moduloDestino!)}
                              className="p-1 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                              title="Ir al módulo"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button type="button" onClick={() => handleToggleRead(n)} className="p-1 rounded-lg text-slate-500 hover:text-blue-600" title={n.leida ? 'Marcar no leída' : 'Marcar leída'}>
                            {n.leida ? <Mail className="w-3.5 h-3.5" /> : <MailOpen className="w-3.5 h-3.5" />}
                          </button>
                          <button type="button" onClick={() => setConfirmDelete(n)} className="p-1 rounded-lg text-slate-500 hover:text-rose-600" title="Eliminar">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      <div className={viewPager.viewMode === 'cuadricula' ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3' : 'space-y-2.5'}>
        {viewPager.paginatedItems.map((n) => {
            const tipoMeta = NOTIFICACION_TIPO_META[n.tipo] || NOTIFICACION_TIPO_META.AVISO_GENERAL;
            const prioMeta = PRIORIDAD_NOTIFICACION_META[n.prioridad] || PRIORIDAD_NOTIFICACION_META.NORMAL;
            const pendingEls = getPendingForUser(n);
            const linkedExp = n.expedienteId
              ? expedientes.find((ex) => Number(ex.id) === Number(n.expedienteId))
              : undefined;

            return (
              <div
                key={n.id}
                onContextMenu={(e) => openContextMenuAt(e, n)}
                className={`${tipoMeta.borderClass} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs transition-all ${
                  !n.leida ? 'ring-1 ring-indigo-500/20' : 'opacity-85'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!n.leida && (
                        <span
                          className="w-2 h-2 rounded-full bg-blue-600 shrink-0"
                          title="No leída"
                        />
                      )}
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${tipoMeta.badgeClass}`}>
                        {tipoMeta.label}
                      </span>
                      {n.prioridad !== 'NORMAL' && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${prioMeta.badgeClass}`}>
                          {prioMeta.label}
                        </span>
                      )}
                      {n.informeTecnicoNro && (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          Inf. Téc. {n.informeTecnicoNro}
                        </span>
                      )}
                      {linkedExp && (
                        <span className="text-[10px] font-mono text-slate-500">
                          Expte. {linkedExp.nroExpediente}/{linkedExp.anio}
                        </span>
                      )}
                    </div>

                    <h3 className={`text-sm ${!n.leida ? 'font-black' : 'font-bold'} text-slate-900 dark:text-white`}>
                      {n.titulo}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {n.mensaje}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-slate-500 pt-1">
                      <span>
                        Fecha: <strong className="font-mono text-slate-700 dark:text-slate-300">{formatDateTime(n.createdAt)}</strong>
                      </span>
                      {n.creadoPorNombre && (
                        <span>
                          De: <strong className="text-slate-700 dark:text-slate-300">{n.creadoPorNombre}</strong>
                        </span>
                      )}
                      <span>
                        Para:{' '}
                        <strong className="text-slate-700 dark:text-slate-300">
                          {n.userId ? n.usuarioNombre || `Usuario #${n.userId}` : 'Todos los usuarios'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
                    {pendingEls.length > 0 && onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('informes_tecnicos')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-xs"
                        title="La aceptación/rechazo y custodia se gestionan exclusivamente desde Informes Técnicos"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>Gestionar en Informes ({pendingEls.length})</span>
                      </button>
                    )}

                    {onNavigate && n.moduloDestino && n.moduloDestino !== 'notificaciones' && (
                      <button
                        type="button"
                        onClick={() => onNavigate(n.moduloDestino!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold"
                        title="Ir al módulo relacionado"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggleRead(n)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                      title={n.leida ? 'Marcar como no leída' : 'Marcar como leída'}
                    >
                      {n.leida ? <Mail className="w-4 h-4" /> : <MailOpen className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDelete(n)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                      title="Eliminar notificación"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => openContextMenuAt(e, n)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Más acciones (clic derecho)"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
      </div>
      )}

      <PaginationFooter
        currentPage={viewPager.currentPage}
        totalPages={viewPager.totalPages}
        totalItems={viewPager.totalItems}
        startIndex={viewPager.startIndex}
        endIndex={viewPager.endIndex}
        pageSize={viewPager.pageSize}
        onPageChange={viewPager.setCurrentPage}
        onPageSizeChange={viewPager.setPageSize}
      />

      {/* Right-click context menu */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed z-50 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-1.5 text-xs space-y-0.5"
        >
          <button
            type="button"
            onClick={() => {
              const target = contextMenu.notif;
              setContextMenu(null);
              handleToggleRead(target);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
          >
            {contextMenu.notif.leida ? <Mail className="w-3.5 h-3.5 text-blue-500" /> : <MailOpen className="w-3.5 h-3.5 text-blue-500" />}
            <span>{contextMenu.notif.leida ? 'Marcar como no leída' : 'Marcar como leída'}</span>
          </button>

          {onNavigate && contextMenu.notif.moduloDestino && contextMenu.notif.moduloDestino !== 'notificaciones' && (
            <button
              type="button"
              onClick={() => {
                const dest = contextMenu.notif.moduloDestino!;
                setContextMenu(null);
                onNavigate(dest);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
            >
              <ExternalLink className="w-3.5 h-3.5 text-indigo-500" />
              <span>Ir al módulo</span>
            </button>
          )}

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            onClick={() => {
              const target = contextMenu.notif;
              setContextMenu(null);
              setConfirmDelete(target);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-left"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar notificación</span>
          </button>
        </div>
      )}

      {/* New Notification / General Notice Modal */}
      {isNewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            noValidate
            onSubmit={handleCreateSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 my-6"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <Send className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Nuevo Aviso / Notificación
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Envíe comunicados a un usuario específico o a toda la División.
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setIsNewOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Destinatario
                </label>
                <select
                  value={newRecipientId}
                  onChange={(e) => setNewRecipientId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="ALL">Todos los usuarios de la División</option>
                  {directoryUsers.map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.nombreApellido} (@{u.username}) — {u.rol}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Aviso
                  </label>
                  <select
                    value={newTipo}
                    onChange={(e) => setNewTipo(e.target.value as TipoNotificacion)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="AVISO_GENERAL">Aviso del Sistema</option>
                    <option value="DESIGNACION_INFORME">Designación de Informe</option>
                    <option value="CUSTODIA_RECEPCION">Recepción Pendiente</option>
                    <option value="CUSTODIA_TRANSFERENCIA">Transferencia de Elementos</option>
                    <option value="CUSTODIA_DEPOSITO">Depósito de Secuestro</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Prioridad
                  </label>
                  <select
                    value={newPrioridad}
                    onChange={(e) => setNewPrioridad(e.target.value as PrioridadNotificacion)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="NORMAL">Normal</option>
                    <option value="IMPORTANTE">Importante</option>
                    <option value="URGENTE">Urgente</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Título <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newTitulo}
                  onChange={(e) => setNewTitulo(e.target.value)}
                  placeholder="Ej. Recordatorio de guarda en Depósito de Secuestro..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Mensaje <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={4}
                  required
                  value={newMensaje}
                  onChange={(e) => setNewMensaje(e.target.value)}
                  placeholder="Detalle del aviso o indicación operativa..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Acceso directo al módulo
                </label>
                <select
                  value={newModuloDestino}
                  onChange={(e) => setNewModuloDestino(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="notificaciones">Notificaciones y Avisos</option>
                  <option value="informes_tecnicos">Informes Técnicos</option>
                  <option value="elementos">Elementos Peritados</option>
                  <option value="expedientes">Expedientes & Evidencias</option>
                  <option value="sin_oficio">Causas sin Oficio</option>
                  <option value="calendario">Calendario</option>
                </select>
              </div>
            </div>

            {newError && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{newError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsNewOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sendingNew}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingNew ? 'Enviando...' : 'Enviar Aviso'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete */}
      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title="Eliminar Notificación"
        message={`¿Confirma eliminar la notificación "${confirmDelete?.titulo || ''}"?`}
        confirmText="Eliminar"
        danger={true}
      />
    </div>
  );
};
