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

function formatFecha(f) {
  const d = new Date(f);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}`;
}

function esc(s) {
  return String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/* ── Estado ── */
let archivoSeleccionado = null;
let articuloExpandido   = null;

/* ── DOM ── */
const inputTitulo  = document.getElementById('input-titulo');
const inputPDF     = document.getElementById('input-pdf');
const dropZone     = document.getElementById('drop-zone');
const fileSelected = document.getElementById('file-selected');
const fileName     = document.getElementById('file-name');
const btnSubir     = document.getElementById('btn-subir');
const btnSubirText = document.getElementById('btn-subir-text');
const listaEl      = document.getElementById('lista-articulos');
const countEl      = document.getElementById('count-articulos');
const banner       = document.getElementById('banner-offline');

// Modal de artículo expandido
const modalArticulo   = document.getElementById('modal-articulo');
const modalTitulo     = document.getElementById('modal-art-titulo');
const modalEstado     = document.getElementById('modal-art-estado');
const modalPDFIframe  = document.getElementById('modal-pdf-iframe');
const modalPDFEmpty   = document.getElementById('modal-pdf-empty');
const modalComentarios = document.getElementById('modal-comentarios');
const btnCerrarModal  = document.getElementById('btn-cerrar-modal');

/* ── Red ── */
function actualizarRed() { banner.hidden = navigator.onLine; }
window.addEventListener('online',  actualizarRed);
window.addEventListener('offline', actualizarRed);
actualizarRed();

/* ── Selección de archivo ── */
inputPDF.addEventListener('change', () => {
  const f = inputPDF.files[0];
  if (!f) return;
  archivoSeleccionado = f;
  fileName.textContent = f.name;
  fileSelected.hidden  = false;
});

dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  const f = e.dataTransfer.files[0];
  if (f && f.type === 'application/pdf') {
    archivoSeleccionado  = f;
    fileName.textContent = f.name;
    fileSelected.hidden  = false;
  } else {
    toast('Solo se aceptan archivos PDF', 'error');
  }
});

/* ── Registrar nuevo artículo ── */
btnSubir.addEventListener('click', async () => {
  const titulo = inputTitulo.value.trim();
  if (!titulo) { toast('El título es obligatorio', 'error'); inputTitulo.focus(); return; }
  if (!archivoSeleccionado) { toast('Selecciona un PDF', 'error'); return; }

  btnSubir.disabled        = true;
  btnSubirText.textContent = 'Registrando…';

  try {
    const articuloId = `ART-${Date.now()}`;
    await db_guardarArticulo({
      id:            articuloId,
      titulo,
      fechaCreacion: new Date().toISOString(),
      estado:        'sin_asignar',
      revisores:     [],
    });
    await db_guardarPDF(articuloId, archivoSeleccionado);

    toast('Artículo registrado correctamente', 'success');
    inputTitulo.value    = '';
    archivoSeleccionado  = null;
    fileSelected.hidden  = true;
    fileName.textContent = '—';
    inputPDF.value       = '';

    await renderLista();
  } catch (err) {
    toast(`Error: ${err.message}`, 'error');
  } finally {
    btnSubir.disabled        = false;
    btnSubirText.textContent = 'Registrar artículo';
  }
});

/* ── Resubir PDF ── */
function abrirSelectorPDF(articuloId) {
  const input  = document.createElement('input');
  input.type   = 'file';
  input.accept = '.pdf';

  input.addEventListener('change', async () => {
    const archivo = input.files[0];
    if (!archivo) return;
    const btn = document.querySelector(`[data-resubir="${articuloId}"]`);
    if (btn) { btn.disabled = true; btn.textContent = 'Subiendo…'; }
    try {
      await db_guardarPDF(articuloId, archivo);
      toast('PDF actualizado correctamente', 'success');
    } catch (err) {
      toast(`Error al subir PDF: ${err.message}`, 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '↑ Actualizar PDF'; }
    }
  });

  input.click();
}

/* ── Abrir modal de artículo ── */
async function abrirModalArticulo(art) {
  articuloExpandido = art;

  const estadoLabel = {
    sin_asignar: 'Sin asignar',
    en_revision: 'En revisión',
    revisado:    'Revisado',
  };

  modalTitulo.textContent = art.titulo;
  modalEstado.className   = `estado-badge estado-badge--${art.estado}`;
  modalEstado.textContent = estadoLabel[art.estado] || art.estado;

  // PDF
  const urlPDF = await db_obtenerURLPDF(art.id);
  if (urlPDF) {
    modalPDFIframe.src    = urlPDF;
    modalPDFIframe.hidden = false;
    modalPDFEmpty.hidden  = true;
  } else {
    modalPDFIframe.hidden = true;
    modalPDFEmpty.hidden  = false;
  }

  // Solo comentarios aprobados por el editor
  await renderComentariosModal(art.id);

  modalArticulo.hidden = false;
}

async function renderComentariosModal(articuloId) {
  modalComentarios.innerHTML = '<p style="color:var(--muted);font-size:.85rem;padding:.5rem 0">Cargando comentarios…</p>';

  const comentarios = await db_obtenerComentariosVisibles(articuloId);

  if (!comentarios.length) {
    modalComentarios.innerHTML = `
      <div class="empty-state" style="border:none;padding:1.5rem 0">
        <p class="empty-state__text">El editor aún no ha enviado comentarios sobre este artículo.</p>
      </div>`;
    return;
  }

  modalComentarios.innerHTML = comentarios.map(c => `
    <div class="modal-comment">
      <div class="modal-comment__header">
        <span class="modal-comment__revisor">Revisor anónimo</span>
        <span class="modal-comment__fecha">${formatFecha(c.fecha)}</span>
      </div>
      <div class="modal-comment__text">${esc(c.contenido)}</div>
    </div>
  `).join('');
}

/* ── Cerrar modal ── */
btnCerrarModal.addEventListener('click', () => { modalArticulo.hidden = true; });
modalArticulo.addEventListener('click', e => {
  if (e.target === modalArticulo) modalArticulo.hidden = true;
});

/* ── Renderizar lista ── */
async function renderLista() {
  const articulos = await db_obtenerArticulos();
  countEl.textContent = articulos.length;

  if (!articulos.length) {
    listaEl.innerHTML = `
      <div class="empty-state">
        <span class="empty-state__icon">📭</span>
        <p class="empty-state__text">Aún no has registrado ningún artículo.</p>
      </div>`;
    return;
  }

  const estadoLabel = { sin_asignar:'Sin asignar', en_revision:'En revisión', revisado:'Revisado' };

  listaEl.innerHTML = articulos.map(a => `
    <div class="article-card" data-id="${esc(a.id)}">
      <div class="article-card__top">
        <div class="article-card__title">${esc(a.titulo)}</div>
        <button class="btn-ver" data-ver="${esc(a.id)}" title="Ver PDF y comentarios">👁 Ver</button>
      </div>
      <div class="article-card__meta">
        <span>${formatFecha(a.fechaCreacion)}</span>
        <span class="estado-badge estado-badge--${a.estado}">
          ${estadoLabel[a.estado] || a.estado}
        </span>
        <button class="btn-resubir" data-resubir="${esc(a.id)}">↑ Actualizar PDF</button>
      </div>
    </div>
  `).join('');

  // Listener ver
  listaEl.querySelectorAll('[data-ver]').forEach(btn => {
    btn.addEventListener('click', async e => {
      e.stopPropagation();
      const art = articulos.find(a => a.id === btn.dataset.ver);
      if (art) await abrirModalArticulo(art);
    });
  });

  // Listener resubir
  listaEl.querySelectorAll('[data-resubir]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      abrirSelectorPDF(btn.dataset.resubir);
    });
  });
}

/* ── Init ── */
renderLista();
