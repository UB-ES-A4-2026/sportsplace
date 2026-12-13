import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/errors.js';
import { createValoracionesRepository } from '../src/repositories/valoraciones.js';
import { createPedidosRepository } from '../src/repositories/pedidos.js';

const COMPRADOR = '00000000-0000-4000-8000-000000000001';
const VENDEDOR = '00000000-0000-4000-8000-000000000002';
const PEDIDO = '00000000-0000-4000-8000-000000000003';
const ID = '00000000-0000-4000-8000-000000000004';
const AHORA = new Date('2026-12-04T12:00:00Z');
const visible = { estado: 'recibido', recibido_en: '2026-12-01T00:00:00Z',
  centro_id: COMPRADOR, comprador_centro_id: COMPRADOR, vendedor_centro_id: VENDEDOR,
  comprador_nombre: 'Comprador', vendedor_nombre: 'Vendedor' };
const valoracion = { id: ID, pedido_id: PEDIDO, centro_autor_id: COMPRADOR,
  centro_valorado_id: VENDEDOR, rol_autor: 'comprador', puntuacion: 4, comentario: 'Correcto',
  creada_en: AHORA, autor_nombre: 'Comprador', valorado_nombre: 'Vendedor', autor_usuario_id: 'privado' };
const pedidoDto = { id: PEDIDO, estado: 'recibido', recibido_en: visible.recibido_en,
  mi_papel: 'comprador', comprador: { id: COMPRADOR }, vendedor: { id: VENDEDOR } };
function dbCon(...respuestas) {
  const consultas = [];
  const db = { consultas, transacciones: 0, async query(sql, values) {
    consultas.push({ sql: sql.replace(/\s+/g, ' ').trim(), values });
    assert.ok(respuestas.length, 'Consulta inesperada');
    const resultado = respuestas.shift();
    if (resultado instanceof Error) throw resultado;
    return { rows: resultado };
  }, async transaction(cb) { db.transacciones++; return cb(db); } };
  return db;
}
const repo = (db) => createValoracionesRepository(db, { ahora: () => AHORA });
async function errorDe(promesa, status, code) {
  await assert.rejects(promesa, (error) => error.status === status && error.code === code);
}

test('US-44 CA1 y CA11: crea para las dos partes; identidades del pedido y de la sesión, DTO explícito', async () => {
  for (const comprador of [true, false]) {
    const centro = comprador ? COMPRADOR : VENDEDOR;
    const otro = comprador ? VENDEDOR : COMPRADOR;
    const rol = comprador ? 'comprador' : 'vendedor';
    const db = dbCon([{ ...visible, centro_id: centro }], [], [{ ...valoracion, centro_autor_id: centro, centro_valorado_id: otro, rol_autor: rol }]);
    const resultado = await repo(db).crear('usuario-sesion', PEDIDO, { puntuacion: 4, comentario: ' Correcto ', centro_autor_id: 'ajeno' });
    assert.deepEqual(resultado, { id: ID, pedido_id: PEDIDO, puntuacion: 4, comentario: 'Correcto', rol_autor: rol,
      centro_autor: { id: centro, nombre: comprador ? 'Comprador' : 'Vendedor' },
      centro_valorado: { id: otro, nombre: comprador ? 'Vendedor' : 'Comprador' }, creada_en: AHORA.toISOString() });
    assert.equal(db.transacciones, 1);
    assert.deepEqual(db.consultas[2].values, [PEDIDO, centro, otro, 'usuario-sesion', rol, 4, 'Correcto']);
    assert.match(db.consultas[0].sql, /yo\.usuario_id = \$1 AND yo\.id IN \(cc\.id, cv\.id\)/);
    assert.deepEqual(db.consultas[0].values, ['usuario-sesion', PEDIDO]);
  }
});

test('US-44 CA13 y CA16: UUID inválido no consulta; ajeno/inexistente se comprueba antes del cuerpo', async () => {
  const db = dbCon([]);
  await errorDe(repo(db).crear('usuario', 'incorrecto', { puntuacion: 0 }), 404, 'NO_ENCONTRADO');
  assert.equal(db.consultas.length, 0);
  await errorDe(repo(db).crear('usuario', PEDIDO, { puntuacion: 0 }), 404, 'NO_ENCONTRADO');
  assert.equal(db.consultas.length, 1);
});

test('US-44 CA13: datos antes de estado, y estado antes de plazo o duplicado', async () => {
  await errorDe(repo(dbCon([{ ...visible, estado: 'aceptado' }])).crear('usuario', PEDIDO, { puntuacion: 0 }), 400, 'DATOS_INVALIDOS');
  for (const estado of ['pendiente', 'aceptado', 'rechazado', 'cancelado']) {
    const db = dbCon([{ ...visible, estado, recibido_en: '2020-01-01T00:00:00Z' }]);
    await errorDe(repo(db).crear('usuario', PEDIDO, { puntuacion: 4 }), 409, 'PEDIDO_NO_VALORABLE');
    assert.equal(db.consultas.length, 1);
  }
});

test('US-44 CA3 y CA13: plazo antes de duplicado y sin insertar al expirar', async () => {
  const db = dbCon([{ ...visible, recibido_en: '2026-10-01T00:00:00Z' }]);
  await errorDe(repo(db).crear('usuario', PEDIDO, { puntuacion: 4 }), 409, 'PLAZO_VALORACION_TERMINADO');
  assert.equal(db.consultas.length, 1);
});

test('US-44 CA4: una valoración previa produce 409 sin otro INSERT', async () => {
  const db = dbCon([visible], [{ id: ID }]);
  await errorDe(repo(db).crear('usuario', PEDIDO, { puntuacion: 4 }), 409, 'VALORACION_YA_EXISTE');
  assert.equal(db.consultas.length, 2);
});

test('US-44 CA14: el choque UNIQUE forzado después de leer ninguna previa da 409, nunca 500', async () => {
  const conflicto = Object.assign(new Error('detalle privado'), { code: '23505', constraint: 'valoraciones_pedido_autor_unica' });
  const db = dbCon([visible], [], conflicto);
  await errorDe(repo(db).crear('usuario', PEDIDO, { puntuacion: 5 }), 409, 'VALORACION_YA_EXISTE');
  assert.equal(db.consultas.length, 3);
  assert.doesNotMatch(db.consultas[0].sql, /FOR UPDATE/);
});

test('US-44 CA11: fallo de consulta se convierte en 503; otra integridad en 500', async () => {
  for (const respuestas of [[new Error('conexión privada')], [[visible], new Error('sql privado')], [[visible], [], new Error('insert privado')]]) {
    await errorDe(repo(dbCon(...respuestas)).crear('usuario', PEDIDO, { puntuacion: 4 }), 503, 'BASE_DATOS_NO_DISPONIBLE');
  }
  for (const fallo of [Object.assign(new Error('privado'), { code: '23514' }),
    Object.assign(new Error('privado'), { code: '23505', constraint: 'valoraciones_pkey' })]) {
    await errorDe(repo(dbCon([visible], [], fallo)).crear('usuario', PEDIDO, { puntuacion: 4 }), 500, 'ERROR_INTERNO');
  }
  await errorDe(repo(dbCon([{ ...visible, recibido_en: null }])).crear('usuario', PEDIDO, { puntuacion: 4 }), 500, 'ERROR_INTERNO');
});

test('US-44 CA12: detalle recibido con las dos valoraciones según el papel de quien consulta', async () => {
  const contraria = { ...valoracion, id: 'otra', centro_autor_id: VENDEDOR, centro_valorado_id: COMPRADOR, rol_autor: 'vendedor' };
  for (const comprador of [true, false]) {
    const db = dbCon([valoracion, contraria]);
    const detalle = await repo(db).anadirDetalle({ ...pedidoDto, mi_papel: comprador ? 'comprador' : 'vendedor' });
    assert.equal(detalle.mi_valoracion.id, comprador ? ID : 'otra');
    assert.equal(detalle.valoracion_recibida.id, comprador ? 'otra' : ID);
    assert.equal(detalle.puedo_valorar, false);
    assert.equal(detalle.valorable_hasta, '2026-12-31');
    assert.equal('autor_usuario_id' in detalle.mi_valoracion, false);
  }
});

test('US-44 CA12: sin valoración propia, plazo vigente permite valorar; plazo terminado, no', async () => {
  const vigente = await repo(dbCon([])).anadirDetalle(pedidoDto);
  assert.equal(vigente.puedo_valorar, true);
  assert.equal(vigente.mi_valoracion, null);
  assert.equal(vigente.valoracion_recibida, null);
  const vencido = await repo(dbCon([])).anadirDetalle({ ...pedidoDto, recibido_en: '2026-01-01T00:00:00Z' });
  assert.equal(vencido.puedo_valorar, false);
});

test('US-44 CA2 y CA12: detalle de otro estado devuelve campos nulos sin consultar valoraciones', async () => {
  const db = dbCon();
  const detalle = await repo(db).anadirDetalle({ ...pedidoDto, estado: 'aceptado' });
  assert.equal(detalle.valorable_hasta, null);
  assert.equal(detalle.puedo_valorar, false);
  assert.equal(detalle.mi_valoracion, null);
  assert.equal(db.consultas.length, 0);
  await errorDe(repo(dbCon(new Error('sql privado'))).anadirDetalle(pedidoDto), 503, 'BASE_DATOS_NO_DISPONIBLE');
  const original = new ApiError(503, 'BASE_DATOS_NO_DISPONIBLE', 'Público');
  await errorDe(repo(dbCon(original)).anadirDetalle(pedidoDto), 503, 'BASE_DATOS_NO_DISPONIBLE');
});

test('US-44 CA10 y CA12: listado calcula puedo_valorar con recepción, previa y papel de la sesión', async () => {
  const base = { id: PEDIDO, anuncio_id: 'a', titulo_anuncio: 'Balones', otro_id: VENDEDOR, otro_nombre: 'Vendedor',
    unidades: 1, modalidad: 'donacion', total_centimos: '0', estado: 'recibido', recibido_en: visible.recibido_en,
    creado_en: AHORA, ya_valorado: false };
  for (const rol of ['realizados', 'recibidos']) {
    const db = dbCon([{ total: 4 }], [base, { ...base, ya_valorado: true },
      { ...base, estado: 'aceptado' }, { ...base, recibido_en: '2020-01-01' }]);
    const resultado = await createPedidosRepository(db, { ahora: () => AHORA }).listar('usuario', { rol, pagina: 1 });
    assert.deepEqual(resultado.pedidos.map((pedido) => pedido.puedo_valorar), [true, false, false, false]);
    assert.match(db.consultas[1].sql, new RegExp(`v.centro_autor_id = p.${rol === 'realizados' ? 'comprador' : 'vendedor'}_centro_id`));
  }
});
