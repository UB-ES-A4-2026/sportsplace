import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/errors.js';
import { createPedidosRepository } from '../src/repositories/pedidos.js';
import { filaAviso } from './helpers.js';

// T83-1 (US-83): avisos de pedido en las 5 transiciones y en el rechazo
// automático de US-34, y leídos al abrir el pedido (T83-2, CA6). Repositorio
// real con un doble de la base de datos que responde en orden.
const PEDIDO = '9d3c2b1a-0000-4000-8000-000000000099';
const OTRO_PEDIDO = '9d3c2b1a-0000-4000-8000-000000000098';
const ANUNCIO = '6b1f0c1e-2a4d-4c7e-9f53-0d2b7c1a9e10';
const GRACIA = 'c0000000-0000-4000-8000-000000000001';
const MONTJUIC = 'c0000000-0000-4000-8000-000000000002';
const SANT_ANDREU = 'c0000000-0000-4000-8000-000000000003';
const USUARIO_COMPRADOR = 'usuario-gracia';
const USUARIO_VENDEDOR = 'usuario-montjuic';
const TITULO = 'Balones de baloncesto talla 7';
const ENLACE = `/pedidos/${PEDIDO}`;

function fakeDatabase(respuestas) {
  const log = [];
  const estado = { commit: false, rollback: false };
  async function query(sql, values) {
    log.push({ sql: sql.replace(/\s+/g, ' ').trim(), values });
    assert.ok(respuestas.length, `consulta no prevista: ${sql}`);
    const respuesta = respuestas.shift();
    if (respuesta instanceof Error) throw respuesta;
    if (Array.isArray(respuesta)) return { rows: respuesta, rowCount: respuesta.length };
    return respuesta;
  }
  return {
    log,
    estado,
    query,
    pendientes: () => respuestas.length,
    async transaction(callback) {
      try {
        const resultado = await callback({ query });
        estado.commit = true;
        return resultado;
      } catch (error) {
        estado.rollback = true;
        throw error;
      }
    },
  };
}

const actualizado = { rows: [], rowCount: 1 };
const sinCambios = { rows: [], rowCount: 0 };

const detalle = (cambios = {}, centroId = MONTJUIC) => [{
  fila: {
    id: PEDIDO, anuncio_id: ANUNCIO, titulo_anuncio: TITULO, unidades: 4, modalidad: 'venta',
    precio_unitario_centimos: 1200, total_centimos: 4800, metodo_pago: 'transferencia', metodo_entrega: 'recogida',
    mensaje: null, estado: 'pendiente', creado_en: '2026-10-21T08:00:00Z', ...cambios,
  },
  anuncio: { id: ANUNCIO, estado: 'activo', unidades_disponibles: 10 },
  ruta_foto: null,
  comprador: { id: GRACIA, nombre: 'Club Bàsquet Gràcia', localidad: 'Barcelona' },
  vendedor: { id: MONTJUIC, nombre: 'Polideportivo Montjuïc Sport', localidad: 'Barcelona' },
  centro_id: centroId,
}];

const esAviso = ({ sql }) => sql.startsWith('INSERT INTO public.avisos');
const avisos = (log) => log.filter(esAviso).map(({ values }) => values);

async function rechaza(promesa, status, code) {
  await assert.rejects(promesa, (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    return true;
  });
}

// --- Crear (US-32) -----------------------------------------------------------

const anuncioParaPedir = {
  id: ANUNCIO, centro_id: MONTJUIC, titulo: TITULO, estado: 'activo', unidades_disponibles: 10,
  modalidad: 'venta', precio_unitario_centimos: 1200, comprador_id: GRACIA,
};
const datosPedido = (unidades = 4) => ({
  anuncio_id: ANUNCIO, unidades, mensaje: null, metodo_pago: 'transferencia', metodo_entrega: 'recogida', direccion_envio: null,
});

test('US-83 CA1, CA2 y CA3 · E2E-1: crear un pedido avisa solo al vendedor con pedido_nuevo', async () => {
  const database = fakeDatabase([[anuncioParaPedir], [{ id: PEDIDO }], detalle({}, GRACIA), [filaAviso]]);
  await createPedidosRepository(database).crear(USUARIO_COMPRADOR, datosPedido());

  assert.deepEqual(avisos(database.log), [[
    MONTJUIC, 'pedido_nuevo',
    `Club Bàsquet Gràcia te ha pedido 4 unidades de «${TITULO}».`,
    ENLACE, PEDIDO,
  ]]);
  assert.equal(database.estado.commit, true);
});

test('US-83 CA1 · E2E-3: con 1 unidad el texto dice «1 unidad»', async () => {
  const database = fakeDatabase([[anuncioParaPedir], [{ id: PEDIDO }], detalle({ unidades: 1 }, GRACIA), [filaAviso]]);
  await createPedidosRepository(database).crear(USUARIO_COMPRADOR, datosPedido(1));
  assert.equal(avisos(database.log)[0][2], `Club Bàsquet Gràcia te ha pedido 1 unidad de «${TITULO}».`);
});

test('US-83 CA1 y CA7: el título se copia del pedido con el corte de US-47 CA4 (57 + «…»)', async () => {
  const largo = 'Material de entrenamiento: conos, petos, balones y vallas de salto';
  const database = fakeDatabase([
    [anuncioParaPedir], [{ id: PEDIDO }], detalle({ titulo_anuncio: largo }, GRACIA), [filaAviso],
  ]);
  await createPedidosRepository(database).crear(USUARIO_COMPRADOR, datosPedido());
  const [[, , texto]] = avisos(database.log);
  assert.equal(texto, `Club Bàsquet Gràcia te ha pedido 4 unidades de «${[...largo].slice(0, 57).join('')}…».`);
});

test('US-83 CA5: si el pedido no se crea (409), no hay aviso', async () => {
  const database = fakeDatabase([[{ ...anuncioParaPedir, unidades_disponibles: 2 }]]);
  await rechaza(createPedidosRepository(database).crear(USUARIO_COMPRADOR, datosPedido()), 409, 'UNIDADES_INSUFICIENTES');
  assert.deepEqual(avisos(database.log), []);
  assert.equal(database.estado.rollback, true);
});

test('US-83 CA5: si el aviso no se puede guardar, el pedido tampoco (misma transacción → 503)', async () => {
  const fallo = Object.assign(new Error('conexión perdida'), { code: '08006' });
  const database = fakeDatabase([[anuncioParaPedir], [{ id: PEDIDO }], detalle({}, GRACIA), fallo]);
  await rechaza(createPedidosRepository(database).crear(USUARIO_COMPRADOR, datosPedido()), 503, 'BASE_DATOS_NO_DISPONIBLE');
  assert.equal(database.estado.commit, false);
  assert.equal(database.estado.rollback, true);
});

test('US-83 CA4: dos pedidos son dos avisos (INSERT sin agrupar ni ON CONFLICT)', async () => {
  const database = fakeDatabase([
    [anuncioParaPedir], [{ id: PEDIDO }], detalle({}, GRACIA), [filaAviso],
    [anuncioParaPedir], [{ id: OTRO_PEDIDO }], detalle({ id: OTRO_PEDIDO, unidades: 1 }, GRACIA), [filaAviso],
  ]);
  const repositorio = createPedidosRepository(database);
  await repositorio.crear(USUARIO_COMPRADOR, datosPedido());
  await repositorio.crear(USUARIO_COMPRADOR, datosPedido(1));

  const inserts = database.log.filter(esAviso);
  assert.equal(inserts.length, 2);
  assert.ok(inserts.every(({ sql }) => !/ON CONFLICT|UPDATE/.test(sql)));
  assert.deepEqual(inserts.map(({ values }) => values[4]), [PEDIDO, OTRO_PEDIDO]);
});

// --- Aceptar (US-33) y rechazo automático (US-34) -----------------------------

function aceptacion({ rechazados = [] } = {}) {
  return [
    [{ id: MONTJUIC }], // centro de la sesión, fuera de la transacción
    [{ anuncio_id: ANUNCIO }],
    [{ estado: 'activo', unidades_disponibles: 10 }],
    [{ id: PEDIDO, estado: 'pendiente', unidades: 8, comprador_centro_id: GRACIA, vendedor_centro_id: MONTJUIC }],
    [{ id: ANUNCIO, estado: 'activo', unidades_disponibles: 2 }],
    actualizado,
    rechazados,
    detalle({ estado: 'aceptado', unidades: 8 }),
    [filaAviso],
    ...rechazados.map(() => [filaAviso]),
  ];
}

test('US-83 CA1, CA2 y CA3 · E2E-2: aceptar avisa solo al comprador con pedido_aceptado', async () => {
  const database = fakeDatabase(aceptacion());
  await createPedidosRepository(database).aceptar(USUARIO_VENDEDOR, PEDIDO);

  assert.deepEqual(avisos(database.log), [[
    GRACIA, 'pedido_aceptado', `Polideportivo Montjuïc Sport ha aceptado tu pedido de «${TITULO}».`, ENLACE, PEDIDO,
  ]]);
  assert.equal(database.pendientes(), 0);
});

test('US-83 CA1 y CA3 · E2E-6: cada pedido rechazado sin unidades avisa a su comprador y no al vendedor', async () => {
  const PETOS = 'Petos de entrenamiento';
  const database = fakeDatabase(aceptacion({
    rechazados: [{ id: OTRO_PEDIDO, comprador_centro_id: SANT_ANDREU, titulo_anuncio: PETOS }],
  }));
  await createPedidosRepository(database).aceptar(USUARIO_VENDEDOR, PEDIDO);

  const enviados = avisos(database.log);
  assert.equal(enviados.length, 2);
  assert.deepEqual(enviados[1], [
    SANT_ANDREU, 'pedido_rechazado_sin_unidades',
    `Tu pedido de «${PETOS}» se ha rechazado porque ya no quedan unidades suficientes.`,
    `/pedidos/${OTRO_PEDIDO}`, OTRO_PEDIDO,
  ]);
  assert.ok(enviados.every(([destinatario]) => destinatario !== MONTJUIC));
});

test('US-83 CA5 · E2E-4: aceptar un pedido ya rechazado → 409 y ningún aviso', async () => {
  const database = fakeDatabase([
    [{ id: MONTJUIC }],
    [{ anuncio_id: ANUNCIO }],
    [{ estado: 'activo', unidades_disponibles: 10 }],
    [{ id: PEDIDO, estado: 'rechazado', unidades: 1, comprador_centro_id: GRACIA, vendedor_centro_id: MONTJUIC }],
  ]);
  await rechaza(createPedidosRepository(database).aceptar(USUARIO_VENDEDOR, PEDIDO), 409, 'TRANSICION_NO_PERMITIDA');
  assert.deepEqual(avisos(database.log), []);
  assert.equal(database.estado.rollback, true);
});

// --- Rechazar (US-79) ---------------------------------------------------------

const motivoRechazo = { motivo_codigo: 'entrega_inviable', motivo_texto: null };
const filaParaResponder = (estado = 'pendiente') => ({
  estado, comprador_centro_id: GRACIA, vendedor_centro_id: MONTJUIC, centro_id: MONTJUIC,
});

test('US-83 CA1, CA2 y CA3 · E2E-3: rechazar avisa solo al comprador con pedido_rechazado', async () => {
  const database = fakeDatabase([
    [filaParaResponder()], actualizado, detalle({ estado: 'rechazado', cerrado_por: 'vendedor' }), [filaAviso],
  ]);
  await createPedidosRepository(database).rechazar(USUARIO_VENDEDOR, PEDIDO, motivoRechazo);
  assert.deepEqual(avisos(database.log), [[
    GRACIA, 'pedido_rechazado', `Polideportivo Montjuïc Sport ha rechazado tu pedido de «${TITULO}».`, ENLACE, PEDIDO,
  ]]);
});

test('US-83 CA5: rechazar un pedido que ya no está pendiente → 409 y ningún aviso', async () => {
  const database = fakeDatabase([[filaParaResponder('aceptado')]]);
  await rechaza(createPedidosRepository(database).rechazar(USUARIO_VENDEDOR, PEDIDO, motivoRechazo), 409, 'TRANSICION_NO_PERMITIDA');
  assert.deepEqual(avisos(database.log), []);
});

// --- Cancelar (US-39) ---------------------------------------------------------

const filaParaCancelar = (centroId, estado = 'pendiente') => ({
  estado, unidades: 4, comprador_centro_id: GRACIA, vendedor_centro_id: MONTJUIC,
  pagado_en: null, incidencia_abierta: null, centro_id: centroId,
});

test('US-83 CA1 y CA3 · E2E-3: si cancela el comprador, avisa al vendedor con su nombre', async () => {
  const database = fakeDatabase([
    [{ anuncio_id: ANUNCIO }], [{ estado: 'activo' }], [filaParaCancelar(GRACIA)], actualizado,
    detalle({ estado: 'cancelado', cerrado_por: 'comprador' }, GRACIA), [filaAviso],
  ]);
  await createPedidosRepository(database).cancelar(USUARIO_COMPRADOR, PEDIDO, { motivo_codigo: 'otra_opcion', motivo_texto: null });
  assert.deepEqual(avisos(database.log), [[
    MONTJUIC, 'pedido_cancelado', `Club Bàsquet Gràcia ha cancelado el pedido de «${TITULO}».`, ENLACE, PEDIDO,
  ]]);
});

test('US-83 CA1 y CA3: si cancela el vendedor un aceptado, avisa al comprador con el nombre del vendedor', async () => {
  const database = fakeDatabase([
    [{ anuncio_id: ANUNCIO }], [{ estado: 'reservado' }], [filaParaCancelar(MONTJUIC, 'aceptado')], actualizado, actualizado,
    detalle({ estado: 'cancelado', cerrado_por: 'vendedor' }), [filaAviso],
  ]);
  await createPedidosRepository(database).cancelar(USUARIO_VENDEDOR, PEDIDO, {
    motivo_codigo: 'sin_acuerdo_entrega', motivo_texto: null,
  });
  assert.deepEqual(avisos(database.log), [[
    GRACIA, 'pedido_cancelado', `Polideportivo Montjuïc Sport ha cancelado el pedido de «${TITULO}».`, ENLACE, PEDIDO,
  ]]);
});

test('US-83 CA5: cancelar un pedido ya cancelado → 409 y ningún aviso', async () => {
  const database = fakeDatabase([
    [{ anuncio_id: ANUNCIO }], [{ estado: 'activo' }], [filaParaCancelar(GRACIA, 'cancelado')],
  ]);
  await rechaza(
    createPedidosRepository(database).cancelar(USUARIO_COMPRADOR, PEDIDO, { motivo_codigo: 'otra_opcion', motivo_texto: null }),
    409, 'TRANSICION_NO_PERMITIDA',
  );
  assert.deepEqual(avisos(database.log), []);
});

// --- Recibir (US-42) y marcar como cobrado (US-80) ----------------------------

test('US-83 CA1, CA2 y CA3 · E2E-2: confirmar la recepción avisa solo al vendedor con pedido_recibido', async () => {
  const database = fakeDatabase([
    detalle({ estado: 'aceptado' }, GRACIA), [{ id: PEDIDO }], detalle({ estado: 'recibido' }, GRACIA), [filaAviso],
  ]);
  await createPedidosRepository(database).recibir(USUARIO_COMPRADOR, PEDIDO);
  assert.deepEqual(avisos(database.log), [[
    MONTJUIC, 'pedido_recibido', `Club Bàsquet Gràcia ha confirmado que ha recibido «${TITULO}».`, ENLACE, PEDIDO,
  ]]);
});

test('US-83 CA5: si la recepción no cambia el pedido (409), no hay aviso', async () => {
  const database = fakeDatabase([
    detalle({ estado: 'aceptado' }, GRACIA), [], [{ estado: 'cancelado' }],
  ]);
  await rechaza(createPedidosRepository(database).recibir(USUARIO_COMPRADOR, PEDIDO), 409, 'TRANSICION_NO_PERMITIDA');
  assert.deepEqual(avisos(database.log), []);
});

test('US-83 (decisión pendiente pedido_cobrado): marcar como cobrado no crea aviso', async () => {
  const database = fakeDatabase([
    detalle({ estado: 'aceptado' }), [{ id: PEDIDO }], detalle({ estado: 'aceptado', pagado_en: '2026-10-22T09:00:00Z' }),
  ]);
  await createPedidosRepository(database).marcarPagado(USUARIO_VENDEDOR, PEDIDO);
  assert.deepEqual(avisos(database.log), []);
  assert.equal(database.pendientes(), 0);
});

// --- Leídos al abrir el pedido (CA6, T83-2) -------------------------------------

const visible = [{ id: PEDIDO }];

test('US-83 CA6 · E2E-5: abrir el pedido marca leídos los avisos no leídos del centro con ese pedido', async () => {
  const database = fakeDatabase([visible, detalle({}, MONTJUIC), { rows: [], rowCount: 2 }]);
  const pedido = await createPedidosRepository(database).obtener(USUARIO_VENDEDOR, PEDIDO);

  assert.equal(pedido.id, PEDIDO);
  const [bloquear, leer, marcar] = database.log;
  // Bloqueo, lectura y marcado en una sola transacción y en este orden.
  assert.match(bloquear.sql, /FROM public\.pedidos p JOIN public\.centros yo .* WHERE p\.id = \$2 FOR SHARE OF p$/);
  assert.deepEqual(bloquear.values, [USUARIO_VENDEDOR, PEDIDO]);
  assert.match(leer.sql, /^SELECT to_jsonb\(p\) AS fila/);
  assert.equal(database.estado.commit, true);
  assert.match(marcar.sql, /^UPDATE public\.avisos SET leido_en = now\(\) WHERE centro_id = \$1 AND referencia_id = \$2 AND leido_en IS NULL$/);
  // El centro es el de la sesión (el del JOIN), no el otro centro del pedido.
  assert.deepEqual(marcar.values, [MONTJUIC, PEDIDO]);
});

test('US-83 CA6: el comprador marca los suyos, no los del vendedor', async () => {
  const database = fakeDatabase([visible, detalle({}, GRACIA), sinCambios]);
  await createPedidosRepository(database).obtener(USUARIO_COMPRADOR, PEDIDO);
  assert.deepEqual(database.log[2].values, [GRACIA, PEDIDO]);
});

test('US-83 CA6: si el pedido no se puede ver (404, otro centro o id inválido), no se marca nada', async () => {
  const database = fakeDatabase([[]]);
  const repositorio = createPedidosRepository(database);
  await rechaza(repositorio.obtener('usuario-sant-andreu', PEDIDO), 404, 'NO_ENCONTRADO');
  await rechaza(repositorio.obtener(USUARIO_VENDEDOR, 'no-es-un-uuid'), 404, 'NO_ENCONTRADO');
  assert.equal(database.log.length, 1);
  assert.ok(!database.log.some(({ sql }) => sql.includes('public.avisos')));
});
