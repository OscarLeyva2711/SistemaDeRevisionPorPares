# PeerReview Editorial System

Sistema de gestión editorial de revisión académica por pares bajo modelo **doble ciego** con arquitectura **offline-first** e integración a backend **Node.js + PostgreSQL**.
Desarrollado como Segundo Incremento del MVP definido en la arquitectura ISA/IA.

---

## Estructura del proyecto

```
peerreview/
├── frontend/
│   ├── index.html          # Estructura HTML + metadatos PWA
│   ├── styles.css          # Estilos — tema editorial académico oscuro
│   ├── app.js              # Capa de presentación (Vista / UI)
│   ├── controller.js       # Lógica de negocio
│   ├── db.js               # Persistencia híbrida (IndexedDB + API REST)
│   ├── sw.js               # Service Worker (cache-first para assets)
│   └── manifest.json       # Manifiesto PWA
│
└── backend/
    ├── server.js           # Entrada — Express + middlewares
    ├── package.json
    ├── .env                # Credenciales (nunca subir a git)
    ├── .gitignore
    ├── schema.sql          # Definición de tablas PostgreSQL
    ├── db/
    │   └── pool.js         # Conexión pg (node-postgres)
    ├── routes/
    │   ├── articulos.js    # GET, POST, PUT, DELETE /api/articulos
    │   └── revisores.js    # GET, PATCH /api/revisores/:id/disponibilidad
    └── controllers/
        ├── articulosController.js
        └── revisoresController.js
```

La separación de capas es deliberada: `app.js` nunca contiene lógica de negocio; `controller.js` nunca toca el DOM; `db.js` es el único archivo que conoce tanto IndexedDB como la API REST.

---

## Qué hace

| Capacidad | Detalle |
|---|---|
| Crear artículos | Formulario con validación (no vacío, no solo caracteres especiales) |
| Asignación doble ciego | Fisher-Yates sobre pool de revisores disponibles — 2 revisores por artículo |
| Lista de artículos | Con contador, fecha, revisores asignados y eliminación animada |
| Persistencia híbrida | IndexedDB local + PostgreSQL remoto vía API REST |
| Modo offline | Sin red: escribe en IndexedDB y encola operaciones en `cola_sync` |
| Sincronización automática | Al reconectar (`evento online`), la cola se procesa en orden |
| Service Worker | Cache-first para assets estáticos; peticiones `/api/*` nunca se interceptan |
| Instalable como PWA | `manifest.json` con nombre, colores e icono SVG |
| Indicador de conectividad | Banner visible cuando `navigator.onLine === false` |
| Badge "Local" | Punto verde pulsante en la cabecera — indica persistencia activa |

---

## Módulos del frontend

### `controller.js`

Orquesta la lógica de negocio delegando toda persistencia a `db.js`.

```js
crearArticulo(titulo)
// → Valida título, construye objeto { id, titulo, fechaCreacion, estado, revisores: [] }
//   y llama db_guardarArticulo(). Devuelve el objeto en memoria.

asignarRevisores(articulo)
// → Recibe el objeto directo (sin buscar en BD) para evitar condición de carrera.
//   Consulta db_obtenerRevisores(), filtra disponibles, baraja con Fisher-Yates,
//   selecciona 2, actualiza articulo.revisores y llama db_actualizarArticulo().

eliminarArticulo(articuloId)
// → db_eliminarArticulo(id). Devuelve true.

obtenerArticulos()
// → db_obtenerArticulos(). Devuelve array ordenado por fecha desc.
```

**Garantías estructurales:**
- `asignarRevisores` recibe el objeto en memoria — nunca vuelve a consultarlo en BD.
- Mínimo 2 revisores disponibles requeridos; lanza `Error` descriptivo si no los hay.
- Barajado Fisher-Yates garantiza selección aleatoria sin repetición.

### `db.js`

Capa de persistencia híbrida. Misma interfaz pública que la versión IndexedDB anterior — `controller.js` no cambió nada al migrar.

| Función | Con red | Sin red |
|---|---|---|
| `db_guardarArticulo` | POST /api/articulos + IDB | Encola + IDB |
| `db_eliminarArticulo` | DELETE /api/articulos/:id + IDB | Encola + IDB |
| `db_obtenerArticulos` | GET /api/articulos + actualiza caché | Lee IDB |
| `db_actualizarArticulo` | PUT /api/articulos/:id + IDB | Encola + IDB |
| `db_obtenerRevisores` | GET /api/revisores + actualiza caché | Lee IDB |
| `db_actualizarDisponibilidadRevisor` | PATCH /api/revisores/:id/disponibilidad | Encola |

**Stores de IndexedDB (versión 2):**

| Store | Contenido |
|---|---|
| `articulos` | Caché local de artículos |
| `revisores` | Caché local del pool de revisores |
| `cola_sync` | Operaciones pendientes de enviar al servidor |

### `app.js`

Capa de presentación. Registra el Service Worker, escucha eventos DOM y delega al controlador.

| Función | Descripción |
|---|---|
| `_renderizarConfirmacion(resultado)` | Muestra revisores asignados tras crear artículo |
| `_renderizarListaArticulos()` | Reconstruye la lista completa desde el controlador |
| `_manejarEliminar(evento)` | Elimina con animación de salida `fadeSlideOut` |
| `_actualizarEstadoRed()` | Muestra/oculta el banner offline según `navigator.onLine` |
| `_mostrarAlerta(mensaje, tipo)` | Alerta genérica: `error`, `warning`, `info` |

---

## Módulos del backend

### `server.js`

Punto de entrada Express. CORS configurado con `origin: true` para desarrollo.

```
GET    /api/health              → Estado del servidor
GET    /api/articulos           → Todos los artículos (fecha desc)
POST   /api/articulos           → Crear / upsert artículo
PUT    /api/articulos/:id       → Actualizar estado o revisores
DELETE /api/articulos/:id       → Eliminar artículo
GET    /api/revisores           → Pool completo de revisores
PATCH  /api/revisores/:id/disponibilidad → Cambiar disponibilidad
```

### `db/pool.js`

Pool de conexiones `pg` (node-postgres). Lee credenciales desde `.env`. Verifica la conexión al arrancar y llama a `process.exit(1)` si falla.

### `schema.sql`

```sql
CREATE TABLE articulos (
  id             VARCHAR(30)  PRIMARY KEY,
  titulo         TEXT         NOT NULL,
  fecha_creacion TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  estado         VARCHAR(20)  NOT NULL DEFAULT 'en_revision',
  revisores      TEXT[]       NOT NULL DEFAULT '{}'
);

CREATE TABLE revisores (
  id           VARCHAR(10) PRIMARY KEY,
  alias        VARCHAR(60) NOT NULL,
  especialidad VARCHAR(80) NOT NULL,
  disponible   BOOLEAN     NOT NULL DEFAULT TRUE
);
```

Pool inicial sembrado con 6 revisores (R01–R06); R03 y R05 marcados como `disponible = false`.

---

## Cómo usar

### Requisitos previos

```bash
node --version    # v18+ recomendado
psql --version    # PostgreSQL 16 (Homebrew en macOS)
```

### 1. Preparar la base de datos

```bash
# Iniciar PostgreSQL (macOS Homebrew)
brew services start postgresql@16

# Entrar como superusuario
psql -d peerreview_db -U <tu_usuario_mac>

# Dar permisos
GRANT ALL ON SCHEMA public TO peerreview_user;
ALTER SCHEMA public OWNER TO peerreview_user;
\q

# Crear tablas y sembrar revisores
cd backend
psql -U peerreview_user -d peerreview_db -f schema.sql
```

### 2. Arrancar el backend

```bash
cd backend
npm install
npm run dev
# → ✅ Conectado a PostgreSQL → peerreview_db
# → 🚀 PeerReview API corriendo en http://localhost:3000
```

### 3. Verificar la API

```bash
# En el navegador o con curl:
http://localhost:3000/api/health
http://localhost:3000/api/revisores
```

### 4. Abrir el frontend

```bash
# Con Live Server de VS Code (recomendado)
# → Abre index.html y clic en "Go Live"
# → http://127.0.0.1:5500

# O con npx serve
cd frontend
npx serve .
```

---

## Flujo de prueba recomendado

1. Abre el frontend — verifica que el badge **"Local"** tiene el punto verde pulsante.
2. Escribe un título y pulsa **"Crear artículo y Asignar revisores"**.
3. Verifica la confirmación con los 2 revisores asignados (alias + especialidad).
4. Abre `http://localhost:3000/api/articulos` — el artículo debe aparecer en JSON.
5. Elimina un artículo desde la lista — verifica la animación de salida y que desaparece de la API.
6. En DevTools → Network → **Offline** — aparece el banner azul "Modo sin conexión".
7. Crea un artículo sin red — se guarda en IndexedDB y se encola en `cola_sync`.
8. Reactiva la red — la cola se sincroniza automáticamente con PostgreSQL.
9. Recarga la página — los artículos persisten desde la BD.

---

## Persistencia

| Capa | Tecnología | Alcance |
|---|---|---|
| Caché local | IndexedDB (`peerreview_db` v2) | Por dispositivo / navegador |
| Cola offline | IndexedDB store `cola_sync` | Operaciones pendientes de sync |
| Datos remotos | PostgreSQL (`peerreview_db`) | Compartido entre dispositivos |

La sincronización es **unidireccional en el MVP**: el cliente envía al servidor al reconectar. Conflictos se resuelven con last-write-wins (timestamp del cliente).

---

## Variables de entorno (`.env`)

```env
PORT=3000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=peerreview_db
DB_USER=peerreview_user
DB_PASSWORD=peerreview123
```

> ⚠️ El archivo `.env` nunca debe subirse a git. Está incluido en `.gitignore`.

---

## Limitaciones conocidas (Segundo Incremento)

Estas limitaciones son conocidas y están documentadas en la arquitectura ISA/IA:

- **Sin autenticación.** No hay login, sesiones ni roles. Cualquier dispositivo en la red local puede leer y escribir artículos.
- **Sin doble ciego real en el servidor.** El backend devuelve los IDs de revisores al frontend; un editor con DevTools puede ver ambos IDs.
- **Sincronización no robusta.** La cola `cola_sync` procesa en orden FIFO pero no maneja conflictos de versión. Un entorno multi-usuario requeriría CRDTs o vector clocks.
- **CORS abierto.** `origin: true` en Express es válido solo en desarrollo. En producción debe restringirse al dominio del frontend.
- **Pool de revisores estático.** Los 6 revisores están sembrados en `schema.sql`. No hay interfaz para añadir o editar revisores desde la app.
- **Service Worker solo cachea assets.** Las respuestas de la API no se cachean en el SW — si la API falla con red activa, `db.js` cae al caché IndexedDB local.
- **Sin cifrado local.** Los datos en IndexedDB son legibles en texto plano desde DevTools.

---

## Próximos pasos sugeridos (Post-Segundo Incremento)

```
Prioridad alta
├── Autenticación JWT (POST /api/auth/login → token)
├── Middleware de roles (editor / revisor / autor) en Express
└── AnonymizationPipeline — filtrar campos de autoría antes de exponer al revisor

Prioridad media
├── OfflineEditor con AutoSaveManager (Tercer Incremento)
├── Conflicto de sincronización: estrategia explícita server-wins o client-wins
└── CORS restringido por dominio en producción

Prioridad baja
├── Despliegue en Railway / Render (Node.js) + Neon (PostgreSQL)
├── Reemplazar cola_sync por Background Sync API
└── Contratos TypeScript para Article, ReviewAssignment, Reviewer
```

---

## Compatibilidad

Probado en Chrome 120+, Firefox 121+, Safari 17+, Edge 120+.
Requiere Node.js v18+ y PostgreSQL 16 en el servidor.
El frontend no tiene dependencias externas ni proceso de build.