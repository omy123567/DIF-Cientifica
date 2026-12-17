import { SgpBackupData, DynamicCatalog, InstitutionalConfig } from '../types/sgp';

export const initialCatalogsList: DynamicCatalog[] = [
  // Juzgados
  { category: 'Juzgado', value: 'Juzgado de Instrucción y Correccional N° 1 - Formosa Capital' },
  { category: 'Juzgado', value: 'Juzgado de Instrucción y Correccional N° 2 - Formosa Capital' },
  { category: 'Juzgado', value: 'Juzgado de Instrucción y Correccional N° 3 - Formosa Capital' },
  { category: 'Juzgado', value: 'Juzgado de Instrucción y Correccional N° 4 - Formosa Capital' },
  { category: 'Juzgado', value: 'Juzgado de Instrucción y Correccional N° 5 - Formosa Capital' },
  { category: 'Juzgado', value: 'Juzgado de Instrucción y Correccional N° 6 - Formosa Capital' },
  { category: 'Juzgado', value: 'Juzgado de Instrucción y Correccional N° 1 - Clorinda' },
  { category: 'Juzgado', value: 'Juzgado de Instrucción y Correccional N° 2 - Clorinda' },
  { category: 'Juzgado', value: 'Juzgado Federal N° 1 de Formosa' },
  { category: 'Juzgado', value: 'Juzgado Federal N° 2 de Formosa' },
  { category: 'Juzgado', value: 'Fiscalía de Instrucción N° 1 - Formosa Capital' },
  { category: 'Juzgado', value: 'Fiscalía de Instrucción N° 2 - Formosa Capital' },

  // Requerimiento
  { category: 'Requerimiento', value: 'Pericia Informática' },
  { category: 'Requerimiento', value: 'Escalamiento de Datos' },
  { category: 'Requerimiento', value: 'Descarga de Filmaciones' },
  { category: 'Requerimiento', value: 'Resguardo de Evidencia' },
  { category: 'Requerimiento', value: 'Resguardo de Evidencia C/ Escalamiento' },

  // Oficio
  { category: 'Oficio', value: 'Oficio J' },
  { category: 'Oficio', value: 'Oficio V' },
  { category: 'Oficio', value: 'Nota' },
  { category: 'Oficio', value: 'Nota V' },
  { category: 'Oficio', value: 'Memorandum' },
  { category: 'Oficio', value: 'Dictamen' },
  { category: 'Oficio', value: 'Proveido' },

  // Dependencias Solicitantes
  { category: 'Dependencia', value: 'Comisaría Seccional Primera' },
  { category: 'Dependencia', value: 'Comisaría Seccional Segunda' },
  { category: 'Dependencia', value: 'Comisaría Seccional Tercera' },
  { category: 'Dependencia', value: 'Comisaría Seccional Cuarta' },
  { category: 'Dependencia', value: 'Comisaría Seccional Quinta' },
  { category: 'Dependencia', value: 'Comisaría Seccional Sexta' },
  { category: 'Dependencia', value: 'Comisaría Seccional Séptima' },
  { category: 'Dependencia', value: 'Comisaría Seccional Octava' },
  { category: 'Dependencia', value: 'Comisaría Seccional Novena' },
  { category: 'Dependencia', value: 'Dirección General de Investigaciones Complejas' },
  { category: 'Dependencia', value: 'Dirección General Policía Científica' },
  { category: 'Dependencia', value: 'División Delitos Económicos y Financieros' },

  // Tipos de Elementos Informáticos
  { category: 'ElementoTipo', value: 'Celular' },
  { category: 'ElementoTipo', value: 'Notebook' },
  { category: 'ElementoTipo', value: 'USB / Pendrive' },
  { category: 'ElementoTipo', value: 'PC de Escritorio / CPU' },
  { category: 'ElementoTipo', value: 'Disco Rígido / SSD' },
  { category: 'ElementoTipo', value: 'Tablet' },
  { category: 'ElementoTipo', value: 'Tarjeta MicroSD / SD' },
  { category: 'ElementoTipo', value: 'DVR / NVR' },
  { category: 'ElementoTipo', value: 'Router / Módem' },
  { category: 'ElementoTipo', value: 'Servidor' },

  // Marcas de Elementos Informáticos
  { category: 'MarcaElemento', value: 'Samsung' },
  { category: 'MarcaElemento', value: 'Motorola' },
  { category: 'MarcaElemento', value: 'Apple' },
  { category: 'MarcaElemento', value: 'Xiaomi' },
  { category: 'MarcaElemento', value: 'LG' },
  { category: 'MarcaElemento', value: 'Huawei' },
  { category: 'MarcaElemento', value: 'Lenovo' },
  { category: 'MarcaElemento', value: 'HP' },
  { category: 'MarcaElemento', value: 'Dell' },
  { category: 'MarcaElemento', value: 'Asus' },
  { category: 'MarcaElemento', value: 'Acer' },
  { category: 'MarcaElemento', value: 'Kingston' },
  { category: 'MarcaElemento', value: 'SanDisk' },
  { category: 'MarcaElemento', value: 'Hikvision' },
  { category: 'MarcaElemento', value: 'Dahua' },
  { category: 'MarcaElemento', value: 'TP-Link' },
  { category: 'MarcaElemento', value: 'Western Digital' },
  { category: 'MarcaElemento', value: 'Seagate' },

  // Tareas Periciales sobre Elementos Informáticos
  { category: 'TareaPericial', value: 'Extracción Forense (UFED / Física)' },
  { category: 'TareaPericial', value: 'Adquisición Lógica' },
  { category: 'TareaPericial', value: 'Clonación / Imagen Forense Bit a Bit' },
  { category: 'TareaPericial', value: 'Descarga y Preservación Fílmica' },
  { category: 'TareaPericial', value: 'Análisis de Evidencia Digital' },
  { category: 'TareaPericial', value: 'Desbloqueo / Acceso' },
  { category: 'TareaPericial', value: 'Verificación de Hash e Integridad' },

  // Jerarquias
  { category: 'Jerarquias', value: 'Comisario General' },
  { category: 'Jerarquias', value: 'Comisario Mayor' },
  { category: 'Jerarquias', value: 'Comisario Inspector' },
  { category: 'Jerarquias', value: 'Comisario' },
  { category: 'Jerarquias', value: 'Subcomisario' },
  { category: 'Jerarquias', value: 'Oficial Principal' },
  { category: 'Jerarquias', value: 'Oficial Auxiliar' },
  { category: 'Jerarquias', value: 'Oficial Ayudante' },
  { category: 'Jerarquias', value: 'Oficial Subayudante' },
  { category: 'Jerarquias', value: 'Suboficial Mayor' },
  { category: 'Jerarquias', value: 'Suboficial Principal' },
  { category: 'Jerarquias', value: 'Sargento Ayudante' },
  { category: 'Jerarquias', value: 'Sargento Primero' },
  { category: 'Jerarquias', value: 'Sargento' },
  { category: 'Jerarquias', value: 'Cabo Primero' },
  { category: 'Jerarquias', value: 'Cabo' },
  { category: 'Jerarquias', value: 'Agente' },

  // Tarea Realizada (Expedientes)
  { category: 'Tarea Realizada', value: 'Extracción Forense UFED y Generación de Hash' },
  { category: 'Tarea Realizada', value: 'Resguardo de Evidencia Digital con Cadena de Custodia' },
  { category: 'Tarea Realizada', value: 'Adquisición e Imagen Forense de Almacenamiento' },
  { category: 'Tarea Realizada', value: 'Descarga y Preservación de Registros Fílmicos' },
  { category: 'Tarea Realizada', value: 'Análisis Técnico Forense y Confección de Informe' },
  { category: 'Tarea Realizada', value: 'Escalamiento Técnico Especializado' }
];

export const initialInstitutionalConfig: InstitutionalConfig = {
  systemName: 'S.I.S.D.I.F.',
  systemFullName: 'S.I.S.D.I.F. — División Informática Forense • Dirección General Policía Científica',
  province: 'PROVINCIA DE FORMOSA',
  policeForce: 'POLICÍA DE LA PROVINCIA DE FORMOSA',
  division: 'DIRECCIÓN GENERAL POLICÍA CIENTÍFICA',
  subdivision: 'DIVISIÓN INFORMÁTICA FORENSE',
  unitLocation: 'Formosa Capital - Provincia de Formosa',
  headerTitle: 'POLICÍA DE LA PROVINCIA DE FORMOSA — DIVISIÓN INFORMÁTICA FORENSE',
  footerTitle: 'División Informática Forense',
  footerJerarquia: 'Comisario Inspector',
  footerName: 'Jefatura División Informática Forense',
  firmaImagenUri: '',
  delegacionId: 1,
  logoDataUrl: '/assets/aistudio/DIF-nuevo_5b9e9f84.png',
  logoLeftUrl: '/logo-policia-formosa.png',
  logoRightUrl: '/assets/aistudio/DIF-nuevo_5b9e9f84.png',
  mottoLeft: '"La seguridad pública es una construcción colectiva"',
  mottoRight: 'D.I.F.',
  addressLine1: 'Dirección General Policía Científica — Formosa Capital',
  addressLine2: 'División Informática Forense — Policía de la Provincia de Formosa',
  telefonosCorreos: 'División Informática Forense — D.G.P.C. Formosa',
  siglasDependencia: 'D.I.F.',
  textoPiePaginaPdf: 'Documento Reservado de Uso Oficial Interno — División Informática Forense (D.I.F.).',
  diasParaInforme: 10,
  diasAlertaProximo: 3,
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
      text: 'DIVISIÓN INFORMÁTICA FORENSE',
      bold: true,
      underline: true,
      size: 'LG',
      color: 'AZUL_POLICIAL'
    },
    {
      id: 'line-4',
      text: 'Formosa Capital — Provincia de Formosa',
      bold: false,
      underline: false,
      size: 'SM',
      color: 'GRIS_SUAVE'
    }
  ]
};

export const initialSgpBackup: SgpBackupData = {
  personal: [
    {
      id: 1,
      jerarquia: 'Comisario Inspector',
      apellidoNombre: 'Gómez, Roberto Manuel',
      dni: '25410982',
      fechaNacimiento: '14/05/1976',
      cumpleanos: '14/05 (14 de Mayo)',
      delegacionId: 1
    },
    {
      id: 2,
      jerarquia: 'Oficial Principal',
      apellidoNombre: 'Fernández, Esteban David',
      dni: '32450891',
      fechaNacimiento: '22/09/1986',
      cumpleanos: '22/09 (22 de Septiembre)',
      delegacionId: 1
    }
  ],
  expedientes: [],
  elementosPeritados: [],
  moviles: [],
  reparaciones: [],
  recargos: [],
  charlas: [],
  licencias: [],
  dynamicCatalogs: initialCatalogsList,
  dynamicFields: [],
  personas: []
};
