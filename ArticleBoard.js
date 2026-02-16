/**
 * articleboard.js
 * ─────────────────────────────────────────────────────────────
 * ArticleBoard — Lógica de negocio para PWA de revisión por pares
 * Modelo: Doble Ciego | Persistencia: LocalStorage | ES6 (ES5-safe)
 *
 * Módulos:
 *   - ReviewerAssignmentService  → Asignación anónima de revisores
 *   - ArticleController          → CRUD + persistencia
 *   - UI helpers                 → renderBoard, showToast, modal, etc.
 * ─────────────────────────────────────────────────────────────
 */

'use strict';

/* ══════════════════════════════════════════════════════════════
   1. CONSTANTES Y CONFIGURACIÓN
   ══════════════════════════════════════════════════════════════ */

var STORAGE_KEY = 'articleboard_v1';
var SYNC_KEY    = 'articleboard_sync_v1';

/**
 * Pool de revisores disponibles.
 * En producción esto vendría de una API protegida.
 * Solo se expone el campo `id` al asignar (doble ciego).
 */
var REVIEWER_POOL = [
  { id: 'REV-001', areas: ['Inteligencia Artificial', 'Ciencias Cognitivas', 'Ingeniería de Software'] },
  { id: 'REV-002', areas: ['Bioinformática', 'Física Cuántica', 'Matemáticas Aplicadas'] },
  { id: 'REV-003', areas: ['Sociología Computacional', 'Ciencias Cognitivas', 'Inteligencia Artificial'] },
  { id: 'REV-004', areas: ['Ingeniería de Software', 'Matemáticas Aplicadas', 'Física Cuántica'] },
  { id: 'REV-005', areas: ['Bioinformática', 'Sociología Computacional', 'Ciencias Cognitivas'] },
  { id: 'REV-006', areas: ['Física Cuántica', 'Ingeniería de Software', 'Inteligencia Artificial'] },
  { id: 'REV-007', areas: ['Matemáticas Aplicadas', 'Bioinformática', 'Sociología Computacional'] },
];

/** Artículos de demostración cargados en la primera ejecución. */
var SEED_ARTICLES = [
  {
    id: 'ART-2401',
    title: 'Transformers para detección de anomalías en series temporales multivariadas',
    area: 'Inteligencia Artificial', status: 'in_review', progress: 65,
    deadline: '2026-03-10', reviewersNeeded: 2,
    reviewers: ['REV-001', 'REV-006'], notes: 'Segunda ronda de revisión iniciada.',
    createdAt: '2026-01-15', updatedAt: '2026-02-10', offline: false,
  },
  {
    id: 'ART-2402',
    title: 'Modelado estocástico de redes de interacción proteína-proteína bajo estrés celular',
    area: 'Bioinformática', status: 'submitted', progress: 0,
    deadline: '2026-04-01', reviewersNeeded: 2,
    reviewers: [], notes: '',
    createdAt: '2026-02-05', updatedAt: '2026-02-05', offline: false,
  },
  {
    id: 'ART-2403',
    title: 'Corrección de errores topológicos en computación cuántica de superficie',
    area: 'Física Cuántica', status: 'reviewed', progress: 100,
    deadline: '2026-02-20', reviewersNeeded: 3,
    reviewers: ['REV-002', 'REV-004', 'REV-006'], notes: 'Pendiente decisión editorial.',
    createdAt: '2025-11-20', updatedAt: '2026-02-14', offline: false,
  },
  {
    id: 'ART-2404',
    title: 'Impacto de algoritmos de recomendación en polarización política mediada por redes sociales',
    area: 'Sociología Computacional', status: 'completed', progress: 100,
    deadline: '2026-01-30', reviewersNeeded: 2,
    reviewers: ['REV-003', 'REV-005'], notes: 'Aceptado con revisiones menores.',
    createdAt: '2025-10-01', updatedAt: '2026-01-28', offline: false,
  },
  {
    id: 'ART-2405',
    title: 'Aprendizaje por refuerzo profundo en sistemas de control robótico adaptativo',
    area: 'Inteligencia Artificial', status: 'pending', progress: 15,
    deadline: '2026-02-18', reviewersNeeded: 2,
    reviewers: ['REV-001'], notes: 'Un revisor no respondió. Reasignación pendiente.',
    createdAt: '2026-01-20', updatedAt: '2026-02-12', offline: true,
  },
];

/** Etiquetas de estado para mostrar en UI. */
var STATUS_LABELS = {
  submitted: 'Enviado',
  in_review: 'En revisión',
  reviewed:  'Revisado',
  completed: 'Completado',
  pending:   'Pendiente',
};

/**
 * Flujo lineal de transición de estados.
 * Cada estado solo puede avanzar al siguiente definido aquí.
 */
var STATUS_FLOW = {
  submitted: 'in_review',
  in_review: 'reviewed',
  reviewed:  'completed',
  pending:   'in_review',
  completed: 'completed',
};


/* ══════════════════════════════════════════════════════════════
   2. ReviewerAssignmentService
   Responsabilidad: asignación ciega de revisores.
   INVARIANTE: nunca expone datos personales del revisor al llamador.
   ══════════════════════════════════════════════════════════════ */

var ReviewerAssignmentService = (function () {

  /**
   * Proyección anónima de un revisor.
   * Solo el ID es visible externamente — garantía estructural del doble ciego.
   *
   * @param  {Object} reviewer  - Objeto completo del pool
   * @returns {Object}           - { id }
   */
  function anonymize(reviewer) {
    return { id: reviewer.id };
  }

  /**
   * Asigna n revisores para un artículo.
   * Prioriza coincidencia de área temática; completa con pool general si faltan.
   * Excluye revisores ya asignados (evita duplicados y reasignaciones).
   *
   * @param  {Object}   article      - Debe tener campo `area`
   * @param  {number}   n            - Número de revisores a asignar
   * @param  {string[]} existingIds  - IDs ya asignados a este artículo
   * @returns {Object[]}              - Array de { id } anónimos
   */
  function assign(article, n, existingIds) {
    n           = n           || 2;
    existingIds = existingIds || [];

    // Candidatos principales: área coincidente, no asignados aún
    var candidates = REVIEWER_POOL
      .filter(function (r) { return existingIds.indexOf(r.id) === -1; })
      .filter(function (r) { return r.areas.indexOf(article.area) > -1; })
      .sort(function ()    { return Math.random() - 0.5; });

    // Candidatos de respaldo: cualquier revisor no asignado fuera del grupo anterior
    var fallback = REVIEWER_POOL
      .filter(function (r) { return existingIds.indexOf(r.id) === -1; })
      .filter(function (r) { return candidates.indexOf(r) === -1; })
      .sort(function ()    { return Math.random() - 0.5; });

    var selected = candidates.concat(fallback).slice(0, n);
    return selected.map(anonymize); // ← solo IDs salen de este servicio
  }

  return { assign: assign };
})();


/* ══════════════════════════════════════════════════════════════
   3. ArticleController
   Responsabilidad: CRUD de artículos + persistencia LocalStorage.
   Delega la asignación de revisores a ReviewerAssignmentService.
   ══════════════════════════════════════════════════════════════ */

var ArticleController = (function () {

  /**
   * Carga artículos desde LocalStorage.
   * Si no hay datos previos, siembra SEED_ARTICLES y los persiste.
   *
   * @returns {Object[]} Lista de artículos
   */
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* LocalStorage no disponible */ }
    var seed = SEED_ARTICLES.map(function (a) { return Object.assign({}, a); });
    save(seed);
    return seed;
  }

  /**
   * Persiste la lista de artículos y actualiza metadatos de sync.
   *
   * @param {Object[]} articles
   */
  function save(articles) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(articles));
      localStorage.setItem(SYNC_KEY, JSON.stringify({
        lastSync:     new Date().toISOString(),
        pendingCount: articles.filter(function (a) { return a.offline; }).length,
      }));
    } catch (e) {
      showToast('Error al guardar en LocalStorage', 'error');
    }
  }

  /**
   * Devuelve todos los artículos almacenados.
   * @returns {Object[]}
   */
  function getAll() {
    return load();
  }

  /**
   * Registra un nuevo artículo y dispara la asignación automática de revisores.
   *
   * @param  {Object} data - { title, area, deadline, status, reviewersNeeded, notes }
   * @returns {Object}      Artículo creado
   */
  function add(data) {
    var articles = load();
    var newId    = 'ART-' + (2400 + articles.length + 1);
    var assigned = ReviewerAssignmentService.assign(data, parseInt(data.reviewersNeeded));

    var article = {
      id:             newId,
      title:          data.title,
      area:           data.area           || 'Sin área',
      status:         data.status         || 'submitted',
      progress:       data.status === 'in_review' ? 25 : 0,
      deadline:       data.deadline       || '',
      reviewersNeeded: parseInt(data.reviewersNeeded) || 2,
      reviewers:      assigned.map(function (r) { return r.id; }),
      notes:          data.notes          || '',
      createdAt:      new Date().toISOString().slice(0, 10),
      updatedAt:      new Date().toISOString().slice(0, 10),
      offline:        !navigator.onLine,
    };

    articles.unshift(article);
    save(articles);
    return article;
  }

  /**
   * Actualiza el estado de un artículo y ajusta su progreso en consecuencia.
   *
   * @param  {string} id
   * @param  {string} status  - Nuevo estado
   * @returns {Object|undefined} Artículo actualizado
   */
  function updateStatus(id, status) {
    var articles = load();
    var idx      = articles.findIndex(function (a) { return a.id === id; });
    if (idx === -1) return;

    articles[idx].status    = status;
    articles[idx].updatedAt = new Date().toISOString().slice(0, 10);

    if (status === 'completed' || status === 'reviewed') articles[idx].progress = 100;
    if (status === 'in_review' && articles[idx].progress < 25) articles[idx].progress = 25;

    save(articles);
    return articles[idx];
  }

  /**
   * Elimina un artículo por ID.
   * @param {string} id
   */
  function remove(id) {
    var articles = load().filter(function (a) { return a.id !== id; });
    save(articles);
  }

  /**
   * Asigna los revisores faltantes a un artículo existente y lo pasa a 'in_review'.
   *
   * @param  {string} id
   * @returns {Object|undefined} Artículo actualizado
   */
  function assignReviewers(id) {
    var articles = load();
    var idx      = articles.findIndex(function (a) { return a.id === id; });
    if (idx === -1) return;

    var art    = articles[idx];
    var needed = art.reviewersNeeded - art.reviewers.length;
    if (needed <= 0) return art;

    var newRevs    = ReviewerAssignmentService.assign(art, needed, art.reviewers);
    art.reviewers  = art.reviewers.concat(newRevs.map(function (r) { return r.id; }));
    art.status     = 'in_review';
    art.progress   = Math.max(art.progress, 25);
    art.updatedAt  = new Date().toISOString().slice(0, 10);

    save(articles);
    return art;
  }

  return {
    getAll:          getAll,
    add:             add,
    updateStatus:    updateStatus,
    remove:          remove,
    assignReviewers: assignReviewers,
  };
})();


/* ══════════════════════════════════════════════════════════════
   4. UTILIDADES DE FECHA
   ══════════════════════════════════════════════════════════════ */

/**
 * Días restantes hasta una fecha límite.
 * @param  {string} dateStr  - Formato YYYY-MM-DD
 * @returns {number|null}
 */
function daysUntil(dateStr) {
  if (!dateStr) return null;
  return Math.ceil((new Date(dateStr) - new Date()) / 86400000);
}

/**
 * Clase CSS para colorear la celda de plazo según urgencia.
 * @param  {string} dateStr
 * @returns {string} '' | 'soon' | 'urgent'
 */
function deadlineClass(dateStr) {
  var d = daysUntil(dateStr);
  if (d === null) return '';
  if (d <= 5)  return 'urgent';
  if (d <= 14) return 'soon';
  return '';
}

/**
 * Etiqueta legible para el plazo.
 * @param  {string} dateStr
 * @returns {string}
 */
function deadlineLabel(dateStr) {
  if (!dateStr) return '—';
  var d = daysUntil(dateStr);
  if (d < 0)   return Math.abs(d) + 'd vencido';
  if (d === 0) return 'Hoy';
  if (d === 1) return 'Mañana';
  return d + 'd';
}


/* ══════════════════════════════════════════════════════════════
   5. RENDER — Generación de HTML del tablero
   ══════════════════════════════════════════════════════════════ */

/** Estado de UI compartido entre funciones de render. */
var currentFilter = 'all';
var currentSearch = '';
var expandedId    = null;

/**
 * Genera el HTML completo de una fila de artículo + panel de detalle.
 *
 * @param  {Object} article
 * @param  {number} idx      - Índice para animation-delay escalonado
 * @returns {string}          HTML string
 */
function renderArticleRow(article, idx) {
  var isExpanded = expandedId === article.id;
  var dlClass    = deadlineClass(article.deadline);
  var dlLabel    = deadlineLabel(article.deadline);

  var rowHtml =
    '<div class="article-row' + (isExpanded ? ' expanded' : '') + '"' +
    ' data-id="' + article.id + '" style="animation-delay:' + (idx * 35) + 'ms"' +
    ' onclick="toggleExpand(\'' + article.id + '\')">' +
      '<span class="row-id">'   + article.id    + '</span>' +
      '<div class="row-main">' +
        '<span class="row-title">' + article.title + '</span>' +
        '<span class="row-area">'  + article.area  + (article.offline ? ' · ⚡ offline' : '') + '</span>' +
      '</div>' +
      '<div class="row-cell status">' +
        '<span class="status-badge s-' + article.status + '">' +
          (STATUS_LABELS[article.status] || article.status) +
        '</span>' +
      '</div>' +
      '<div class="row-cell center">' +
        '<span class="rev-count">' +
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
            '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>' +
            '<circle cx="9" cy="7" r="4"/>' +
            '<path d="M23 21v-2a4 4 0 0 0-3-3.87"/>' +
            '<path d="M16 3.13a4 4 0 0 1 0 7.75"/>' +
          '</svg>' +
          article.reviewers.length + '/' + article.reviewersNeeded +
        '</span>' +
      '</div>' +
      '<div class="row-cell">' +
        '<div class="prog-wrap">' +
          '<div class="prog-bar"><div class="prog-fill" style="width:' + article.progress + '%"></div></div>' +
          '<span class="prog-label">' + article.progress + '%</span>' +
        '</div>' +
      '</div>' +
      '<div class="row-cell">' +
        '<span class="deadline ' + dlClass + '">' + dlLabel + '</span>' +
      '</div>' +
    '</div>';

  var revPillsHtml = article.reviewers.length
    ? article.reviewers.map(function (r) { return '<span class="rev-pill">' + r + '</span>'; }).join('')
    : '<span class="rev-pill blind">Sin asignar</span>';

  var actionBtns = '';
  if (article.reviewers.length < article.reviewersNeeded) {
    actionBtns += '<button class="btn-sm primary" onclick="onAssign(event,\'' + article.id + '\')">Asignar revisores</button>';
  }
  if (article.status !== 'completed') {
    actionBtns += '<button class="btn-sm" onclick="onAdvance(event,\'' + article.id + '\')">Avanzar estado</button>';
  }
  actionBtns += '<button class="btn-sm danger" onclick="onDelete(event,\'' + article.id + '\')">Eliminar</button>';

  var detailHtml =
    '<div class="article-detail' + (isExpanded ? ' open' : '') + '" id="detail-' + article.id + '">' +
      '<div class="detail-grid">' +
        '<div class="detail-section">' +
          '<h4>Metadatos</h4>' +
          '<div class="detail-row"><span class="detail-key">ID</span><span class="detail-val">'        + article.id        + '</span></div>' +
          '<div class="detail-row"><span class="detail-key">Creado</span><span class="detail-val">'    + article.createdAt + '</span></div>' +
          '<div class="detail-row"><span class="detail-key">Actualizado</span><span class="detail-val">' + article.updatedAt + '</span></div>' +
          '<div class="detail-row"><span class="detail-key">Plazo</span><span class="detail-val ' + dlClass + '">' + (article.deadline || '—') + '</span></div>' +
          (article.notes
            ? '<div class="detail-row"><span class="detail-key">Notas</span><span class="detail-val">' + article.notes + '</span></div>'
            : '') +
        '</div>' +
        '<div class="detail-section">' +
          '<h4>Revisores asignados (doble ciego)</h4>' +
          '<div class="rev-pills">' + revPillsHtml + '</div>' +
          '<div class="detail-actions">' + actionBtns + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';

  return rowHtml + detailHtml;
}

/**
 * Aplica los filtros activos (estado + búsqueda) sobre todos los artículos.
 * @returns {Object[]}
 */
function getFiltered() {
  return ArticleController.getAll().filter(function (a) {
    var matchFilter = currentFilter === 'all' || a.status === currentFilter;
    var q           = currentSearch.toLowerCase();
    var matchSearch = !q
      || a.title.toLowerCase().indexOf(q) > -1
      || a.area.toLowerCase().indexOf(q) > -1
      || a.id.toLowerCase().indexOf(q) > -1;
    return matchFilter && matchSearch;
  });
}

/**
 * Re-renderiza el tablero completo: filas, contadores y metadatos de sync.
 * Punto central de actualización de UI — llamar tras cualquier mutación de datos.
 */
function renderBoard() {
  var articles = getFiltered();
  var all      = ArticleController.getAll();
  var list     = document.getElementById('articleList');

  list.innerHTML = articles.length
    ? articles.map(function (a, i) { return renderArticleRow(a, i); }).join('')
    : '<div class="empty">No hay artículos que coincidan con el filtro</div>';

  // Contadores del summary strip
  var counts = { all: all.length, submitted: 0, in_review: 0, reviewed: 0, completed: 0 };
  all.forEach(function (a) { if (counts[a.status] !== undefined) counts[a.status]++; });
  Object.keys(counts).forEach(function (k) {
    var el = document.getElementById('s-' + k);
    if (el) el.textContent = counts[k];
  });

  document.getElementById('viewCount').textContent    = articles.length + ' visible' + (articles.length !== 1 ? 's' : '');
  document.getElementById('articleCount').textContent = all.length + ' artículo' + (all.length !== 1 ? 's' : '');

  // Metadatos de sincronización
  try {
    var s    = JSON.parse(localStorage.getItem(SYNC_KEY) || '{}');
    var mins = s.lastSync ? Math.round((Date.now() - new Date(s.lastSync)) / 60000) : 0;
    document.getElementById('lastSync').textContent    = 'Sincronizado hace ' + mins + ' min';
    document.getElementById('pendingSync').textContent = (s.pendingCount || 0) + ' pendientes de sync';
  } catch (e) { /* Sin metadatos de sync */ }
}


/* ══════════════════════════════════════════════════════════════
   6. ACCIONES DE USUARIO (handlers del tablero)
   ══════════════════════════════════════════════════════════════ */

/**
 * Expande o colapsa el panel de detalle de un artículo.
 * @param {string} id
 */
function toggleExpand(id) {
  expandedId = expandedId === id ? null : id;
  renderBoard();
}

/**
 * Completa la asignación de revisores para un artículo.
 * @param {Event}  e
 * @param {string} id
 */
function onAssign(e, id) {
  e.stopPropagation();
  ArticleController.assignReviewers(id);
  renderBoard();
  showToast('Revisores asignados bajo modelo doble ciego', 'success');
}

/**
 * Avanza el estado del artículo al siguiente en STATUS_FLOW.
 * @param {Event}  e
 * @param {string} id
 */
function onAdvance(e, id) {
  e.stopPropagation();
  var article = ArticleController.getAll().filter(function (a) { return a.id === id; })[0];
  if (!article) return;
  var next = STATUS_FLOW[article.status];
  if (!next || next === article.status) return;
  ArticleController.updateStatus(id, next);
  renderBoard();
  showToast('Estado actualizado → ' + STATUS_LABELS[next], 'success');
}

/**
 * Elimina un artículo tras confirmación del usuario.
 * @param {Event}  e
 * @param {string} id
 */
function onDelete(e, id) {
  e.stopPropagation();
  if (!confirm('¿Eliminar este artículo del tablero?')) return;
  ArticleController.remove(id);
  if (expandedId === id) expandedId = null;
  renderBoard();
  showToast('Artículo eliminado', 'warning');
}


/* ══════════════════════════════════════════════════════════════
   7. CONECTIVIDAD
   ══════════════════════════════════════════════════════════════ */

/**
 * Actualiza el pill de conectividad en el header.
 * Escucha los eventos nativos `online` y `offline` del navegador.
 */
function updateConnectivity() {
  var online = navigator.onLine;
  var pill   = document.getElementById('connPill');
  var label  = document.getElementById('connLabel');
  if (!pill || !label) return;
  pill.className    = 'conn-pill' + (online ? ' online' : '');
  label.textContent = online ? 'En línea' : 'Sin conexión';
}


/* ══════════════════════════════════════════════════════════════
   8. SISTEMA DE NOTIFICACIONES (Toast)
   ══════════════════════════════════════════════════════════════ */

/**
 * Muestra un toast en la esquina inferior derecha.
 *
 * @param {string} msg   - Texto del mensaje
 * @param {string} type  - 'success' | 'warning' | 'error'
 */
function showToast(msg, type) {
  type      = type || 'success';
  var area  = document.getElementById('toastArea');
  if (!area) return;

  var icons = {
    success: '<polyline points="20 6 9 17 4 12"/>',
    warning: '<path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>',
    error:   '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  };

  var toast       = document.createElement('div');
  toast.className = 'toast ' + type;
  toast.innerHTML =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">' +
      (icons[type] || icons.success) +
    '</svg>' + msg;

  area.appendChild(toast);
  setTimeout(function () {
    toast.classList.add('out');
    setTimeout(function () { toast.remove(); }, 280);
  }, 3000);
}


/* ══════════════════════════════════════════════════════════════
   9. MODAL — Registro de nuevo artículo
   ══════════════════════════════════════════════════════════════ */

/** Abre el modal y pre-rellena el plazo por defecto (30 días). */
function openModal() {
  document.getElementById('modalOverlay').classList.add('open');
  document.getElementById('fTitle').focus();
  var d = new Date();
  d.setDate(d.getDate() + 30);
  document.getElementById('fDeadline').value = d.toISOString().slice(0, 10);
}

/** Cierra el modal y limpia los campos de texto. */
function closeModal() {
  document.getElementById('modalOverlay').classList.remove('open');
  ['fTitle', 'fNotes'].forEach(function (id) {
    document.getElementById(id).value = '';
  });
}

/**
 * Valida el formulario del modal, registra el artículo y actualiza el tablero.
 * Validaciones: título obligatorio, área temática obligatoria.
 */
function submitModal() {
  var title = document.getElementById('fTitle').value.trim();
  var area  = document.getElementById('fArea').value;

  if (!title) { showToast('El título es obligatorio', 'error');       return; }
  if (!area)  { showToast('Selecciona un área temática', 'error'); return; }

  ArticleController.add({
    title:           title,
    area:            area,
    deadline:        document.getElementById('fDeadline').value,
    status:          document.getElementById('fStatus').value,
    reviewersNeeded: document.getElementById('fReviewers').value,
    notes:           document.getElementById('fNotes').value.trim(),
  });

  closeModal();
  renderBoard();
  showToast('Artículo registrado y revisores asignados', 'success');
}


/* ══════════════════════════════════════════════════════════════
   10. INICIALIZACIÓN Y EVENT LISTENERS
   ══════════════════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', function () {

  /* Botones del header y modal */
  document.getElementById('btnAdd').addEventListener('click', openModal);
  document.getElementById('btnCancel').addEventListener('click', closeModal);
  document.getElementById('modalClose').addEventListener('click', closeModal);
  document.getElementById('btnSubmit').addEventListener('click', submitModal);

  /* Cierre del modal al hacer clic en el overlay */
  document.getElementById('modalOverlay').addEventListener('click', function (e) {
    if (e.target === e.currentTarget) closeModal();
  });

  /* Filtros de estado */
  document.getElementById('filterGroup').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.filter-btn') : e.target;
    if (!btn || !btn.dataset.filter) return;
    document.querySelectorAll('.filter-btn').forEach(function (b) {
      b.classList.remove('active');
    });
    btn.classList.add('active');
    currentFilter = btn.dataset.filter;
    expandedId    = null;
    renderBoard();
  });

  /* Búsqueda en tiempo real */
  document.getElementById('searchInput').addEventListener('input', function (e) {
    currentSearch = e.target.value;
    expandedId    = null;
    renderBoard();
  });

  /* Eventos de conectividad */
  window.addEventListener('online',  updateConnectivity);
  window.addEventListener('offline', updateConnectivity);

  /* Render inicial */
  updateConnectivity();
  renderBoard();
});