'use strict';

/* ── Utilidades ── */
function toast(msg, tipo = 'info') {
  const c = document.getElementById('toast-container');
  const t = document.createElement('div');
  t.className = `toast toast--${tipo}`;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

function esc(s) {
  return String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function formatFecha(f) {
  const d = new Date(f);
  const pad = n => String(n).padStart(2,'0');
  return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ── Estado ── */
let editorActivo    = null;   // ID del editor seleccionado (R01…R06)
let revisorActivo   = null;
let articuloActivo  = null;
let articulos       = [];
let todosLosRevisores = [];

/* ── DOM ── */
const pantallaEditor    = document.getElementById('pantalla-editor');
const pantallaMain      = document.getElementById('pantalla-main');
const editorSelect      = document.getElementById('editor-select');
const btnEntrarEditor   = document.getElementById('btn-entrar-editor');
const editorNombreEl    = document.getElementById('editor-nombre');
const revisorSelect     = document.getElementById('revisor-select');
const sidebarList       = document.getElementById('sidebar-list');
const pdfIframe         = document.getElementById('pdf-iframe');
const pdfPlaceholder    = document.getElementById('pdf-placeholder');
const reviewEmpty       = document.getElementById('review-empty');
const reviewContent     = document.getElementById('review-content');
const reviewArticleTitle = document.getElementById('review-article-title');
const syncIndicator     = document.getElementById('sync-indicator');
const commentsList      = document.getElementById('comments-list');
const comentarioInput   = document.getElementById('comentario-input');
const btnEnviar         = document.getElementById('btn-enviar');
const banner            = document.getElementById('banner-offline');

/* ── Red ── */
function actualizarRed() {
  banner.hidden = navigator.onLine;
  if (syncIndicator) {
    syncIndicator.className   = `sync-indicator sync-indicator--${navigator.onLine ? 'online' : 'offline'}`;
    syncIndicator.textContent = navigator.onLine ? '● En línea' : '⚡ Offline';
  }
}
window.addEventListener('online',  () => { actualizarRed(); sincronizarCola(); });
window.addEventListener('offline', actualizarRed);
actualizarRed();

/* ── Cargar revisores en ambos selectores ── */
async function cargarRevisores() {
  todosLosRevisores = await db_obtenerRevisores();

  // Selector de editor (cualquier revisor puede ser "editor" en este contexto)
  todosLosRevisores.forEach(r => {
    const opt = document.createElement('option');
    opt.value       = r.id;
    opt.textContent = `${r.id} — ${r.alias}`;
    editorSelect.appendChild(opt);
  });

  // Selector de revisor (se llena al entrar)
  todosLosRevisores.forEach(r => {
    const opt = document.createElement('option');
    opt.value       = r.id;
    opt.textContent = `${r.id} — ${r.alias}`;
    revisorSelect.appendChild(opt);
  });
}

/* ── Pantalla de selección de editor ── */
btnEntrarEditor.addEventListener('click', async () => {
  const val = editorSelect.value;
  if (!val) { toast('Selecciona un editor primero', 'error'); return; }

  editorActivo = val;
  const revisor = todosLosRevisores.find(r => r.id === val);
  if (editorNombreEl && revisor) {
    editorNombreEl.textContent = `${revisor.id} — ${revisor.alias}`;
  }

  pantallaEditor.hidden = true;
  pantallaMain.hidden   = false;

  await cargarArticulosAsignados();
});

/* ── Cambio de revisor ── */
revisorSelect.addEventListener('change', async () => {
  revisorActivo  = revisorSelect.value || null;
  articuloActivo = null;
  reviewEmpty.hidden   = false;
  reviewContent.hidden = true;
  await cargarArticulosAsignados();
});

/* ── Cargar artículos asignados al editor activo ── */
async function cargarArticulosAsignados() {
  articulos = await db_obtenerArticulos();

  // Filtrar artículos que tengan al editorActivo como revisor asignado
  const delEditor = articulos.filter(a =>
    a.revisores && a.revisores.includes(editorActivo)
  );

  // Si además hay revisor seleccionado, filtrar por ese revisor
  const mostrar = revisorActivo
    ? delEditor.filter(a => a.revisores.includes(revisorActivo))
    : delEditor;

  if (mostrar.length === 0) {
    sidebarList.innerHTML = `
      <div class="empty-state" style="padding:2rem 1rem">
        <p class="empty-state__text">${
          revisorActivo
            ? 'No hay artículos asignados a este revisor.'
            : 'No tienes artículos asignados.'
        }</p>
      </div>`;
    return;
  }

  sidebarList.innerHTML = mostrar.map(a => `
    <div class="article-item ${articuloActivo?.id === a.id ? 'active' : ''}"
         data-id="${esc(a.id)}">
      <div class="article-item__title">${esc(a.titulo)}</div>
      <div class="article-item__meta">
        <span class="estado-badge estado-badge--${a.estado}">
          ${{ sin_asignar:'Sin asignar', en_revision:'En revisión', revisado:'Revisado' }[a.estado] || a.estado}
        </span>
      </div>
    </div>
  `).join('');

  sidebarList.querySelectorAll('.article-item').forEach(el => {
    el.addEventListener('click', () => {
      const art = mostrar.find(a => a.id === el.dataset.id);
      if (art) abrirArticulo(art);
    });
  });
}

/* ── Abrir artículo ── */
async function abrirArticulo(art) {
  articuloActivo = art;

  reviewEmpty.hidden   = true;
  reviewContent.hidden = false;
  reviewContent.style.display = 'flex';
  reviewArticleTitle.textContent = art.titulo;

  // PDF
  const urlPDF = await db_obtenerURLPDF(art.id);
  if (urlPDF) {
    pdfIframe.src         = urlPDF;
    pdfIframe.hidden      = false;
    pdfPlaceholder.hidden = true;
  } else {
    pdfIframe.hidden      = true;
    pdfPlaceholder.hidden = false;
  }

  await renderComentarios(art.id);
  await cargarArticulosAsignados();
}

/* ── Renderizar comentarios ── */
async function renderComentarios(articuloId) {
  const comentarios = await db_obtenerComentarios(articuloId);
  const propios = revisorActivo
    ? comentarios.filter(c => c.revisor_id === revisorActivo)
    : comentarios.filter(c => c.revisor_id === editorActivo);

  if (!propios.length) {
    commentsList.innerHTML = `
      <div class="empty-state" style="padding:2rem 1rem">
        <p class="empty-state__text">Aún no hay comentarios para este artículo.</p>
      </div>`;
    return;
  }

  commentsList.innerHTML = propios.map(c => `
    <div class="comment-item ${c._pendiente ? 'comment-item--pending' : ''}">
      <div class="comment-item__header">
        <span style="font-size:.78rem;color:var(--blue);font-weight:600">${esc(c.revisor_id)}</span>
        <span class="comment-item__date">
          ${formatFecha(c.fecha)}
          ${c._pendiente ? '<span class="pending-tag">⚡ pendiente</span>' : ''}
        </span>
      </div>
      <div class="comment-item__text">${esc(c.contenido)}</div>
    </div>
  `).join('');

  commentsList.scrollTop = commentsList.scrollHeight;
}

/* ── Enviar comentario ── */
btnEnviar.addEventListener('click', async () => {
  if (!articuloActivo) return;
  const revisorId = revisorActivo || editorActivo;
  const texto = comentarioInput.value.trim();
  if (!texto) { toast('Escribe un comentario primero', 'error'); return; }

  btnEnviar.disabled    = true;
  btnEnviar.textContent = 'Enviando…';

  try {
    await db_guardarComentario({
      articulo_id: articuloActivo.id,
      revisor_id:  revisorId,
      contenido:   texto,
      fecha:       new Date().toISOString(),
    });
    comentarioInput.value = '';
    toast(navigator.onLine ? 'Comentario enviado' : 'Guardado offline', 'success');
    await renderComentarios(articuloActivo.id);
  } catch (err) {
    toast(`Error: ${err.message}`, 'error');
  } finally {
    btnEnviar.disabled    = false;
    btnEnviar.textContent = 'Enviar comentario';
  }
});

/* ── Autoguardado borrador ── */
let autoguardadoTimeout = null;
comentarioInput.addEventListener('input', () => {
  if (!articuloActivo) return;
  clearTimeout(autoguardadoTimeout);
  autoguardadoTimeout = setTimeout(async () => {
    const borrador = comentarioInput.value.trim();
    if (borrador) await db_guardarBorrador(articuloActivo.id, revisorActivo || editorActivo, borrador);
  }, 1500);
});

/* ── Init ── */
cargarRevisores();
