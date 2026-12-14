# S.I.S.D.I.C. — Sistema Integral de Seguridad y Delitos Informáticos

Plataforma web integral de gestión operativa, administrativa e investigativa diseñada para dependencias policiales (**Dirección General Policía Científica • División Investigación Cibercrimen**), con soporte multi-delegación, persistencia centralizada en SQLite y funcionamiento optimizado como Progressive Web App (PWA).

---

## Características y Módulos Principales

- **Tablero Operativo (Dashboard):** Indicadores generales en tiempo real, vencimientos, alertas operativas y accesos rápidos por delegación.
- **Expedientes y Evidencias:**
  - Registro y seguimiento de requerimientos (*Escalamiento de Datos*, *Descarga de Filmaciones*, *Resguardo de Evidencia*, *Resguardo de Evidencia C/ Escalamiento* y tipos personalizados).
  - Autonumeración independiente y configurable de Informes Técnicos según tipo de requerimiento.
  - Vinculación automática de datos de personas investigadas (Apellido, Nombre y DNI) cuando corresponde resguardo de evidencia, agrupación y combinación de expedientes, y exportación a PDF con membrete oficial.
- **Denuncias y Expedientes (Sumarios de Prevención):**
  - Selección múltiple de delitos (predeterminados *Estafa* y *Defraudación*, con catálogo extensible), carátula editable, denunciante/denunciados, carga de contenido de denuncia y reportes estadísticos con gráficos discriminados por delito y juzgado.
- **Numerario y Folios:** Administración de series (*Oficios*, *Memorándums*, *Circulares*, *Dictámenes*) con control de folios y exportación.
- **Casos Falta de Oficio (PPI):** Seguimiento de intervenciones preliminares, recepción de oficios y conversión a expediente formal.
- **Personas Investigadas:** Padrón centralizado de personas vinculadas a causas y evidencias.
- **Personal y Licencias:** Legajos, jerarquías, equipamiento asignado, disponibilidad operativa y control de licencias por períodos.
- **Parque Automotor y Reparaciones:** Control de móviles policiales, kilometraje, vencimientos (RTO/Seguro) e historial de taller.
- **Recargos y Charlas Preventivas:** Registro de servicios adicionales, recordatorios automáticos y actividades preventivas institucionales.
- **Configuración, Catálogos y Respaldos:**
  - Membrete institucional configurable por delegación (escudos, líneas y siglas para PDF).
  - Catálogos dinámicos y campos personalizados compartidos.
  - Respaldos JSON completos o por período, restauración selectiva y depuración/vaciado protegido por contraseña.
- **Usuarios, Roles y Auditoría:**
  - Control de acceso granular por módulos, acciones (carga, edición, borrado, exportación, reinicio de series, gestión de claves y 2FA) y delegaciones habilitadas.
  - Registro completo de auditoría y trazabilidad de accesos y operaciones críticas.

---

## Seguridad y Autenticación

- **Usuario y contraseña obligatorios para todos los roles:** Todas las cuentas autentican con usuario y contraseña validada en el servidor (mínimo 8 caracteres con letras y números, almacenada con hash `scrypt` y sal aleatoria).
- **Verificación en dos pasos (2FA):** Soporte opcional de Google Authenticator (TOTP) con códigos de respaldo de un solo uso y registro de dispositivos de confianza con expiración por inactividad (7 días).
- **Protección de sesiones y rutas:** Sesiones verificadas en el servidor (`HttpOnly`, `SameSite` compatible y token de sesión), bloqueo temporal tras múltiples intentos fallidos, limitadores de tasa (`express-rate-limit`), cabeceras de seguridad (`helmet`) y consultas SQL parametrizadas.
- **Cierre automático por inactividad:** Aviso previo y cierre de sesión automático ante falta de actividad en pantalla.

---

## Stack Tecnológico

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide React, Motion, jsPDF + jsPDF-AutoTable, Dexie (IndexedDB para caché offline/PWA) y Vite 8.
- **Backend:** Node.js + Express (`tsx`), SQLite mediante `better-sqlite3` (modo WAL), `helmet`, `compression`, `cookie-parser`, `express-rate-limit`, `qrcode`.

---

## Estructura del Proyecto

```text
.
├── server.ts               # Servidor Express, API REST, autenticación, 2FA y SQLite
├── index.html              # Punto de entrada HTML y metadatos PWA
├── metadata.json           # Metadatos generales de la aplicación
├── package.json            # Scripts y dependencias
├── .env.example            # Plantilla de variables de entorno
├── public/                 # Recursos estáticos, escudos e íconos PWA
├── data/                   # Base de datos SQLite generada en ejecución (sispol.sqlite)
└── src/
    ├── App.tsx             # Shell principal, navegación, aislamiento por delegación y sesión
    ├── db/                 # Cliente Dexie, sincronización API y datos iniciales
    ├── types/              # Definiciones de tipos TypeScript (SGP/SISDIC)
    ├── utils/              # Generadores PDF, utilidades de fechas, reportes y permisos
    └── components/         # Módulos funcionales (auth, denuncias, expedientes, personal, etc.)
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

2. (Opcional) Configurar variables de entorno creando un archivo `.env` en la raíz:

   ```env
   PORT=3000
   NODE_ENV=development
   # Clave secreta opcional de al menos 32 caracteres para firmar tokens/cookies de sesión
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
   NODE_ENV=production PORT=3000 pm2 start "npm start" --name sisdic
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

- **Primer acceso:** Al iniciar por primera vez con la base de datos vacía, el servidor crea automáticamente las delegaciones base, los catálogos iniciales y la cuenta `superadmin`. Se recomienda cambiar inmediatamente la contraseña inicial desde el menú de usuario y habilitar Google Authenticator (2FA).
- **Respaldo de base de datos:** Toda la información persistente del servidor reside en `data/sispol.sqlite` (y sus archivos WAL asociados). Se recomienda programar copias periódicas de la carpeta `data/` además de utilizar el módulo integrado de respaldos JSON.
