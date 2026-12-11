import { cuerpoMultipart } from '../anuncios/fotos.js';
import { api } from './cliente.js';

// Rutas de anuncios del contrato (docs/api-contrato.md). `llamarApi` solo se cambia en los tests.

// US-12 CA15-CA16 + US-13 CA12: POST /api/anuncios en multipart/form-data (`datos` JSON, `fotos`, `foto_principal`).
// `fotos` es el estado de la sección de fotos: { fotos: [{ archivo }], principalId }. Responde 201 { anuncio }.
export async function crearAnuncio(cuerpo, fotos, llamarApi = api) {
  const datos = await llamarApi('/anuncios', { method: 'POST', body: cuerpoMultipart(cuerpo, fotos) });
  return datos.anuncio;
}

// US-12 CA20: GET /api/anuncios/:id. Responde 200 { anuncio }; 404 NO_ENCONTRADO si no existe, es de otro centro
// o está retirado («Propiedad»).
export async function obtenerAnuncio(id, { signal } = {}, llamarApi = api) {
  const datos = await llamarApi(`/anuncios/${encodeURIComponent(id)}`, { signal });
  return datos.anuncio;
}

// US-16 CA6 y CA7: POST /api/anuncios/:id/pausar y /reactivar, sin cuerpo. Devuelven 200 { anuncio }.
export async function pausarAnuncio(id, llamarApi = api) {
  const { anuncio } = await llamarApi(`/anuncios/${encodeURIComponent(id)}/pausar`, { method: 'POST' });
  return anuncio;
}

export async function reactivarAnuncio(id, llamarApi = api) {
  const { anuncio } = await llamarApi(`/anuncios/${encodeURIComponent(id)}/reactivar`, { method: 'POST' });
  return anuncio;
}

// US-70: DELETE /api/anuncios/:id. Retirada lógica; la API responde 204 sin cuerpo.
export async function retirarAnuncio(id, llamarApi = api) {
  await llamarApi(`/anuncios/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// US-17 CA7: POST /api/anuncios/:id/reservar, /quitar-reserva y /entregar, sin cuerpo. Devuelven 200 { anuncio }.
// `accion` es la de accionesDeReservaYEntrega: 'reservar', 'quitar-reserva' o 'entregar'.
export async function cambiarReservaOEntrega(id, accion, llamarApi = api) {
  const { anuncio } = await llamarApi(`/anuncios/${encodeURIComponent(id)}/${accion}`, { method: 'POST' });
  return anuncio;
}

// US-18 CA11-CA12: GET /api/anuncios/mios?pagina=p&por_pagina=n. Responde 200 { anuncios, total, pagina, por_pagina }.
export async function listarMisAnuncios({ pagina, porPagina }, { signal } = {}, llamarApi = api) {
  const parametros = new URLSearchParams({ pagina: String(pagina), por_pagina: String(porPagina) });
  return llamarApi(`/anuncios/mios?${parametros}`, { signal });
}

// US-96 CA16 (T21-4): GET /api/catalogo con la búsqueda, los filtros y la página, con los mismos nombres que la URL
// de /catalogo (E04, «Base común»). Responde 200 { anuncios, pagina, por_pagina, total, total_paginas }.
// `consulta` es un objeto { q, categoria, …, pagina } sin valores vacíos.
// Va aquí y no en `api/catalogo.js`: con el servidor de desarrollo, ese módulo se descarga como `/src/api/catalogo.js`
// y los E2E que simulan la API con `page.route('**/api/catalogo**')` también lo interceptarían.
export async function listarCatalogo(consulta, { signal } = {}, llamarApi = api) {
  const texto = new URLSearchParams(consulta).toString().replaceAll('%2C', ',');
  return llamarApi(`/catalogo${texto ? `?${texto}` : ''}`, { signal });
}

// US-15 CA11 y CA14: PATCH /api/anuncios/:id en multipart/form-data (`datos`, `fotos`, `foto_principal`).
// Responde 200 { anuncio }.
export async function editarAnuncio(id, formulario, llamarApi = api) {
  const datos = await llamarApi(`/anuncios/${encodeURIComponent(id)}`, { method: 'PATCH', body: formulario });
  return datos.anuncio;
}

// US-24 CA12-CA14: GET /api/catalogo/:id, el detalle de un anuncio visible para otros centros. Responde 200 con el
// anuncio en la raíz (incluye `centro`, `es_favorito` y `es_propio`); 404 NO_ENCONTRADO si no existe o no es visible.
export async function obtenerAnuncioDelCatalogo(id, { signal } = {}, llamarApi = api) {
  return llamarApi(`/catalogo/${encodeURIComponent(id)}`, { signal });
}

// US-25 CA13: PUT /api/favoritos/:anuncio_id guarda el anuncio en los favoritos del centro → 204 (idempotente).
// Errores: 404 NO_ENCONTRADO (no visible en el catálogo), 400 ANUNCIO_PROPIO y 409 LIMITE_FAVORITOS (CA14).
// Va aquí y no en `api/favoritos.js` por lo mismo que `listarCatalogo`: el módulo no debe parecerse a la ruta de la API.
export async function guardarFavorito(anuncioId, llamarApi = api) {
  await llamarApi(`/favoritos/${encodeURIComponent(anuncioId)}`, { method: 'PUT' });
}

// US-25 CA13: DELETE /api/favoritos/:anuncio_id → 204, también si no estaba.
export async function quitarFavorito(anuncioId, llamarApi = api) {
  await llamarApi(`/favoritos/${encodeURIComponent(anuncioId)}`, { method: 'DELETE' });
}

// US-25 CA6 y CA15: GET /api/favoritos?pagina=N, del guardado más reciente al más antiguo, 20 por página. Responde
// 200 { anuncios: [tarjeta + disponible], pagina, por_pagina, total, total_paginas }. La página 1 no se envía.
export async function listarFavoritos(pagina, { signal } = {}, llamarApi = api) {
  return llamarApi(pagina > 1 ? `/favoritos?pagina=${pagina}` : '/favoritos', { signal });
}
