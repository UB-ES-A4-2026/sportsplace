import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { ApiError } from '../src/errors.js';
import { databaseUnavailable } from '../src/repositories/centros.js';
import { conversacionNoEncontrada } from '../src/repositories/conversaciones.js';
import { startApi } from './helpers.js';

const ID = '0f4e5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b';
const usuario = { id: 'usuario-comprador', email_confirmado: true };
const auth = { getUser: async (token) => token === 'valido' ? usuario
  : token === 'pendiente' ? { id: 'usuario-pendiente', email_confirmado: false } : null };
let llamadas;
let resultado;
let fallo;
let api;
let sinRepositorio;
let sinAuth;
const repositorio = Object.fromEntries(['listar', 'contarNoLeidas', 'marcarLeida'].map((metodo) => [
  metodo, async (...argumentos) => {
    llamadas.push({ metodo, argumentos });
    if (fallo) throw fallo;
    return resultado;
  },
]));
before(async () => {
  api = await startApi({ auth, conversaciones: repositorio });
  sinRepositorio = await startApi({ auth });
  sinAuth = await startApi({ conversaciones: repositorio });
});
after(async () => {
  await Promise.all([api.close(), sinRepositorio.close(), sinAuth.close()]);
});
beforeEach(() => {
  llamadas = [];
  resultado = { conversaciones: [], pagina: 1, total: 0, por_pagina: 20 };
  fallo = null;
});
const solicitar = (ruta, { token = 'valido', method = 'GET', body, base = api.baseUrl } = {}) => fetch(`${base}/api/conversaciones${ruta}`, {
  method,
  headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
});
async function errorDe(respuesta, status, code) {
  assert.equal(respuesta.status, status);
  const { error } = await respuesta.json();
  assert.equal(error.code, code);
  return error;
}
const rutas = [['', 'GET'], ['/no-leidas', 'GET'], [`/${ID}/leida`, 'POST']];

test('US-65 CA10 y CA11: bandeja vacía 200 con contrato, paginación fija y no-store', async () => {
  const respuesta = await solicitar('');
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await respuesta.json(), resultado);
  assert.deepEqual(llamadas, [{ metodo: 'listar', argumentos: [usuario.id, { rol: 'todas', pagina: 1 }] }]);
});

test('US-65 CA3, CA11 y CA16: rol/página normalizados; el cliente no elige el centro', async () => {
  resultado = { conversaciones: [{ id: ID, soy: 'vendedor' }], pagina: 2, total: 25, por_pagina: 20 };
  let respuesta = await solicitar('?rol=vendedor&pagina=2&centro_id=ajeno&por_pagina=100');
  assert.equal(respuesta.status, 200);
  assert.deepEqual(await respuesta.json(), resultado);
  assert.deepEqual(llamadas[0].argumentos, [usuario.id, { rol: 'vendedor', pagina: 2 }]);
  respuesta = await solicitar('?rol=inexistente');
  assert.equal(respuesta.status, 200);
  assert.deepEqual(llamadas[1].argumentos, [usuario.id, { rol: 'todas', pagina: 1 }]);
  await solicitar('?rol=comprador');
  assert.deepEqual(llamadas[2].argumentos, [usuario.id, { rol: 'comprador', pagina: 1 }]);
});

test('US-65 CA12: cada error de página devuelve 400 y details antes de consultar', async () => {
  for (const query of ['pagina=0', 'pagina=-1', 'pagina=abc', 'pagina=1.5', 'pagina=', 'pagina=1&pagina=2']) {
    const error = await errorDe(await solicitar(`?${query}`), 400, 'DATOS_INVALIDOS');
    assert.deepEqual(error.details, { pagina: 'La página debe ser un número mayor que 0.' });
  }
  assert.deepEqual(llamadas, []);
});

test('US-65 CA5, CA7 y CA13: no-leidas es una ruta estática y devuelve el total sin truncar a 99', async () => {
  for (const total of [0, 1, 127]) {
    resultado = { total };
    const respuesta = await solicitar('/no-leidas?rol=vendedor&pagina=2&centro_id=ajeno');
    assert.equal(respuesta.status, 200);
    assert.deepEqual(await respuesta.json(), { total });
    assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  }
  assert.deepEqual(llamadas, Array.from({ length: 3 }, () => ({ metodo: 'contarNoLeidas', argumentos: [usuario.id] })));
});

test('US-65 CA6 y CA14: marcar leída usa identidad/UUID y responde 204 sin aceptar otra marca', async () => {
  const respuesta = await solicitar(`/${ID.toUpperCase()}/leida`, {
    method: 'POST', body: { centro_id: 'otro', leida_hasta_vendedor: '2099-01-01' },
  });
  assert.equal(respuesta.status, 204);
  assert.equal(await respuesta.text(), '');
  assert.deepEqual(llamadas, [{ metodo: 'marcarLeida', argumentos: [usuario.id, ID] }]);
});

test('US-65 CA14: UUID inválido no consulta; conversación ajena o inexistente conserva 404', async () => {
  await errorDe(await solicitar('/no-es-uuid/leida', { method: 'POST' }), 404, 'NO_ENCONTRADO');
  assert.deepEqual(llamadas, []);
  fallo = conversacionNoEncontrada();
  await errorDe(await solicitar(`/${ID}/leida`, { method: 'POST' }), 404, 'NO_ENCONTRADO');
});

test('US-65 CA11, CA13 y CA14: 401 sin sesión/token inválido y 403 sin confirmar, sin consultar', async () => {
  for (const [ruta, method] of rutas) {
    for (const token of [null, 'invalido']) {
      await errorDe(await solicitar(ruta, { method, token }), 401, 'NO_AUTENTICADO');
    }
    await errorDe(await solicitar(ruta, { method, token: 'pendiente' }), 403, 'EMAIL_NO_CONFIRMADO');
  }
  assert.deepEqual(llamadas, []);
});

test('US-65 CA9, CA11, CA13 y CA14: repositorio ausente o caída producen 503; integridad, 500', async () => {
  for (const [ruta, method] of rutas) {
    await errorDe(await solicitar(ruta, { method, base: sinRepositorio.baseUrl }), 503, 'BASE_DATOS_NO_DISPONIBLE');
    fallo = databaseUnavailable();
    await errorDe(await solicitar(ruta, { method }), 503, 'BASE_DATOS_NO_DISPONIBLE');
    fallo = new ApiError(500, 'ERROR_INTERNO', 'Se ha producido un error inesperado.');
    await errorDe(await solicitar(ruta, { method }), 500, 'ERROR_INTERNO');
  }
});

test('US-65 CA11, CA13 y CA14: Auth no configurado conserva 503 AUTH_NO_DISPONIBLE', async () => {
  for (const [ruta, method] of rutas) {
    await errorDe(await solicitar(ruta, { method, base: sinAuth.baseUrl }), 503, 'AUTH_NO_DISPONIBLE');
  }
  assert.deepEqual(llamadas, []);
});

test('US-65 CA11, CA13 y CA14: métodos ajenos al contrato dan 405 y Allow correcto', async () => {
  for (const [ruta, method, allow] of [['', 'PUT', 'GET, POST'], ['', 'DELETE', 'GET, POST'],
    ['/no-leidas', 'POST', 'GET'], ['/no-leidas', 'DELETE', 'GET'], [`/${ID}/leida`, 'GET', 'POST'],
    [`/${ID}/leida`, 'DELETE', 'POST']]) {
    const respuesta = await solicitar(ruta, { method });
    await errorDe(respuesta, 405, 'METODO_NO_PERMITIDO');
    assert.equal(respuesta.headers.get('allow'), allow);
  }
  assert.deepEqual(llamadas, []);
});
