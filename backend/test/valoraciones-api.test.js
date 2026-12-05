import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createPedidosRepository } from '../src/repositories/pedidos.js';
import { startApi } from './helpers.js';

const PEDIDO = '00000000-0000-4000-8000-000000000003';
const COMPRADOR = '00000000-0000-4000-8000-000000000001';
const VENDEDOR = '00000000-0000-4000-8000-000000000002';
const AHORA = new Date('2026-12-04T12:00:00Z');
const usuarios = { comprador: { id: 'u-comprador', email_confirmado: true },
  vendedor: { id: 'u-vendedor', email_confirmado: true }, tercero: { id: 'u-tercero', email_confirmado: true },
  pendiente: { id: 'u-comprador', email_confirmado: false } };
const auth = { getUser: async (token) => usuarios[token] ?? null };
let estado;
let recibidoEn;
let previa;
let fallo;
let consultas;
let api;
let sinRepositorio;
const db = { async transaction(cb) { return cb(db); }, async query(sql, values) {
  consultas.push({ sql, values });
  if (fallo) throw fallo;
  if (sql.includes('SELECT p.estado')) {
    const [usuarioId, pedidoId] = values;
    if (usuarioId === 'u-tercero' || pedidoId !== PEDIDO) return { rows: [] };
    return { rows: [{ estado, recibido_en: recibidoEn, comprador_centro_id: COMPRADOR,
      vendedor_centro_id: VENDEDOR, centro_id: usuarioId === 'u-comprador' ? COMPRADOR : VENDEDOR,
      comprador_nombre: 'Comprador', vendedor_nombre: 'Vendedor' }] };
  }
  if (sql.startsWith('SELECT id FROM public.valoraciones')) return { rows: previa ? [{ id: 'previa' }] : [] };
  assert.match(sql, /INSERT INTO public\.valoraciones/);
  return { rows: [{ id: 'valoracion', pedido_id: values[0], centro_autor_id: values[1], centro_valorado_id: values[2],
    rol_autor: values[4], puntuacion: values[5], comentario: values[6], creada_en: AHORA }] };
} };
before(async () => {
  api = await startApi({ auth, pedidos: createPedidosRepository(db, { ahora: () => AHORA }) });
  sinRepositorio = await startApi({ auth });
});
after(async () => { await Promise.all([api.close(), sinRepositorio.close()]); });
beforeEach(() => { estado = 'recibido'; recibidoEn = '2026-12-01T00:00:00Z'; previa = false; fallo = null; consultas = []; });
const solicitar = ({ id = PEDIDO, token = 'comprador', body = { puntuacion: 4 }, method = 'POST', base = api.baseUrl } = {}) => fetch(`${base}/api/pedidos/${id}/valoracion`, {
  method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
  ...(['GET', 'HEAD'].includes(method) ? {} : { body: JSON.stringify(body) }),
});
async function errorDe(respuesta, status, code) {
  assert.equal(respuesta.status, status);
  const { error } = await respuesta.json();
  assert.equal(error.code, code);
  return error;
}

test('US-44 CA1 y CA11: ambos participantes publican 201 con contrato y sin identidades impuestas', async () => {
  for (const token of ['comprador', 'vendedor']) {
    const response = await solicitar({ token, body: { puntuacion: 5, comentario: ' Bien ', centro_autor_id: 'ajeno', rol_autor: 'tercero' } });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const { valoracion } = await response.json();
    assert.equal(valoracion.rol_autor, token);
    assert.equal(valoracion.centro_autor.id, token === 'comprador' ? COMPRADOR : VENDEDOR);
    assert.equal(valoracion.comentario, 'Bien');
    assert.equal(valoracion.pedido_id, PEDIDO);
    assert.equal('autor_usuario_id' in valoracion, false);
  }
});

test('US-44 CA13: autenticación y email antes de UUID, datos o visibilidad', async () => {
  for (const token of [null, 'invalido']) await errorDe(await solicitar({ token, id: 'mal', body: { puntuacion: 0 } }), 401, 'NO_AUTENTICADO');
  await errorDe(await solicitar({ token: 'pendiente', id: 'mal', body: { puntuacion: 0 } }), 403, 'EMAIL_NO_CONFIRMADO');
  assert.equal(consultas.length, 0);
});

test('US-44 CA13 y CA16: UUID inválido, inexistente o pedido ajeno dan 404 antes de datos', async () => {
  await errorDe(await solicitar({ id: 'mal', body: {} }), 404, 'NO_ENCONTRADO');
  assert.equal(consultas.length, 0);
  await errorDe(await solicitar({ id: '00000000-0000-4000-8000-000000000099', body: {} }), 404, 'NO_ENCONTRADO');
  await errorDe(await solicitar({ token: 'tercero', body: {} }), 404, 'NO_ENCONTRADO');
});

test('US-44 CA6-CA7 y CA13: datos inválidos dan 400 incluso antes de un estado no valorable', async () => {
  estado = 'aceptado';
  for (const puntuacion of [undefined, 0, 6, 4.5, '4']) {
    const error = await errorDe(await solicitar({ body: { puntuacion } }), 400, 'DATOS_INVALIDOS');
    assert.equal(error.details.puntuacion, 'Elige de 1 a 5 estrellas.');
  }
  const error = await errorDe(await solicitar({ body: { puntuacion: 4, comentario: 'x'.repeat(501) } }), 400, 'DATOS_INVALIDOS');
  assert.equal(error.details.comentario, 'El comentario no puede superar los 500 caracteres.');
});

test('US-44 CA2 y CA13: todos los estados distintos de recibido producen 409 PEDIDO_NO_VALORABLE', async () => {
  for (estado of ['pendiente', 'aceptado', 'rechazado', 'cancelado']) {
    await errorDe(await solicitar(), 409, 'PEDIDO_NO_VALORABLE');
  }
});

test('US-44 CA3-CA4: plazo vencido y duplicado conservan sus códigos 409 y precedencia', async () => {
  recibidoEn = '2026-01-01T00:00:00Z';
  previa = true;
  await errorDe(await solicitar(), 409, 'PLAZO_VALORACION_TERMINADO');
  recibidoEn = '2026-12-01T00:00:00Z';
  await errorDe(await solicitar(), 409, 'VALORACION_YA_EXISTE');
});

test('US-44 CA7 y CA17: 500 emojis o texto HTML se conservan; comentario vacío resulta null', async () => {
  for (const comentario of ['🏀'.repeat(500), '<script>alert(1)</script>\nTexto plano.', '   ']) {
    const response = await solicitar({ body: { puntuacion: 4, comentario } });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).valoracion.comentario, comentario.trim() || null);
  }
  await errorDe(await solicitar({ body: { puntuacion: 4, comentario: '\u0000' } }), 400, 'DATOS_INVALIDOS');
});

test('US-44 CA9 y CA13: no hay edición ni borrado; 405 con Allow POST', async () => {
  for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
    const response = await solicitar({ method });
    await errorDe(response, 405, 'METODO_NO_PERMITIDO');
    assert.equal(response.headers.get('allow'), 'POST');
  }
  assert.equal(consultas.length, 0);
});

test('US-44 CA11: repositorio no configurado y caída SQL dan 503 sin detalles privados', async () => {
  await errorDe(await solicitar({ base: sinRepositorio.baseUrl }), 503, 'BASE_DATOS_NO_DISPONIBLE');
  fallo = new Error('credencial privada');
  const error = await errorDe(await solicitar(), 503, 'BASE_DATOS_NO_DISPONIBLE');
  assert.equal(JSON.stringify(error).includes('credencial privada'), false);
});
