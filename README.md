# S.I.S.D.I.F. — Sistema Integral de la División Informática Forense

Plataforma web integral de gestión operativa, pericial y administrativa diseñada para la **Dirección General Policía Científica • División Informática Forense (D.I.F.) — Policía de Formosa**, con persistencia centralizada en SQLite, soporte offline mediante IndexedDB (Dexie) y funcionamiento como Progressive Web App (PWA).

---

## Características y Módulos Principales

- **Dashboard Ejecutivo:** Indicadores operativos en tiempo real, estadísticas anuales, estado de vencimientos por semáforo, causas activas y accesos rápidos.
- **Expedientes & Evidencias:**
  - Numeración correlativa automática (`N° +1` por año) al registrar expedientes formales.
  - Campo **Tipo de Requerimiento** con *Pericia Informática* predeterminado y catálogo extensible en el acto (*Escalamiento de Datos*, *Descarga de Filmaciones*, *Resguardo de Evidencia*, entre otros).
  - Registro de **Personal a Cargo de la Instrucción** desde la nómina cargada, datos del expediente y del oficio (incluyendo *Dependencia* activable por casilla) y soporte para **múltiples efectivos** en *Personal Policial Involucrado (PPI)*.
  - Adjuntos multi-formato (`PDF`, `DOC`, `DOCX`, `OTC`, `HTML`, imágenes) para Oficio y Recibo de Elevación con visor integrado.
  - Menú contextual (clic derecho sobre la fila) y botón **Acciones** manteniendo visibles **Editar** y **Eliminar**:
    - *Recepción / Retiro de Elementos* (permite indicar si los elementos ya fueron recibidos o si deben retirarse en una fecha y lugar programado).
    - *Fecha de Pericia* y *Designar N° de Informe Técnico* (series independientes por tipo de requerimiento).
    - *Agregar / Ver Elementos* (habilitado tras registrar recepción o retiro) y carga de *Elemento — Resultados* con selección de **Operador**.
    - *Marcar Informe Entregado* y *Elevar Informe y Recibo*.
    - *Recibo de Entrega / PDF Caso* con selección dinámica de campos visibles, vista preliminar y bloque de firma institucional (*Apellido y Nombre*, *Jerarquía* y *Cargo*).
    - *Duplicar* y *Combinar* expedientes, exportación a *Libro PDF* y *JSON*, y selector de columnas visibles en tablas (*Principales* o personalizadas).
- **Causas sin Oficio:**
  - Módulo operativo dedicado para actuaciones preliminares iniciadas sin oficio judicial, con todas las acciones periciales del registro normal.
  - Al crear una causa **Sin Oficio** solicita únicamente los 5 campos preliminares (*Personal a Cargo de la Instrucción*, *Tipo de Requerimiento*, *Dependencia*, *Fecha de Realización* y *Resumen*), sin asignar aún N° de expediente.
  - Al ejecutar **Registrar Oficio**, muestra los datos preliminares ya cargados, genera automáticamente el **N° de Expediente** correlativo, marca los campos faltantes a completar (*Fecha de Expediente*, *Oficio de Origen*, *Tipo de Oficio*, *Año del Oficio*, *Juzgado Interviniente*, *Archivo del Oficio*) y traslada automáticamente la causa al módulo **Expedientes & Evidencias**.
- **Elementos Peritados:**
  - Registro por dispositivo con formulario adaptativo según categoría (*USB/Pendrive*, *Celular/Smartphone*, *Netbook/Notebook/PC*, etc.), separando **Color** y **Estado Físico**, carga de **Operador**, resultados periciales, observaciones técnicas/hash y vista por columnas configurables.
- **Calendario:**
  - Múltiples vistas (*Mes*, *Semana*, *Agenda / Lista*) con diferenciación visual entre **Fechas de Pericia** (con N° de Informe Técnico y caso vinculado) y **Fechas de Retiro de Elementos** (con lugar y detalle).
- **Causas PPI (Policial):**
  - Seguimiento específico de causas con múltiples efectivos policiales involucrados, jerarquías, plazas y actuaciones.
- **Tareas Realizadas:**
  - Consolidado cronológico de actividad operativa entre expedientes, elementos peritados y folios de numerario.
- **Numerario & Folios:**
  - Control de numeración correlativa por series (*Oficios*, *Memorándums*, *Circulares*, *Dictámenes*, etc.) con exportación.
- **Personal & Legajos:**
  - Administración de efectivos, jerarquías, legajos y disponibilidad operativa para su asignación en causas y pericias.
- **Membrete Oficial:**
  - Configuración institucional de escudos, encabezados y firma oficial (*Apellido y Nombre*, *Jerarquía*, *Cargo*) aplicada a los reportes y recibos PDF.
- **Configuración & Catálogos:**
  - Secciones separadas para **Plazos de Confección de Informes y Semáforo de Vencimientos** (con permiso dedicado por rol/usuario para modificar plazos globales) y **Catálogos Dinámicos** (8 categorías activas).
- **Respaldos & Depuración por Período:**
  - Exportación de respaldos JSON/ZIP, restauración selectiva y depuración controlada por rango temporal.
- **Gestión de Usuarios, Roles, Módulos y Auditoría:**
  - Generación automática de nombre de usuario a partir de *Apellido y Nombre* y contraseña segura generada automáticamente al crear cuentas.
  - Roles personalizables con permisos granulares por módulo y acción (incluyendo habilitación para configurar plazos), administrador visual de módulos/submódulos y módulo de **Auditoría y Trazabilidad** exclusivo para `superusuario`.

---

## Seguridad y Autenticación

- **Autenticación verificada en servidor:** Credenciales validadas en backend mediante hash `scrypt` con sal aleatoria por usuario.
- **Verificación en dos pasos (2FA):** Soporte opcional de Google Authenticator (TOTP), códigos de respaldo de un solo uso y dispositivos de confianza.
- **Protección de sesiones y API:** Cookies/tokens de sesión verificados en servidor, bloqueo temporal ante intentos fallidos, limitadores de tasa (`express-rate-limit`), cabeceras de seguridad (`helmet`) y consultas SQL parametrizadas.
- **Cierre automático por inactividad:** Aviso previo en pantalla y cierre automático de sesión ante inactividad prolongada.

---

## Stack Tecnológico

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide React, Motion, jsPDF + jsPDF-AutoTable, PDF.js (`pdfjs-dist`), Dexie (IndexedDB), JSZip, FileSaver y Vite 8.
- **Backend:** Node.js + Express (`tsx`), SQLite mediante `better-sqlite3` (modo WAL), `helmet`, `compression`, `cookie-parser`, `cors`, `express-rate-limit` y `qrcode`.

---

## Estructura del Proyecto

```text
.
├── server.ts               # Servidor Express, API REST, autenticación, 2FA, migraciones y SQLite
├── index.html              # Punto de entrada HTML y metadatos PWA
├── metadata.json           # Metadatos generales de la aplicación
├── package.json            # Scripts y dependencias
├── .env.example            # Plantilla de variables de entorno
├── public/                 # Recursos estáticos, escudos institucionales e íconos PWA
├── data/                   # Base de datos SQLite generada en ejecución (sispol.sqlite)
└── src/
    ├── App.tsx             # Shell principal, navegación, permisos y estado global
    ├── context/            # Contexto de permisos granulares
    ├── db/                 # Cliente Dexie, sincronización server-first y datos iniciales
    ├── types/              # Definiciones de tipos TypeScript (S.I.S.D.I.F.)
    ├── utils/              # Generadores PDF, cálculo de plazos, perfiles de elementos y respaldos
    └── components/         # Módulos funcionales (expedientes, elementos, calendario, ppi, etc.)
```

---

## Instalación y Ejecución Local

### Requisitos previos

- **Node.js** 20 o superior
- **npm** (incluido con Node.js)
- Herramientas de compilación nativa si `better-sqlite3` requiere compilar en tu sistema (`build-essential` y `python3` en Linux).

### Pasos

1. Clonar o copiar el proyecto e instalar dependencias:

   ```bash
   npm install
   ```

2. (Opcional) Configurar variables de entorno en un archivo `.env` en la raíz:

   ```env
   PORT=3000
   NODE_ENV=development
   # Clave secreta opcional (mín. 32 caracteres) para firmar tokens/cookies de sesión
   # SESSION_SECRET=tu_clave_secreta_larga_y_aleatoria
   # Orígenes CORS adicionales separados por coma si aplica
   # ALLOWED_ORIGINS=https://tu-dominio.gob.ar
   ```

3. Iniciar en modo desarrollo (servidor Express + middleware Vite en el puerto `3000`):

   ```bash
   npm run dev
   ```

4. Abrir en el navegador:

   ```text
   http://localhost:3000
   ```

---

## Scripts Disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Inicia el servidor Express junto con Vite en modo desarrollo en el puerto `3000`. |
| `npm run build` | Compila la aplicación frontend para producción en `dist/`. |
| `npm start` | Inicia el servidor Node/Express (`tsx server.ts`). Con `NODE_ENV=production` sirve `dist/`. |
| `npm run lint` | Ejecuta verificación estricta de tipos TypeScript (`tsc --noEmit`). |
| `npm run clean` | Elimina la carpeta de compilación `dist/`. |

---

## Despliegue en Ubuntu Server (Producción)

1. **Instalar Node.js 20+ y dependencias de compilación:**

   ```bash
   sudo apt update
   sudo apt install -y curl git build-essential python3 nginx
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt install -y nodejs
   ```

2. **Instalar dependencias y compilar el frontend:**

   ```bash
   npm ci
   npm run build
   ```

3. **Ejecutar en producción con PM2:**

   ```bash
   sudo npm install -g pm2
   NODE_ENV=production PORT=3000 pm2 start "npm start" --name sisdif
   pm2 save
   pm2 startup
   ```

4. **Configurar Nginx como proxy inverso (recomendado con HTTPS/Certbot):**

   ```nginx
   server {
       listen 80;
       server_name tu-dominio-o-ip;

       client_max_body_size 30M;

       location / {
           proxy_pass http://127.0.0.1:3000;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
   }
   ```

---

## Notas Operativas

- **Primer acceso:** Al iniciar por primera vez con la base de datos vacía, el servidor crea automáticamente la dependencia base, los catálogos iniciales y la cuenta `superadmin`. Se recomienda cambiar la contraseña inicial desde el menú de usuario y habilitar Google Authenticator (2FA).
- **Respaldo de base de datos:** Toda la información persistente del servidor reside en `data/sispol.sqlite` (y sus archivos WAL asociados). Se recomienda programar copias periódicas de la carpeta `data/` además de utilizar el módulo integrado de respaldos.
