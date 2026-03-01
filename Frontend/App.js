/**
 * app.js — Capa de presentación (View / UI) — Offline-First
 * -------------------------------------------------
 * NO contiene lógica de negocio.
 * NO accede a IndexedDB directamente.
 * Solo delega al controlador y renderiza resultados.
 * -------------------------------------------------
 */

'use strict';

/* ======================================================
   1. Referencias a nodos del DOM
   ====================================================== */
const form           = document.getElementById('form-articulo');
const inputTitulo    = document.getElementById('titulo-articulo');
const btnCrear       = document.getElementById('btn-crear');
const mensajeError   = document.getElementById('titulo-error');
const zonaConfirm    = document.getElementById('confirmacion');
const zonaAlerta     = document.getElementById('zona-alerta');
const listaSection   = document.getElementById('seccion-articulos');
const listaUL        = document.getElementById('lista-articulos');
const contadorEl     = document.getElementById('contador-articulos');
const bannerOffline  = document.getElementById('banner-offline');

/* ======================================================
   2. Registro del Service Worker
   ====================================================== */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('[App] Service Worker registrado:', reg.scope))
      .catch(err => console.warn('[App] Error al registrar Service Worker:', err));
  });
}

/* ======================================================
   3. Indicador de estado de red
   ====================================================== */
function _actualizarEstadoRed() {
  bannerOffline.hidden = navigator.onLine;
  if (!navigator.onLine) bannerOffline.removeAttribute('aria-hidden');
  else bannerOffline.setAttribute('aria-hidden', 'true');
}

window.addEventListener('online',  _actualizarEstadoRed);
window.addEventListener('offline', _actualizarEstadoRed);
_actualizarEstadoRed();

/* ======================================================
   4. Utilidades
   ====================================================== */
function _esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function _formatearFecha(fecha) {
  const pad = n => String(n).padStart(2, '0');
  return `${pad(fecha.getDate())}/${pad(fecha.getMonth() + 1)}/${fecha.getFullYear()} `
       + `${pad(fecha.getHours())}:${pad(fecha.getMinutes())}`;
}

/* ======================================================
   5. Helpers de UI
   ====================================================== */
function _mostrarError(mensaje) {
  mensajeError.textContent = mensaje;
  inputTitulo.classList.add('is-invalid');
  inputTitulo.setAttribute('aria-invalid', 'true');
}

function _limpiarError() {
  mensajeError.textContent = '';
  inputTitulo.classList.remove('is-invalid');
  inputTitulo.removeAttribute('aria-invalid');
}

function _mostrarAlerta(mensaje, tipo = 'error') {
  zonaAlerta.textContent = mensaje;
  zonaAlerta.className   = `zona-alerta zona-alerta--${tipo}`;
  zonaAlerta.hidden      = false;
}

function _ocultarAlerta() {
  zonaAlerta.hidden      = true;
  zonaAlerta.textContent = '';
}

function _setBtnCargando(activo) {
  btnCrear.disabled = activo;
  btnCrear.querySelector('.btn-text').textContent = activo
    ? 'Guardando…'
    : 'Crear artículo y Asignar revisores';
}

/* ======================================================
   6. Renderizado de confirmación
   ====================================================== */
function _renderizarConfirmacion(resultado) {
  const { tituloArticulo, revisores } = resultado;

  const items = revisores.map(r => `
    <li>
      <span class="reviewer-badge" aria-hidden="true"></span>
      <span>${_esc(r.alias)}</span>
      <span class="reviewer-especialidad">${_esc(r.especialidad)}</span>
    </li>`).join('');

  zonaConfirm.innerHTML = `
    <p class="confirmation-title">✓ Artículo registrado y revisores asignados</p>
    <p class="confirmation-article">"${_esc(tituloArticulo)}"</p>
    <p class="confirmation-label">Revisores asignados automáticamente</p>
    <ul class="reviewer-list" aria-label="Revisores asignados">${items}</ul>
  `;

  zonaConfirm.hidden = false;
  zonaConfirm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/* ======================================================
   7. Renderizado de lista de artículos
   ====================================================== */
function _crearItemArticulo(articulo) {
  const li = document.createElement('li');
  li.className  = 'article-item';
  li.dataset.id = articulo.id;

  const revisoresTexto = articulo.revisores && articulo.revisores.length > 0
    ? `${articulo.revisores.length} revisor(es)`
    : 'Sin revisores';

  li.innerHTML = `
    <div class="article-item__body">
      <span class="article-item__id">${_esc(articulo.id)}</span>
      <p class="article-item__titulo">${_esc(articulo.titulo)}</p>
      <span class="article-item__meta">
        <span class="article-item__fecha">${_formatearFecha(new Date(articulo.fechaCreacion))}</span>
        <span class="article-item__revisores">${revisoresTexto}</span>
      </span>
    </div>
    <button
      class="btn-eliminar"
      data-id="${_esc(articulo.id)}"
      aria-label="Eliminar artículo ${_esc(articulo.id)}"
      title="Eliminar artículo"
    >✕</button>
  `;

  li.querySelector('.btn-eliminar').addEventListener('click', _manejarEliminar);
  return li;
}

async function _renderizarListaArticulos() {
  try {
    const articulos = await obtenerArticulos();
    contadorEl.textContent = articulos.length;
    listaSection.hidden    = articulos.length === 0;
    listaUL.innerHTML      = '';
    articulos.forEach(a => listaUL.appendChild(_crearItemArticulo(a)));
  } catch (err) {
    _mostrarAlerta('Error al cargar los artículos.', 'error');
    console.error('[App] Error al renderizar lista:', err);
  }
}

/* ======================================================
   8. Manejador de eliminación
   ====================================================== */
async function _manejarEliminar(evento) {
  const id  = evento.currentTarget.dataset.id;
  const li  = evento.currentTarget.closest('.article-item');
  evento.currentTarget.disabled = true;

  try {
    await eliminarArticulo(id);
    li.classList.add('article-item--saliendo');
    li.addEventListener('animationend', () => _renderizarListaArticulos(), { once: true });
  } catch (err) {
    evento.currentTarget.disabled = false;
    _mostrarAlerta(`No se pudo eliminar el artículo ${id}: ${err.message}`, 'error');
    console.error('[App] Error al eliminar:', err);
  }
}

/* ======================================================
   9. Manejador del formulario
   ====================================================== */
form.addEventListener('submit', async function (evento) {
  evento.preventDefault();
  _limpiarError();
  _ocultarAlerta();
  zonaConfirm.hidden    = true;
  zonaConfirm.innerHTML = '';

  const titulo = inputTitulo.value;

  if (!titulo.trim()) {
    _mostrarError('El título es obligatorio. Por favor, escribe un título para el manuscrito.');
    inputTitulo.focus();
    return;
  }

  _setBtnCargando(true);

  try {
    // 1. Crear artículo — devuelve el objeto en memoria
    const articulo = await crearArticulo(titulo);

    // 2. Pasar el objeto directamente — evita buscar en BD (condición de carrera)
    const resultado = await asignarRevisores(articulo);

    // 3. Mostrar confirmación
    _renderizarConfirmacion(resultado);

    // 4. Actualizar lista
    await _renderizarListaArticulos();

    // 5. Limpiar formulario
    form.reset();

  } catch (error) {
    console.error('[App] Error en submit:', error);
    const esTitulo = error.message.toLowerCase().includes('título');
    if (esTitulo) {
      _mostrarError(error.message);
      inputTitulo.focus();
    } else {
      _mostrarAlerta(error.message, 'warning');
    }
  } finally {
    _setBtnCargando(false);
  }
});

/* ======================================================
   10. Limpiar error en tiempo real
   ====================================================== */
inputTitulo.addEventListener('input', function () {
  if (this.value.trim()) _limpiarError();
});

/* ======================================================
   11. Inicialización
   ====================================================== */
_renderizarListaArticulos();