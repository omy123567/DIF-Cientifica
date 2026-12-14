import { ElementoPeritado } from '../types/sgp';

export type ElementoFieldCategory =
  | 'usb_storage'
  | 'mobile'
  | 'disk_storage'
  | 'computer_equipo';

export interface ElementoFieldProfile {
  category: ElementoFieldCategory;
  helperHint: string;
  showModelo: boolean;
  showSerie: boolean;
  showImei: boolean;
  showCapacidad: boolean;
  showColor: boolean;
  showEstadoFisico: boolean;
  showClaveAcceso: boolean;
}

export function getElementFieldProfile(elementoName: string): ElementoFieldProfile {
  const normalized = (elementoName || '').toLowerCase().trim();

  if (
    normalized.includes('usb') ||
    normalized.includes('pendrive') ||
    normalized.includes('pen drive') ||
    normalized.includes('flash') ||
    normalized.includes('tarjeta') ||
    normalized.includes('microsd') ||
    /\bsd\b/.test(normalized)
  ) {
    return {
      category: 'usb_storage',
      helperHint: 'Soporte extraíble: complete marca, modelo, capacidad, color y estado físico.',
      showModelo: true,
      showSerie: false,
      showImei: false,
      showCapacidad: true,
      showColor: true,
      showEstadoFisico: true,
      showClaveAcceso: false
    };
  }

  if (
    normalized.includes('celular') ||
    normalized.includes('teléfono') ||
    normalized.includes('telefono') ||
    normalized.includes('smartphone') ||
    normalized.includes('tablet') ||
    normalized.includes('ipad') ||
    normalized.includes('iphone')
  ) {
    return {
      category: 'mobile',
      helperHint: 'Dispositivo móvil: complete modelo, serie, IMEI, capacidad, color, estado físico y clave o patrón si aplica.',
      showModelo: true,
      showSerie: true,
      showImei: true,
      showCapacidad: true,
      showColor: true,
      showEstadoFisico: true,
      showClaveAcceso: true
    };
  }

  if (
    normalized.includes('disco') ||
    normalized.includes('hdd') ||
    normalized.includes('ssd') ||
    normalized.includes('nvme')
  ) {
    return {
      category: 'disk_storage',
      helperHint: 'Unidad de almacenamiento: complete marca, modelo, serie, capacidad, color y estado físico.',
      showModelo: true,
      showSerie: true,
      showImei: false,
      showCapacidad: true,
      showColor: true,
      showEstadoFisico: true,
      showClaveAcceso: false
    };
  }

  return {
    category: 'computer_equipo',
    helperHint: 'Equipo informático: complete modelo, serie, capacidad, color, estado físico y clave si corresponde.',
    showModelo: true,
    showSerie: true,
    showImei: false,
    showCapacidad: true,
    showColor: true,
    showEstadoFisico: true,
    showClaveAcceso: true
  };
}

export function splitLegacyColorEstado(el?: Partial<ElementoPeritado> | null): {
  color: string;
  estadoFisico: string;
} {
  if (!el) return { color: '', estadoFisico: '' };
  const explicitColor = (el.color || '').trim();
  const explicitEstado = (el.estadoFisico || '').trim();
  if (explicitColor || explicitEstado) {
    return { color: explicitColor, estadoFisico: explicitEstado };
  }
  const legacy = (el.colorEstado || '').trim();
  if (!legacy) return { color: '', estadoFisico: '' };
  if (legacy.includes('/')) {
    const [c, ...rest] = legacy.split('/');
    return { color: c.trim(), estadoFisico: rest.join('/').trim() };
  }
  if (legacy.includes(' - ')) {
    const [c, ...rest] = legacy.split(' - ');
    return { color: c.trim(), estadoFisico: rest.join(' - ').trim() };
  }
  return { color: legacy, estadoFisico: '' };
}

export function formatColorEstadoDisplay(el?: Partial<ElementoPeritado> | null): string {
  const { color, estadoFisico } = splitLegacyColorEstado(el);
  if (color && estadoFisico) return `${color} · ${estadoFisico}`;
  return color || estadoFisico || '';
}
