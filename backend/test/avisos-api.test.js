import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { avisoNoEncontrado } from '../src/repositories/avisos.js';
import { databaseUnavailable } from '../src/repositories/centros.js';
import { startApi } from './helpers.js';

// US-116 (T116-1): rutas de /api/avisos con un doble del repositorio. Las
// consultas se prueban en avisos-repositorio.test.js y la tabla, en
// supabase/tests/avisos.sql.
const usuarios = {
  'token-b': { id: 'usuario-b', email: 'b@example.com', email_confirmado: true },
  'token-sin-confirmar': { id: 'usuario-c', email: 'c@example.com', email_confirmado: false },
};
const fakeAuth = { getUser: async (token) => usuarios[token] ?? null };

const AVISO_ID = '3f0c2b1a-4d5e-4f60-8a71-92b3c4d5e6f7';
const AVISO = {
  id: AVISO_ID, tipo: 'pedido_nuevo', texto: 'Club Bàsquet Gràcia te ha pedido 4 unidades de «Balones de baloncesto talla 7».',
  enlace: '/pedidos/7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d', leido: false, creado_en: '2026-10-21T08:00:00.000Z',
};

let llamadas;
let respuesta;
const fakeAvisos = {};
for (const metodo of ['contador', 'listar', 'leer', 'leerTodos']) {
  fakeAvisos[metodo] = async (...argumentos) => {
    llamadas.push([metodo, ...argumentos]);
    if (respuesta instanceof Error) throw respuesta;
    return respuesta;
  };
}

let api;
let sinRepositorio;
before(async () => {
  api = await startApi({ auth: fakeAuth, avisos: fakeAvisos });
  sinRepositorio = await startApi({ auth: fakeAuth });
});
after(async () => {
  await api.close();
  await sinRepositorio.close();
});
beforeEach(() => {
  llamadas = [];
  respuesta = undefined;
});

const conToken = (token = 'token-b') => (token ? { Authorization: `Bearer ${token}` } : {});
const pedir = (metodo, ruta, token, base = api.baseUrl) => fetch(`${base}${ruta}`, { method: metodo, headers: conToken(token) });
const get = (ruta, token, base) => pedir('GET', ruta, token, base);
const post = (ruta, token, base) => pedir('POST', ruta, token, base);

async function esperarError(res, status, code) {
  assert.equal(res.status, status);
  const { error } = await res.json();
  assert.equal(error.code, code);
  return error;
}

test('CA17: las cuatro rutas exigen sesión (401) antes de mirar nada', async () => {
  for (const ruta of [
    () => get('/api/avisos/contador', null),
    () => get('/api/avisos', null),
    () => post(`/api/avisos/${AVISO_ID}/leer`, null),
    () => post('/api/avisos/leer-todos', null),
    () => get('/api/avisos', 'token-caducado'),
  ]) {
    await esperarError(await ruta(), 401, 'NO_AUTENTICADO');
  }
  assert.deepEqual(llamadas, []);
});

test('CA17: leer los avisos no exige el email confirmado', async () => {
  respuesta = { no_leidos: 0 };
  assert.equal((await get('/api/avisos/contador', 'token-sin-confirmar')).status, 200);
  respuesta = { avisos: [], pagina: 1, total: 0, no_leidos: 0 };
  assert.equal((await get('/api/avisos', 'token-sin-confirmar')).status, 200);
  assert.deepEqual(llamadas.map(([metodo, usuario]) => [metodo, usuario]), [['contador', 'usuario-c'], ['listar', 'usuario-c']]);
});

test('CA17: marcarlos sí exige el email confirmado (403)', async () => {
  await esperarError(await post(`/api/avisos/${AVISO_ID}/leer`, 'token-sin-confirmar'), 403, 'EMAIL_NO_CONFIRMADO');
  await esperarError(await post('/api/avisos/leer-todos', 'token-sin-confirmar'), 403, 'EMAIL_NO_CONFIRMADO');
  assert.deepEqual(llamadas, []);
});

test('CA13: GET /api/avisos/contador → 200 { no_leidos }', async () => {
  respuesta = { no_leidos: 3 };
  const res = await get('/api/avisos/contador');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { no_leidos: 3 });
  assert.deepEqual(llamadas, [['contador', 'usuario-b']]);
});

test('CA14: GET /api/avisos sin parámetros pide la página 1 de 20, con todos los avisos', async () => {
  respuesta = { avisos: [AVISO], pagina: 1, total: 1, no_leidos: 1 };
  const res = await get('/api/avisos');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { avisos: [AVISO], pagina: 1, total: 1, no_leidos: 1 });
  assert.deepEqual(llamadas, [['listar', 'usuario-b', { pagina: 1, limite: 20, soloNoLeidos: false }]]);
});

test('CA14 y CA4: pagina, limite y solo_no_leidos llegan al repositorio (la campana pide 10)', async () => {
  respuesta = { avisos: [], pagina: 3, total: 45, no_leidos: 45 };
  assert.equal((await get('/api/avisos?pagina=3&limite=20&solo_no_leidos=true')).status, 200);
  assert.equal((await get('/api/avisos?limite=10&solo_no_leidos=false')).status, 200);
  assert.equal((await get('/api/avisos?limite=50')).status, 200);
  assert.deepEqual(llamadas.map(([, , parametros]) => parametros), [
    { pagina: 3, limite: 20, soloNoLeidos: true },
    { pagina: 1, limite: 10, soloNoLeidos: false },
    { pagina: 1, limite: 50, soloNoLeidos: false },
  ]);
});

test('CA14: limite 51, pagina 0 o solo_no_leidos raro → 400 DATOS_INVALIDOS sin consultar', async () => {
  let error = await esperarError(await get('/api/avisos?limite=51'), 400, 'DATOS_INVALIDOS');
  assert.deepEqual(error.details, { limite: 'Debe ser un número entre 1 y 50.' });
  error = await esperarError(await get('/api/avisos?pagina=0&solo_no_leidos=si'), 400, 'DATOS_INVALIDOS');
  assert.deepEqual(Object.keys(error.details).sort(), ['pagina', 'solo_no_leidos']);
  assert.deepEqual(llamadas, []);
});

test('CA14: pagina o limite de 400 dígitos y pagina=1.5 → 400 DATOS_INVALIDOS sin consultar (no 503)', async () => {
  const desbordado = '9'.repeat(400);
  let error = await esperarError(await get(`/api/avisos?pagina=${desbordado}`), 400, 'DATOS_INVALIDOS');
  assert.deepEqual(error.details, { pagina: 'Debe ser un número entero mayor que 0.' });
  error = await esperarError(await get('/api/avisos?pagina=1.5'), 400, 'DATOS_INVALIDOS');
  assert.deepEqual(error.details, { pagina: 'Debe ser un número entero mayor que 0.' });
  error = await esperarError(await get(`/api/avisos?limite=${desbordado}`), 400, 'DATOS_INVALIDOS');
  assert.deepEqual(error.details, { limite: 'Debe ser un número entre 1 y 50.' });
  error = await esperarError(await get(`/api/avisos?pagina=${Number.MAX_SAFE_INTEGER}`), 400, 'DATOS_INVALIDOS');
  assert.deepEqual(error.details, { pagina: 'Debe ser un número entero mayor que 0.' });
  assert.deepEqual(llamadas, []);
});

test('CA15: POST /api/avisos/:id/leer → 200 { aviso }, con el id en minúsculas', async () => {
  respuesta = { aviso: { ...AVISO, leido: true } };
  const res = await post(`/api/avisos/${AVISO_ID.toUpperCase()}/leer`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { aviso: { ...AVISO, leido: true } });
  assert.deepEqual(llamadas, [['leer', 'usuario-b', AVISO_ID]]);
});

test('CA15: aviso de otro centro, inexistente o con un id que no es un UUID → 404 NO_ENCONTRADO', async () => {
  respuesta = avisoNoEncontrado();
  const error = await esperarError(await post(`/api/avisos/${AVISO_ID}/leer`), 404, 'NO_ENCONTRADO');
  assert.equal(error.message, 'Aviso no encontrado.');
  await esperarError(await post('/api/avisos/no-es-un-uuid/leer'), 404, 'NO_ENCONTRADO');
  assert.deepEqual(llamadas, [['leer', 'usuario-b', AVISO_ID]]);
});

test('CA16: POST /api/avisos/leer-todos → 200 { marcados }', async () => {
  respuesta = { marcados: 12 };
  const res = await post('/api/avisos/leer-todos');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { marcados: 12 });
  assert.deepEqual(llamadas, [['leerTodos', 'usuario-b']]);
});

test('métodos no admitidos → 405 con Allow', async () => {
  for (const [metodo, ruta, permitido] of [
    ['POST', '/api/avisos', 'GET'],
    ['DELETE', '/api/avisos/contador', 'GET'],
    ['GET', '/api/avisos/leer-todos', 'POST'],
    ['PATCH', `/api/avisos/${AVISO_ID}/leer`, 'POST'],
  ]) {
    const res = await pedir(metodo, ruta);
    await esperarError(res, 405, 'METODO_NO_PERMITIDO');
    assert.equal(res.headers.get('allow'), permitido);
  }
  assert.deepEqual(llamadas, []);
});

test('sin base de datos o con PostgreSQL caído → 503 BASE_DATOS_NO_DISPONIBLE', async () => {
  await esperarError(await get('/api/avisos/contador', 'token-b', sinRepositorio.baseUrl), 503, 'BASE_DATOS_NO_DISPONIBLE');
  respuesta = databaseUnavailable();
  await esperarError(await get('/api/avisos'), 503, 'BASE_DATOS_NO_DISPONIBLE');
});
