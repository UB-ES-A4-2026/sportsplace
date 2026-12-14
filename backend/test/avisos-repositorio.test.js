import assert from 'node:assert/strict';
import test from 'node:test';
import { createAvisosRepository } from '../src/repositories/avisos.js';

// US-116 (T116-1): repositorio de avisos con un doble de la base de datos.
// `responder(sql, values)` devuelve las filas de cada consulta según su SQL.
const AVISO_ID = '3f0c2b1a-4d5e-4f60-8a71-92b3c4d5e6f7';
const fila = (cambios = {}) => ({
  id: AVISO_ID,
  tipo: 'pedido_aceptado',
  texto: 'Polideportivo Montjuïc Sport ha aceptado tu pedido de «Balones de baloncesto talla 7».',
  enlace: '/pedidos/7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
  leido_en: null,
  creado_en: new Date('2026-10-21T08:00:00Z'),
  ...cambios,
});

function fakeDatabase(responder, { error, rowCount } = {}) {
  const log = [];
  return {
    log,
    async query(sql, values) {
      const limpio = sql.replace(/\s+/g, ' ').trim();
      log.push({ sql: limpio, values });
      if (error) throw error;
      const rows = responder(limpio, values) ?? [];
      return { rows, rowCount: rowCount ?? rows.length };
    },
  };
}

// Todas las consultas filtran por el centro del usuario de la sesión.
function filtraPorElCentro(entrada) {
  assert.match(entrada.sql, /centro_id = \(SELECT id FROM public\.centros WHERE usuario_id = \$1\)/);
  assert.equal(entrada.values[0], 'usuario-b');
}

test('CA13: contador cuenta los avisos sin leer del centro', async () => {
  const db = fakeDatabase(() => [{ no_leidos: 3 }]);
  assert.deepEqual(await createAvisosRepository(db).contador('usuario-b'), { no_leidos: 3 });
  assert.equal(db.log.length, 1);
  filtraPorElCentro(db.log[0]);
  assert.match(db.log[0].sql, /leido_en IS NULL/);
});

test('CA14: listar devuelve la página pedida, de más nuevo a más antiguo, con total y no_leidos', async () => {
  const db = fakeDatabase((sql) => (sql.includes('LIMIT')
    ? [fila(), fila({ id: 'otro', leido_en: new Date('2026-10-21T09:00:00Z') })]
    : [{ total: 45, no_leidos: 30 }]));
  const resultado = await createAvisosRepository(db).listar('usuario-b', { pagina: 3, limite: 20, soloNoLeidos: false });

  assert.deepEqual(resultado, {
    avisos: [
      {
        id: AVISO_ID, tipo: 'pedido_aceptado', texto: fila().texto, enlace: fila().enlace,
        leido: false, creado_en: '2026-10-21T08:00:00.000Z',
      },
      {
        id: 'otro', tipo: 'pedido_aceptado', texto: fila().texto, enlace: fila().enlace,
        leido: true, creado_en: '2026-10-21T08:00:00.000Z',
      },
    ],
    pagina: 3,
    total: 45,
    no_leidos: 30,
  });
  const [lista, cuentas] = db.log;
  filtraPorElCentro(lista);
  filtraPorElCentro(cuentas);
  assert.match(lista.sql, /ORDER BY creado_en DESC, id DESC LIMIT \$2 OFFSET \$3/);
  assert.deepEqual(lista.values.slice(1), [20, 40]);
  assert.doesNotMatch(lista.sql, /AND leido_en IS NULL/);
  assert.match(cuentas.sql, /FILTER \(WHERE TRUE \)::integer AS total/);
});

test('CA14: con solo_no_leidos, la lista y el total solo cuentan los sin leer; no_leidos, siempre todos', async () => {
  const db = fakeDatabase((sql) => (sql.includes('LIMIT') ? [] : [{ total: 2, no_leidos: 2 }]));
  const resultado = await createAvisosRepository(db).listar('usuario-b', { pagina: 1, limite: 10, soloNoLeidos: true });
  assert.deepEqual(resultado, { avisos: [], pagina: 1, total: 2, no_leidos: 2 });
  const [lista, cuentas] = db.log;
  assert.match(lista.sql, /AND leido_en IS NULL ORDER BY/);
  assert.deepEqual(lista.values.slice(1), [10, 0]);
  assert.match(cuentas.sql, /FILTER \(WHERE TRUE AND leido_en IS NULL\)::integer AS total/);
  assert.match(cuentas.sql, /FILTER \(WHERE leido_en IS NULL\)::integer AS no_leidos/);
});

test('CA15: leer marca el aviso del centro y conserva leido_en si ya estaba leído', async () => {
  const leido = new Date('2026-10-21T09:00:00Z');
  const db = fakeDatabase(() => [fila({ leido_en: leido })]);
  const { aviso } = await createAvisosRepository(db).leer('usuario-b', AVISO_ID);
  assert.equal(aviso.leido, true);
  assert.equal(aviso.id, AVISO_ID);
  filtraPorElCentro(db.log[0]);
  assert.match(db.log[0].sql, /SET leido_en = COALESCE\(leido_en, now\(\)\) WHERE id = \$2/);
  assert.equal(db.log[0].values[1], AVISO_ID);
});

test('CA15: un aviso inexistente o de otro centro → 404 NO_ENCONTRADO', async () => {
  const db = fakeDatabase(() => []);
  await assert.rejects(createAvisosRepository(db).leer('usuario-b', AVISO_ID), {
    status: 404, code: 'NO_ENCONTRADO', message: 'Aviso no encontrado.',
  });
});

test('CA16 y CA9: leerTodos marca solo los sin leer creados hasta ese momento y devuelve cuántos', async () => {
  const db = fakeDatabase(() => [], { rowCount: 12 });
  assert.deepEqual(await createAvisosRepository(db).leerTodos('usuario-b'), { marcados: 12 });
  filtraPorElCentro(db.log[0]);
  assert.match(db.log[0].sql, /SET leido_en = now\(\) WHERE .* AND leido_en IS NULL AND creado_en <= now\(\)/);
});

test('un fallo de PostgreSQL es un 503 BASE_DATOS_NO_DISPONIBLE y no enseña el error', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = fakeDatabase(() => [], { error: Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' }) });
  const repositorio = createAvisosRepository(db);
  for (const operacion of [
    () => repositorio.contador('usuario-b'),
    () => repositorio.listar('usuario-b', { pagina: 1, limite: 20, soloNoLeidos: false }),
    () => repositorio.leer('usuario-b', AVISO_ID),
    () => repositorio.leerTodos('usuario-b'),
  ]) {
    await assert.rejects(operacion(), { status: 503, code: 'BASE_DATOS_NO_DISPONIBLE' });
  }
  assert.equal(console.error.mock.callCount(), 4);
  assert.match(console.error.mock.calls[0].arguments[0], /ECONNREFUSED/);
});

test('un fallo sin código también es un 503', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = fakeDatabase(() => [], { error: new Error('raro') });
  await assert.rejects(createAvisosRepository(db).contador('usuario-b'), { status: 503 });
  assert.match(console.error.mock.calls[0].arguments[0], /error desconocido/);
});
