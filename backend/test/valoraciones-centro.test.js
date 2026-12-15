import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApi, usuarioConfirmado } from './helpers.js';
import { createCentrosRepository } from '../src/repositories/centros.js';
import { createAnunciosRepository, aTarjetaCatalogo } from '../src/repositories/anuncios.js';
import { validarPaginaValoraciones } from '../src/validation/valoraciones-centro.js';

const id = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const resumen = { media: 4.3, total: 12, reparto: { 1: 0, 2: 0, 3: 0, 4: 8, 5: 4 } };

test('US-45 CA8 y CA12: página por defecto, enteros y OFFSET representable', () => {
  assert.equal(validarPaginaValoraciones(), 1);
  assert.equal(validarPaginaValoraciones('2'), 2);
  for (const valor of ['0', '-1', '1.5', 'abc', '', '1e2', 'Infinity', '9'.repeat(400),
    String(Number.MAX_SAFE_INTEGER), ['1', '2'], null, 2]) {
    assert.throws(() => validarPaginaValoraciones(valor), { status: 400, code: 'DATOS_INVALIDOS',
      details: { pagina: 'La página debe ser un número mayor que 0.' } });
  }
});

test('US-45 CA11 y CA14: HTTP 200 para cualquier centro confirmado, también el propio', async () => {
  const llamadas = [];
  const resultado = { resumen, valoraciones: [], pagina: 2, por_pagina: 10, total: 12 };
  const api = await startApi({ auth: { getUser: async () => usuarioConfirmado }, centros: {
    valoraciones: async (...args) => { llamadas.push(args); return resultado; },
  } });
  try {
    const response = await fetch(`${api.baseUrl}/api/centros/${id}/valoraciones?pagina=2`, {
      headers: { Authorization: 'Bearer confirmado' },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), resultado);
    assert.deepEqual(llamadas, [[id, 2]]);
  } finally { await api.close(); }
});

test('US-45 CA12 y CA14: 401, 403, 404, 400 y 503 con code antes de consultar', async () => {
  const api = await startApi({ auth: { getUser: async (token) => token === 'invalido' ? null
    : { ...usuarioConfirmado, email_confirmado: token !== 'pendiente' } } });
  try {
    for (const [ruta, token, status, code] of [
      [id, null, 401, 'NO_AUTENTICADO'], [id, 'invalido', 401, 'NO_AUTENTICADO'],
      [id, 'pendiente', 403, 'EMAIL_NO_CONFIRMADO'], ['abc', 'ok', 404, 'NO_ENCONTRADO'],
      [`${id}/valoraciones?pagina=0`, 'ok', 400, 'DATOS_INVALIDOS'],
      [`${id}/valoraciones?pagina=${'9'.repeat(400)}`, 'ok', 400, 'DATOS_INVALIDOS'],
      [id, 'ok', 503, 'BASE_DATOS_NO_DISPONIBLE'],
    ]) {
      const path = ruta.includes('/valoraciones') ? ruta : `${ruta}/valoraciones`;
      const response = await fetch(`${api.baseUrl}/api/centros/${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      assert.equal(response.status, status);
      assert.equal((await response.json()).error.code, code);
    }
    const method = await fetch(`${api.baseUrl}/api/centros/${id}/valoraciones`, { method: 'PUT' });
    assert.equal(method.status, 405);
    assert.equal(method.headers.get('Allow'), 'GET');
    assert.equal((await method.json()).error.code, 'METODO_NO_PERMITIDO');
  } finally { await api.close(); }
});

test('US-45 CA1, CA7, CA8 y CA15: consulta parametrizada, DTO cerrado y resumen fuera de la página', async () => {
  const consultas = [];
  const valoraciones = [{ id: 'v', puntuacion: 5, comentario: '<script>texto</script>\nlínea', rol_autor: 'vendedor',
    centro_autor: { id: 'c', nombre: 'Club', eliminado: false }, creada_en: '2026-12-01T10:00:00Z', respuesta: null }];
  const repo = createCentrosRepository({ query: async (sql, values) => {
    consultas.push({ sql, values });
    return { rows: [{ ...resumen, valoraciones }] };
  } });
  assert.deepEqual(await repo.valoraciones(id, 2), { resumen, valoraciones, pagina: 2, por_pagina: 10, total: 12 });
  assert.deepEqual(consultas[0].values, [id, 10]);
  // La consulta real se verifica además contra PostgreSQL en test:valoraciones-centro:sql.
  assert.doesNotMatch(consultas[0].sql, /autor_usuario_id|pedido_id/);
});

test('US-45 CA3 y CA8: centro sin valoraciones y página sin filas conservan media nula y resumen', async () => {
  const vacio = { media: null, total: 0, reparto: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, valoraciones: [] };
  const repo = createCentrosRepository({ query: async () => ({ rows: [vacio] }) });
  assert.deepEqual(await repo.valoraciones(id, 99), { resumen: { media: null, total: 0, reparto: vacio.reparto },
    valoraciones: [], pagina: 99, por_pagina: 10, total: 0 });
});

test('US-45 CA12: centro inexistente responde 404 en el repositorio y en HTTP', async () => {
  const centros = createCentrosRepository({ query: async () => ({ rows: [] }) });
  await assert.rejects(centros.valoraciones(id, 1), { status: 404, code: 'NO_ENCONTRADO' });
  const api = await startApi({ auth: { getUser: async () => usuarioConfirmado }, centros });
  try {
    const response = await fetch(`${api.baseUrl}/api/centros/${id}/valoraciones`, { headers: { Authorization: 'Bearer ok' } });
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error.code, 'NO_ENCONTRADO');
  } finally { await api.close(); }
});

test('US-45 CA10: PostgreSQL no disponible produce 503 sin filtrar el error', async () => {
  const centros = createCentrosRepository({ query: async () => { throw Object.assign(new Error('secreto'), { code: 'ECONNRESET' }); } });
  await assert.rejects(centros.valoraciones(id, 1), (error) => error.status === 503
    && error.code === 'BASE_DATOS_NO_DISPONIBLE' && !error.message.includes('secreto'));
});

test('US-45 CA13: detalle añade media y total conservando es_favorito; tarjetas no cambian', async () => {
  let llamada = 0;
  const fila = { id, centro_id: id, centro_nombre: 'Club', centro_localidad: 'Barcelona',
    valoracion_media: 4.3, total_valoraciones: 12, es_favorito: true };
  const repo = createAnunciosRepository({ query: async () => ({ rows: llamada++ === 0 ? [fila] : [] }) });
  const detalle = await repo.obtenerCatalogo('usuario', id);
  assert.equal(detalle.centro.valoracion_media, 4.3);
  assert.equal(detalle.centro.total_valoraciones, 12);
  assert.equal(detalle.es_favorito, true);
  const tarjeta = aTarjetaCatalogo(fila);
  assert.equal('valoracion_media' in tarjeta.centro, false);
  assert.equal('total_valoraciones' in tarjeta.centro, false);
  assert.equal(tarjeta.es_favorito, true);
});
