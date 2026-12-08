// T77-3 · E2E de US-77 (responder los mensajes de mis anuncios): E2E-1 a E2E-4 de la especificación.
// Casos: docs/especificacion/E05-comunicacion.md (US-77, E2E-1 a E2E-4, CA1-CA12).
// A vende y B pregunta. Cada caso crea su anuncio (con un título propio, para no confundir filas de
// /mis-anuncios) y sus conversaciones en la BD; al acabar se borran las conversaciones y se retiran los anuncios.
// Ya cubierto en otros niveles, así que aquí no se repite (criterios de coherencia del S3):
// - backend/test/conversaciones-anuncio.test.js (T77-1): contrato de la lista y de /leida, 401/403/405/503, ids
//   inválidos, resumen de 80 caracteres (CA11), un mensaje propio no oculta los ajenos sin leer (CA7).
// - us-28-escribir-al-centro.spec.js: reglas del envío (US-77 CA5 = US-28 CA7-CA15 y CA25), `ANUNCIO_PROPIO`
//   (CA12) y, con el anuncio retirado, que el vendedor sigue respondiendo por la API y la banda del comprador.
// - us-18-mis-anuncios.spec.js: los campos `num_conversaciones` y `conversaciones_sin_leer` del resumen (CA10).
// CA13 (centro eliminado, US-11) y CA14 (equipo, US-08) no entran en este sprint.
import { test, expect, entrar } from '../fixtures.js';
import { createDatabase } from '../../backend/src/database.js';
import { loadTestEnvironment } from '../environment.js';
import {
  A1, boton, cambiarEstado, campoMensaje, datosCentro, esperarError, insertarAnuncio, insertarConversacion, lado,
  limpiarAnuncios, mensajesDe, tokenDe,
} from '../conversaciones.js';
import { cambiarDeCuenta } from '../pedidos.js';

const PREGUNTA = 'Hola, ¿los balones tienen la presión correcta? ¿Podemos recogerlos el sábado por la mañana?';
const RESPUESTA = 'Sí, están revisados. El sábado de 10 a 13 h.';
const OTRA = 'Buenas, ¿hacéis envío a Tarragona?';
const BANDA_RETIRADO = 'El vendedor ha retirado este anuncio.';
const NO_EXISTE = 'Este anuncio no existe.';

let db;
let centros;
const creados = [];

test.beforeAll(async ({ cuentas }) => {
  db = createDatabase({ environment: loadTestEnvironment() });
  centros = {
    a: await datosCentro(db, cuentas.centroA),
    b: await datosCentro(db, cuentas.centroB),
    otro: await datosCentro(db, cuentas.sinConfirmar),
  };
});

test.afterAll(async () => {
  if (!db) return;
  await limpiarAnuncios(db, creados);
  await db.close();
});

// ---------------------------------------------------------------- utilidades

async function nuevoAnuncio(titulo) {
  const id = await insertarAnuncio(db, { centro_id: centros.a.id, titulo });
  creados.push(id);
  return id;
}

function conversacion(anuncioId, comprador, texto) {
  return insertarConversacion(db, {
    anuncioId, comprador, vendedor: centros.a, mensajes: [{ autor: comprador, texto }],
  });
}

// CA11: el resumen son los primeros 80 caracteres con «…» si es más largo (el corte exacto lo prueba T77-1).
function resumen(texto) {
  const letras = [...texto];
  return letras.length > 80 ? `${letras.slice(0, 80).join('')}…` : texto;
}

function filaDeMisAnuncios(page, titulo) {
  return page.getByRole('main').getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: titulo, exact: true }) });
}

function filasDeConversaciones(page) {
  return page.getByRole('main').getByRole('list').getByRole('listitem');
}

async function abrirConversaciones(page, titulo) {
  await expect(page).toHaveURL(/\/mis-anuncios\/[^/]+\/conversaciones$/);
  await expect(page.getByRole('heading', { level: 1, name: `Conversaciones sobre ${titulo}` })).toBeVisible();
}

// Abre /mensajes/:id y espera a que la web marque la conversación como leída (CA7: POST /leida → 204).
async function abrirConversacionYMarcarLeida(page, conversacionId, accion) {
  const leida = page.waitForResponse((respuesta) => respuesta.request().method() === 'POST'
    && new URL(respuesta.url()).pathname === `/api/conversaciones/${conversacionId}/leida`);
  await accion();
  expect((await leida).status()).toBe(204);
  await expect(page.getByRole('heading', { name: 'Conversación' })).toBeVisible();
}

// ---------------------------------------------------------------- E2E

test('US-77 · E2E-1 · el vendedor llega desde «Mis anuncios» y responde (CA1, CA2, CA4, CA5)', async ({ page, cuentas }) => {
  const titulo = `${A1.titulo} · US-77 E2E-1`;
  const a1 = await nuevoAnuncio(titulo);
  const c1 = await conversacion(a1, centros.b, PREGUNTA);

  // 1) /mis-anuncios: «● 1 conversación» (sin leer), enlazado a la lista de conversaciones del anuncio.
  await entrar(page, cuentas.centroA, cuentas.password);
  await page.getByRole('link', { name: 'Mis anuncios', exact: true }).click();
  const fila = filaDeMisAnuncios(page, titulo);
  const enlace = fila.getByRole('link', { name: /^1 conversación/ });
  await expect(enlace).toHaveText('● 1 conversación');
  await expect(enlace).toHaveAccessibleName('1 conversación. Hay mensajes sin leer.');

  // 2) La lista: una fila con el centro de B y el resumen de su mensaje.
  await enlace.click();
  await abrirConversaciones(page, titulo);
  await expect(filasDeConversaciones(page)).toHaveCount(1);
  const deB = filasDeConversaciones(page).first();
  await expect(deB).toContainText(centros.b.nombre);
  await expect(deB).toContainText(resumen(PREGUNTA));

  // 3) La abre (CA2) y responde con el mismo cuadro de US-28 (CA5): la pregunta a la izquierda y la respuesta a
  //    la derecha (CA4).
  await abrirConversacionYMarcarLeida(page, c1, () => deB.getByRole('link').click());
  await expect(page).toHaveURL(`/mensajes/${c1}`);
  expect(await lado(page, PREGUNTA)).toBe('izquierda');
  await campoMensaje(page).fill(RESPUESTA);
  const envio = page.waitForResponse((respuesta) => respuesta.request().method() === 'POST'
    && new URL(respuesta.url()).pathname === `/api/conversaciones/${c1}/mensajes`);
  await boton(page, 'Enviar').click();
  const respuesta = await envio;
  expect(respuesta.status()).toBe(201);
  // La respuesta del envío ya dice que el mensaje es mío; la web lo pinta con ella, sin recargar (US-28 CA12).
  expect((await respuesta.json()).mensaje).toMatchObject({ texto: RESPUESTA, es_mio: true });
  await expect(page.getByText(RESPUESTA, { exact: true })).toBeVisible();
  await expect(page.locator('li.mensaje').filter({ hasText: RESPUESTA })).toHaveClass(/mensaje-mio/);
  expect(await lado(page, RESPUESTA)).toBe('derecha');

  // 4) BD: dos mensajes en C1, el segundo de A.
  const mensajes = await mensajesDe(db, c1);
  expect(mensajes.map((mensaje) => [mensaje.centro_autor_id, mensaje.texto])).toEqual([
    [centros.b.id, PREGUNTA], [centros.a.id, RESPUESTA],
  ]);

  // 5) B abre la conversación y ve la respuesta a la izquierda.
  await cambiarDeCuenta(page, entrar, cuentas.centroB, cuentas.password);
  await page.goto(`/mensajes/${c1}`);
  await expect(page.getByText(RESPUESTA, { exact: true })).toBeVisible();
  expect(await lado(page, RESPUESTA)).toBe('izquierda');
});

test('US-77 · E2E-2 · al abrirla queda leída y, al responder, sube la primera (CA6, CA7)', async ({ page, cuentas }) => {
  const titulo = `${A1.titulo} · US-77 E2E-2`;
  const a1 = await nuevoAnuncio(titulo);
  const c1 = await conversacion(a1, centros.b, PREGUNTA);
  // Después escribe otro centro: su conversación es la más reciente y va primera.
  await conversacion(a1, centros.otro, OTRA);

  await entrar(page, cuentas.centroA, cuentas.password);
  await page.goto(`/mis-anuncios/${a1}/conversaciones`);
  await abrirConversaciones(page, titulo);
  await expect(filasDeConversaciones(page)).toHaveCount(2);
  await expect(filasDeConversaciones(page).nth(0)).toContainText(centros.otro.nombre);
  await expect(filasDeConversaciones(page).nth(1)).toContainText(centros.b.nombre);
  // Las dos sin leer: punto azul en cada una.
  await expect(page.getByRole('main').locator('.fila-conversacion.sin-leer')).toHaveCount(2);

  // Abre la de B (se marca como leída) y responde.
  await abrirConversacionYMarcarLeida(page, c1, () => filasDeConversaciones(page).nth(1).getByRole('link').click());
  await campoMensaje(page).fill(RESPUESTA);
  await boton(page, 'Enviar').click();
  await expect(page.getByText(RESPUESTA, { exact: true })).toBeVisible();

  // De vuelta a la lista: la de B sube la primera (CA6), sin punto y con «Tú: » (CA7); la del otro sigue sin leer.
  await page.goto(`/mis-anuncios/${a1}/conversaciones`);
  await abrirConversaciones(page, titulo);
  const [primera, segunda] = [filasDeConversaciones(page).nth(0), filasDeConversaciones(page).nth(1)];
  await expect(primera).toContainText(centros.b.nombre);
  await expect(primera).toContainText(`Tú: ${RESPUESTA}`);
  await expect(primera.locator('.punto-sin-leer')).toHaveCount(0);
  await expect(segunda).toContainText(centros.otro.nombre);
  await expect(segunda.locator('.punto-sin-leer')).toHaveCount(1);

  // En «Mis anuncios» sigue el punto azul, porque queda una sin leer (CA1 y CA10).
  await page.goto('/mis-anuncios');
  await expect(filaDeMisAnuncios(page, titulo).getByRole('link', { name: /^2 conversaciones/ }))
    .toHaveAccessibleName('2 conversaciones. Hay mensajes sin leer.');
});

test('US-77 · E2E-3 · otro centro: la API responde 404 y la pantalla «Este anuncio no existe.» (CA3, CA9)', async ({ page, request, cuentas }) => {
  const a1 = await nuevoAnuncio(`${A1.titulo} · US-77 E2E-3`);
  await conversacion(a1, centros.b, PREGUNTA);
  const tokenB = await tokenDe(request, cuentas.centroB, cuentas.password);

  // B es el comprador, no el dueño del anuncio: no puede listar sus conversaciones.
  const res = await request.get(`/api/anuncios/${a1}/conversaciones`, { headers: { Authorization: `Bearer ${tokenB}` } });
  await esperarError(res, 404, 'NO_ENCONTRADO');

  await entrar(page, cuentas.centroB, cuentas.password);
  await page.goto(`/mis-anuncios/${a1}/conversaciones`);
  await expect(page.getByRole('heading', { level: 1, name: NO_EXISTE })).toBeVisible();
  await expect(page.getByRole('main').getByRole('list')).toHaveCount(0);
});

test('US-77 · E2E-4 · anuncio retirado: fuera de «Mis anuncios», pero sus conversaciones siguen (CA9)', async ({ page, request, cuentas }) => {
  const titulo = `${A1.titulo} · US-77 E2E-4`;
  const a1 = await nuevoAnuncio(titulo);
  const c1 = await conversacion(a1, centros.b, PREGUNTA);
  await cambiarEstado(db, a1, 'retirado');

  // La API sigue dando la conversación al dueño aunque el anuncio esté retirado.
  const tokenA = await tokenDe(request, cuentas.centroA, cuentas.password);
  const res = await request.get(`/api/anuncios/${a1}/conversaciones`, { headers: { Authorization: `Bearer ${tokenA}` } });
  expect(res.status()).toBe(200);
  expect((await res.json()).conversaciones.map((fila) => fila.id)).toEqual([c1]);

  // En la web, el anuncio ya no está en «Mis anuncios».
  await entrar(page, cuentas.centroA, cuentas.password);
  await page.goto('/mis-anuncios');
  await expect(page.getByRole('heading', { level: 1, name: 'Mis anuncios' })).toBeVisible();
  await expect(filaDeMisAnuncios(page, titulo)).toHaveCount(0);

  // La conversación sigue abierta para el vendedor, con la banda y el cuadro para responder. Se entra por la URL:
  // la bandeja /mensajes es de US-65.
  await page.goto(`/mensajes/${c1}`);
  await expect(page.getByRole('main').getByText(BANDA_RETIRADO)).toBeVisible();
  await expect(campoMensaje(page)).toBeEditable();
});
