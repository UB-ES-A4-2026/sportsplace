// T83-3 · E2E de US-83 (#440): los avisos de pedido de las transiciones de E06 y del rechazo automático de US-34
// (docs/especificacion/E07-E09-entrega-y-avisos.md). A vende y B compra (base común de E06); el centro sin confirmar
// hace de tercero («C» en E2E-6) y su pedido se inserta en la BD, porque sin email confirmado no puede pedir.
// Las transiciones van por la API (las que generan el aviso, T83-1) y los avisos se comprueban en la tabla `avisos`
// (US-116) y, en E2E-1 y E2E-5, en la web: la campana de T116-3 y la pantalla del pedido (T83-2).
// Sin omisiones por detección de pieza (decisión de QA, #316 y #321): si falta T83-1, T83-2, US-116 o la cancelación
// de US-39 (E2E-3), el caso falla. Los nombres de los centros salen de la BD; los títulos llevan un sufijo de QA.
import { test, expect, entrar } from '../fixtures.js';
import { createDatabase } from '../../backend/src/database.js';
import { loadTestEnvironment } from '../environment.js';
import {
  A1, A2, autorizacion, columnasDe, cuerpoPedido, datosCentro, getPedido, insertarAnuncio, insertarPedido,
  postPedido, retirarAnuncios, tokenDe,
} from '../pedidos.js';
import { aceptar, errorDe, pedido, rechazar } from '../pedidos-respuesta.js';

const TIPOS = ['pedido_nuevo', 'pedido_aceptado', 'pedido_rechazado', 'pedido_rechazado_sin_unidades', 'pedido_cancelado', 'pedido_recibido'];

let db;
let centros;
let columnas;
const creados = [];

test.beforeAll(async ({ cuentas }) => {
  db = createDatabase({ environment: loadTestEnvironment() });
  centros = {
    a: await datosCentro(db, cuentas.centroA),
    b: await datosCentro(db, cuentas.centroB),
    c: await datosCentro(db, cuentas.sinConfirmar),
  };
  columnas = await columnasDe(db, 'pedidos');
});

// Cada caso empieza sin avisos en los tres centros (los workers son 1: nadie más crea avisos a la vez).
test.beforeEach(async () => {
  await borrarAvisos();
});

test.afterAll(async () => {
  if (!db) return;
  await borrarAvisos();
  await retirarAnuncios(db, creados);
  await db.close();
});

async function borrarAvisos() {
  await db.query('DELETE FROM public.avisos WHERE centro_id = ANY($1::uuid[])', [[centros.a.id, centros.b.id, centros.c.id]]);
}

// Anuncio de A con título propio de este caso (así sus avisos no se confunden con los de otro spec).
async function anuncioDeA(datos = A1, { base = datos.titulo, ...cambios } = {}) {
  const titulo = `${base} · QA US-83 ${crypto.randomUUID().slice(0, 6)}`;
  const id = await insertarAnuncio(db, { centro_id: centros.a.id, ...datos, titulo, ...cambios });
  creados.push(id);
  return { id, titulo };
}

async function tokens(request, cuentas) {
  return {
    a: await tokenDe(request, cuentas.centroA, cuentas.password),
    b: await tokenDe(request, cuentas.centroB, cuentas.password),
  };
}

// B pide por la API (US-32): es lo que genera `pedido_nuevo`.
async function pide(request, token, anuncioId, unidades, venta = true) {
  const res = await postPedido(request, token, cuerpoPedido(anuncioId, { columnas, venta, unidades }));
  expect(res.status()).toBe(201);
  return (await res.json()).pedido.id;
}

function cancelar(request, token, id, motivo = 'ya_no_necesario') {
  return request.post(`/api/pedidos/${id}/cancelar`, { headers: autorizacion(token), data: { motivo_codigo: motivo } });
}

function recibir(request, token, id) {
  return request.post(`/api/pedidos/${id}/recibir`, { headers: autorizacion(token) });
}

// Avisos de un centro, del más antiguo al más nuevo.
async function avisosDe(centro) {
  const { rows } = await db.query(
    `SELECT id, tipo, texto, enlace, referencia_id, leido_en FROM public.avisos
      WHERE centro_id = $1 ORDER BY creado_en, id`,
    [centro.id],
  );
  return rows;
}

async function esperarAvisos(centro, esperados) {
  await expect.poll(async () => (await avisosDe(centro)).map(({ tipo, texto }) => ({ tipo, texto }))).toEqual(esperados);
}

// CA2: todos enlazan al pedido y lo llevan en `referencia_id`.
async function esperarEnlaces(centro, pedidoId) {
  for (const fila of await avisosDe(centro)) {
    expect(fila.enlace).toBe(`/pedidos/${pedidoId}`);
    expect(fila.referencia_id).toBe(pedidoId);
  }
}

// ---------------------------------------------------------------- textos de CA1

const nuevo = (comprador, n, titulo) => ({
  tipo: 'pedido_nuevo', texto: `${comprador} te ha pedido ${n} ${n === 1 ? 'unidad' : 'unidades'} de «${titulo}».`,
});
const aceptado = (vendedor, titulo) => ({ tipo: 'pedido_aceptado', texto: `${vendedor} ha aceptado tu pedido de «${titulo}».` });
const rechazado = (vendedor, titulo) => ({ tipo: 'pedido_rechazado', texto: `${vendedor} ha rechazado tu pedido de «${titulo}».` });
const sinUnidades = (titulo) => ({
  tipo: 'pedido_rechazado_sin_unidades',
  texto: `Tu pedido de «${titulo}» se ha rechazado porque ya no quedan unidades suficientes.`,
});
const cancelado = (centro, titulo) => ({ tipo: 'pedido_cancelado', texto: `${centro} ha cancelado el pedido de «${titulo}».` });
const recibido = (comprador, titulo) => ({ tipo: 'pedido_recibido', texto: `${comprador} ha confirmado que ha recibido «${titulo}».` });

// ---------------------------------------------------------------- piezas de la web (US-116, T116-3)

function campana(page) {
  return page.getByRole('banner').getByRole('button', { name: /^Avisos \(\d+ sin leer\)$/ });
}

// ---------------------------------------------------------------- flujos e2e

test('US-83 · E2E-1 · B pide y A recibe el aviso; al pulsarlo va al pedido y queda leído', async ({ page, request, cuentas }) => {
  const { b } = await tokens(request, cuentas);
  const { id: anuncioId, titulo } = await anuncioDeA();
  const p1 = await pide(request, b, anuncioId, 4);

  // CA1, CA2 y CA3: un aviso para el vendedor, ninguno para el comprador que actúa.
  await esperarAvisos(centros.a, [nuevo(centros.b.nombre, 4, titulo)]);
  await esperarEnlaces(centros.a, p1);
  expect(await avisosDe(centros.b)).toEqual([]);

  // A pulsa el aviso en el panel de la campana → /pedidos/P1 y el aviso queda leído (US-116 CA7 y CA6 de aquí).
  await entrar(page, cuentas.centroA, cuentas.password);
  await page.goto('/catalogo');
  await expect(campana(page)).toHaveAccessibleName('Avisos (1 sin leer)');
  await campana(page).click();
  await page.getByText(nuevo(centros.b.nombre, 4, titulo).texto, { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/pedidos/${p1}$`));
  await expect(page.getByRole('heading', { level: 1, name: /^Pedido de / })).toBeVisible();
  await expect.poll(async () => (await avisosDe(centros.a))[0].leido_en).not.toBeNull();
  await expect(campana(page)).toHaveAccessibleName('Avisos (0 sin leer)');
});

test('US-83 · E2E-2 · aceptar avisa al comprador y confirmar la recepción avisa al vendedor', async ({ request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const { id: anuncioId, titulo } = await anuncioDeA();
  const p1 = await pide(request, b, anuncioId, 4);
  await borrarAvisos();

  expect((await aceptar(request, a, p1)).status()).toBe(200);
  await esperarAvisos(centros.b, [aceptado(centros.a.nombre, titulo)]);
  expect(await avisosDe(centros.a)).toEqual([]);

  expect((await recibir(request, b, p1)).status()).toBe(200);
  await esperarAvisos(centros.a, [recibido(centros.b.nombre, titulo)]);
  await esperarAvisos(centros.b, [aceptado(centros.a.nombre, titulo)]);
  await esperarEnlaces(centros.a, p1);
  await esperarEnlaces(centros.b, p1);
});

test('US-83 · E2E-3 · pedido de 1 unidad, rechazo y cancelación', async ({ request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const { id: anuncioId, titulo } = await anuncioDeA();

  // P2: «1 unidad» en singular; A lo rechaza → aviso a B.
  const p2 = await pide(request, b, anuncioId, 1);
  await esperarAvisos(centros.a, [nuevo(centros.b.nombre, 1, titulo)]);
  const motivo = { motivo_codigo: 'entrega_inviable', motivo_texto: 'Solo entregamos en Barcelona.' };
  expect((await rechazar(request, a, p2, motivo)).status()).toBe(200);
  await esperarAvisos(centros.b, [rechazado(centros.a.nombre, titulo)]);
  await esperarEnlaces(centros.b, p2);

  // P3: B lo cancela → aviso a A, ninguno a B (US-39).
  await borrarAvisos();
  const p3 = await pide(request, b, anuncioId, 2);
  expect((await cancelar(request, b, p3)).status()).toBe(200);
  await esperarAvisos(centros.a, [nuevo(centros.b.nombre, 2, titulo), cancelado(centros.b.nombre, titulo)]);
  await esperarEnlaces(centros.a, p3);
  expect(await avisosDe(centros.b)).toEqual([]);
});

test('US-83 · E2E-4 · una transición que falla (409) no genera aviso', async ({ request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const { id: anuncioId } = await anuncioDeA();
  const p2 = await pide(request, b, anuncioId, 1);
  expect((await rechazar(request, a, p2, { motivo_codigo: 'sin_unidades' })).status()).toBe(200);
  await expect.poll(async () => (await avisosDe(centros.b)).length).toBe(1);

  // CA5: A intenta aceptar P2 ya rechazado → 409 y B no recibe nada nuevo; A tampoco.
  await errorDe(await aceptar(request, a, p2), 409, 'TRANSICION_NO_PERMITIDA');
  expect((await pedido(db, p2)).estado).toBe('rechazado');
  expect((await avisosDe(centros.b)).map(({ tipo }) => tipo)).toEqual(['pedido_rechazado']);
  expect((await avisosDe(centros.a)).map(({ tipo }) => tipo)).toEqual(['pedido_nuevo']);
});

test('US-83 · E2E-5 · abrir el pedido desde «Pedidos» marca leídos sus avisos', async ({ page, request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const { id: anuncioId, titulo } = await anuncioDeA();
  const p1 = await pide(request, b, anuncioId, 4);
  expect((await aceptar(request, a, p1)).status()).toBe(200);
  expect((await recibir(request, b, p1)).status()).toBe(200);

  // CA4: no se agrupan; A tiene 2 avisos no leídos de P1. Uno de otro pedido no se toca al abrir P1.
  const otro = await pide(request, b, anuncioId, 1);
  await esperarAvisos(centros.a, [nuevo(centros.b.nombre, 4, titulo), recibido(centros.b.nombre, titulo), nuevo(centros.b.nombre, 1, titulo)]);

  await entrar(page, cuentas.centroA, cuentas.password);
  await page.goto('/pedidos?pestana=recibidos');
  const fila = page.getByRole('main').getByRole('row').or(page.getByRole('main').getByRole('listitem'))
    .or(page.getByRole('main').getByRole('article')).filter({ hasText: titulo }).filter({ hasText: 'Recibido' });
  await fila.click({ position: { x: 5, y: 5 } });
  await expect(page).toHaveURL(new RegExp(`/pedidos/${p1}$`));
  await expect(page.getByRole('heading', { level: 1, name: /^Pedido de / })).toBeVisible();

  // CA6: los 2 de P1 quedan leídos; el de `otro` sigue sin leer.
  await expect.poll(async () => (await avisosDe(centros.a)).map(({ referencia_id: ref, leido_en: leido }) => [ref, leido !== null]))
    .toEqual([[p1, true], [p1, true], [otro, false]]);
});

test('US-83 · E2E-6 · aceptar un pedido rechaza los que ya no caben y avisa a sus compradores', async ({ request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const { id: anuncioId, titulo } = await anuncioDeA(A2, { base: 'Petos de entrenamiento', unidades_disponibles: 10 });
  const p4 = await pide(request, b, anuncioId, 8, false);
  const p5 = await insertarPedido(db, {
    anuncioId, compradorId: centros.c.id, vendedorId: centros.a.id, anuncio: { ...A2, titulo }, unidades: 4,
    creado_en: new Date().toISOString(), actualizado_en: new Date().toISOString(),
  });
  await borrarAvisos();

  expect((await aceptar(request, a, p4)).status()).toBe(200);
  expect((await pedido(db, p5)).estado).toBe('rechazado');

  // CA1 y CA3: C recibe el rechazo automático; B, el aceptado; A (que actúa) nada.
  await esperarAvisos(centros.c, [sinUnidades(titulo)]);
  await esperarEnlaces(centros.c, p5);
  await esperarAvisos(centros.b, [aceptado(centros.a.nombre, titulo)]);
  expect(await avisosDe(centros.a)).toEqual([]);
});

// ---------------------------------------------------------------- CA sin flujo propio

test('US-83 · CA1 · un título de más de 60 caracteres se corta a 57 y «…» (US-47 CA4)', async ({ request, cuentas }) => {
  const { b } = await tokens(request, cuentas);
  const { id: anuncioId, titulo: largo } = await anuncioDeA(A1, { base: 'Balones de baloncesto talla 7 de competición oficial' });
  expect([...largo].length).toBeGreaterThan(60);
  await pide(request, b, anuncioId, 3);
  await esperarAvisos(centros.a, [nuevo(centros.b.nombre, 3, `${[...largo].slice(0, 57).join('')}…`)]);
});

test('US-83 · CA1 · los tipos de aviso de pedido son los de la lista cerrada', async ({ request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const { id: anuncioId } = await anuncioDeA();
  const p = await pide(request, b, anuncioId, 2);
  expect((await aceptar(request, a, p)).status()).toBe(200);
  const tipos = [...(await avisosDe(centros.a)), ...(await avisosDe(centros.b))].map(({ tipo }) => tipo);
  expect(tipos.length).toBeGreaterThan(0);
  for (const tipo of tipos) expect(TIPOS).toContain(tipo);
});

test('US-83 · CA6 · GET /api/pedidos/:id con éxito marca leídos solo los avisos del centro que lo abre', async ({ request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const { id: anuncioId } = await anuncioDeA();
  const p1 = await pide(request, b, anuncioId, 4);
  expect((await aceptar(request, a, p1)).status()).toBe(200);
  await expect.poll(async () => (await avisosDe(centros.a)).length).toBe(1);
  await expect.poll(async () => (await avisosDe(centros.b)).length).toBe(1);

  // B abre el pedido: se marca su aviso, el de A no.
  expect((await getPedido(request, b, p1)).status()).toBe(200);
  await expect.poll(async () => (await avisosDe(centros.b))[0].leido_en).not.toBeNull();
  expect((await avisosDe(centros.a))[0].leido_en).toBeNull();

  // Una lectura sin éxito (sin sesión → 401) no marca nada.
  expect((await getPedido(request, null, p1)).status()).toBe(401);
  expect((await avisosDe(centros.a))[0].leido_en).toBeNull();

  expect((await getPedido(request, a, p1)).status()).toBe(200);
  await expect.poll(async () => (await avisosDe(centros.a))[0].leido_en).not.toBeNull();
});

test('US-83 · CA7 · el texto queda congelado aunque luego cambien el título o el nombre', async ({ request, cuentas }) => {
  const { b } = await tokens(request, cuentas);
  const { id: anuncioId, titulo } = await anuncioDeA();
  await pide(request, b, anuncioId, 4);
  const esperado = [nuevo(centros.b.nombre, 4, titulo)];
  await esperarAvisos(centros.a, esperado);

  await db.query("UPDATE public.anuncios SET titulo = titulo || ' (editado)' WHERE id = $1", [anuncioId]);
  await esperarAvisos(centros.a, esperado);

  // La API de US-116 devuelve el texto tal como se guardó (no lo recalcula).
  const res = await request.get('/api/avisos?limite=10', { headers: autorizacion(await tokenDe(request, cuentas.centroA, cuentas.password)) });
  expect(res.status()).toBe(200);
  expect((await res.json()).avisos.map(({ texto }) => texto)).toEqual([esperado[0].texto]);
});

test('US-83 · CA5 · un pedido que no se crea (400) no genera aviso', async ({ request, cuentas }) => {
  const { b } = await tokens(request, cuentas);
  const { id: anuncioId } = await anuncioDeA();
  const res = await postPedido(request, b, cuerpoPedido(anuncioId, { columnas, unidades: 0 }));
  await errorDe(res, 400, 'DATOS_INVALIDOS');
  expect(await avisosDe(centros.a)).toEqual([]);
});
