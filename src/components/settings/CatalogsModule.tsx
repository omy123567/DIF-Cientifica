import React, { useState, useMemo, useEffect } from 'react';
import {
  Settings,
  Plus,
  Trash2,
  Tag,
  Shield,
  Search,
  Filter,
  Archive,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Save,
  Lock
} from 'lucide-react';
import { DynamicCatalog, InstitutionalConfig } from '../../types/sgp';
import { sgpManager, db } from '../../db/dexieDb';
import { MembreteEditorModule } from './MembreteEditorModule';
import { usePermissions } from '../../context/PermissionsContext';
import {
  useViewModePagination,
  ViewModeToolbar,
  PaginationFooter
} from '../common/ViewModePagination';

interface CatalogsModuleProps {
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  delegacionId?: number;
  onNavigate?: (module: string) => void;
  onRefresh: () => void;
}

const REQUIRED_CATEGORIES: { id: string; label: string }[] = [
  { id: 'Juzgado', label: 'Juzgados / Fiscalías' },
  { id: 'Dependencia', label: 'Dependencias' },
  { id: 'Requerimiento', label: 'Requerimientos' },
  { id: 'Oficio', label: 'Tipos de Oficio' },
  { id: 'Jerarquias', label: 'Jerarquías Policiales' },
  { id: 'ElementoTipo', label: 'Tipos de Elemento' },
  { id: 'MarcaElemento', label: 'Marcas de Elemento' },
  { id: 'TareaPericial', label: 'Tareas Periciales de Elementos' },
  { id: 'SalaStand', label: 'Stands (Sala de Secuestros)' },
  { id: 'Tarea Realizada', label: 'Tareas Realizadas de Expedientes' }
];

export const CatalogsModule: React.FC<CatalogsModuleProps> = ({
  catalogs,
  institutionalConfig,
  delegacionId = 1,
  onNavigate,
  onRefresh
}) => {
  const perms = usePermissions();
  const canConfigurePlazos = perms.canConfigurePlazos;
  const [activeTab, setActiveTab] = useState<'plazos' | 'catalogos' | 'membrete'>(() =>
    perms.canConfigurePlazos ? 'plazos' : 'catalogos'
  );
  const [activeCategory, setActiveCategory] = useState<string>('Juzgado');
  const [newValue, setNewValue] = useState('');
  const [searchItem, setSearchItem] = useState('');
  const [showFilters, setShowFilters] = useState(true);

  // Configurable deadlines for Expediente / Informe Pericial
  const [diasParaInforme, setDiasParaInforme] = useState<number>(
    institutionalConfig.diasParaInforme ?? 10
  );
  const [diasAlertaProximo, setDiasAlertaProximo] = useState<number>(
    institutionalConfig.diasAlertaProximo ?? 3
  );
  const [isSavingPlazo, setIsSavingPlazo] = useState(false);
  const [plazoSavedMsg, setPlazoSavedMsg] = useState<string | null>(null);
  const [plazoErrorMsg, setPlazoErrorMsg] = useState<string | null>(null);
  const [catalogErrorMsg, setCatalogErrorMsg] = useState<string | null>(null);
  const [catalogSuccessMsg, setCatalogSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setDiasParaInforme(institutionalConfig.diasParaInforme ?? 10);
    setDiasAlertaProximo(institutionalConfig.diasAlertaProximo ?? 3);
  }, [institutionalConfig.diasParaInforme, institutionalConfig.diasAlertaProximo]);

  const activeCategoryLabel =
    REQUIRED_CATEGORIES.find((c) => c.id === activeCategory)?.label || activeCategory;

  // Active Category Items filtered by search
  const allCategoryItems = useMemo(() => {
    return catalogs.filter((c) => c.category === activeCategory);
  }, [catalogs, activeCategory]);

  const items = useMemo(() => {
    if (!searchItem.trim()) return allCategoryItems;
    const q = searchItem.toLowerCase().trim();
    return allCategoryItems.filter((c) => String(c.value ?? '').toLowerCase().includes(q));
  }, [allCategoryItems, searchItem]);

  const viewPager = useViewModePagination('catalogos', items, {
    defaultViewMode: 'lista',
    defaultPageSize: 20
  });

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!perms.canCreate) return;
    setCatalogErrorMsg(null);
    setCatalogSuccessMsg(null);

    const cleanVal = newValue.trim().replace(/\s+/g, ' ');
    if (!cleanVal) return;

    const normalizedVal = cleanVal.toLowerCase();
    const duplicateItem = allCategoryItems.find(
      (c) => String(c.value ?? '').trim().replace(/\s+/g, ' ').toLowerCase() === normalizedVal
    );
    if (duplicateItem) {
      setCatalogErrorMsg(
        `No se puede agregar: "${duplicateItem.value}" ya se encuentra cargada en ${activeCategoryLabel} (validación sin distinción de mayúsculas/minúsculas).`
      );
      return;
    }

    try {
      await sgpManager.addDynamicCatalog({
        category: activeCategory,
        value: cleanVal
      });
      setNewValue('');
      setCatalogSuccessMsg(`Opción "${cleanVal}" agregada a ${activeCategoryLabel}.`);
      setTimeout(() => setCatalogSuccessMsg(null), 3500);
      await onRefresh();
    } catch (err: any) {
      setCatalogErrorMsg(err?.message || 'No se pudo agregar la opción al catálogo.');
    }
  };

  const handleDeleteItem = async (id?: number) => {
    if (!perms.canDelete) return;
    if (!id) return;
    setCatalogErrorMsg(null);
    try {
      await sgpManager.deleteDynamicCatalog(id);
      await onRefresh();
    } catch (err: any) {
      setCatalogErrorMsg(err?.message || 'No se pudo eliminar la opción del catálogo.');
    }
  };

  const handleSavePlazos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigurePlazos) {
      setPlazoErrorMsg('No posee permisos para especificar los plazos de informes.');
      return;
    }
    setPlazoErrorMsg(null);
    setPlazoSavedMsg(null);

    const parsedInforme = Math.max(1, Math.min(365, Math.round(Number(diasParaInforme) || 10)));
    const parsedProximo = Math.max(0, Math.min(parsedInforme, Math.round(Number(diasAlertaProximo) ?? 3)));

    setIsSavingPlazo(true);
    try {
      await sgpManager.saveInstitutionalConfig(
        {
          ...institutionalConfig,
          diasParaInforme: parsedInforme,
          diasAlertaProximo: parsedProximo
        },
        delegacionId
      );
      setDiasParaInforme(parsedInforme);
      setDiasAlertaProximo(parsedProximo);
      setPlazoSavedMsg(
        `Plazo configurado: ${parsedInforme} días hábiles/corridos para informe y alerta próxima a ${parsedProximo} día(s).`
      );
      setTimeout(() => setPlazoSavedMsg(null), 4000);
      onRefresh();
    } catch (err: any) {
      setPlazoErrorMsg(err?.message || 'No se pudo guardar la configuración de plazos.');
    } finally {
      setIsSavingPlazo(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Tab Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Settings className="w-6 h-6 text-blue-600" />
            <span>Configuración, Plazos &amp; Catálogos Dinámicos</span>
          </h1>
          <p className="text-xs text-slate-500">
            Parámetros de vencimiento de informes periciales, gestión de las {REQUIRED_CATEGORIES.length} categorías activas y membrete oficial D.I.F.
          </p>
        </div>

        {/* Segmented Tab Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-200 dark:bg-slate-800/95 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
          <button
            type="button"
            onClick={() => setActiveTab('plazos')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
              activeTab === 'plazos'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
            title={
              canConfigurePlazos
                ? 'Configurar días y alertas de vencimiento de informes'
                : 'Solo lectura: requiere permiso «Configurar Plazos de Informes» para modificar'
            }
          >
            <Clock className="w-4 h-4" />
            <span>Plazos de Informes</span>
            {!canConfigurePlazos && (
              <Lock className="w-3.5 h-3.5 text-amber-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('catalogos')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
              activeTab === 'catalogos'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Tag className="w-4 h-4" />
            <span>Catálogos Dinámicos · {REQUIRED_CATEGORIES.length} Categorías</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('membrete')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
              activeTab === 'membrete'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Membrete Oficial</span>
          </button>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('respaldos')}
              className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-700/50 transition-all"
            >
              <Archive className="w-4 h-4 text-rose-500" />
              <span>Depuración &amp; Respaldos por Período</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === 'membrete' ? (
        <MembreteEditorModule
          institutionalConfig={institutionalConfig}
          onRefresh={onRefresh}
        />
      ) : activeTab === 'plazos' ? (
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Plazos de Informes Periciales & Reglas de Vencimiento */}
          <form
            onSubmit={handleSavePlazos}
            className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Plazos de Confección de Informes y Semáforo de Vencimientos
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Define la cantidad de días predeterminada al ingresar un expediente y el umbral de alerta antes del vencimiento.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800">
                  <span className="w-2 h-2 rounded-full bg-red-600" />
                  Vencido: Rojo
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800">
                  <span className="w-2 h-2 rounded-full bg-orange-500" />
                  Próximo: Naranja
                </span>
              </div>
            </div>

            {!canConfigurePlazos && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2 font-semibold">
                <Lock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Acceso restringido: solo los usuarios con permiso «Configurar Plazos de Informes» pueden modificar estos valores.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Días para hacer el Informe
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  disabled={!canConfigurePlazos}
                  value={diasParaInforme}
                  onChange={(e) => setDiasParaInforme(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3.5 py-2.5 text-sm font-mono font-bold tabular-nums rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Plazo general aplicado automáticamente a todos los expedientes activos del sistema.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Días previos para alerta Próximo a Vencer en naranja
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  disabled={!canConfigurePlazos}
                  value={diasAlertaProximo}
                  onChange={(e) => setDiasAlertaProximo(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3.5 py-2.5 text-sm font-mono font-bold tabular-nums rounded-xl border border-orange-300 dark:border-orange-700 bg-orange-50/40 dark:bg-orange-950/20 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Expedientes con 0 a {diasAlertaProximo} días restantes se marcan en naranja; superado el plazo, en rojo.
                </span>
              </div>

              <div className="flex flex-col justify-end">
                {canConfigurePlazos && (
                  <button
                    type="submit"
                    disabled={isSavingPlazo}
                    className="w-full flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-all disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSavingPlazo ? 'Guardando...' : 'Guardar Plazos del Sistema'}</span>
                  </button>
                )}
              </div>
            </div>

            {plazoSavedMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{plazoSavedMsg}</span>
              </div>
            )}
            {plazoErrorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{plazoErrorMsg}</span>
              </div>
            )}
          </form>
        </div>
      ) : (
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Dynamic Catalogs Editor */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-blue-600" />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Catálogos Dinámicos · {REQUIRED_CATEGORIES.length} Categorías Activas
                    </h2>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                      División Informática Forense
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Valores sincronizados exclusivamente con los selectores vigentes de Expedientes, Elementos Peritados y Personal.
                  </span>
                </div>
              </div>
              <span className="px-2.5 py-1 text-xs font-bold tabular-nums rounded-md bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                {items.length} opciones en «{activeCategoryLabel}»
              </span>
            </div>

            {/* Category Selector */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Categorías del Sistema
              </label>
              <div className="flex flex-wrap gap-1.5 p-2 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700/60">
                {REQUIRED_CATEGORIES.map((cat) => {
                  const catCount = catalogs.filter((c) => c.category === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategory(cat.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 ${
                        activeCategory === cat.id
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span
                        className={`text-[10px] font-mono tabular-nums px-1.5 py-0.2 rounded ${
                          activeCategory === cat.id
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {catCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Add item input */}
            {perms.canCreate && (
              <form onSubmit={handleAddItem} className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newValue}
                    onChange={(e) => {
                      setNewValue(e.target.value);
                      if (catalogErrorMsg) setCatalogErrorMsg(null);
                    }}
                    placeholder={`Agregar nuevo elemento al catálogo "${activeCategoryLabel}"...`}
                    className="flex-1 px-4 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Añadir a Catálogo</span>
                  </button>
                </div>
                {catalogErrorMsg && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2 font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{catalogErrorMsg}</span>
                  </div>
                )}
                {catalogSuccessMsg && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{catalogSuccessMsg}</span>
                  </div>
                )}
              </form>
            )}

            {/* Search Filter for Catalog Items */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFilters(!showFilters)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs"
                  >
                    <Filter className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{showFilters ? 'Ocultar Filtros' : 'Mostrar Filtros'}</span>
                  </button>

                  {searchItem.trim() && (
                    <button
                      type="button"
                      onClick={() => setSearchItem('')}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-semibold underline underline-offset-2 ml-1"
                    >
                      Limpiar filtro
                    </button>
                  )}
                </div>

                <div className="text-slate-400 text-xs">
                  Mostrando <strong className="text-slate-700 dark:text-slate-200 font-mono tabular-nums">{items.length}</strong> de <span className="font-mono tabular-nums">{allCategoryItems.length}</span> en «{activeCategoryLabel}»
                </div>
              </div>

              {showFilters && (
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={searchItem}
                    onChange={(e) => setSearchItem(e.target.value)}
                    placeholder={`Buscar en las opciones de "${activeCategoryLabel}"...`}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
            </div>

            <ViewModeToolbar
              viewMode={viewPager.viewMode}
              onChangeViewMode={viewPager.setViewMode}
              pageSize={viewPager.pageSize}
              onChangePageSize={viewPager.setPageSize}
              totalItems={viewPager.totalItems}
              startIndex={viewPager.startIndex}
              endIndex={viewPager.endIndex}
            />

            {/* Items Content (Lista / Tabla / Cuadrícula / Compacta) */}
            {items.length === 0 ? (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl">
                <p className="text-xs text-slate-400 italic text-center py-12">
                  No hay elementos registrados en el catálogo «{activeCategoryLabel}». Agregue el primero arriba.
                </p>
              </div>
            ) : viewPager.viewMode === 'lista' ? (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800/60">
                {viewPager.paginatedItems.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="flex items-center justify-between p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-xs transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums text-slate-400 w-8 text-right font-medium">{viewPager.startIndex + idx + 1}.</span>
                      <span className="font-semibold text-slate-900 dark:text-white">{item.value}</span>
                    </div>
                    {perms.canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        title="Eliminar de catálogo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : viewPager.viewMode === 'tabla' ? (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 w-14 text-right">#</th>
                      <th className="py-2.5 px-3">Valor</th>
                      <th className="py-2.5 px-3">Categoría</th>
                      <th className="py-2.5 px-3 text-right w-20">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {viewPager.paginatedItems.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 text-right font-mono text-slate-400">{viewPager.startIndex + idx + 1}</td>
                        <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">{item.value}</td>
                        <td className="py-2 px-3 text-slate-500">{activeCategoryLabel}</td>
                        <td className="py-2 px-3 text-right">
                          {perms.canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded"
                              title="Eliminar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : viewPager.viewMode === 'cuadricula' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {viewPager.paginatedItems.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">#{viewPager.startIndex + idx + 1}</span>
                      <span className="font-semibold text-slate-900 dark:text-white truncate">{item.value}</span>
                    </div>
                    {perms.canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800/60">
                {viewPager.paginatedItems.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="flex items-center justify-between px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-[11px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-slate-400 w-7 text-right shrink-0">{viewPager.startIndex + idx + 1}.</span>
                      <span className="font-medium text-slate-900 dark:text-white truncate">{item.value}</span>
                    </div>
                    {perms.canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-0.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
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
          </div>
        </div>
      )}
    </div>
  );
};
