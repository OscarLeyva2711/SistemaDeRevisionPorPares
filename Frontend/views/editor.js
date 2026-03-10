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
let articulos      = [];
let articuloActivo = null;
let filtroActivo   = 'todos';

/* ── DOM ── */
const sidebarList    = document.getElementById('sidebar-list');
const detailEmpty    = document.getElementById('detail-empty');
const detailContent  = document.getElementById('detail-content');
const detailTitle    = document.getElementById('detail-title');
const detailMeta     = document.getElementById('detail-meta');
const btnAsignar     = document.getElementById('btn-asignar');
const btnEliminar    = document.getElementById('btn-eliminar');
const estadoSelect   = document.getElementById('estado-select');
const btnGuardar     = document.getElementById('btn-guardar-estado');
const pdfIframe      = document.getElementById('pdf-iframe');
const pdfPlaceholder = document.getElementById('pdf-placeholder');
const commentsList   = document.getElementById('comments-list');
const revisoresList  = document.getElementById('revisores-list');
const banner         = document.getElementById('banner-offline');
const modalEliminar        = document.getElementById('modal-eliminar');
const btnConfirmarEliminar = document.getElementById('btn-confirmar-eliminar');
const btnCancelarEliminar  = document.getElementById('btn-cancelar-eliminar');

/* ── Red ── */
function actualizarRed() { banner.hidden = navigator.onLine; }
window.addEventListener('online',  () => { actualizarRed(); cargarTodo(); });
window.addEventListener('offline', actualizarRed);
actualizarRed();

/* ── Filtros ── */
document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    filtroActivo = btn.dataset.estado;
    renderSidebar();
  });
});

/* ── Cargar datos ── */
async function cargarTodo() {
  articulos = await db_obtenerArticulos();
  renderSidebar();
  if (articuloActivo) {
    const updated = articulos.find(a => a.id === articuloActivo.id);
    if (updated) mostrarDetalle(updated);
    else cerrarDetalle();
  }
}

function cerrarDetalle() {
  articuloActivo       = null;
  detailEmpty.hidden   = false;
  detailContent.hidden = true;
}

/* ── Sidebar ── */
function renderSidebar() {
  const filtrados = filtroActivo === 'todos'
    ? articulos
    : articulos.filter(a => a.estado === filtroActivo);

  if (!filtrados.length) {
    sidebarList.innerHTML = `<div class="empty-state"><p class="empty-state__text">No hay artículos.</p></div>`;
    return;
  }

  sidebarList.innerHTML = filtrados.map(a => `
    <div class="article-item ${articuloActivo?.id === a.id ? 'active' : ''}" data-id="${esc(a.id)}">
      <div class="article-item__title">${esc(a.titulo)}</div>
      <div class="article-item__meta">
        <span class="estado-badge estado-badge--${a.estado}">
          ${{ sin_asignar:'Sin asignar', en_revision:'En revisión', revisado:'Revisado' }[a.estado] || a.estado}
        </span>
        <span>${formatFecha(a.fechaCreacion)}</span>
      </div>
    </div>
  `).join('');

  sidebarList.querySelectorAll('.article-item').forEach(el => {
    el.addEventListener('click', () => {
      const art = articulos.find(a => a.id === el.dataset.id);
      if (art) mostrarDetalle(art);
    });
  });
}

/* ── Detalle ── */
async function mostrarDetalle(art) {
  articuloActivo = art;
  detailEmpty.hidden   = true;
  detailContent.hidden = false;
  detailTitle.textContent = art.titulo;
  detailMeta.textContent  = `ID: ${art.id} · ${formatFecha(art.fechaCreacion)}`;
  estadoSelect.value      = art.estado;
  btnAsignar.hidden = art.revisores && art.revisores.length >= 2;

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

  renderRevisores(art.revisores || []);
  await renderComentarios(art.id);
  renderSidebar();
}

function renderRevisores(ids) {
  revisoresList.innerHTML = ids.length
    ? ids.map(id => `<span class="revisor-pill">${esc(id)}</span>`).join('')
    : '<span style="color:var(--muted);font-size:.78rem">Sin revisores asignados</span>';
}

/* ── Renderizar comentarios con botón aprobar ── */
async function renderComentarios(articuloId) {
  const comentarios = await db_obtenerComentarios(articuloId);

  if (!comentarios.length) {
    commentsList.innerHTML = `
      <div class="empty-state" style="padding:2rem 1rem">
        <p class="empty-state__text">Sin comentarios aún.</p>
      </div>`;
    return;
  }

  commentsList.innerHTML = comentarios.map(c => `
    <div class="comment-item ${c.visible_autor ? 'comment-item--aprobado' : ''}" data-id="${c.id}">
      <div class="comment-item__header">
        <span class="comment-item__revisor">${esc(c.revisor_id)}</span>
        <span class="comment-item__fecha">${formatFecha(c.fecha)}</span>
      </div>
      <div class="comment-item__text">${esc(c.contenido)}</div>
      <div class="comment-item__actions">
        <button class="btn-aprobar ${c.visible_autor ? 'btn-aprobar--active' : ''}"
                data-comentario-id="${c.id}"
                data-visible="${c.visible_autor ? 'true' : 'false'}">
          ${c.visible_autor ? '✓ Enviado al autor' : '↗ Enviar al autor'}
        </button>
      </div>
    </div>
  `).join('');

  // Listeners de aprobar
  commentsList.querySelectorAll('.btn-aprobar').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id        = Number(btn.dataset.comentarioId);
      const actual    = btn.dataset.visible === 'true';
      const nuevo     = !actual;

      btn.disabled    = true;
      btn.textContent = 'Guardando…';

      try {
        await db_aprobarComentario(id, nuevo);
        toast(nuevo ? 'Comentario enviado al autor' : 'Comentario retirado del autor', 'success');
        await renderComentarios(articuloActivo.id);
      } catch (err) {
        toast(`Error: ${err.message}`, 'error');
        btn.disabled    = false;
        btn.textContent = actual ? '✓ Enviado al autor' : '↗ Enviar al autor';
      }
    });
  });
}

/* ── Asignar revisores ── */
btnAsignar.addEventListener('click', async () => {
  if (!articuloActivo) return;
  btnAsignar.disabled    = true;
  btnAsignar.textContent = 'Asignando…';
  try {
    const resultado = await asignarRevisores(articuloActivo);
    articuloActivo = { ...articuloActivo,
      revisores: resultado.revisores.map(r => r.id), estado: 'en_revision' };
    toast(`Revisores asignados: ${resultado.revisores.map(r => r.id).join(', ')}`, 'success');
    await cargarTodo();
  } catch (err) {
    toast(`Error: ${err.message}`, 'error');
  } finally {
    btnAsignar.disabled    = false;
    btnAsignar.textContent = '⚡ Asignar revisores';
  }
});

/* ── Guardar estado ── */
btnGuardar.addEventListener('click', async () => {
  if (!articuloActivo) return;
  try {
    const actualizado = { ...articuloActivo, estado: estadoSelect.value };
    await db_actualizarArticulo(actualizado);
    articuloActivo = actualizado;
    toast('Estado actualizado', 'success');
    await cargarTodo();
  } catch (err) {
    toast(`Error: ${err.message}`, 'error');
  }
});

/* ── Eliminar artículo ── */
btnEliminar.addEventListener('click', () => {
  if (!articuloActivo) return;
  document.getElementById('modal-titulo').textContent = articuloActivo.titulo;
  modalEliminar.hidden = false;
});

btnCancelarEliminar.addEventListener('click', () => { modalEliminar.hidden = true; });

btnConfirmarEliminar.addEventListener('click', async () => {
  if (!articuloActivo) return;
  modalEliminar.hidden = true;
  btnConfirmarEliminar.disabled = true;
  try {
    await db_eliminarArticulo(articuloActivo.id);
    toast(`"${articuloActivo.titulo}" eliminado`, 'success');
    cerrarDetalle();
    await cargarTodo();
  } catch (err) {
    toast(`Error al eliminar: ${err.message}`, 'error');
  } finally {
    btnConfirmarEliminar.disabled = false;
  }
});

modalEliminar.addEventListener('click', e => {
  if (e.target === modalEliminar) modalEliminar.hidden = true;
});

/* ── Init ── */
cargarTodo();
