import assert from 'node:assert/strict';
import test from 'node:test';
import { aAviso, crearAviso, TEXTO_AVISO_MAXIMO, TIPOS_AVISO } from '../src/services/avisos.js';

// US-116 (T116-1): servicio interno crearAviso (CA19), con un doble del cliente
// de la transacción.
const CENTRO_A = '1b2c3d4e-5f60-4a71-8b92-a3b4c5d6e7f8';
const CENTRO_B = '9e8d7c6b-5a49-4382-9716-05f4e3d2c1b0';
const PEDIDO = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const avisoDePedido = (cambios = {}) => ({
  centro_id: CENTRO_A,
  tipo: 'pedido_nuevo',
  texto: 'Club Bàsquet Gràcia te ha pedido 4 unidades de «Balones de baloncesto talla 7».',
  enlace: `/pedidos/${PEDIDO}`,
  referencia_id: PEDIDO,
  ...cambios,
});

function fakeCliente() {
  const log = [];
  return {
    log,
    async query(sql, values) {
      log.push({ sql: sql.replace(/\s+/g, ' ').trim(), values });
      return {
        rows: [{
          id: 'aviso-1', tipo: values[1], texto: values[2], enlace: values[3], leido_en: null,
          creado_en: new Date('2026-10-21T08:00:00Z'),
        }],
      };
    },
  };
}

test('CA10: la lista cerrada del Sprint 3 son los tipos de US-47 y US-83', () => {
  assert.deepEqual([...TIPOS_AVISO], [
    'mensaje_nuevo', 'pedido_nuevo', 'pedido_aceptado', 'pedido_rechazado',
    'pedido_rechazado_sin_unidades', 'pedido_cancelado', 'pedido_recibido',
  ]);
  assert.equal(TEXTO_AVISO_MAXIMO, 300);
});

test('CA19: crearAviso inserta el aviso con el cliente que recibe (el de la transacción) y lo devuelve', async () => {
  const cliente = fakeCliente();
  const aviso = await crearAviso(cliente, avisoDePedido());
  assert.deepEqual(aviso, {
    id: 'aviso-1', tipo: 'pedido_nuevo', texto: avisoDePedido().texto, enlace: `/pedidos/${PEDIDO}`,
    leido: false, creado_en: '2026-10-21T08:00:00.000Z',
  });
  assert.equal(cliente.log.length, 1);
  assert.match(cliente.log[0].sql, /^INSERT INTO public\.avisos \(centro_id, tipo, texto, enlace, referencia_id\)/);
  assert.deepEqual(cliente.log[0].values, [CENTRO_A, 'pedido_nuevo', avisoDePedido().texto, `/pedidos/${PEDIDO}`, PEDIDO]);
});

test('CA18: referencia_id es opcional', async () => {
  const cliente = fakeCliente();
  await crearAviso(cliente, avisoDePedido({ referencia_id: undefined }));
  await crearAviso(cliente, avisoDePedido({ referencia_id: null }));
  assert.deepEqual(cliente.log.map(({ values }) => values[4]), [null, null]);
});

test('CA11: si el autor de la acción es el propio destinatario, no se crea nada', async () => {
  const cliente = fakeCliente();
  assert.equal(await crearAviso(cliente, avisoDePedido({ autor_centro_id: CENTRO_A })), null);
  assert.equal(cliente.log.length, 0);
  // Con otro autor sí se crea.
  assert.notEqual(await crearAviso(cliente, avisoDePedido({ autor_centro_id: CENTRO_B })), null);
  assert.equal(cliente.log.length, 1);
});

test('CA10: texto de 1 a 300 caracteres (los emojis cuentan como uno)', async () => {
  const cliente = fakeCliente();
  await crearAviso(cliente, avisoDePedido({ texto: 'x'.repeat(300) }));
  await crearAviso(cliente, avisoDePedido({ texto: `${'x'.repeat(299)}📦` }));
  for (const texto of ['', '   ', 'x'.repeat(301), 42, undefined]) {
    await assert.rejects(crearAviso(cliente, avisoDePedido({ texto })), /de 1 a 300 caracteres/);
  }
  assert.equal(cliente.log.length, 2);
});

test('CA10: tipo fuera de la lista, enlace que no es una ruta interna o ids que no son UUID → Error sin tocar la BD', async () => {
  const cliente = fakeCliente();
  const malos = [
    [{ tipo: 'pedido_cobrado' }, /tipo «pedido_cobrado» fuera de la lista/],
    [{ tipo: 'entrega_propuesta' }, /fuera de la lista/],
    [{ enlace: 'https://otro.example/pedidos/1' }, /ruta interna/],
    [{ enlace: '//otro.example' }, /ruta interna/],
    [{ enlace: 'pedidos/1' }, /ruta interna/],
    [{ enlace: undefined }, /ruta interna/],
    [{ centro_id: 'centro-a' }, /centro_id no es un UUID/],
    [{ centro_id: undefined }, /centro_id no es un UUID/],
    [{ referencia_id: 'pedido-1' }, /referencia_id no es un UUID/],
    [{ referencia_id: 7 }, /referencia_id no es un UUID/],
  ];
  for (const [cambios, mensaje] of malos) {
    await assert.rejects(crearAviso(cliente, avisoDePedido(cambios)), mensaje);
  }
  assert.equal(cliente.log.length, 0);
  // «/» solo también es una ruta interna.
  await crearAviso(cliente, avisoDePedido({ enlace: '/' }));
  assert.equal(cliente.log.length, 1);
});

test('aAviso: leido es true si hay leido_en y creado_en sale en ISO 8601', () => {
  const base = { id: 'a', tipo: 'mensaje_nuevo', texto: 't', enlace: '/mensajes/x', creado_en: '2026-10-21T10:00:00+02:00' };
  assert.deepEqual(aAviso({ ...base, leido_en: null }), { ...base, leido: false, creado_en: '2026-10-21T08:00:00.000Z' });
  assert.equal(aAviso({ ...base, leido_en: new Date() }).leido, true);
  assert.equal(aAviso({ ...base, leido_en: undefined }).leido, false);
});
