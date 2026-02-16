# ArticleBoard

Tablero de revisión por pares bajo modelo **doble ciego** para PWA académica.
Componente del MVP definido en la arquitectura ISA/IA.

---

## Estructura del proyecto

```
articleboard/
├── ArticleBoard.html   # Estructura HTML + estilos CSS
├── articleboard.js     # Toda la lógica de negocio y UI
└── README.md
```

La separación es deliberada: el HTML nunca contiene lógica; el JS nunca
contiene markup. Ambos archivos deben estar en el **mismo directorio**.

---

## Qué hace

| Capacidad | Detalle |
|---|---|
| Tablero de artículos | Lista filtrable con estado, progreso, plazo y revisores asignados |
| Asignación doble ciego | `ReviewerAssignmentService` expone solo IDs anónimos (`REV-001`) al asignar |
| Filtros por estado | Todos / Enviados / En revisión / Revisados / Completados |
| Búsqueda en tiempo real | Por título, área temática o ID |
| Panel de detalle | Expandible por fila — metadatos, revisores, acciones |
| Avance de estado | Flujo lineal: `submitted → in_review → reviewed → completed` |
| Registro de artículos | Modal con validación y asignación automática al guardar |
| Indicador de conectividad | Detecta `online` / `offline` en tiempo real |
| Persistencia | LocalStorage con marca de timestamp y contador de pendientes |
| Datos de prueba | 5 artículos de demostración en la primera carga |

---

## Módulos de `articleboard.js`

### `ReviewerAssignmentService`

Servicio de asignación bajo modelo doble ciego. Núcleo del sistema.

```js
ReviewerAssignmentService.assign(article, n, existingIds)
// → [{ id: 'REV-003' }, { id: 'REV-007' }]
```

**Garantías estructurales:**
- Solo expone el campo `id` del revisor — ningún dato personal sale del servicio.
- Prioriza revisores cuya área temática coincide con la del artículo.
- Excluye revisores ya asignados (`existingIds`) para evitar duplicados.
- Completa con pool general si no hay suficientes candidatos por área.

### `ArticleController`

CRUD de artículos con persistencia automática en LocalStorage.

| Método | Descripción |
|---|---|
| `getAll()` | Devuelve todos los artículos. Siembra datos demo en primera ejecución. |
| `add(data)` | Registra un artículo y dispara asignación automática de revisores. |
| `updateStatus(id, status)` | Actualiza estado y ajusta progreso en consecuencia. |
| `remove(id)` | Elimina un artículo. |
| `assignReviewers(id)` | Completa los revisores faltantes y avanza a `in_review`. |

### Funciones de UI

| Función | Descripción |
|---|---|
| `renderBoard()` | Re-renderiza tablero completo. Llamar tras toda mutación de datos. |
| `toggleExpand(id)` | Expande / colapsa el panel de detalle de una fila. |
| `onAssign(e, id)` | Handler: asignar revisores faltantes. |
| `onAdvance(e, id)` | Handler: avanzar estado al siguiente en el flujo. |
| `onDelete(e, id)` | Handler: eliminar artículo tras confirmación. |
| `showToast(msg, type)` | Notificación flotante. Tipos: `success`, `warning`, `error`. |
| `openModal()` | Abre el modal de registro con plazo por defecto (+30 días). |
| `closeModal()` | Cierra el modal y limpia campos. |
| `submitModal()` | Valida el formulario y registra el artículo. |
| `updateConnectivity()` | Sincroniza el pill de conectividad con `navigator.onLine`. |

---

## Cómo usar

### Apertura directa en navegador

```bash
# Abre directamente en el navegador — no requiere servidor
open ArticleBoard.html       # macOS
xdg-open ArticleBoard.html   # Linux
start ArticleBoard.html      # Windows
```

> ⚠️ Ambos archivos deben estar en el **mismo directorio**.
> Si abres `ArticleBoard.html` sin `articleboard.js` al lado, el JS no cargará.

### Con servidor local (recomendado para desarrollo)

```bash
# Python 3
python -m http.server 8080
# → http://localhost:8080/ArticleBoard.html

# Node.js
npx serve .
# → http://localhost:3000/ArticleBoard.html
```

---

## Flujo de prueba recomendado

1. Abre `ArticleBoard.html` — se cargan 5 artículos de demostración automáticamente.
2. Haz clic en cualquier fila para ver el panel de detalle.
3. En `ART-2402` (sin revisores), pulsa **"Asignar revisores"** y observa la
   asignación doble ciego en acción: solo aparecen IDs anónimos.
4. Pulsa **"Avanzar estado"** en cualquier artículo y verifica la transición.
5. Usa **"Nuevo artículo"** para registrar uno — los revisores se asignan al guardar.
6. Prueba los filtros y la búsqueda por título o área.
7. En DevTools → Network → **Offline** — el pill del header cambia a "Sin conexión"
   y los nuevos artículos se marcan con ⚡ offline.
8. Recarga la página — los datos persisten en LocalStorage.

Para **resetear** los datos de demostración:

```js
// En la consola del navegador:
localStorage.removeItem('articleboard_v1');
localStorage.removeItem('articleboard_sync_v1');
location.reload();
```

---

## Persistencia

Toda la información se guarda en `localStorage` bajo dos claves:

| Clave | Contenido |
|---|---|
| `articleboard_v1` | Array JSON de artículos |
| `articleboard_sync_v1` | Metadatos: `lastSync` (ISO timestamp) y `pendingCount` |

El campo `offline: true` en un artículo indica que fue creado sin conexión y
está pendiente de sincronización con el servidor (no implementado en este MVP).

---

## Limitaciones conocidas (MVP)

Estas limitaciones son conocidas y están documentadas en la arquitectura ISA/IA:

- **Sin Service Worker real.** El modo offline usa solo LocalStorage. Una PWA
  offline-first completa requiere Workbox y gestión de caché de red.
- **Sin sincronización al reconectarse.** Los artículos marcados como `offline: true`
  no se envían automáticamente a ningún servidor.
- **Sin cifrado local.** Los datos en LocalStorage son legibles en texto plano.
  En producción se requiere cifrado para proteger metadatos del artículo.
- **Sin separación de roles.** No existe distinción entre vista de autor y vista
  de revisor. Pendiente de `AuthContext` + rutas protegidas.
- **Sin máquina de estados formal.** El flujo de revisión es lineal; estados como
  `RevisionRequested` o `Appealed` requieren `ReviewWorkflowStore`.
- **Pool de revisores estático.** En producción vendría de una API protegida.
- **IDs de artículos no colisionan** solo si el localStorage no está vacío al crear;
  un entorno multi-usuario requeriría IDs generados por el servidor.

---

## Próximos pasos sugeridos (Post-MVP)

```
Prioridad alta
├── Service Worker + Workbox (cache-first para assets, network-first para datos)
├── Background Sync API para sincronización offline → online
└── AnonymizationPipeline como servicio explícito antes de exponer datos al revisor

Prioridad media
├── AuthContext + RoleGuard (vistas separadas autor / revisor)
├── ReviewWorkflowStore con máquina de estados formal
└── Cifrado de LocalStorage (WebCrypto API)

Prioridad baja
├── Web App Manifest para instalabilidad nativa
├── Reemplazar LocalStorage por IndexedDB + Dexie.js
└── Contratos TypeScript para Article, ReviewAssignment, ReviewDecision
```

---

## Compatibilidad

Probado en Chrome 120+, Firefox 121+, Safari 17+, Edge 120+.
No requiere dependencias externas ni proceso de build.
Fuentes cargadas desde Google Fonts (requiere conexión en primera carga;
en producción deberían servirse localmente).