import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Plus,
  Shield,
  Trash2,
  Edit2,
  Check,
  X,
  AlertCircle,
  Lock,
  Mail,
  User as UserIcon,
  ShieldAlert,
  Eye,
  SlidersHorizontal,
  Key,
  Layers,
  CheckSquare,
  Square,
  Search,
  Filter,
  FolderTree,
  EyeOff,
  FilePlus2,
  RotateCcw,
  Download,
  CheckCircle2,
  Smartphone,
  Copy
} from 'lucide-react';
import { SisPolUser, SisPolDelegacion, UserRole, CustomRoleDefinition } from '../../types/sgp';
import { sgpManager, sanitizeClientUser } from '../../db/dexieDb';
import { usePermissions } from '../../context/PermissionsContext';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { TableColumnDef, TableColumnsSelector, useTableColumns } from '../common/TableColumnsSelector';
import {
  useViewModePagination,
  ViewModeToolbar,
  PaginationFooter
} from '../common/ViewModePagination';

const USUARIOS_COLUMNS: TableColumnDef[] = [
  { key: 'funcionario', label: 'Funcionario / Nombre', defaultVisible: true },
  { key: 'usuario', label: 'Usuario / 2FA', defaultVisible: true },
  { key: 'correo', label: 'Correo Electrónico', defaultVisible: false },
  { key: 'rol', label: 'Rol Policial', defaultVisible: true },
  { key: 'permisos', label: 'Permisos de Acción', defaultVisible: true },
  { key: 'adminModulos', label: 'Admin Módulos', defaultVisible: false }
];

const AVAILABLE_MODULES = [
  { id: 'dashboard', label: 'Dashboard Ejecutivo', category: 'General', superuserOnly: false },
  { id: 'tareas', label: 'Tareas Realizadas y Auditoría', category: 'Operativo', superuserOnly: false },
  { id: 'expedientes', label: 'Expedientes & Evidencias', category: 'Judicial', superuserOnly: false },
  { id: 'seguimiento_expedientes', label: 'Seguimiento de Expedientes', category: 'Judicial', superuserOnly: false },
  { id: 'sin_oficio', label: 'Causas sin Oficio', category: 'Judicial', superuserOnly: false },
  { id: 'elementos', label: 'Elementos Peritados', category: 'Pericial', superuserOnly: false },
  { id: 'sala_secuestros', label: 'Sala de Secuestros', category: 'Pericial', superuserOnly: false },
  { id: 'informes_tecnicos', label: 'Informes Técnicos', category: 'Pericial', superuserOnly: false },
  { id: 'notificaciones', label: 'Notificaciones y Avisos', category: 'General', superuserOnly: false },
  { id: 'calendario', label: 'Calendario (Pericias y Retiros)', category: 'Pericial', superuserOnly: false },
  { id: 'numerario', label: 'Numerario & Control de Folios', category: 'Oficial', superuserOnly: false },
  { id: 'ppi', label: 'Causas PPI (Policial)', category: 'Judicial', superuserOnly: false },
  { id: 'personal', label: 'Personal & Legajos', category: 'Recursos Humanos', superuserOnly: false },
  { id: 'membrete', label: 'Membrete Oficial', category: 'Configuración', superuserOnly: false },
  { id: 'catalogos', label: 'Configuración & Catálogos', category: 'Configuración', superuserOnly: false },
  { id: 'respaldos', label: 'Respaldos & Depuración por Período', category: 'Configuración', superuserOnly: false },
  { id: 'usuarios', label: 'Gestión de Usuarios', category: 'Seguridad', superuserOnly: false },
  { id: 'roles', label: 'Roles y Permisos Específicos', category: 'Seguridad', superuserOnly: false },
  { id: 'modulos', label: 'Administrador de Módulos', category: 'Sistema', superuserOnly: false },
  { id: 'auditoria', label: 'Auditoría y Trazabilidad (Superusuario)', category: 'Seguridad', superuserOnly: true }
];

const SYSTEM_ROLE_NAMES = [
  'Solo Lectura',
  'Cargador de Datos',
  'Operador',
  'Perito Forense',
  'Encargado de Seguimiento',
  'Jefe de Turno',
  'Auditor',
  'Administrador',
  'superusuario'
];

const normalizeUsernameToken = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();

const buildUsernameFromFullName = (
  fullName: string,
  existingUsers: SisPolUser[],
  excludeUserId?: number
): string => {
  const raw = fullName.trim();
  if (!raw) return '';

  let base = '';
  if (raw.includes(',')) {
    const [leftPart, rightPart] = raw.split(',', 2);
    const leftTokens = normalizeUsernameToken(leftPart).split(/\s+/).filter(Boolean);
    const rightTokens = normalizeUsernameToken(rightPart || '').split(/\s+/).filter(Boolean);
    if (leftTokens.length > 0 && rightTokens.length > 0) {
      base = `${leftTokens[0]}.${rightTokens[0]}`;
    } else if (leftTokens.length > 0) {
      base = leftTokens.join('.');
    } else if (rightTokens.length > 0) {
      base = rightTokens.join('.');
    }
  } else {
    const tokens = normalizeUsernameToken(raw).split(/\s+/).filter(Boolean);
    if (tokens.length >= 2) {
      base = `${tokens[0]}.${tokens[tokens.length - 1]}`;
    } else if (tokens.length === 1) {
      base = tokens[0];
    }
  }

  base = base.replace(/\.{2,}/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 32);
  if (!base) return '';

  const taken = new Set(
    existingUsers
      .filter((u) => (excludeUserId ? u.id !== excludeUserId : true))
      .map((u) => String(u.username || '').trim().toLowerCase())
      .filter(Boolean)
  );

  if (!taken.has(base)) return base;

  let suffix = 2;
  while (taken.has(`${base}${suffix}`) && suffix < 1000) {
    suffix++;
  }
  return `${base}${suffix}`;
};

const csprngIndex = (maxExclusive: number): number => {
  const arr = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / maxExclusive) * maxExclusive;
  let rand = 0;
  do {
    window.crypto.getRandomValues(arr);
    rand = arr[0];
  } while (rand >= limit);
  return rand % maxExclusive;
};

const generateSecurePassword = (length = 12): string => {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;

  const chars: string[] = [
    upper[csprngIndex(upper.length)],
    upper[csprngIndex(upper.length)],
    lower[csprngIndex(lower.length)],
    lower[csprngIndex(lower.length)],
    digits[csprngIndex(digits.length)],
    digits[csprngIndex(digits.length)],
    symbols[csprngIndex(symbols.length)]
  ];

  while (chars.length < length) {
    chars.push(all[csprngIndex(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = csprngIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
};

interface UsersManagementModuleProps {
  currentUser: SisPolUser;
  delegaciones?: SisPolDelegacion[];
  onRefresh: () => void;
  initialTab?: 'users' | 'roles';
}

export const UsersManagementModule: React.FC<UsersManagementModuleProps> = ({
  currentUser,
  onRefresh,
  initialTab = 'users'
}) => {
  const perms = usePermissions();
  const colCfg = useTableColumns('usuarios', USUARIOS_COLUMNS);
  const [activeTab, setActiveTab] = useState<'users' | 'roles'>(initialTab);
  const [users, setUsers] = useState<SisPolUser[]>([]);
  const [roles, setRoles] = useState<CustomRoleDefinition[]>([]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // User Modal State
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SisPolUser | null>(null);

  // User Form State
  const [nombreApellido, setNombreApellido] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [usernameManuallyEdited, setUsernameManuallyEdited] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedCredentials, setCopiedCredentials] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [deleteUserConfirm, setDeleteUserConfirm] = useState<{ id: number; username: string } | null>(null);
  const [deleteRoleConfirm, setDeleteRoleConfirm] = useState<CustomRoleDefinition | null>(null);
  const [reset2faTarget, setReset2faTarget] = useState<{ id: number; username: string } | null>(null);
  const [reset2faPassword, setReset2faPassword] = useState('');
  const [reset2faError, setReset2faError] = useState<string | null>(null);
  const [reset2faLoading, setReset2faLoading] = useState(false);

  // Delegated Password Change Modal State
  const [changePwTarget, setChangePwTarget] = useState<{ id: number; username: string; nombreApellido: string } | null>(null);
  const [changePwNew, setChangePwNew] = useState('');
  const [changePwConfirmNew, setChangePwConfirmNew] = useState('');
  const [changePwActorPass, setChangePwActorPass] = useState('');
  const [changePwShowPass, setChangePwShowPass] = useState(false);
  const [changePwError, setChangePwError] = useState<string | null>(null);
  const [changePwLoading, setChangePwLoading] = useState(false);

  // Delegated 2FA Activation Modal State
  const [setup2faTarget, setSetup2faTarget] = useState<{ id: number; username: string; nombreApellido: string } | null>(null);
  const [setup2faQr, setSetup2faQr] = useState<string>('');
  const [setup2faSecret, setSetup2faSecret] = useState<string>('');
  const [setup2faCode, setSetup2faCode] = useState<string>('');
  const [setup2faActorPass, setSetup2faActorPass] = useState<string>('');
  const [setup2faBackupCodes, setSetup2faBackupCodes] = useState<string[] | null>(null);
  const [setup2faError, setSetup2faError] = useState<string | null>(null);
  const [setup2faLoading, setSetup2faLoading] = useState<boolean>(false);
  const [copiedSecret, setCopiedSecret] = useState<boolean>(false);

  const [rol, setRol] = useState<UserRole>('Operador');
  const [canCreate, setCanCreate] = useState<boolean>(true);
  const [canEdit, setCanEdit] = useState<boolean>(true);
  const [canDelete, setCanDelete] = useState<boolean>(false);
  const [readOnly, setReadOnly] = useState<boolean>(false);
  const [canExport, setCanExport] = useState<boolean>(true);
  const [canResetCounters, setCanResetCounters] = useState<boolean>(false);
  const [canChangeUserPasswords, setCanChangeUserPasswords] = useState<boolean>(false);
  const [canManageUser2FA, setCanManageUser2FA] = useState<boolean>(false);
  const [canConfigurePlazos, setCanConfigurePlazos] = useState<boolean>(false);
  const [canManageSeguimientoExpedientes, setCanManageSeguimientoExpedientes] = useState<boolean>(false);
  const [canAdminModules, setCanAdminModules] = useState<boolean>(false);
  const [allowedModules, setAllowedModules] = useState<string[]>([
    'dashboard',
    'expedientes',
    'sin_oficio',
    'elementos',
    'calendario',
    'numerario',
    'ppi',
    'personal'
  ]);
  const [userError, setUserError] = useState<string | null>(null);

  // Role Modal State
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<CustomRoleDefinition | null>(null);

  // Role Form State
  const [roleNombre, setRoleNombre] = useState('');
  const [roleDescripcion, setRoleDescripcion] = useState('');
  const [roleCanCreate, setRoleCanCreate] = useState(true);
  const [roleCanEdit, setRoleCanEdit] = useState(true);
  const [roleCanDelete, setRoleCanDelete] = useState(false);
  const [roleReadOnly, setRoleReadOnly] = useState(false);
  const [roleCanExport, setRoleCanExport] = useState(true);
  const [roleCanResetCounters, setRoleCanResetCounters] = useState(false);
  const [roleCanChangeUserPasswords, setRoleCanChangeUserPasswords] = useState(false);
  const [roleCanManageUser2FA, setRoleCanManageUser2FA] = useState(false);
  const [roleCanConfigurePlazos, setRoleCanConfigurePlazos] = useState(false);
  const [roleCanManageSeguimientoExpedientes, setRoleCanManageSeguimientoExpedientes] = useState(false);
  const [roleCanAdminModules, setRoleCanAdminModules] = useState(false);
  const [roleAllowedModules, setRoleAllowedModules] = useState<string[]>([
    'dashboard',
    'expedientes',
    'sin_oficio',
    'elementos',
    'calendario',
    'numerario',
    'ppi'
  ]);
  const [roleError, setRoleError] = useState<string | null>(null);

  const visibleAvailableModules = useMemo(
    () => AVAILABLE_MODULES.filter(m => !m.superuserOnly || currentUser.rol === 'superusuario'),
    [currentUser.rol]
  );

  // User Filters State
  const [showUserFilters, setShowUserFilters] = useState(true);
  const [searchUser, setSearchUser] = useState('');
  const [filterUserRole, setFilterUserRole] = useState('TODOS');
  const [filterUserCanDelete, setFilterUserCanDelete] = useState<'TODOS' | 'SI' | 'NO'>('TODOS');
  const [filterUserCanAdminModules, setFilterUserCanAdminModules] = useState<'TODOS' | 'SI' | 'NO'>('TODOS');

  // Role Filters State
  const [showRoleFilters, setShowRoleFilters] = useState(true);
  const [searchRole, setSearchRole] = useState('');
  const [filterRoleType, setFilterRoleType] = useState<'TODOS' | 'SISTEMA' | 'PERSONALIZADO'>('TODOS');
  const [filterRoleCanDelete, setFilterRoleCanDelete] = useState<'TODOS' | 'SI' | 'NO'>('TODOS');

  const activeUserFiltersCount = useMemo(() => {
    let count = 0;
    if (searchUser.trim()) count++;
    if (filterUserRole !== 'TODOS') count++;
    if (filterUserCanDelete !== 'TODOS') count++;
    if (filterUserCanAdminModules !== 'TODOS') count++;
    return count;
  }, [searchUser, filterUserRole, filterUserCanDelete, filterUserCanAdminModules]);

  const handleClearUserFilters = () => {
    setSearchUser('');
    setFilterUserRole('TODOS');
    setFilterUserCanDelete('TODOS');
    setFilterUserCanAdminModules('TODOS');
  };

  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      if (searchUser.trim()) {
        const query = searchUser.toLowerCase();
        const matchName = u.nombreApellido?.toLowerCase().includes(query);
        const matchUsername = u.username?.toLowerCase().includes(query);
        const matchEmail = u.email?.toLowerCase().includes(query);
        if (!matchName && !matchUsername && !matchEmail) return false;
      }
      if (filterUserRole !== 'TODOS' && u.rol !== filterUserRole) return false;
      if (filterUserCanDelete === 'SI' && !u.canDelete && u.rol !== 'superusuario') return false;
      if (filterUserCanDelete === 'NO' && (u.canDelete || u.rol === 'superusuario')) return false;
      const userHasAdminMods = u.rol === 'superusuario' || Boolean(u.canAdminModules);
      if (filterUserCanAdminModules === 'SI' && !userHasAdminMods) return false;
      if (filterUserCanAdminModules === 'NO' && userHasAdminMods) return false;
      return true;
    });
  }, [users, searchUser, filterUserRole, filterUserCanDelete, filterUserCanAdminModules]);

  const activeRoleFiltersCount = useMemo(() => {
    let count = 0;
    if (searchRole.trim()) count++;
    if (filterRoleType !== 'TODOS') count++;
    if (filterRoleCanDelete !== 'TODOS') count++;
    return count;
  }, [searchRole, filterRoleType, filterRoleCanDelete]);

  const handleClearRoleFilters = () => {
    setSearchRole('');
    setFilterRoleType('TODOS');
    setFilterRoleCanDelete('TODOS');
  };

  const filteredRoles = useMemo(() => {
    return roles.filter(r => {
      if (searchRole.trim()) {
        const query = searchRole.toLowerCase();
        const matchName = r.nombre?.toLowerCase().includes(query);
        const matchDesc = r.descripcion?.toLowerCase().includes(query);
        const matchModules = r.allowedModules?.some(m => m.toLowerCase().includes(query));
        if (!matchName && !matchDesc && !matchModules) return false;
      }
      if (filterRoleType === 'SISTEMA' && !r.isSystem) return false;
      if (filterRoleType === 'PERSONALIZADO' && r.isSystem) return false;
      if (filterRoleCanDelete === 'SI' && !r.canDelete) return false;
      if (filterRoleCanDelete === 'NO' && r.canDelete) return false;
      return true;
    });
  }, [roles, searchRole, filterRoleType, filterRoleCanDelete]);

  const usersPager = useViewModePagination('usuarios', filteredUsers, {
    defaultViewMode: 'tabla',
    defaultPageSize: 20
  });

  const rolesPager = useViewModePagination('roles', filteredRoles, {
    defaultViewMode: 'cuadricula',
    defaultPageSize: 20
  });

  const loadData = async () => {
    const [uList, rList] = await Promise.all([
      sgpManager.getUsers(),
      sgpManager.getRoles()
    ]);
    setUsers(uList);
    setRoles(rList);
  };

  useEffect(() => {
    loadData();
  }, []);

  // When a user selects a role in the user modal, auto-populate permissions
  const handleRoleSelectionChange = (newRoleName: string) => {
    setRol(newRoleName);
    const validModIds = new Set(AVAILABLE_MODULES.map(m => m.id));
    const foundRole = roles.find(r => r.nombre.toLowerCase() === newRoleName.toLowerCase());
    if (foundRole) {
      const ro = Boolean(foundRole.readOnly);
      setReadOnly(ro);
      setCanCreate(ro ? false : foundRole.canCreate !== false);
      setCanEdit(ro ? false : foundRole.canEdit !== false);
      setCanDelete(ro ? false : Boolean(foundRole.canDelete));
      setCanExport(foundRole.canExport !== false);
      setCanResetCounters(ro ? false : Boolean(foundRole.canResetCounters));
      setCanChangeUserPasswords(ro ? false : Boolean(foundRole.canChangeUserPasswords));
      setCanManageUser2FA(ro ? false : Boolean(foundRole.canManageUser2FA));
      setCanConfigurePlazos(ro ? false : Boolean(foundRole.canConfigurePlazos));
      setCanManageSeguimientoExpedientes(
        ro
          ? false
          : (foundRole.canManageSeguimientoExpedientes !== undefined
              ? Boolean(foundRole.canManageSeguimientoExpedientes)
              : foundRole.nombre.toLowerCase() === 'administrador' || foundRole.nombre.toLowerCase() === 'encargado de seguimiento')
      );
      setAllowedModules((foundRole.allowedModules || []).filter(m => validModIds.has(m)));
      setCanAdminModules(ro ? false : Boolean(foundRole.canAdminModules));
      return;
    }

    if (newRoleName === 'superusuario') {
      setReadOnly(false);
      setCanCreate(true);
      setCanEdit(true);
      setCanDelete(true);
      setCanExport(true);
      setCanResetCounters(true);
      setCanChangeUserPasswords(true);
      setCanManageUser2FA(true);
      setCanConfigurePlazos(true);
      setCanManageSeguimientoExpedientes(true);
      setAllowedModules(AVAILABLE_MODULES.map(m => m.id));
      setCanAdminModules(true);
    } else if (newRoleName === 'Administrador') {
      setReadOnly(false);
      setCanCreate(true);
      setCanEdit(true);
      setCanDelete(true);
      setCanExport(true);
      setCanResetCounters(true);
      setCanChangeUserPasswords(false);
      setCanManageUser2FA(false);
      setCanConfigurePlazos(true);
      setCanManageSeguimientoExpedientes(true);
      setAllowedModules(AVAILABLE_MODULES.filter(m => !m.superuserOnly && m.id !== 'modulos').map(m => m.id));
      setCanAdminModules(true);
    } else if (newRoleName === 'Encargado de Seguimiento') {
      setReadOnly(false);
      setCanCreate(true);
      setCanEdit(true);
      setCanDelete(false);
      setCanExport(true);
      setCanResetCounters(false);
      setCanChangeUserPasswords(false);
      setCanManageUser2FA(false);
      setCanConfigurePlazos(false);
      setCanManageSeguimientoExpedientes(true);
      setAllowedModules(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi']);
      setCanAdminModules(false);
    } else if (newRoleName === 'Solo Lectura') {
      setReadOnly(true);
      setCanCreate(false);
      setCanEdit(false);
      setCanDelete(false);
      setCanExport(true);
      setCanResetCounters(false);
      setCanChangeUserPasswords(false);
      setCanManageUser2FA(false);
      setCanConfigurePlazos(false);
      setCanManageSeguimientoExpedientes(false);
      setAllowedModules(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']);
      setCanAdminModules(false);
    } else if (newRoleName === 'Cargador de Datos') {
      setReadOnly(false);
      setCanCreate(true);
      setCanEdit(false);
      setCanDelete(false);
      setCanExport(true);
      setCanResetCounters(false);
      setCanChangeUserPasswords(false);
      setCanManageUser2FA(false);
      setCanConfigurePlazos(false);
      setCanManageSeguimientoExpedientes(false);
      setAllowedModules(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']);
      setCanAdminModules(false);
    } else if (newRoleName === 'Auditor') {
      setReadOnly(true);
      setCanCreate(false);
      setCanEdit(false);
      setCanDelete(false);
      setCanExport(true);
      setCanResetCounters(false);
      setCanChangeUserPasswords(false);
      setCanManageUser2FA(false);
      setCanConfigurePlazos(false);
      setCanManageSeguimientoExpedientes(false);
      setAllowedModules(['dashboard', 'tareas', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']);
      setCanAdminModules(false);
    } else if (newRoleName === 'Jefe de Turno') {
      setReadOnly(false);
      setCanCreate(true);
      setCanEdit(true);
      setCanDelete(false);
      setCanExport(true);
      setCanResetCounters(true);
      setCanChangeUserPasswords(false);
      setCanManageUser2FA(false);
      setCanConfigurePlazos(false);
      setCanManageSeguimientoExpedientes(false);
      setAllowedModules(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']);
      setCanAdminModules(false);
    } else {
      setReadOnly(false);
      setCanCreate(true);
      setCanEdit(true);
      setCanDelete(false);
      setCanExport(true);
      setCanResetCounters(false);
      setCanChangeUserPasswords(false);
      setCanManageUser2FA(false);
      setCanConfigurePlazos(false);
      setCanManageSeguimientoExpedientes(false);
      setAllowedModules(['dashboard', 'expedientes', 'seguimiento_expedientes', 'sin_oficio', 'elementos', 'sala_secuestros', 'informes_tecnicos', 'notificaciones', 'calendario', 'numerario', 'ppi', 'personal']);
      setCanAdminModules(false);
    }
  };

  // User Actions
  const openCreateUserModal = () => {
    if (!perms.canCreate) return;
    setEditingUser(null);
    setNombreApellido('');
    setEmail('');
    setUsername('');
    setUsernameManuallyEdited(false);
    setPassword(generateSecurePassword(12));
    setShowPassword(true);
    setCopiedCredentials(false);
    setRol('Operador');
    setReadOnly(false);
    setCanCreate(true);
    setCanEdit(true);
    setCanDelete(false);
    setCanExport(true);
    setCanResetCounters(false);
    setCanChangeUserPasswords(false);
    setCanManageUser2FA(false);
    setCanConfigurePlazos(false);
    setCanManageSeguimientoExpedientes(false);
    setCanAdminModules(false);
    setAllowedModules([
      'dashboard',
      'expedientes',
      'sin_oficio',
      'elementos',
      'calendario',
      'numerario',
      'ppi',
      'personal'
    ]);
    setUserError(null);
    setIsUserModalOpen(true);
  };

  const openEditUserModal = (u: SisPolUser) => {
    if (!perms.canEdit) return;
    const isSuper = u.rol === 'superusuario';
    const isRo = isSuper ? false : Boolean(u.readOnly);
    const validModIds = new Set(AVAILABLE_MODULES.map(m => m.id));
    setEditingUser(u);
    setNombreApellido(u.nombreApellido);
    setEmail(u.email);
    setUsername(u.username);
    setUsernameManuallyEdited(true);
    setPassword('');
    setShowPassword(false);
    setCopiedCredentials(false);
    setRol(u.rol);
    setReadOnly(isRo);
    setCanCreate(isSuper ? true : (isRo ? false : u.canCreate !== false));
    setCanEdit(isSuper ? true : (isRo ? false : u.canEdit !== false));
    setCanDelete(isSuper ? true : (isRo ? false : Boolean(u.canDelete)));
    setCanExport(isSuper ? true : u.canExport !== false);
    setCanResetCounters(isSuper ? true : (isRo ? false : Boolean(u.canResetCounters)));
    setCanChangeUserPasswords(isSuper ? true : (isRo ? false : Boolean(u.canChangeUserPasswords)));
    setCanManageUser2FA(isSuper ? true : (isRo ? false : Boolean(u.canManageUser2FA)));
    setCanConfigurePlazos(
      isSuper
        ? true
        : (isRo
            ? false
            : (u.canConfigurePlazos !== undefined ? Boolean(u.canConfigurePlazos) : u.rol === 'Administrador'))
    );
    setCanManageSeguimientoExpedientes(
      isSuper
        ? true
        : (isRo
            ? false
            : (u.canManageSeguimientoExpedientes !== undefined
                ? Boolean(u.canManageSeguimientoExpedientes)
                : u.rol === 'Administrador' || u.rol.toLowerCase() === 'encargado de seguimiento'))
    );
    setCanAdminModules(isSuper ? true : (isRo ? false : Boolean(u.canAdminModules)));
    setAllowedModules((u.allowedModules || visibleAvailableModules.map(m => m.id)).filter(m => validModIds.has(m)));
    setUserError(null);
    setIsUserModalOpen(true);
  };

  const handleToggleUserModule = (modId: string) => {
    setAllowedModules(prev =>
      prev.includes(modId) ? prev.filter(m => m !== modId) : [...prev, modId]
    );
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingUser ? !perms.canEdit : !perms.canCreate) return;
    setUserError(null);

    if (!nombreApellido.trim() || !email.trim() || !username.trim()) {
      setUserError('Apellido y Nombre, Correo y Usuario son obligatorios.');
      return;
    }

    const isSuper = rol === 'superusuario';
    const cleanPass = password.trim();
    if ((!editingUser || editingUser.hasPassword === false) && !cleanPass) {
      setUserError('Debe asignar una contraseña inicial para el usuario.');
      return;
    }

    if (cleanPass && (cleanPass.length < 8 || !/[A-Za-z]/.test(cleanPass) || !/\d/.test(cleanPass))) {
      setUserError('La contraseña debe tener al menos 8 caracteres e incluir letras y números.');
      return;
    }

    try {
      const effectiveReadOnly = isSuper ? false : readOnly;
      const sanitizedModules = isSuper
        ? allowedModules
        : allowedModules.filter(m => m !== 'auditoria');

      const userData: SisPolUser = {
        nombreApellido: nombreApellido.trim(),
        email: email.trim(),
        username: username.trim(),
        ...(cleanPass ? { password: cleanPass } : {}),
        rol,
        delegacionId: 1,
        readOnly: effectiveReadOnly,
        canCreate: isSuper ? true : (effectiveReadOnly ? false : canCreate),
        canEdit: isSuper ? true : (effectiveReadOnly ? false : canEdit),
        canDelete: isSuper ? true : (effectiveReadOnly ? false : canDelete),
        canExport: isSuper ? true : canExport,
        canResetCounters: isSuper ? true : (effectiveReadOnly ? false : canResetCounters),
        canChangeUserPasswords: isSuper ? true : (effectiveReadOnly ? false : canChangeUserPasswords),
        canManageUser2FA: isSuper ? true : (effectiveReadOnly ? false : canManageUser2FA),
        canConfigurePlazos: isSuper ? true : (effectiveReadOnly ? false : canConfigurePlazos),
        canManageSeguimientoExpedientes: isSuper ? true : (effectiveReadOnly ? false : canManageSeguimientoExpedientes),
        allowedModules: sanitizedModules,
        allowedDelegacionIds: [1],
        canAdminModules: isSuper ? true : (effectiveReadOnly ? false : canAdminModules)
      };

      if (editingUser && editingUser.id) {
        await sgpManager.updateUser(editingUser.id, userData);
        if (editingUser.id === currentUser.id || editingUser.username === currentUser.username) {
          const updatedCurrent = sanitizeClientUser({ ...currentUser, ...userData, id: editingUser.id });
          localStorage.setItem('sispol_current_user', JSON.stringify(updatedCurrent));
        }
      } else {
        await sgpManager.addUser(userData);
      }

      await loadData();
      onRefresh();
      setIsUserModalOpen(false);
      setActionFeedback({
        success: true,
        message: editingUser
          ? `Usuario "${username.trim()}" actualizado correctamente.`
          : `Usuario "${username.trim()}" registrado correctamente.`
      });
    } catch (err: any) {
      console.error(err);
      setUserError(err.message || 'Error al guardar el usuario.');
    }
  };

  const handleDeleteUser = (id: number, uRole: UserRole, uname: string) => {
    if (!perms.canDelete) return;
    if (uRole === 'superusuario') {
      setActionFeedback({ success: false, message: 'No es posible eliminar al Superusuario del sistema.' });
      return;
    }
    setDeleteUserConfirm({ id, username: uname });
  };

  const executeDeleteUser = async () => {
    if (!deleteUserConfirm) return;
    try {
      await sgpManager.deleteUser(deleteUserConfirm.id);
      await loadData();
      onRefresh();
      setActionFeedback({ success: true, message: `Usuario "${deleteUserConfirm.username}" eliminado.` });
    } catch (err: any) {
      setActionFeedback({ success: false, message: err?.message || 'Error al eliminar el usuario.' });
    } finally {
      setDeleteUserConfirm(null);
    }
  };

  // Role Actions
  const openCreateRoleModal = () => {
    if (!perms.canCreate) return;
    setEditingRole(null);
    setRoleNombre('');
    setRoleDescripcion('');
    setRoleReadOnly(false);
    setRoleCanCreate(true);
    setRoleCanEdit(true);
    setRoleCanDelete(false);
    setRoleCanExport(true);
    setRoleCanResetCounters(false);
    setRoleCanChangeUserPasswords(false);
    setRoleCanManageUser2FA(false);
    setRoleCanConfigurePlazos(false);
    setRoleCanManageSeguimientoExpedientes(false);
    setRoleCanAdminModules(false);
    setRoleAllowedModules([
      'dashboard',
      'expedientes',
      'sin_oficio',
      'elementos',
      'calendario',
      'numerario',
      'ppi'
    ]);
    setRoleError(null);
    setIsRoleModalOpen(true);
  };

  const openEditRoleModal = (r: CustomRoleDefinition) => {
    if (!perms.canEdit) return;
    const isSuper = r.nombre === 'superusuario';
    const isRo = isSuper ? false : Boolean(r.readOnly);
    const validModIds = new Set(AVAILABLE_MODULES.map(m => m.id));
    setEditingRole(r);
    setRoleNombre(r.nombre);
    setRoleDescripcion(r.descripcion || '');
    setRoleReadOnly(isRo);
    setRoleCanCreate(isSuper ? true : (isRo ? false : r.canCreate !== false));
    setRoleCanEdit(isSuper ? true : (isRo ? false : r.canEdit !== false));
    setRoleCanDelete(isSuper ? true : (isRo ? false : Boolean(r.canDelete)));
    setRoleCanExport(isSuper ? true : r.canExport !== false);
    setRoleCanResetCounters(isSuper ? true : (isRo ? false : Boolean(r.canResetCounters)));
    setRoleCanChangeUserPasswords(isSuper ? true : (isRo ? false : Boolean(r.canChangeUserPasswords)));
    setRoleCanManageUser2FA(isSuper ? true : (isRo ? false : Boolean(r.canManageUser2FA)));
    setRoleCanConfigurePlazos(
      isSuper
        ? true
        : (isRo
            ? false
            : (r.canConfigurePlazos !== undefined ? Boolean(r.canConfigurePlazos) : r.nombre === 'Administrador'))
    );
    setRoleCanManageSeguimientoExpedientes(
      isSuper
        ? true
        : (isRo
            ? false
            : (r.canManageSeguimientoExpedientes !== undefined
                ? Boolean(r.canManageSeguimientoExpedientes)
                : r.nombre === 'Administrador' || r.nombre.toLowerCase() === 'encargado de seguimiento'))
    );
    setRoleCanAdminModules(isSuper ? true : (isRo ? false : !!r.canAdminModules));
    setRoleAllowedModules((r.allowedModules || []).filter(m => validModIds.has(m)));
    setRoleError(null);
    setIsRoleModalOpen(true);
  };

  const handleToggleRoleModule = (modId: string) => {
    setRoleAllowedModules(prev =>
      prev.includes(modId) ? prev.filter(m => m !== modId) : [...prev, modId]
    );
  };

  const handleSelectAllRoleModules = () => {
    setRoleAllowedModules(visibleAvailableModules.map(m => m.id));
  };

  const handleDeselectAllRoleModules = () => {
    setRoleAllowedModules(['dashboard']);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingRole ? !perms.canEdit : !perms.canCreate) return;
    setRoleError(null);

    if (!roleNombre.trim()) {
      setRoleError('El nombre del rol es obligatorio.');
      return;
    }

    if (roleAllowedModules.length === 0) {
      setRoleError('Debe autorizar al menos un módulo para este rol.');
      return;
    }

    try {
      const isSuperRole = roleNombre.trim() === 'superusuario';
      const ro = isSuperRole ? false : roleReadOnly;
      const roleData: CustomRoleDefinition = {
        nombre: roleNombre.trim(),
        descripcion: roleDescripcion.trim(),
        readOnly: ro,
        canCreate: isSuperRole ? true : (ro ? false : roleCanCreate),
        canEdit: isSuperRole ? true : (ro ? false : roleCanEdit),
        canDelete: isSuperRole ? true : (ro ? false : roleCanDelete),
        canExport: isSuperRole ? true : roleCanExport,
        canResetCounters: isSuperRole ? true : (ro ? false : roleCanResetCounters),
        canChangeUserPasswords: isSuperRole ? true : (ro ? false : roleCanChangeUserPasswords),
        canManageUser2FA: isSuperRole ? true : (ro ? false : roleCanManageUser2FA),
        canConfigurePlazos: isSuperRole ? true : (ro ? false : roleCanConfigurePlazos),
        canManageSeguimientoExpedientes: isSuperRole ? true : (ro ? false : roleCanManageSeguimientoExpedientes),
        allDelegacionesAccess: false,
        canAdminModules: isSuperRole ? true : (ro ? false : roleCanAdminModules),
        allowedModules: isSuperRole ? roleAllowedModules : roleAllowedModules.filter(m => m !== 'auditoria'),
        isSystem: editingRole ? editingRole.isSystem : false
      };

      if (editingRole && editingRole.id) {
        await sgpManager.updateRole(editingRole.id, roleData);
      } else {
        await sgpManager.addRole(roleData);
      }

      await loadData();
      setIsRoleModalOpen(false);
    } catch (err: any) {
      console.error(err);
      setRoleError(err.message || 'Error al guardar el rol.');
    }
  };

  const handleDeleteRole = (r: CustomRoleDefinition) => {
    if (!perms.canDelete) return;
    if (r.isSystem) {
      setActionFeedback({
        success: false,
        message: 'Los roles base del sistema (Operador, Administrador, Superusuario) están protegidos y no pueden eliminarse.'
      });
      return;
    }
    if (!r.id) return;
    setDeleteRoleConfirm(r);
  };

  const executeDeleteRole = async () => {
    if (!deleteRoleConfirm?.id) return;
    try {
      await sgpManager.deleteRole(deleteRoleConfirm.id);
      await loadData();
      setActionFeedback({ success: true, message: `Rol "${deleteRoleConfirm.nombre}" eliminado.` });
    } catch (err: any) {
      setActionFeedback({ success: false, message: err?.message || 'Error al eliminar el rol.' });
    } finally {
      setDeleteRoleConfirm(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-500/10 text-blue-600 rounded-xl">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
              Gestión de Usuarios, Roles y Permisos Granulares
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Crea roles personalizados, especifica permisos detallados por módulo y administra los funcionarios del sistema.
            </p>
          </div>
        </div>

        {/* Tab Selector & Main Action */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-bold">
            <button
              onClick={() => setActiveTab('users')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                activeTab === 'users'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Usuarios ({users.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('roles')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                activeTab === 'roles'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Roles & Permisos ({roles.length})</span>
            </button>
          </div>

          {activeTab === 'users' && perms.canCreate && (
            <button
              onClick={openCreateUserModal}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>+ Nuevo Usuario</span>
            </button>
          )}
          {activeTab === 'roles' && perms.canCreate && (
            <button
              onClick={openCreateRoleModal}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>+ Nuevo Rol Personalizado</span>
            </button>
          )}
        </div>
      </div>

      {actionFeedback && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center justify-between gap-2 text-xs font-medium ${
            actionFeedback.success
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.success ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
          <button onClick={() => setActionFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ======================= TAB 1: USERS ======================= */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          {/* Collapsible Filter Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowUserFilters(!showUserFilters)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                    showUserFilters
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  <span>{showUserFilters ? 'Ocultar Filtros' : 'Mostrar Filtros'}</span>
                  {activeUserFiltersCount > 0 && (
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] flex items-center justify-center font-black">
                      {activeUserFiltersCount}
                    </span>
                  )}
                </button>

                {activeUserFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearUserFilters}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Limpiar filtros</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Mostrando <strong className="text-slate-900 dark:text-white">{filteredUsers.length}</strong> de <strong className="text-slate-900 dark:text-white">{users.length}</strong> usuarios
                </div>
                <TableColumnsSelector
                  columns={colCfg.columns}
                  orderedColumns={colCfg.orderedColumns}
                  visibleKeys={colCfg.visibleKeys}
                  onToggle={colCfg.toggleColumn}
                  onMoveColumn={colCfg.moveColumn}
                  onReorderColumns={colCfg.reorderColumns}
                  onResetPrincipales={colCfg.setPrincipales}
                  onShowAll={colCfg.showAll}
                  isUsingPrincipales={colCfg.isUsingPrincipales}
                />
              </div>
            </div>

            {showUserFilters && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 mt-3 border-t border-slate-100 dark:border-slate-800">
                {/* Search query */}
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchUser}
                    onChange={(e) => setSearchUser(e.target.value)}
                    placeholder="Buscar funcionario, usuario, email..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                {/* Role select */}
                <div>
                  <select
                    value={filterUserRole}
                    onChange={(e) => setFilterUserRole(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="TODOS">Todos los roles</option>
                    {roles.map(r => (
                      <option key={r.nombre} value={r.nombre}>{r.nombre}</option>
                    ))}
                  </select>
                </div>

                {/* Delete permission */}
                <div>
                  <select
                    value={filterUserCanDelete}
                    onChange={(e) => setFilterUserCanDelete(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="TODOS">Permiso borrado: Todos</option>
                    <option value="SI">Solo autorizados a borrar</option>
                    <option value="NO">Solo no autorizados</option>
                  </select>
                </div>

                {/* Customize modules permission */}
                <div>
                  <select
                    value={filterUserCanAdminModules}
                    onChange={(e) => setFilterUserCanAdminModules(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="TODOS">Personalizar Módulos: Todos</option>
                    <option value="SI">Solo autorizados a personalizar</option>
                    <option value="NO">Solo sin permiso</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <ViewModeToolbar
            viewMode={usersPager.viewMode}
            onChangeViewMode={usersPager.setViewMode}
            pageSize={usersPager.pageSize}
            onChangePageSize={usersPager.setPageSize}
            totalItems={usersPager.totalItems}
            startIndex={usersPager.startIndex}
            endIndex={usersPager.endIndex}
          />

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            {usersPager.viewMode === 'tabla' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {colCfg.orderedVisibleColumns.map((col) => (
                      <th
                        key={col.key}
                        className={`p-3.5 whitespace-nowrap ${col.key === 'adminModulos' ? 'text-center' : ''}`}
                      >
                        {col.label}
                      </th>
                    ))}
                    <th className="p-3.5 text-right whitespace-nowrap">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {usersPager.paginatedItems.map((u) => {
                    const isSuper = u.rol === 'superusuario';
                    const isRo = !isSuper && Boolean(u.readOnly);
                    const uCanCreate = isSuper || (!isRo && u.canCreate !== false);
                    const uCanEdit = isSuper || (!isRo && u.canEdit !== false);
                    const uCanDelete = isSuper || (!isRo && Boolean(u.canDelete));
                    const uCanReset = isSuper || (!isRo && Boolean(u.canResetCounters));
                    const uCanChangePw = isSuper || (!isRo && Boolean(u.canChangeUserPasswords));
                    const uCanManage2FA = isSuper || (!isRo && Boolean(u.canManageUser2FA));
                    const uCanPlazos = isSuper || (!isRo && (u.canConfigurePlazos !== undefined ? Boolean(u.canConfigurePlazos) : u.rol === 'Administrador'));
                    const uCanSeguimiento = isSuper || (!isRo && (u.canManageSeguimientoExpedientes !== undefined ? Boolean(u.canManageSeguimientoExpedientes) : (u.rol === 'Administrador' || u.rol.toLowerCase() === 'encargado de seguimiento')));
                    const actorCanTarget = isSuper ? perms.isSuperuser : true;

                    return (
                      <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                        {colCfg.orderedVisibleColumns.map((col) => {
                          switch (col.key) {
                            case 'funcionario':
                              return (
                                <td key={col.key} className="p-3.5 font-bold text-slate-900 dark:text-white">
                                  <div className="flex items-center gap-2">
                                    <div className="w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-950 flex items-center justify-center font-bold text-blue-600 dark:text-blue-400 text-xs shrink-0">
                                      {u.nombreApellido.charAt(0)}
                                    </div>
                                    <div>
                                      <div>{u.nombreApellido}</div>
                                      {u.username === currentUser.username && (
                                        <span className="text-[10px] text-blue-500 font-semibold">(Sesión Actual)</span>
                                      )}
                                    </div>
                                  </div>
                                </td>
                              );
                            case 'usuario':
                              return (
                                <td key={col.key} className="p-3.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-200">{u.username}</span>
                                    {u.hasPassword === false && (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                        Sin clave
                                      </span>
                                    )}
                                    {u.totpEnabled && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                        <Smartphone className="w-2.5 h-2.5" />
                                        <span>2FA</span>
                                      </span>
                                    )}
                                  </div>
                                </td>
                              );
                            case 'correo':
                              return (
                                <td key={col.key} className="p-3.5 text-[11px] text-slate-500 dark:text-slate-400 break-all">
                                  {u.email || '-'}
                                </td>
                              );
                            case 'rol':
                              return (
                                <td key={col.key} className="p-3.5">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                                      u.rol === 'superusuario'
                                        ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-800'
                                        : u.rol === 'Administrador'
                                        ? 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 border border-blue-300 dark:border-blue-800'
                                        : isRo
                                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700'
                                        : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800'
                                    }`}
                                  >
                                    <Shield className="w-3 h-3" />
                                    <span>{u.rol}</span>
                                  </span>
                                </td>
                              );
                            case 'permisos':
                              return (
                                <td key={col.key} className="p-3.5">
                                  {isRo ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                      <Eye className="w-3 h-3" />
                                      <span>Solo Lectura</span>
                                    </span>
                                  ) : (
                                    <div className="flex flex-wrap gap-1 max-w-[210px]">
                                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${uCanCreate ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 line-through'}`}>
                                        Carga
                                      </span>
                                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${uCanEdit ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 line-through'}`}>
                                        Edic.
                                      </span>
                                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${uCanDelete ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 line-through'}`}>
                                        Elim.
                                      </span>
                                      {uCanReset && (
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                                          Reset
                                        </span>
                                      )}
                                      {uCanChangePw && (
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                                          Claves
                                        </span>
                                      )}
                                      {uCanManage2FA && (
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
                                          2FA
                                        </span>
                                      )}
                                      {uCanPlazos && (
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                                          Plazos
                                        </span>
                                      )}
                                      {uCanSeguimiento && (
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300">
                                          Seguimiento
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>
                              );
                            case 'adminModulos':
                              return (
                                <td key={col.key} className="p-3.5 text-center">
                                  {u.rol === 'superusuario' || (!isRo && u.canAdminModules) ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                      <FolderTree className="w-3 h-3 text-amber-500" />
                                      <span>Habilitado</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-400">
                                      <X className="w-3 h-3" />
                                      <span>Sin Acceso</span>
                                    </span>
                                  )}
                                </td>
                              );
                            default:
                              return null;
                          }
                        })}
                        <td className="p-3.5 text-right space-x-1 whitespace-nowrap">
                          {actorCanTarget && (perms.isSuperuser || perms.canChangeUserPasswords) && u.id && (
                            <button
                              onClick={() => {
                                setChangePwTarget({ id: u.id!, username: u.username, nombreApellido: u.nombreApellido });
                                setChangePwNew('');
                                setChangePwConfirmNew('');
                                setChangePwActorPass('');
                                setChangePwShowPass(false);
                                setChangePwError(null);
                              }}
                              className="p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/60 rounded-lg transition-colors"
                              title={isSuper ? 'Cambiar contraseña de Superusuario' : 'Cambiar contraseña del usuario'}
                            >
                              <Key className="w-4 h-4" />
                            </button>
                          )}
                          {actorCanTarget && (perms.isSuperuser || perms.canManageUser2FA) && u.id && (
                            u.totpEnabled ? (
                              <button
                                onClick={() => {
                                  setReset2faTarget({ id: u.id!, username: u.username });
                                  setReset2faPassword('');
                                  setReset2faError(null);
                                }}
                                className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-lg transition-colors"
                                title="2FA Activo — Clic para desactivar / restablecer Google Authenticator"
                              >
                                <Smartphone className="w-4 h-4" />
                              </button>
                            ) : (
                              <button
                                onClick={async () => {
                                  setSetup2faTarget({ id: u.id!, username: u.username, nombreApellido: u.nombreApellido });
                                  setSetup2faQr('');
                                  setSetup2faSecret('');
                                  setSetup2faCode('');
                                  setSetup2faActorPass('');
                                  setSetup2faBackupCodes(null);
                                  setSetup2faError(null);
                                  setCopiedSecret(false);
                                  setSetup2faLoading(true);
                                  try {
                                    const data = await sgpManager.adminSetupUserTwoFactor(u.id!);
                                    setSetup2faQr(data.qrDataUrl);
                                    setSetup2faSecret(data.manualSecret);
                                  } catch (err: any) {
                                    setSetup2faError(err?.message || 'No se pudo generar el código QR 2FA.');
                                  } finally {
                                    setSetup2faLoading(false);
                                  }
                                }}
                                className="p-1.5 text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-lg transition-colors"
                                title="Activar Google Authenticator (2FA) para este usuario"
                              >
                                <Smartphone className="w-4 h-4" />
                              </button>
                            )
                          )}
                          {perms.canEdit && (
                            <button
                              onClick={() => openEditUserModal(u)}
                              className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-lg transition-colors"
                              title="Modificar usuario y permisos"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {u.rol !== 'superusuario' && perms.canDelete && (
                            <button
                              onClick={() => u.id && handleDeleteUser(u.id, u.rol, u.username)}
                              className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg transition-colors"
                              title="Eliminar usuario"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            ) : usersPager.viewMode === 'lista' ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {usersPager.paginatedItems.map((u) => {
                  const isSuper = u.rol === 'superusuario';
                  const actorCanTarget = isSuper ? perms.isSuperuser : true;
                  return (
                    <div key={u.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-xs">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{u.nombreApellido}</span>
                          <span className="font-mono text-[11px] text-slate-500">@{u.username}</span>
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold">{u.rol}</span>
                        </div>
                        {u.email && <div className="text-[11px] text-slate-500">{u.email}</div>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {perms.canEdit && actorCanTarget && (
                          <button
                            onClick={() => openEditUserModal(u)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-lg"
                            title="Editar usuario"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}
                        {perms.canDelete && actorCanTarget && u.id && (
                          <button
                            onClick={() => u.id && handleDeleteUser(u.id, u.rol, u.username)}
                            className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg"
                            title="Eliminar usuario"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : usersPager.viewMode === 'cuadricula' ? (
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {usersPager.paginatedItems.map((u) => {
                  const isSuper = u.rol === 'superusuario';
                  const actorCanTarget = isSuper ? perms.isSuperuser : true;
                  return (
                    <div key={u.id} className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="font-bold text-sm text-slate-900 dark:text-white truncate">{u.nombreApellido}</div>
                        <div className="font-mono text-[11px] text-slate-500">@{u.username}</div>
                        <span className="inline-block px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold">{u.rol}</span>
                      </div>
                      <div className="flex items-center justify-end gap-1 pt-2 border-t border-slate-200 dark:border-slate-700">
                        {perms.canEdit && actorCanTarget && (
                          <button onClick={() => openEditUserModal(u)} className="p-1.5 text-blue-600 rounded-lg hover:bg-blue-50">
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {perms.canDelete && actorCanTarget && u.id && (
                          <button onClick={() => u.id && handleDeleteUser(u.id, u.rol, u.username)} className="p-1.5 text-red-500 rounded-lg hover:bg-red-50">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {usersPager.paginatedItems.map((u) => {
                  const isSuper = u.rol === 'superusuario';
                  const actorCanTarget = isSuper ? perms.isSuperuser : true;
                  return (
                    <div key={u.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="font-bold text-slate-900 dark:text-white truncate">{u.nombreApellido}</span>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0">@{u.username}</span>
                        <span className="text-[10px] font-semibold text-blue-600 shrink-0">{u.rol}</span>
                      </div>
                      {perms.canEdit && actorCanTarget && (
                        <button onClick={() => openEditUserModal(u)} className="p-1 text-blue-600 rounded">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {filteredUsers.length === 0 && (
              <div className="py-12 text-center text-slate-400">
                <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-semibold">No se encontraron funcionarios con los filtros aplicados</p>
                <p className="text-xs text-slate-500 mt-1">Prueba ajustar o limpiar los criterios de búsqueda</p>
              </div>
            )}
          </div>

          <PaginationFooter
            currentPage={usersPager.currentPage}
            totalPages={usersPager.totalPages}
            totalItems={usersPager.totalItems}
            startIndex={usersPager.startIndex}
            endIndex={usersPager.endIndex}
            pageSize={usersPager.pageSize}
            onPageChange={usersPager.setCurrentPage}
            onPageSizeChange={usersPager.setPageSize}
          />
        </div>
      )}

      {/* ======================= TAB 2: ROLES ======================= */}
      {activeTab === 'roles' && (
        <div className="space-y-4">
          {/* Collapsible Filter Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRoleFilters(!showRoleFilters)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                    showRoleFilters
                      ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  <span>{showRoleFilters ? 'Ocultar Filtros' : 'Mostrar Filtros'}</span>
                  {activeRoleFiltersCount > 0 && (
                    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] flex items-center justify-center font-black">
                      {activeRoleFiltersCount}
                    </span>
                  )}
                </button>

                {activeRoleFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearRoleFilters}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Limpiar filtros</span>
                  </button>
                )}
              </div>

              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Mostrando <strong className="text-slate-900 dark:text-white">{filteredRoles.length}</strong> de <strong className="text-slate-900 dark:text-white">{roles.length}</strong> roles
              </div>
            </div>

            {showRoleFilters && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 mt-3 border-t border-slate-100 dark:border-slate-800">
                {/* Search */}
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchRole}
                    onChange={(e) => setSearchRole(e.target.value)}
                    placeholder="Buscar rol por nombre, descripción o módulo..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                {/* Role Type */}
                <div>
                  <select
                    value={filterRoleType}
                    onChange={(e) => setFilterRoleType(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="TODOS">Tipo de Rol: Todos</option>
                    <option value="SISTEMA">Roles del Sistema (Base)</option>
                    <option value="PERSONALIZADO">Roles Personalizados</option>
                  </select>
                </div>

                {/* Can Delete */}
                <div>
                  <select
                    value={filterRoleCanDelete}
                    onChange={(e) => setFilterRoleCanDelete(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="TODOS">Permiso Borrado: Todos</option>
                    <option value="SI">Con permiso de borrado</option>
                    <option value="NO">Sin permiso de borrado</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <ViewModeToolbar
            viewMode={rolesPager.viewMode}
            onChangeViewMode={rolesPager.setViewMode}
            pageSize={rolesPager.pageSize}
            onChangePageSize={rolesPager.setPageSize}
            totalItems={rolesPager.totalItems}
            startIndex={rolesPager.startIndex}
            endIndex={rolesPager.endIndex}
          />

          {rolesPager.viewMode === 'cuadricula' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rolesPager.paginatedItems.map((r) => {
              const isSys = r.isSystem;
              return (
                <div
                  key={r.id || r.nombre}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between hover:border-blue-400 dark:hover:border-blue-600 transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className={`p-2 rounded-xl ${
                          isSys ? 'bg-amber-500/10 text-amber-600' : 'bg-indigo-500/10 text-indigo-600'
                        }`}>
                          <Shield className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{r.nombre}</span>
                          </h3>
                          <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isSys
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                              : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400'
                          }`}>
                            {isSys ? 'Rol del Sistema' : 'Rol Personalizado'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {perms.canEdit && (
                          <button
                            onClick={() => openEditRoleModal(r)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors"
                            title="Editar permisos del rol"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!isSys && perms.canDelete && (
                          <button
                            onClick={() => handleDeleteRole(r)}
                            className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors"
                            title="Eliminar rol personalizado"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 min-h-[32px]">
                      {r.descripcion || 'Sin descripción detallada.'}
                    </p>

                    {/* Permissions summary */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Modalidad de Operación:</span>
                        <span className={`font-bold ${r.readOnly ? 'text-amber-600 dark:text-amber-400' : 'text-blue-600 dark:text-blue-400'}`}>
                          {r.readOnly ? 'Solo Lectura (Consulta)' : 'Operativo'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Acciones:</span>
                        <div className="flex flex-wrap justify-end gap-1">
                          <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${!r.readOnly && r.canCreate !== false ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 line-through'}`}>
                            Carga
                          </span>
                          <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${!r.readOnly && r.canEdit !== false ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 line-through'}`}>
                            Editar
                          </span>
                          <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${!r.readOnly && r.canDelete ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 line-through'}`}>
                            Eliminar
                          </span>
                          <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${r.canExport !== false ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 line-through'}`}>
                            Exportar
                          </span>
                          {!r.readOnly && r.canResetCounters && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                              Reset
                            </span>
                          )}
                          {!r.readOnly && r.canChangeUserPasswords && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                              Claves
                            </span>
                          )}
                          {!r.readOnly && r.canManageUser2FA && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
                              2FA
                            </span>
                          )}
                          {!r.readOnly && (r.canConfigurePlazos || r.nombre === 'Administrador' || r.nombre === 'superusuario') && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                              Plazos
                            </span>
                          )}
                          {!r.readOnly && (r.canManageSeguimientoExpedientes || r.nombre === 'Administrador' || r.nombre === 'superusuario' || r.nombre.toLowerCase() === 'encargado de seguimiento') && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300">
                              Seguimiento
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Administrador de Módulos:</span>
                        <span className={`font-bold ${!r.readOnly && r.canAdminModules ? 'text-purple-600 dark:text-purple-400' : 'text-slate-400'}`}>
                          {!r.readOnly && r.canAdminModules ? '✓ Habilitado' : '✕ No'}
                        </span>
                      </div>
                    </div>

                    {/* Modules chips */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                        Módulos Autorizados ({r.allowedModules.length} de {visibleAvailableModules.length})
                      </span>
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto pr-1">
                        {r.allowedModules.map((mId) => {
                          const mDef = AVAILABLE_MODULES.find(m => m.id === mId);
                          return (
                            <span
                              key={mId}
                              className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                            >
                              {mDef?.label || mId}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          ) : rolesPager.viewMode === 'tabla' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto shadow-xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Rol</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3">Descripción</th>
                    <th className="py-2.5 px-3">Módulos</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rolesPager.paginatedItems.map((r) => (
                    <tr key={r.id || r.nombre} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">{r.nombre}</td>
                      <td className="py-2.5 px-3">{r.isSystem ? 'Sistema' : 'Personalizado'}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-xs truncate">{r.descripcion}</td>
                      <td className="py-2.5 px-3 font-mono">{r.allowedModules?.length || 0}</td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => openEditRoleModal(r)} className="p-1 text-blue-600 rounded hover:bg-blue-50">
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {!r.isSystem && (
                            <button onClick={() => handleDeleteRole(r)} className="p-1 text-red-500 rounded hover:bg-red-50">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : rolesPager.viewMode === 'lista' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 shadow-xs">
              {rolesPager.paginatedItems.map((r) => (
                <div key={r.id || r.nombre} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{r.nombre}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800">{r.isSystem ? 'Sistema' : 'Personalizado'}</span>
                      <span className="text-[10px] font-mono text-slate-500">{r.allowedModules?.length || 0} módulos</span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{r.descripcion}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => openEditRoleModal(r)} className="p-1.5 text-blue-600 rounded-lg hover:bg-blue-50">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    {!r.isSystem && (
                      <button onClick={() => handleDeleteRole(r)} className="p-1.5 text-red-500 rounded-lg hover:bg-red-50">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 shadow-xs">
              {rolesPager.paginatedItems.map((r) => (
                <div key={r.id || r.nombre} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="font-bold text-slate-900 dark:text-white truncate">{r.nombre}</span>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">{r.allowedModules?.length || 0} mód.</span>
                  </div>
                  <button onClick={() => openEditRoleModal(r)} className="p-1 text-blue-600 rounded">
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {filteredRoles.length === 0 && (
            <div className="py-12 text-center text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
              <Shield className="w-10 h-10 mx-auto mb-2 opacity-40" />
              <p className="text-sm font-semibold">No se encontraron roles con los filtros aplicados</p>
              <p className="text-xs text-slate-500 mt-1">Prueba ajustar o limpiar los criterios de búsqueda</p>
            </div>
          )}

          <PaginationFooter
            currentPage={rolesPager.currentPage}
            totalPages={rolesPager.totalPages}
            totalItems={rolesPager.totalItems}
            startIndex={rolesPager.startIndex}
            endIndex={rolesPager.endIndex}
            pageSize={rolesPager.pageSize}
            onPageChange={rolesPager.setCurrentPage}
            onPageSizeChange={rolesPager.setPageSize}
          />
        </div>
      )}

      {/* ======================= MODAL: CREATE / EDIT USER ======================= */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-600/10 text-blue-600 rounded-xl">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {editingUser ? 'Modificar Usuario y Permisos' : 'Crear Nuevo Usuario del Sistema'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Definición de rol, permisos granulares de operación y módulos autorizados.
                  </p>
                </div>
              </div>
              <button onClick={() => setIsUserModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {userError && (
              <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl text-red-600 dark:text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{userError}</span>
              </div>
            )}

            <form noValidate onSubmit={handleSaveUser} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Apellido y Nombre *
                  </label>
                  <input
                    type="text"
                    required
                    value={nombreApellido}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNombreApellido(val);
                      if (!editingUser && !usernameManuallyEdited) {
                        setUsername(buildUsernameFromFullName(val, users));
                      }
                    }}
                    placeholder="ej. Gómez, Roberto Manuel"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Correo Electrónico *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ej. dif.policia@formosa.gov.ar"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Usuario del Sistema *
                    </label>
                    {!editingUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setUsernameManuallyEdited(false);
                          setUsername(buildUsernameFromFullName(nombreApellido, users));
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                        title="Regenerar usuario automáticamente desde Apellido y Nombre"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Auto</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (!editingUser) setUsernameManuallyEdited(true);
                    }}
                    placeholder="Se genera desde Apellido y Nombre (ej. gomez.roberto)"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                  {!editingUser && (
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Generado automáticamente conforme a Apellido y Nombre (editable si lo desea).
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {editingUser && editingUser.hasPassword !== false ? 'Nueva Contraseña (opcional)' : 'Contraseña Inicial Generada *'}
                    </label>
                    {!editingUser && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPassword(generateSecurePassword(12));
                            setShowPassword(true);
                            setCopiedCredentials(false);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
                          title="Generar otra contraseña aleatoria segura"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Regenerar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (navigator?.clipboard?.writeText) {
                              navigator.clipboard.writeText(`Usuario: ${username || '(pendiente)'}\nContraseña: ${password}`);
                              setCopiedCredentials(true);
                              setTimeout(() => setCopiedCredentials(false), 2500);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                          title="Copiar usuario y contraseña generados"
                        >
                          {copiedCredentials ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedCredentials ? 'Copiado' : 'Copiar'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={!editingUser || editingUser.hasPassword === false}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={editingUser && editingUser.hasPassword !== false ? 'Dejar vacío para mantener la actual' : 'Mín. 8 caracteres (letras y números)'}
                      className="w-full px-3 py-2 pr-9 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    {!editingUser
                      ? 'Se genera automáticamente de forma aleatoria; cópiela para entregar al usuario.'
                      : 'Política de seguridad: mínimo 8 caracteres con al menos una letra y un número.'}
                  </span>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Rol en el Sistema *
                  </label>
                  <select
                    value={rol}
                    onChange={(e) => handleRoleSelectionChange(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-bold"
                  >
                    <optgroup label="Roles del Sistema">
                      <option value="Solo Lectura">Solo Lectura (Únicamente visualización)</option>
                      <option value="Cargador de Datos">Cargador de Datos (Solo alta de registros)</option>
                      <option value="Operador">Operador (Carga y edición sin borrado)</option>
                      <option value="Perito Forense">Perito Forense (Pericias y evidencias)</option>
                      <option value="Encargado de Seguimiento">Encargado de Seguimiento (Administra Seguimiento de Expedientes)</option>
                      <option value="Jefe de Turno">Jefe de Turno (Supervisión y reinicio de series)</option>
                      <option value="Auditor">Auditor (Solo lectura y auditoría)</option>
                      <option value="Administrador">Administrador (Gestión completa del sistema)</option>
                      {currentUser.rol === 'superusuario' && (
                        <option value="superusuario">Superusuario (Acceso irrestricto total)</option>
                      )}
                    </optgroup>
                    {roles.filter(r => !SYSTEM_ROLE_NAMES.includes(r.nombre)).length > 0 && (
                      <optgroup label="Roles Personalizados">
                        {roles
                          .filter(r => !SYSTEM_ROLE_NAMES.includes(r.nombre))
                          .map((cr) => (
                            <option key={cr.id || cr.nombre} value={cr.nombre}>
                              {cr.nombre} {cr.descripcion ? `- ${cr.descripcion.slice(0, 30)}...` : ''}
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              </div>

              {/* Permisos Granulares de Acción y Delegaciones Cruzadas */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Permisos Granulares de Operación
                </div>

                {/* Solo Lectura */}
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50">
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-amber-600" />
                      <span>Modo Solo Lectura</span>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Restringe al usuario a consultar registros e informes sin poder cargar, editar ni eliminar.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rol !== 'superusuario' && readOnly}
                      disabled={rol === 'superusuario'}
                      onChange={(e) => {
                        const ro = e.target.checked;
                        setReadOnly(ro);
                        if (ro) {
                          setCanCreate(false);
                          setCanEdit(false);
                          setCanDelete(false);
                          setCanResetCounters(false);
                          setCanChangeUserPasswords(false);
                          setCanManageUser2FA(false);
                          setCanConfigurePlazos(false);
                          setCanManageSeguimientoExpedientes(false);
                          setCanAdminModules(false);
                        } else {
                          setCanCreate(true);
                        }
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                  </label>
                </div>

                {/* Matriz rápida de permisos: Carga / Edición / Eliminación / Exportación / Reinicio */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${rol !== 'superusuario' && readOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Carga / Alta de Datos</span>
                      <span className="text-[10px] text-slate-500">Crear expedientes, folios, legajos</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || (!readOnly && canCreate)}
                      disabled={rol === 'superusuario'}
                      onChange={(e) => {
                        setCanCreate(e.target.checked);
                        if (e.target.checked) setReadOnly(false);
                      }}
                      className="w-4 h-4 rounded text-blue-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${rol !== 'superusuario' && readOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Edición / Modificación</span>
                      <span className="text-[10px] text-slate-500">Actualizar registros existentes</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || (!readOnly && canEdit)}
                      disabled={rol === 'superusuario'}
                      onChange={(e) => {
                        setCanEdit(e.target.checked);
                        if (e.target.checked) setReadOnly(false);
                      }}
                      className="w-4 h-4 rounded text-indigo-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${rol !== 'superusuario' && readOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Eliminar Contenido</span>
                      <span className="text-[10px] text-slate-500">Borrar expedientes, folios, legajos</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || (!readOnly && canDelete)}
                      disabled={rol === 'superusuario'}
                      onChange={(e) => {
                        setCanDelete(e.target.checked);
                        if (e.target.checked) setReadOnly(false);
                      }}
                      className="w-4 h-4 rounded text-emerald-600"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer">
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Exportar PDF / Reportes</span>
                      <span className="text-[10px] text-slate-500">Fichas, listados y Excel/CSV</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || canExport}
                      disabled={rol === 'superusuario'}
                      onChange={(e) => setCanExport(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${rol !== 'superusuario' && readOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer sm:col-span-2`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Reinicio de Series / Contadores y Depuración</span>
                      <span className="text-[10px] text-slate-500">Reiniciar ciclos de numerario o depurar registros históricos</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || (!readOnly && canResetCounters)}
                      disabled={rol === 'superusuario'}
                      onChange={(e) => {
                        setCanResetCounters(e.target.checked);
                        if (e.target.checked) setReadOnly(false);
                      }}
                      className="w-4 h-4 rounded text-rose-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${(rol !== 'superusuario' && readOnly) || (!perms.isSuperuser && !perms.canChangeUserPasswords) ? 'opacity-60' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Cambiar Contraseñas de Otros</span>
                      <span className="text-[10px] text-slate-500">Restablecer claves de otros usuarios</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || (!readOnly && canChangeUserPasswords)}
                      disabled={rol === 'superusuario' || (!perms.isSuperuser && !perms.canChangeUserPasswords)}
                      onChange={(e) => {
                        setCanChangeUserPasswords(e.target.checked);
                        if (e.target.checked) {
                          setReadOnly(false);
                          setAllowedModules((prev) => (prev.includes('usuarios') ? prev : [...prev, 'usuarios']));
                        }
                      }}
                      className="w-4 h-4 rounded text-amber-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${(rol !== 'superusuario' && readOnly) || (!perms.isSuperuser && !perms.canManageUser2FA) ? 'opacity-60' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Activar / Desactivar 2FA de Otros</span>
                      <span className="text-[10px] text-slate-500">Gestionar Google Authenticator ajeno</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || (!readOnly && canManageUser2FA)}
                      disabled={rol === 'superusuario' || (!perms.isSuperuser && !perms.canManageUser2FA)}
                      onChange={(e) => {
                        setCanManageUser2FA(e.target.checked);
                        if (e.target.checked) {
                          setReadOnly(false);
                          setAllowedModules((prev) => (prev.includes('usuarios') ? prev : [...prev, 'usuarios']));
                        }
                      }}
                      className="w-4 h-4 rounded text-teal-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${(rol !== 'superusuario' && readOnly) || (!perms.isSuperuser && !perms.canConfigurePlazos) ? 'opacity-60' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer sm:col-span-2`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Configurar Plazos de Informes</span>
                      <span className="text-[10px] text-slate-500">Habilita modificar días para confección y semáforo de vencimientos</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || (!readOnly && canConfigurePlazos)}
                      disabled={rol === 'superusuario' || (!perms.isSuperuser && !perms.canConfigurePlazos)}
                      onChange={(e) => {
                        setCanConfigurePlazos(e.target.checked);
                        if (e.target.checked) {
                          setReadOnly(false);
                          setAllowedModules((prev) => (prev.includes('catalogos') ? prev : [...prev, 'catalogos']));
                        }
                      }}
                      className="w-4 h-4 rounded text-sky-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${rol !== 'superusuario' && readOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer sm:col-span-2`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Administrar Seguimiento de Expedientes (botón derecho)</span>
                      <span className="text-[10px] text-slate-500">Permite registrar novedades, cambiar estado/prioridad, programar controles y marcar alertas en Seguimiento de Expedientes</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || (!readOnly && canManageSeguimientoExpedientes)}
                      disabled={rol === 'superusuario'}
                      onChange={(e) => {
                        setCanManageSeguimientoExpedientes(e.target.checked);
                        if (e.target.checked) {
                          setReadOnly(false);
                          setAllowedModules((prev) => (prev.includes('seguimiento_expedientes') ? prev : [...prev, 'seguimiento_expedientes']));
                        }
                      }}
                      className="w-4 h-4 rounded text-violet-600"
                    />
                  </label>
                </div>

                {/* Personalizar Módulos y Submódulos */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <FolderTree className="w-3.5 h-3.5 text-amber-500" />
                      <span>Personalizar Módulos y Submódulos</span>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Permite acceder al Administrador Visual de Módulos, reordenar el menú, crear carpetas principales y configurar accesos.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rol === 'superusuario' || (!readOnly && canAdminModules)}
                      disabled={rol === 'superusuario'}
                      onChange={(e) => {
                        setCanAdminModules(e.target.checked);
                        if (e.target.checked) setReadOnly(false);
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                  </label>
                </div>

              </div>

              {/* Módulos Habilitados */}
              <div>
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Módulos Habilitados para este Usuario ({allowedModules.length} seleccionados):
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs max-h-48 overflow-y-auto p-1">
                  {visibleAvailableModules.map((m) => {
                    const isChecked = allowedModules.includes(m.id);
                    const isAuditRestricted = m.id === 'auditoria' && rol !== 'superusuario';
                    return (
                      <label
                        key={m.id}
                        className={`flex items-center gap-2 p-2 rounded-xl border transition-colors ${
                          isAuditRestricted
                            ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-400'
                            : isChecked
                            ? 'cursor-pointer bg-blue-50/50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200 font-semibold'
                            : 'cursor-pointer bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={!isAuditRestricted && isChecked}
                          disabled={isAuditRestricted}
                          onChange={() => handleToggleUserModule(m.id)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span className="truncate">{m.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md transition-all active:scale-95"
                >
                  {editingUser ? 'Guardar Cambios' : 'Registrar Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================= MODAL: CREATE / EDIT ROLE ======================= */}
      {isRoleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-600/10 text-indigo-600 rounded-xl">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {editingRole ? `Modificar Rol: ${editingRole.nombre}` : 'Crear Nuevo Rol Personalizado'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Define la jerarquía de permisos, accesos y módulos autorizados para este perfil operativo.
                  </p>
                </div>
              </div>
              <button onClick={() => setIsRoleModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {roleError && (
              <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl text-red-600 dark:text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{roleError}</span>
              </div>
            )}

            <form noValidate onSubmit={handleSaveRole} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nombre del Rol *
                  </label>
                  <input
                    type="text"
                    required
                    value={roleNombre}
                    onChange={(e) => setRoleNombre(e.target.value)}
                    placeholder="ej. Perito Balístico, Oficial de Guardia"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Descripción del Perfil
                  </label>
                  <input
                    type="text"
                    value={roleDescripcion}
                    onChange={(e) => setRoleDescripcion(e.target.value)}
                    placeholder="ej. Acceso a evidencias periciales y causas judiciales"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Toggles de Permisos Especiales */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Permisos Granulares del Perfil
                </div>

                {/* Solo Lectura */}
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50">
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-amber-600" />
                      <span>Modo Solo Lectura</span>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Deshabilita carga, edición, eliminación y reinicios para usuarios de este rol.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={roleReadOnly}
                      disabled={roleNombre === 'superusuario'}
                      onChange={(e) => {
                        const ro = e.target.checked;
                        setRoleReadOnly(ro);
                        if (ro) {
                          setRoleCanCreate(false);
                          setRoleCanEdit(false);
                          setRoleCanDelete(false);
                          setRoleCanResetCounters(false);
                          setRoleCanChangeUserPasswords(false);
                          setRoleCanManageUser2FA(false);
                          setRoleCanConfigurePlazos(false);
                          setRoleCanManageSeguimientoExpedientes(false);
                          setRoleCanAdminModules(false);
                        } else {
                          setRoleCanCreate(true);
                        }
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${roleReadOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Carga / Alta</span>
                      <span className="text-[10px] text-slate-500">Permite crear nuevos registros</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={!roleReadOnly && roleCanCreate}
                      disabled={roleNombre === 'superusuario'}
                      onChange={(e) => {
                        setRoleCanCreate(e.target.checked);
                        if (e.target.checked) setRoleReadOnly(false);
                      }}
                      className="w-4 h-4 rounded text-indigo-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${roleReadOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Edición / Modificar</span>
                      <span className="text-[10px] text-slate-500">Permite editar registros existentes</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={!roleReadOnly && roleCanEdit}
                      disabled={roleNombre === 'superusuario'}
                      onChange={(e) => {
                        setRoleCanEdit(e.target.checked);
                        if (e.target.checked) setRoleReadOnly(false);
                      }}
                      className="w-4 h-4 rounded text-indigo-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${roleReadOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Eliminar Registros</span>
                      <span className="text-[10px] text-slate-500">Permite borrar registros del sistema</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={!roleReadOnly && roleCanDelete}
                      disabled={roleNombre === 'superusuario'}
                      onChange={(e) => {
                        setRoleCanDelete(e.target.checked);
                        if (e.target.checked) setRoleReadOnly(false);
                      }}
                      className="w-4 h-4 rounded text-indigo-600"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer">
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Exportar PDF / Reportes</span>
                      <span className="text-[10px] text-slate-500">Fichas, reportes y Excel/CSV</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={roleCanExport}
                      disabled={roleNombre === 'superusuario'}
                      onChange={(e) => setRoleCanExport(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${roleReadOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer sm:col-span-2`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Reinicio de Series / Contadores y Depuración</span>
                      <span className="text-[10px] text-slate-500">Habilita reinicio de numerario o depuración de períodos</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={!roleReadOnly && roleCanResetCounters}
                      disabled={roleNombre === 'superusuario'}
                      onChange={(e) => {
                        setRoleCanResetCounters(e.target.checked);
                        if (e.target.checked) setRoleReadOnly(false);
                      }}
                      className="w-4 h-4 rounded text-rose-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${roleReadOnly || (!perms.isSuperuser && !perms.canChangeUserPasswords) ? 'opacity-60' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Cambiar Contraseñas de Otros</span>
                      <span className="text-[10px] text-slate-500">Restablecer claves de otros usuarios</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={!roleReadOnly && roleCanChangeUserPasswords}
                      disabled={roleNombre === 'superusuario' || (!perms.isSuperuser && !perms.canChangeUserPasswords)}
                      onChange={(e) => {
                        setRoleCanChangeUserPasswords(e.target.checked);
                        if (e.target.checked) {
                          setRoleReadOnly(false);
                          setRoleAllowedModules((prev) => (prev.includes('usuarios') ? prev : [...prev, 'usuarios']));
                        }
                      }}
                      className="w-4 h-4 rounded text-amber-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${roleReadOnly || (!perms.isSuperuser && !perms.canManageUser2FA) ? 'opacity-60' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Activar / Desactivar 2FA de Otros</span>
                      <span className="text-[10px] text-slate-500">Gestionar Google Authenticator ajeno</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={!roleReadOnly && roleCanManageUser2FA}
                      disabled={roleNombre === 'superusuario' || (!perms.isSuperuser && !perms.canManageUser2FA)}
                      onChange={(e) => {
                        setRoleCanManageUser2FA(e.target.checked);
                        if (e.target.checked) {
                          setRoleReadOnly(false);
                          setRoleAllowedModules((prev) => (prev.includes('usuarios') ? prev : [...prev, 'usuarios']));
                        }
                      }}
                      className="w-4 h-4 rounded text-teal-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${roleReadOnly || (!perms.isSuperuser && !perms.canConfigurePlazos) ? 'opacity-60' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer sm:col-span-2`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Configurar Plazos de Informes</span>
                      <span className="text-[10px] text-slate-500">Habilita modificar días de vencimiento y alertas de semáforo</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={!roleReadOnly && roleCanConfigurePlazos}
                      disabled={roleNombre === 'superusuario' || (!perms.isSuperuser && !perms.canConfigurePlazos)}
                      onChange={(e) => {
                        setRoleCanConfigurePlazos(e.target.checked);
                        if (e.target.checked) {
                          setRoleReadOnly(false);
                          setRoleAllowedModules((prev) => (prev.includes('catalogos') ? prev : [...prev, 'catalogos']));
                        }
                      }}
                      className="w-4 h-4 rounded text-sky-600"
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border ${roleReadOnly ? 'opacity-50' : ''} bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 cursor-pointer sm:col-span-2`}>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">Administrar Seguimiento de Expedientes (botón derecho)</span>
                      <span className="text-[10px] text-slate-500">Habilita el menú contextual de administración en el módulo Seguimiento de Expedientes</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={!roleReadOnly && roleCanManageSeguimientoExpedientes}
                      disabled={roleNombre === 'superusuario'}
                      onChange={(e) => {
                        setRoleCanManageSeguimientoExpedientes(e.target.checked);
                        if (e.target.checked) {
                          setRoleReadOnly(false);
                          setRoleAllowedModules((prev) => (prev.includes('seguimiento_expedientes') ? prev : [...prev, 'seguimiento_expedientes']));
                        }
                      }}
                      className="w-4 h-4 rounded text-violet-600"
                    />
                  </label>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                      Administrador de Módulos del Sistema
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Habilita la reordenación de módulos y conversión en submódulos desde el panel principal.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!roleReadOnly && roleCanAdminModules}
                      disabled={roleNombre === 'superusuario'}
                      onChange={(e) => {
                        setRoleCanAdminModules(e.target.checked);
                        if (e.target.checked) setRoleReadOnly(false);
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>
              </div>

              {/* Matriz de Módulos Autorizados */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Módulos Autorizados para este Rol ({roleAllowedModules.length} seleccionados):
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllRoleModules}
                      className="text-[11px] font-bold text-indigo-600 hover:underline"
                    >
                      Marcar Todos
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={handleDeselectAllRoleModules}
                      className="text-[11px] font-bold text-slate-500 hover:underline"
                    >
                      Deseleccionar
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs max-h-56 overflow-y-auto p-1">
                  {visibleAvailableModules.map((m) => {
                    const isChecked = roleAllowedModules.includes(m.id);
                    const isAuditRestricted = m.id === 'auditoria' && roleNombre !== 'superusuario';
                    return (
                      <label
                        key={m.id}
                        className={`flex items-center gap-2 p-2 rounded-xl border transition-colors ${
                          isAuditRestricted
                            ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-400'
                            : isChecked
                            ? 'cursor-pointer bg-indigo-50/50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-900 text-indigo-900 dark:text-indigo-200 font-semibold'
                            : 'cursor-pointer bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={!isAuditRestricted && isChecked}
                          disabled={isAuditRestricted}
                          onChange={() => handleToggleRoleModule(m.id)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span className="truncate">{m.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsRoleModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md transition-all active:scale-95"
                >
                  {editingRole ? 'Guardar Cambios de Rol' : 'Crear Rol Personalizado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteUserConfirm)}
        onClose={() => setDeleteUserConfirm(null)}
        onConfirm={executeDeleteUser}
        title="Confirmar Eliminación de Usuario"
        message={`¿Confirma que desea eliminar al usuario "${deleteUserConfirm?.username || ''}" del sistema? Sus sesiones activas serán revocadas inmediatamente.`}
        confirmText="Eliminar Usuario"
        danger={true}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteRoleConfirm)}
        onClose={() => setDeleteRoleConfirm(null)}
        onConfirm={executeDeleteRole}
        title="Confirmar Eliminación de Rol"
        message={`¿Confirma que desea eliminar el rol "${deleteRoleConfirm?.nombre || ''}"? Los usuarios asignados a este rol deberán ser reasignados.`}
        confirmText="Eliminar Rol"
        danger={true}
      />

      {reset2faTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setReset2faError(null);
              if (!reset2faPassword.trim()) {
                setReset2faError('Ingrese su contraseña actual para confirmar.');
                return;
              }
              setReset2faLoading(true);
              try {
                await sgpManager.adminDisableUserTwoFactor(
                  reset2faTarget.id,
                  reset2faPassword
                );
                setActionFeedback({
                  success: true,
                  message: `Google Authenticator (2FA) y dispositivos de confianza de "${reset2faTarget.username}" desactivados.`
                });
                setReset2faTarget(null);
                await loadData();
                onRefresh();
              } catch (err: any) {
                setReset2faError(err?.message || 'No se pudo desactivar el 2FA.');
              } finally {
                setReset2faLoading(false);
              }
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Desactivar / Restablecer 2FA de @{reset2faTarget.username}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReset2faTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Esta acción desactivará Google Authenticator y eliminará los dispositivos de confianza de este usuario. Luego podrá volver a activarlo si lo desea.
            </p>
            {reset2faError && (
              <div className="flex items-center gap-2 p-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl text-red-600 dark:text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{reset2faError}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Su Contraseña Actual *
              </label>
              <input
                type="password"
                required
                autoFocus
                value={reset2faPassword}
                onChange={(e) => setReset2faPassword(e.target.value)}
                placeholder="Confirme su contraseña actual"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setReset2faTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={reset2faLoading}
                className="px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl disabled:opacity-50"
              >
                {reset2faLoading ? 'Desactivando...' : 'Desactivar 2FA'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================= MODAL: DELEGATED PASSWORD CHANGE ======================= */}
      {changePwTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setChangePwError(null);
              if (changePwNew !== changePwConfirmNew) {
                setChangePwError('La nueva contraseña y su confirmación no coinciden.');
                return;
              }
              if (changePwNew.length < 8 || !/[A-Za-z]/.test(changePwNew) || !/\d/.test(changePwNew)) {
                setChangePwError('La nueva contraseña debe tener al menos 8 caracteres con letras y números.');
                return;
              }
              if (!changePwActorPass.trim()) {
                setChangePwError('Debe ingresar su propia contraseña actual para autorizar el cambio.');
                return;
              }
              setChangePwLoading(true);
              try {
                await sgpManager.adminChangeUserPassword(changePwTarget.id, changePwNew, changePwActorPass);
                setActionFeedback({
                  success: true,
                  message: `Contraseña de "${changePwTarget.username}" actualizada correctamente.`
                });
                setChangePwTarget(null);
                await loadData();
                onRefresh();
              } catch (err: any) {
                setChangePwError(err?.message || 'No se pudo cambiar la contraseña.');
              } finally {
                setChangePwLoading(false);
              }
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-amber-500" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Cambiar Contraseña de @{changePwTarget.username}
                  </h3>
                  <p className="text-[11px] text-slate-500">{changePwTarget.nombreApellido}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChangePwTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {changePwError && (
              <div className="flex items-center gap-2 p-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl text-red-600 dark:text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{changePwError}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nueva Contraseña del Usuario *
                </label>
                <div className="relative">
                  <input
                    type={changePwShowPass ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={changePwNew}
                    onChange={(e) => setChangePwNew(e.target.value)}
                    placeholder="Mín. 8 caracteres (letras y números)"
                    className="w-full px-3 py-2 pr-9 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setChangePwShowPass((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {changePwShowPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Repetir Nueva Contraseña *
                </label>
                <input
                  type={changePwShowPass ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={changePwConfirmNew}
                  onChange={(e) => setChangePwConfirmNew(e.target.value)}
                  placeholder="Repita la nueva contraseña"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Su Contraseña Actual (Confirmación de Seguridad) *
                </label>
                <input
                  type="password"
                  required
                  value={changePwActorPass}
                  onChange={(e) => setChangePwActorPass(e.target.value)}
                  placeholder="Ingrese su propia contraseña actual"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setChangePwTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={changePwLoading}
                className="px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl disabled:opacity-50"
              >
                {changePwLoading ? 'Actualizando...' : 'Actualizar Contraseña'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================= MODAL: DELEGATED 2FA ACTIVATION ======================= */}
      {setup2faTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-teal-500" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Activar Google Authenticator (2FA)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Para @{setup2faTarget.username} ({setup2faTarget.nombreApellido})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSetup2faTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {setup2faError && (
              <div className="flex items-center gap-2 p-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl text-red-600 dark:text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{setup2faError}</span>
              </div>
            )}

            {setup2faBackupCodes ? (
              <div className="space-y-4">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                  Google Authenticator activado exitosamente para @{setup2faTarget.username}. Entregue estos códigos de respaldo de un solo uso al funcionario:
                </div>
                <div className="grid grid-cols-2 gap-2 p-3 bg-slate-100 dark:bg-slate-800 rounded-xl font-mono text-xs text-center">
                  {setup2faBackupCodes.map((c) => (
                    <div key={c} className="px-2 py-1.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 font-bold">
                      {c}
                    </div>
                  ))}
                </div>
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setSetup2faTarget(null)}
                    className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl"
                  >
                    Finalizar
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSetup2faError(null);
                  if (!setup2faCode.trim() || !setup2faActorPass.trim()) {
                    setSetup2faError('Ingrese el código de 6 dígitos de Google Authenticator y su contraseña actual.');
                    return;
                  }
                  setSetup2faLoading(true);
                  try {
                    const res = await sgpManager.adminEnableUserTwoFactor(
                      setup2faTarget.id,
                      setup2faActorPass,
                      setup2faCode
                    );
                    setSetup2faBackupCodes(res.backupCodes);
                    setActionFeedback({
                      success: true,
                      message: `Google Authenticator (2FA) activado para "${setup2faTarget.username}".`
                    });
                    await loadData();
                    onRefresh();
                  } catch (err: any) {
                    setSetup2faError(err?.message || 'No se pudo activar el 2FA.');
                  } finally {
                    setSetup2faLoading(false);
                  }
                }}
                className="space-y-4"
              >
                {setup2faQr ? (
                  <div className="flex flex-col items-center gap-2 p-3 bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700">
                    <img
                      src={setup2faQr}
                      alt="Código QR 2FA"
                      className="w-44 h-44 rounded-xl bg-white p-2 border border-slate-200"
                    />
                    <div className="text-[11px] text-slate-500 text-center">
                      Escanee este QR con Google Authenticator en el teléfono del funcionario o ingrese la clave manual:
                    </div>
                    <div className="flex items-center gap-2 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 max-w-full">
                      <code className="text-[11px] font-mono font-bold text-slate-800 dark:text-slate-200 break-all">
                        {setup2faSecret}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(setup2faSecret).then(() => setCopiedSecret(true)).catch(() => {});
                        }}
                        className="text-[10px] font-bold text-teal-600 hover:underline shrink-0"
                      >
                        {copiedSecret ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-500">
                    {setup2faLoading ? 'Generando código QR seguro...' : 'No se pudo cargar el código QR.'}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Código de 6 dígitos (Google Authenticator) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={8}
                    value={setup2faCode}
                    onChange={(e) => setSetup2faCode(e.target.value)}
                    placeholder="000000"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono text-center tracking-widest"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Su Contraseña Actual (Confirmación) *
                  </label>
                  <input
                    type="password"
                    required
                    value={setup2faActorPass}
                    onChange={(e) => setSetup2faActorPass(e.target.value)}
                    placeholder="Confirme con su contraseña actual"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSetup2faTarget(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={setup2faLoading || !setup2faQr}
                    className="px-4 py-2 text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white rounded-xl disabled:opacity-50"
                  >
                    {setup2faLoading ? 'Activando...' : 'Verificar y Activar 2FA'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

    </div>
  );
};
