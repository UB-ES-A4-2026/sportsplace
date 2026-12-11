import { api } from './cliente.js';

// US-116 (T116-3): llamadas de la campana y de /avisos a la API de T116-1 (docs/api-contrato.md, «Avisos»).
// El módulo no se llama `avisos.js` por lo mismo que `listarCatalogo` va en anuncios.js: un módulo con el nombre de la
// ruta lo interceptaría un `page.route('**/api/avisos**')` de los E2E con el servidor de desarrollo.

// CA13: GET /api/avisos/contador → número de avisos sin leer del centro (la insignia).
export async function contarAvisos({ signal } = {}, llamarApi = api) {
  const { no_leidos: noLeidos } = await llamarApi('/avisos/contador', { signal });
  return noLeidos;
}

// CA14: GET /api/avisos?pagina=&limite=&solo_no_leidos= → { avisos, pagina, total, no_leidos }.
// La campana pide solo `limite=10` (CA4); /avisos, la página, 20 y la pestaña.
export async function listarAvisos({ pagina, limite, soloNoLeidos } = {}, { signal } = {}, llamarApi = api) {
  const consulta = new URLSearchParams();
  if (pagina !== undefined) consulta.set('pagina', String(pagina));
  if (limite !== undefined) consulta.set('limite', String(limite));
  if (soloNoLeidos) consulta.set('solo_no_leidos', 'true');
  const texto = consulta.toString();
  return llamarApi(`/avisos${texto ? `?${texto}` : ''}`, { signal });
}

// CA15: POST /api/avisos/:id/leer → { aviso } con `leido: true` (idempotente).
export async function leerAviso(id, llamarApi = api) {
  const { aviso } = await llamarApi(`/avisos/${encodeURIComponent(id)}/leer`, { method: 'POST' });
  return aviso;
}

// CA16 y CA9: POST /api/avisos/leer-todos → { marcados }.
export async function leerTodosLosAvisos(llamarApi = api) {
  const { marcados } = await llamarApi('/avisos/leer-todos', { method: 'POST' });
  return marcados;
}
