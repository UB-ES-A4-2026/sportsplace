// T44-3 · E2E de US-44 (#436): valorar al otro centro cuando el pedido se ha recibido (docs/especificacion/E08).
// Papeles de la base común de E06: A («Les Corts») vende y B («Gràcia») compra. Los pedidos se insertan en la BD ya
// recibidos (US-42), con un título propio para encontrar su fila en /pedidos. El tercero de la especificación
// (CN Sabadell) es aquí A frente a un pedido entre el centro sin confirmar y B, como en US-42 (#221): el centro sin
// confirmar no pasa de requireEmailConfirmado.
// Sin omisiones por detección de pieza (decisión de QA, #316 y #321): si falta T44-1 o T44-2, el caso falla.
// Fuera de esta historia, sin caso propio: CA5 (centro eliminado, US-11) y la media en el perfil (CA9, US-45).
// Los 400 de la puntuación (0, 6, 4.5, sin campo) y los bordes del plazo y los cambios de hora van en los tests
// unitarios de T44-1 (CA3 y CA6); aquí solo el borde de E2E-4.
import { test, expect, entrar } from '../fixtures.js';
import { createDatabase } from '../../backend/src/database.js';
import { loadTestEnvironment } from '../environment.js';
import { A1, INEXISTENTE, autorizacion, boton, datosCentro, getPedido, retirarAnuncios, tokenDe } from '../pedidos.js';
import { anuncioConPedido, cambiarEstado, errorDe, listaPedidos } from '../pedidos-respuesta.js';

const COMENTARIO = 'Material en buen estado y muy puntuales en la recogida.';
const YA_VALORADO = 'Ya has valorado este pedido.';
const PLAZO_TERMINADO = 'El plazo para valorar este pedido ha terminado.';
const SIN_ESTRELLAS = 'Elige de 1 a 5 estrellas.';
const LARGO = 'El comentario no puede superar los 500 caracteres.';
const FALLO = 'No se ha podido publicar la valoración. Inténtalo de nuevo.';
const PENDIENTE = 'Pendiente de valorar';
const POR_PAGINA = 20;

let db;
let centros;
const creados = [];

test.beforeAll(async ({ cuentas }) => {
  db = createDatabase({ environment: loadTestEnvironment() });
  centros = {
    a: await datosCentro(db, cuentas.centroA),
    b: await datosCentro(db, cuentas.centroB),
    tercero: await datosCentro(db, cuentas.sinConfirmar),
  };
});

test.afterAll(async () => {
  if (!db) return;
  // Las valoraciones apuntan a los pedidos: se borran antes de que retirarAnuncios borre los pedidos.
  const { rows: [{ existe }] } = await db.query("SELECT to_regclass('public.valoraciones') IS NOT NULL AS existe");
  if (existe && creados.length > 0) {
    await db.query(
      'DELETE FROM public.valoraciones WHERE pedido_id IN (SELECT id FROM public.pedidos WHERE anuncio_id = ANY($1::uuid[]))',
      [creados],
    );
  }
  await retirarAnuncios(db, creados);
  await db.close();
});

// Pedido de B a A en `estado`. En «recibido», `recibidoEn` es una expresión SQL (por defecto, ahora); si es una fecha
// pasada, el pedido se da por creado ese mismo momento para que las fechas sigan en orden.
async function pedidoRecibido({ estado = 'recibido', recibidoEn = 'now()', vendedor = centros.a, comprador = centros.b } = {}) {
  const titulo = `${A1.titulo} · QA US-44 ${crypto.randomUUID().slice(0, 8)}`;
  const ahora = new Date().toISOString();
  const { id, anuncioId } = await anuncioConPedido(db, creados, {
    vendedor, comprador, anuncio: { ...A1, titulo }, unidades: 4, creado_en: ahora, actualizado_en: ahora,
  });
  const cierre = {
    rechazado: { motivo: 'sin_unidades', cerradoPor: 'vendedor' },
    cancelado: { motivo: 'ya_no_necesario', cerradoPor: 'comprador' },
  }[estado];
  if (estado !== 'pendiente') await cambiarEstado(db, id, estado === 'recibido' ? 'aceptado' : estado, cierre);
  if (estado === 'recibido') {
    await db.query(
      `UPDATE public.pedidos SET estado = 'recibido', recibido_en = ${recibidoEn},
         creado_en = least(creado_en, ${recibidoEn}),
         actualizado_en = ${recibidoEn} WHERE id = $1`,
      [id],
    );
  }
  return { id, anuncioId, titulo };
}

// Fecha de Madrid de hoy más `dias`, como la pinta la web (dd/mm/aaaa) y como la da la API (aaaa-mm-dd).
async function fechaMadrid(dias = 0) {
  const { rows: [fila] } = await db.query(
    `SELECT to_char((now() AT TIME ZONE 'Europe/Madrid')::date + $1::int, 'DD/MM/YYYY') AS web,
            to_char((now() AT TIME ZONE 'Europe/Madrid')::date + $1::int, 'YYYY-MM-DD') AS api`,
    [dias],
  );
  return fila;
}

// Hora de Madrid `hora` del día de hoy más `dias`, como expresión SQL para `recibido_en`.
function enMadrid(dias, hora) {
  return `(((now() AT TIME ZONE 'Europe/Madrid')::date + ${Number(dias)}) + time '${hora}') AT TIME ZONE 'Europe/Madrid'`;
}

function valorar(request, token, id, datos) {
  return request.post(`/api/pedidos/${id}/valoracion`, { headers: autorizacion(token), data: datos });
}

async function tokens(request, cuentas) {
  return {
    a: await tokenDe(request, cuentas.centroA, cuentas.password),
    b: await tokenDe(request, cuentas.centroB, cuentas.password),
  };
}

async function valoracionesDe(pedidoId) {
  const { rows } = await db.query(
    'SELECT to_jsonb(v) AS fila FROM public.valoraciones v WHERE pedido_id = $1 ORDER BY creada_en',
    [pedidoId],
  );
  return rows.map((fila) => fila.fila);
}

async function detalle(request, token, id) {
  const res = await getPedido(request, token, id);
  expect(res.status()).toBe(200);
  return (await res.json()).pedido;
}

async function alPedido(page, email, password, id) {
  await page.context().clearCookies();
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await entrar(page, email, password);
  await page.goto(`/pedidos/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: /^Pedido de / })).toBeVisible();
  return page.getByRole('main');
}

function dialogo(page, otroCentro) {
  return page.getByRole('dialog').filter({ hasText: `Valorar a ${otroCentro}` });
}

function estrellas(ventana, n) {
  return ventana.getByLabel(n === 1 ? '1 estrella' : `${n} estrellas`, { exact: true });
}

function campoComentario(ventana) {
  return ventana.getByLabel('Comentario (opcional)');
}

// Cuenta los POST de valoración para comprobar que la validación de la web no envía nada.
function contarEnvios(page) {
  const envios = [];
  page.on('request', (peticion) => {
    if (peticion.method() === 'POST' && /\/api\/pedidos\/[^/]+\/valoracion$/.test(new URL(peticion.url()).pathname)) {
      envios.push(peticion);
    }
  });
  return envios;
}

// US-109: la bandeja pone primero los pendientes y después el resto, del más nuevo al más antiguo. Un pedido recibido
// y recién creado va justo detrás de los pendientes del centro: se abre la página donde cae (como en US-42).
async function paginaDe({ columna, centroId, posicion = 0 }) {
  const { rows: [{ n }] } = await db.query(
    `SELECT count(*)::integer AS n FROM public.pedidos WHERE ${columna} = $1 AND estado = 'pendiente'`,
    [centroId],
  );
  return Math.floor((n + posicion) / POR_PAGINA) + 1;
}

async function filaEnBandeja(page, { titulo }) {
  const pagina = await paginaDe({ columna: 'comprador_centro_id', centroId: centros.b.id });
  await page.goto(`/pedidos?pestana=realizados${pagina > 1 ? `&pagina=${pagina}` : ''}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Pedidos' })).toBeVisible();
  return page.getByRole('main').getByRole('row').filter({ hasText: titulo });
}

// Choque forzado de CA14 (decisión de #328, como `enOrden` de #418): una transacción inserta la valoración sin
// confirmarla, la petición se queda esperando en la restricción única y solo entonces se confirma.
async function conValoracionSinConfirmar(fila, peticion) {
  let enVuelo;
  await db.transaction(async (client) => {
    await client.query(
      `INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id, autor_usuario_id, rol_autor, puntuacion)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [fila.pedidoId, fila.autor.id, fila.valorado.id, fila.autor.usuario_id, fila.rol, fila.puntuacion],
    );
    const { rows: [{ pid }] } = await client.query('SELECT pg_backend_pid() AS pid');
    enVuelo = peticion();
    await expect.poll(async () => {
      const { rows: [{ n }] } = await db.query(
        'SELECT count(*)::int AS n FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
        [pid],
      );
      return n;
    }, { message: 'la petición espera en la restricción única', intervals: [50, 100, 200], timeout: 3_000 }).toBe(1);
  }).catch(async (error) => {
    await Promise.allSettled([enVuelo]);
    throw error;
  });
  return enVuelo;
}

// ================================================================ Flujos e2e

test('US-44 · E2E-1 · el comprador valora al vendedor desde /pedidos (CA1, CA8, CA10)', async ({ page, cuentas }) => {
  const { id, titulo } = await pedidoRecibido();
  const hasta = await fechaMadrid(30);
  await alPedido(page, cuentas.centroB, cuentas.password, id);

  // 2) «Pendiente de valorar» en la bandeja; la fila lleva al detalle.
  let fila = await filaEnBandeja(page, { titulo });
  await expect(fila.getByText(PENDIENTE, { exact: true })).toBeVisible();
  await fila.click({ position: { x: 5, y: 5 } });
  await expect(page).toHaveURL(new RegExp(`/pedidos/${id}$`));
  const main = page.getByRole('main');

  // 3) Tarjeta «Valoración» con el plazo, debajo de «Datos del pedido» (pantalla de E08, columna izquierda).
  const datos = main.getByRole('heading', { name: 'Datos del pedido', exact: true });
  const tarjeta = main.getByRole('heading', { name: 'Valoración', exact: true });
  await expect(tarjeta).toBeVisible();
  expect(await datos.evaluate(
    (d, v) => Boolean(d.compareDocumentPosition(v) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING),
    await tarjeta.elementHandle(),
  )).toBe(true);
  await expect(main.getByText(`¿Qué tal ha ido con ${centros.a.nombre}? Tienes hasta el ${hasta.web} para valorar.`)).toBeVisible();
  await boton(page, `Valorar a ${centros.a.nombre}`).click();
  const ventana = dialogo(page, centros.a.nombre);
  await expect(ventana).toBeVisible();
  await expect(ventana.getByText(
    `Tu valoración será pública en el perfil de ${centros.a.nombre} y no se podrá modificar.`,
  )).toBeVisible();
  await expect(ventana.getByText('0/500', { exact: true })).toBeVisible();

  // 4) 4 estrellas y comentario.
  await estrellas(ventana, 4).click();
  await campoComentario(ventana).fill(COMENTARIO);
  await expect(ventana.getByText(`${COMENTARIO.length}/500`, { exact: true })).toBeVisible();
  await ventana.getByRole('button', { name: 'Publicar valoración', exact: true }).click();

  // 5) CA8: aviso, el diálogo se cierra, sigue en el detalle y ve su valoración sin recargar.
  await expect(page.getByText('Valoración publicada.', { exact: true })).toBeVisible();
  await expect(ventana).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/pedidos/${id}$`));
  await expect(main.getByText(YA_VALORADO, { exact: true })).toBeVisible();
  await expect(main.getByText('Tu valoración', { exact: true })).toBeVisible();
  await expect(main.getByText(COMENTARIO)).toBeVisible();
  await expect(boton(page, `Valorar a ${centros.a.nombre}`)).toHaveCount(0);

  // BD: 1 fila, de B a A, como comprador.
  const valoraciones = await valoracionesDe(id);
  expect(valoraciones).toHaveLength(1);
  expect(valoraciones[0]).toMatchObject({
    centro_autor_id: centros.b.id, centro_valorado_id: centros.a.id, puntuacion: 4, rol_autor: 'comprador', comentario: COMENTARIO,
  });

  // CA10: en /pedidos ya no sale «Pendiente de valorar».
  fila = await filaEnBandeja(page, { titulo });
  await expect(fila).toHaveCount(1);
  await expect(fila.getByText(PENDIENTE, { exact: true })).toHaveCount(0);
});

test('US-44 · E2E-2 · las dos partes se valoran y cada una ve la del otro (CA1, CA7)', async ({ page, request, cuentas }) => {
  const { id } = await pedidoRecibido();
  const { b } = await tokens(request, cuentas);
  expect((await valorar(request, b, id, { puntuacion: 4, comentario: COMENTARIO })).status()).toBe(201);

  // 1) Les Corts valora a Gràcia con 5 estrellas sin comentario.
  let main = await alPedido(page, cuentas.centroA, cuentas.password, id);
  await boton(page, `Valorar a ${centros.b.nombre}`).click();
  const ventana = dialogo(page, centros.b.nombre);
  await estrellas(ventana, 5).click();
  await ventana.getByRole('button', { name: 'Publicar valoración', exact: true }).click();
  await expect(page.getByText('Valoración publicada.', { exact: true })).toBeVisible();

  // 2) BD: 2 valoraciones de P1; la de Les Corts, como vendedor y sin comentario.
  const valoraciones = await valoracionesDe(id);
  expect(valoraciones).toHaveLength(2);
  expect(valoraciones.find((v) => v.centro_autor_id === centros.a.id)).toMatchObject({
    centro_valorado_id: centros.b.id, puntuacion: 5, rol_autor: 'vendedor', comentario: null,
  });

  // 3) Cada uno ve «Valoración de <otro centro>».
  await expect(main.getByText(`Valoración de ${centros.b.nombre}`, { exact: true })).toBeVisible();
  await expect(main.getByText(COMENTARIO)).toBeVisible();
  main = await alPedido(page, cuentas.centroB, cuentas.password, id);
  await expect(main.getByText(`Valoración de ${centros.a.nombre}`, { exact: true })).toBeVisible();
  await expect(main.getByText(YA_VALORADO, { exact: true })).toBeVisible();
});

test('US-44 · E2E-3 · valorar dos veces y a la vez: 409 VALORACION_YA_EXISTE, nunca 500 (CA4, CA14)', async ({ request, cuentas }) => {
  const { b } = await tokens(request, cuentas);
  // 1) Segunda valoración del mismo centro.
  const p1 = await pedidoRecibido();
  expect((await valorar(request, b, p1.id, { puntuacion: 4 })).status()).toBe(201);
  const repetida = await errorDe(await valorar(request, b, p1.id, { puntuacion: 2 }), 409, 'VALORACION_YA_EXISTE');
  expect(repetida.message).toBe(YA_VALORADO);
  expect((await valoracionesDe(p1.id)).map((v) => v.puntuacion)).toEqual([4]);

  // 2) Choque forzado en P5: la petición pasa la comprobación previa y choca con la restricción única.
  const p5 = await pedidoRecibido();
  const { rows: [autor] } = await db.query('SELECT id, usuario_id FROM public.centros WHERE id = $1', [centros.b.id]);
  const res = await conValoracionSinConfirmar(
    { pedidoId: p5.id, autor, valorado: centros.a, rol: 'comprador', puntuacion: 3 },
    () => valorar(request, b, p5.id, { puntuacion: 5 }),
  );
  expect((await errorDe(res, 409, 'VALORACION_YA_EXISTE')).message).toBe(YA_VALORADO);
  const valoraciones = await valoracionesDe(p5.id);
  expect(valoraciones).toHaveLength(1);
  expect(valoraciones[0]).toMatchObject({ centro_autor_id: centros.b.id, puntuacion: 3 });
});

test('US-44 · E2E-4 · estado y plazo, con las fechas de Madrid (CA2, CA3, CA10)', async ({ page, request, cuentas }) => {
  const { b } = await tokens(request, cuentas);

  // 1) Aceptado: sin tarjeta ni botón; 409 PEDIDO_NO_VALORABLE.
  const p2 = await pedidoRecibido({ estado: 'aceptado' });
  let main = await alPedido(page, cuentas.centroB, cuentas.password, p2.id);
  await expect(boton(page, `Valorar a ${centros.a.nombre}`)).toHaveCount(0);
  await expect(main.getByText(/Tienes hasta el/)).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'Valoración', exact: true })).toHaveCount(0);
  const noValorable = await errorDe(await valorar(request, b, p2.id, { puntuacion: 4 }), 409, 'PEDIDO_NO_VALORABLE');
  expect(noValorable.message).toBe('Solo puedes valorar pedidos recibidos.');

  // 2) Recibido hace 31 días a las 23:55: plazo terminado.
  const p3 = await pedidoRecibido({ recibidoEn: enMadrid(-31, '23:55') });
  main = await alPedido(page, cuentas.centroB, cuentas.password, p3.id);
  await expect(main.getByText(PLAZO_TERMINADO, { exact: true })).toBeVisible();
  await expect(boton(page, `Valorar a ${centros.a.nombre}`)).toHaveCount(0);
  const fuera = await errorDe(await valorar(request, b, p3.id, { puntuacion: 4 }), 409, 'PLAZO_VALORACION_TERMINADO');
  expect(fuera.message).toBe(PLAZO_TERMINADO);
  expect((await detalle(request, b, p3.id)).puedo_valorar).toBe(false);

  // 3) Recibido hace 30 días a las 00:05: hoy es el último día.
  const hoy = await fechaMadrid(0);
  const p4 = await pedidoRecibido({ recibidoEn: enMadrid(-30, '00:05') });
  main = await alPedido(page, cuentas.centroB, cuentas.password, p4.id);
  await expect(main.getByText(`Tienes hasta el ${hoy.web} para valorar.`, { exact: false })).toBeVisible();
  expect(await detalle(request, b, p4.id)).toMatchObject({ puedo_valorar: true, valorable_hasta: hoy.api });
  expect((await valorar(request, b, p4.id, { puntuacion: 4 })).status()).toBe(201);
  expect(await valoracionesDe(p4.id)).toHaveLength(1);
});

test('US-44 · E2E-5 · mensajes de la pantalla y tercero (CA6, CA7, CA16)', async ({ page, request, cuentas }) => {
  const { id } = await pedidoRecibido();
  await alPedido(page, cuentas.centroB, cuentas.password, id);
  const envios = contarEnvios(page);
  await boton(page, `Valorar a ${centros.a.nombre}`).click();
  const ventana = dialogo(page, centros.a.nombre);
  const publicar = ventana.getByRole('button', { name: 'Publicar valoración', exact: true });

  // 1) Sin estrellas.
  await campoComentario(ventana).fill('Todo correcto.');
  await publicar.click();
  await expect(ventana.getByText(SIN_ESTRELLAS, { exact: true })).toBeVisible();

  // 2) Comentario de 501 caracteres.
  await estrellas(ventana, 3).click();
  await campoComentario(ventana).fill('a'.repeat(501));
  await publicar.click();
  await expect(ventana.getByText(LARGO, { exact: true })).toBeVisible();
  expect(envios).toHaveLength(0);
  expect(await valoracionesDe(id)).toHaveLength(0);

  // 3) Tercero: A no es parte de un pedido entre el centro sin confirmar y B.
  const { a } = await tokens(request, cuentas);
  const ajeno = await pedidoRecibido({ vendedor: centros.b, comprador: centros.tercero });
  await errorDe(await valorar(request, a, ajeno.id, { puntuacion: 4 }), 404, 'NO_ENCONTRADO');
  expect(await valoracionesDe(ajeno.id)).toHaveLength(0);
});

// ================================================================ Criterios sin flujo propio

test('US-44 · CA7 · 500 caracteres se aceptan, 501 dan 400 y solo espacios se guarda como nulo', async ({ request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const largo = await pedidoRecibido();
  const error = await errorDe(await valorar(request, b, largo.id, { puntuacion: 4, comentario: 'a'.repeat(501) }), 400, 'DATOS_INVALIDOS');
  expect(error.details.comentario).toBe(LARGO);
  // Se cuenta tras quitar los espacios de los extremos.
  expect((await valorar(request, b, largo.id, { puntuacion: 4, comentario: `  ${'a'.repeat(500)}  ` })).status()).toBe(201);
  expect((await valoracionesDe(largo.id))[0].comentario).toBe('a'.repeat(500));

  expect((await valorar(request, a, largo.id, { puntuacion: 5, comentario: '    ' })).status()).toBe(201);
  expect((await valoracionesDe(largo.id)).find((v) => v.centro_autor_id === centros.a.id).comentario).toBeNull();
});

test('US-44 · CA8 · «Publicando…» mientras se envía y, si falla, el aviso con el diálogo abierto y lo escrito', async ({ page, cuentas }) => {
  const { id } = await pedidoRecibido();
  await alPedido(page, cuentas.centroB, cuentas.password, id);
  let soltar;
  const espera = new Promise((resolve) => { soltar = resolve; });
  await page.route(/\/api\/pedidos\/[^/]+\/valoracion$/, async (ruta) => {
    await espera;
    await ruta.fulfill({ status: 500, json: { error: { code: 'ERROR_INTERNO', message: 'Error' } } });
  });

  await boton(page, `Valorar a ${centros.a.nombre}`).click();
  const ventana = dialogo(page, centros.a.nombre);
  await estrellas(ventana, 4).click();
  await campoComentario(ventana).fill(COMENTARIO);
  await ventana.getByRole('button', { name: 'Publicar valoración', exact: true }).click();
  await expect(ventana.getByRole('button', { name: 'Publicando…', exact: true })).toBeDisabled();
  soltar();

  await expect(page.getByText(FALLO, { exact: true })).toBeVisible();
  await expect(ventana).toBeVisible();
  await expect(campoComentario(ventana)).toHaveValue(COMENTARIO);
  expect(await valoracionesDe(id)).toHaveLength(0);
});

test('US-44 · CA8 · con un 409, aviso rojo con el mensaje y el pedido se recarga ya valorado', async ({ page, cuentas }) => {
  const { id } = await pedidoRecibido();
  await alPedido(page, cuentas.centroB, cuentas.password, id);
  // Otra pestaña ha valorado antes: la valoración ya está en la BD cuando llega el 409.
  await page.route(/\/api\/pedidos\/[^/]+\/valoracion$/, async (ruta) => {
    if (ruta.request().method() !== 'POST') return ruta.continue();
    await db.query(
      `INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id, autor_usuario_id, rol_autor, puntuacion)
       SELECT $1, id, $3, usuario_id, 'comprador', 3 FROM public.centros WHERE id = $2`,
      [id, centros.b.id, centros.a.id],
    );
    return ruta.fulfill({ status: 409, json: { error: { code: 'VALORACION_YA_EXISTE', message: YA_VALORADO } } });
  });

  await boton(page, `Valorar a ${centros.a.nombre}`).click();
  const ventana = dialogo(page, centros.a.nombre);
  await estrellas(ventana, 4).click();
  await ventana.getByRole('button', { name: 'Publicar valoración', exact: true }).click();

  await expect(page.getByRole('alert')).toHaveText(YA_VALORADO);
  await expect(ventana).toHaveCount(0);
  // Recargado: la tarjeta ya enseña la valoración de la BD y no ofrece valorar.
  const tarjeta = page.getByRole('main').getByRole('region', { name: 'Valoración', exact: true });
  await expect(tarjeta.getByText(YA_VALORADO, { exact: true })).toBeVisible();
  await expect(boton(page, `Valorar a ${centros.a.nombre}`)).toHaveCount(0);
  expect(await valoracionesDe(id)).toHaveLength(1);
});

test('US-44 · CA9 · no hay forma de editar ni borrar una valoración', async ({ request, cuentas }) => {
  const { b } = await tokens(request, cuentas);
  const { id } = await pedidoRecibido();
  await valorar(request, b, id, { puntuacion: 4, comentario: COMENTARIO });
  for (const metodo of ['put', 'patch', 'delete']) {
    const res = await request[metodo](`/api/pedidos/${id}/valoracion`, { headers: autorizacion(b), data: { puntuacion: 1 } });
    expect(res.status(), metodo).toBe(405);
    expect(res.headers().allow).toBe('POST');
  }
  expect(await valoracionesDe(id)).toEqual([expect.objectContaining({ puntuacion: 4, comentario: COMENTARIO })]);
});

test('US-44 · CA10 y CA12 · «puedo_valorar», «valorable_hasta» y las dos valoraciones en el pedido y en la lista', async ({ request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const hasta = await fechaMadrid(30);
  const { id } = await pedidoRecibido();
  expect(await detalle(request, b, id)).toMatchObject({
    puedo_valorar: true, valorable_hasta: hasta.api, mi_valoracion: null, valoracion_recibida: null,
  });
  const pagina = await paginaDe({ columna: 'comprador_centro_id', centroId: centros.b.id });
  const enLista = async () => (await (await listaPedidos(request, b, { rol: 'realizados', pagina })).json())
    .pedidos.find((p) => p.id === id);
  expect((await enLista()).puedo_valorar).toBe(true);

  const { valoracion } = await (await valorar(request, b, id, { puntuacion: 4, comentario: COMENTARIO })).json();
  expect(await detalle(request, b, id)).toMatchObject({ puedo_valorar: false, mi_valoracion: valoracion, valoracion_recibida: null });
  expect(await detalle(request, a, id)).toMatchObject({ puedo_valorar: true, mi_valoracion: null, valoracion_recibida: valoracion });
  expect((await enLista()).puedo_valorar).toBe(false);

  // Fuera de «recibido», sin plazo y sin poder valorar.
  const aceptado = await pedidoRecibido({ estado: 'aceptado' });
  expect(await detalle(request, b, aceptado.id)).toMatchObject({ puedo_valorar: false, valorable_hasta: null });
});

test('US-44 · CA11 · 201 con la valoración entera', async ({ request, cuentas }) => {
  const { a } = await tokens(request, cuentas);
  const { id } = await pedidoRecibido();
  const antes = Date.now();
  const res = await valorar(request, a, id, { puntuacion: 5, comentario: 'Todo perfecto.' });
  expect(res.status()).toBe(201);
  const { valoracion } = await res.json();
  expect(Object.keys(valoracion).sort()).toEqual(
    ['centro_autor', 'centro_valorado', 'comentario', 'creada_en', 'id', 'pedido_id', 'puntuacion', 'rol_autor'],
  );
  expect(valoracion).toMatchObject({
    pedido_id: id, puntuacion: 5, comentario: 'Todo perfecto.', rol_autor: 'vendedor',
    centro_autor: { id: centros.a.id, nombre: centros.a.nombre },
    centro_valorado: { id: centros.b.id, nombre: centros.b.nombre },
  });
  expect(Math.abs(new Date(valoracion.creada_en).getTime() - antes)).toBeLessThan(60_000);
});

test('US-44 · CA13 · errores y su orden: 401, 404 antes que 400 y 400 antes que 409', async ({ request, cuentas }) => {
  const { a, b } = await tokens(request, cuentas);
  const { id } = await pedidoRecibido();
  await errorDe(await valorar(request, null, id, { puntuacion: 4 }), 401, 'NO_AUTENTICADO');

  // 404: inexistente, id que no es UUID y pedido ajeno, también con datos no válidos.
  const ajeno = await pedidoRecibido({ vendedor: centros.b, comprador: centros.tercero });
  for (const otro of [INEXISTENTE, 'no-es-un-uuid', ajeno.id]) {
    await errorDe(await valorar(request, a, otro, { puntuacion: 9 }), 404, 'NO_ENCONTRADO');
  }

  // 400 antes que el estado: un aceptado con datos no válidos da 400.
  const aceptado = await pedidoRecibido({ estado: 'aceptado' });
  const error = await errorDe(await valorar(request, b, aceptado.id, {}), 400, 'DATOS_INVALIDOS');
  expect(error.details.puntuacion).toBe(SIN_ESTRELLAS);
  for (const estado of ['pendiente', 'rechazado', 'cancelado']) {
    const caso = await pedidoRecibido({ estado });
    await errorDe(await valorar(request, b, caso.id, { puntuacion: 4 }), 409, 'PEDIDO_NO_VALORABLE');
  }
  expect(await valoracionesDe(id)).toHaveLength(0);

  // El 403 EMAIL_NO_CONFIRMADO lo cubren los tests del backend (valoraciones-api.test.js): con `enable_confirmations`,
  // el centro sin confirmar no obtiene token y el login ya responde 403 (probado en `infraestructura` y US-04). #370.
});

test('US-44 · CA17 · el comentario se muestra como texto, sin interpretar HTML', async ({ page, request, cuentas }) => {
  const { b } = await tokens(request, cuentas);
  const { id } = await pedidoRecibido();
  const html = '<b>Muy bien</b><img src=x onerror="window.__xss = 1">';
  expect((await valorar(request, b, id, { puntuacion: 5, comentario: html })).status()).toBe(201);
  expect((await valoracionesDe(id))[0].comentario).toBe(html);

  const main = await alPedido(page, cuentas.centroA, cuentas.password, id);
  await expect(main.getByText(html, { exact: true })).toBeVisible();
  await expect(main.locator('b', { hasText: 'Muy bien' })).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.__xss)).toBeUndefined();
});
