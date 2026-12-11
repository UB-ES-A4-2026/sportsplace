// T47-3 · E2E de US-47 (#439): el aviso `mensaje_nuevo` que ve A en la campana de US-116 cuando B le escribe.
// Casos: docs/especificacion/E07-E09-entrega-y-avisos.md (US-47, E2E-1 a E2E-3).
// B escribe por la API (su pantalla no es lo que se prueba, la de envío ya la prueba US-28) y se comprueba lo que ve A:
// la insignia de la campana, el texto del aviso en el panel y adónde lleva. La BD solo se mira para lo que la
// especificación pide en el propio E2E (E2E-2: una fila con contador 3; E2E-3: un aviso nuevo con contador 1).
// Ya cubierto en otros niveles, así que aquí no se repite (criterios de coherencia del S3):
// - backend/integration/avisos-mensajes.js (T47-1, PostgreSQL real): CA1-CA8 por la API. Autor sin aviso, contador y
//   mismo id, borde de 60/61 caracteres y Unicode (CA4), enlace y referencia (CA5), lectura solo del centro que abre
//   y solo con un GET correcto (CA6), rollback y 429 sin aviso (CA7) y los envíos y lecturas a la vez, forzados.
// - supabase/tests/avisos_mensajes.sql: columna `contador` (CA8), un solo grupo sin leer por conversación y RLS.
// - backend/test/avisos-*.test.js: textos en singular y plural (CA2-CA4) y servicio.
// - us-116-ver-avisos.spec.js: la campana, el panel, /avisos y el refresco del contador.
// Sin omisiones por detección (#316 y #321): si a la story le falta T47-1, US-116 o US-65, los casos fallan.
import { test, expect, entrar } from '../fixtures.js';
import { createDatabase } from '../../backend/src/database.js';
import { loadTestEnvironment } from '../environment.js';
import {
  A1, crearConversacion, datosCentro, enviarMensaje, insertarAnuncio, limpiarAnuncios, tokenDe,
} from '../conversaciones.js';

const PREGUNTA = '¿Siguen disponibles?';
const SEGUNDO = '¿Podemos recogerlos el sábado?';
const TERCERO = 'Serían 10 unidades.';
const OTRA_VEZ = 'Perdona, ¿y el precio por unidad?';
const SIN_LEER = 'Sin leer';

let db;
let centros;
const creados = [];

test.beforeAll(async ({ cuentas }) => {
  db = createDatabase({ environment: loadTestEnvironment() });
  centros = {
    a: await datosCentro(db, cuentas.centroA),
    b: await datosCentro(db, cuentas.centroB),
  };
});

// Cada caso empieza con la campana de A y de B vacía (los workers son 1: nadie más crea avisos a la vez).
test.beforeEach(async () => {
  await borrarAvisos();
});

test.afterAll(async () => {
  if (!db) return;
  await borrarAvisos();
  await limpiarAnuncios(db, creados);
  await db.close();
});

// ---------------------------------------------------------------- datos

async function borrarAvisos() {
  await db.query('DELETE FROM public.avisos WHERE centro_id = ANY($1::uuid[])', [[centros.a.id, centros.b.id]]);
}

// Un anuncio de A con el título A1 (36 caracteres: el texto del aviso lo lleva entero).
async function anuncioDeA() {
  const id = await insertarAnuncio(db, { centro_id: centros.a.id });
  creados.push(id);
  return id;
}

// B abre la conversación con el primer texto y envía los demás, todo por la API. Devuelve el id de la conversación.
async function bEscribe(request, cuentas, anuncioId, [primero, ...resto]) {
  const token = await tokenDe(request, cuentas.centroB, cuentas.password);
  const res = await crearConversacion(request, token, { anuncio_id: anuncioId, texto: primero });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()).conversacion;
  for (const texto of resto) expect((await enviarMensaje(request, token, id, texto)).status()).toBe(201);
  return { id, token };
}

async function avisosDe(centro, conversacionId) {
  const { rows } = await db.query(
    `SELECT tipo, contador, texto, enlace, referencia_id, leido_en FROM public.avisos
     WHERE centro_id = $1 AND ($2::uuid IS NULL OR referencia_id = $2) ORDER BY creado_en`,
    [centro.id, conversacionId ?? null],
  );
  return rows;
}

function escrito(remitente) {
  return `${remitente} te ha escrito sobre «${A1.titulo}».`;
}

function enviados(remitente, n) {
  return `${remitente} te ha enviado ${n} mensajes sobre «${A1.titulo}».`;
}

// ---------------------------------------------------------------- piezas de la web (US-116)

function campana(page) {
  return page.getByRole('banner').getByRole('button', { name: /^Avisos \(\d+ sin leer\)$/ });
}

// La insignia es el número dentro de la campana; sin no leídos no hay insignia (US-116 CA1).
async function esperarInsignia(page, n) {
  const boton = campana(page);
  await expect(boton).toHaveAccessibleName(`Avisos (${n} sin leer)`);
  if (n === 0) await expect(boton.getByText(/^\d+\+?$/)).toHaveCount(0);
  else await expect(boton.getByText(String(n), { exact: true })).toBeVisible();
}

// El panel de la campana es una `section` con el título «Avisos» (T116-3).
async function abrirPanel(page) {
  await campana(page).click();
  const panel = page.getByRole('banner').getByRole('region', { name: 'Avisos', exact: true });
  await expect(panel.getByRole('status')).toHaveCount(0);
  return panel;
}

// Filas del panel con ese texto, de la más reciente a la más antigua.
function filasDeAviso(panel, texto) {
  return panel.getByRole('listitem').filter({ has: panel.page().getByText(texto, { exact: true }) });
}

// ---------------------------------------------------------------- E2E

test('US-47 · E2E-1 · B escribe a A: insignia «1» y «… te ha escrito sobre «…».»; al pulsarlo, la conversación y sin insignia (CA1, CA2, CA5, CA6)', async ({ page, request, cuentas }) => {
  const anuncio = await anuncioDeA();
  const conversacion = await bEscribe(request, cuentas, anuncio, [PREGUNTA]);

  // 1) A entra: la campana cuenta el aviso y el panel lo enseña sin leer (CA2).
  await entrar(page, cuentas.centroA, cuentas.password);
  await esperarInsignia(page, 1);
  const panel = await abrirPanel(page);
  const fila = filasDeAviso(panel, escrito(centros.b.nombre));
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText(SIN_LEER);

  // 2) Al pulsarlo va a /mensajes/{id} (CA5), con el mensaje de B, y la insignia desaparece.
  await fila.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/mensajes/${conversacion.id}$`));
  await expect(page.getByRole('main').getByText(PREGUNTA, { exact: true })).toBeVisible();
  await esperarInsignia(page, 0);
  // La insignia baja al pulsar, sin esperar a la API (US-116 CA7): la lectura en la BD se espera con reintento.
  await expect.poll(async () => (await avisosDe(centros.a, conversacion.id)).map((aviso) => aviso.leido_en !== null))
    .toEqual([true]);

  // 3) CA1: B, que ha escrito, no tiene ningún aviso.
  expect(await avisosDe(centros.b)).toEqual([]);
});

test('US-47 · E2E-2 · B envía 3 mensajes seguidos: insignia «1» y «… te ha enviado 3 mensajes sobre «…».»; en la BD, una fila con contador 3 (CA3, CA8)', async ({ page, request, cuentas }) => {
  const anuncio = await anuncioDeA();
  const conversacion = await bEscribe(request, cuentas, anuncio, [PREGUNTA, SEGUNDO, TERCERO]);

  // CA3: la campana no sube por cada mensaje y el panel enseña un solo aviso, con el número de mensajes.
  await entrar(page, cuentas.centroA, cuentas.password);
  await esperarInsignia(page, 1);
  const panel = await abrirPanel(page);
  await expect(filasDeAviso(panel, enviados(centros.b.nombre, 3))).toHaveCount(1);
  await expect(panel.getByText(escrito(centros.b.nombre), { exact: true })).toHaveCount(0);

  const avisos = await avisosDe(centros.a, conversacion.id);
  expect(avisos).toHaveLength(1);
  expect(avisos[0]).toMatchObject({ tipo: 'mensaje_nuevo', contador: 3, leido_en: null });
});

test('US-47 · E2E-3 · A abre la conversación desde «Mensajes», sin pulsar el aviso: queda leído y la insignia se va sin salir; B escribe otra vez y hay un aviso nuevo con contador 1 (CA3, CA6)', async ({ page, request, cuentas }) => {
  const anuncio = await anuncioDeA();
  const conversacion = await bEscribe(request, cuentas, anuncio, [PREGUNTA]);

  // 1) A entra y va a «Mensajes» sin tocar la campana.
  await entrar(page, cuentas.centroA, cuentas.password);
  await esperarInsignia(page, 1);
  await page.getByRole('banner').getByRole('link', { name: /^Mensajes/ }).click();
  await expect(page).toHaveURL(/\/mensajes$/);

  // 2) CA6: abrir la conversación (la API responde con éxito) marca el aviso como leído.
  const lectura = page.waitForResponse((respuesta) => respuesta.request().method() === 'GET'
    && new URL(respuesta.url()).pathname === `/api/conversaciones/${conversacion.id}`);
  await page.getByRole('main').getByRole('listitem')
    .filter({ hasText: A1.titulo }).filter({ hasText: centros.b.nombre })
    .getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/mensajes/${conversacion.id}$`));
  expect((await lectura).status()).toBe(200);
  await expect(page.getByRole('main').getByText(PREGUNTA, { exact: true })).toBeVisible();

  // Sin salir de la conversación, la insignia desaparece: la campana vuelve a contar al quedar leída (T47-2, CA6),
  // no por el siguiente cambio de ruta (US-116 CA2).
  await esperarInsignia(page, 0);
  await expect(page).toHaveURL(new RegExp(`/mensajes/${conversacion.id}$`));

  // 3) CA3: A vuelve a «Mensajes» (si siguiera en la conversación, la recarga la volvería a leer) y B escribe otra vez.
  // El aviso leído no se reutiliza: hay uno nuevo, sin leer y en singular.
  await page.getByRole('link', { name: '← Mensajes' }).click();
  await expect(page).toHaveURL(/\/mensajes$/);
  expect((await enviarMensaje(request, conversacion.token, conversacion.id, OTRA_VEZ)).status()).toBe(201);
  await page.reload();
  await esperarInsignia(page, 1);
  const filas = filasDeAviso(await abrirPanel(page), escrito(centros.b.nombre));
  await expect(filas).toHaveCount(2);
  await expect(filas.first()).toContainText(SIN_LEER);
  await expect(filas.last()).not.toContainText(SIN_LEER);

  const [leido, nuevo] = await avisosDe(centros.a, conversacion.id);
  expect(leido).toMatchObject({ contador: 1 });
  expect(leido.leido_en).not.toBeNull();
  expect(nuevo).toMatchObject({ tipo: 'mensaje_nuevo', contador: 1, leido_en: null });
});
