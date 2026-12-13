// T25-3 · E2E de US-25 (guardar anuncios en favoritos): E2E-1 a E2E-5 de la especificación.
// Casos: docs/especificacion/E04-busqueda-y-exploracion.md (US-25, E2E-1 a E2E-5, CA1-CA18).
// A publica y B guarda. Cada caso crea sus anuncios copiando una fila de la semilla y empieza con B sin favoritos.
// Ya cubierto en otros niveles, así que aquí no se repite (criterios de coherencia del S3):
// - backend/test/favoritos-api.test.js y favoritos-repositorio.test.js (T25-1): 401/403/405/503, límite de 500 con el
//   bloqueo del centro (CA11), página inválida, orden y paginación (CA6), `disponible` por estado (CA7) y `es_favorito`.
// - supabase/tests/favoritos.sql (T25-1): clave primaria, FK con cascada, borrado al retirar (CA7, CA17) y RLS (CA18).
// Aquí va lo que solo se ve en la pantalla o con la base real: los E2E-n, la idempotencia contra PostgreSQL (CA13) y
// que un centro no ve los favoritos de otro por la API real (CA18).
import { test, expect, entrar } from '../fixtures.js';
import { createDatabase } from '../../backend/src/database.js';
import { loadTestEnvironment } from '../environment.js';
import { insertarAnuncio, tokenDe } from '../catalogo.js';

const BALONES = {
  titulo: 'Balones de fútbol talla 5',
  categoria: 'balones',
  deporte: 'futbol',
  unidades_disponibles: 12,
  modalidad: 'venta',
  precio_unitario_centimos: 1250,
};

const TEXTOS = {
  guardar: 'Guardar en favoritos',
  quitar: 'Quitar de favoritos',
  guardado: 'Guardado en favoritos.',
  quitado: 'Quitado de favoritos.',
  errorAccion: 'No se ha podido completar la acción. Inténtalo de nuevo.',
  titulo: 'Mis favoritos',
  noDisponible: 'Ya no está disponible',
  vacio: 'Todavía no has guardado ningún anuncio. Pulsa el corazón de un anuncio del catálogo para guardarlo aquí.',
  irAlCatalogo: 'Ir al catálogo',
  propio: 'No puedes guardar tus propios anuncios.',
};

let db;
let centros;
const creados = [];

test.beforeAll(async ({ cuentas }) => {
  db = createDatabase({ environment: loadTestEnvironment() });
  centros = { a: await centro(cuentas.centroA), b: await centro(cuentas.centroB) };
});

// Cada caso parte de B sin favoritos, para que «/favoritos» solo tenga lo que crea el caso.
test.beforeEach(async () => {
  await db.query('DELETE FROM public.favoritos WHERE centro_id = ANY($1::uuid[])', [[centros.a.id, centros.b.id]]);
});

// Cada caso retira sus anuncios al acabar. Todos se llaman igual (BALONES.titulo) y la tarjeta se busca por el título:
// si se quedaran activos hasta el final, en E2E-5 habría cinco tarjetas iguales en el catálogo (hallazgo del 2/12).
test.afterEach(async () => {
  if (creados.length === 0) return;
  await db.query(
    "UPDATE public.anuncios SET estado = 'retirado', retirado_en = now(), entregado_en = NULL WHERE id = ANY($1::uuid[])",
    [creados.splice(0)],
  );
});

test.afterAll(async () => {
  if (!db) return;
  if (centros) {
    await db.query('DELETE FROM public.favoritos WHERE centro_id = ANY($1::uuid[])', [[centros.a.id, centros.b.id]]);
  }
  await db.close();
});

// ---------------------------------------------------------------- utilidades

async function centro(email) {
  const { rows } = await db.query('SELECT id, nombre FROM public.centros WHERE email = $1', [email]);
  expect(rows).toHaveLength(1);
  return rows[0];
}

// Anuncio de A, activo y publicado ahora: así sale el primero de la primera página del catálogo.
async function nuevoAnuncio(cambios = {}) {
  const ahora = new Date().toISOString();
  const id = await insertarAnuncio(db, { ...BALONES, publicado_en: ahora, creado_en: ahora, actualizado_en: ahora, ...cambios });
  creados.push(id);
  return id;
}

async function cambiarEstado(id, estado) {
  await db.query('UPDATE public.anuncios SET estado = $2, actualizado_en = now() WHERE id = $1', [id, estado]);
}

async function favoritosDe(centroId) {
  const { rows } = await db.query(
    'SELECT anuncio_id FROM public.favoritos WHERE centro_id = $1 ORDER BY creado_en DESC',
    [centroId],
  );
  return rows.map((fila) => fila.anuncio_id);
}

function conToken(token) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

function guardarPorApi(request, token, anuncioId) {
  return request.put(`/api/favoritos/${anuncioId}`, conToken(token));
}

async function esperarError(res, status, code, message) {
  expect(res.status()).toBe(status);
  const { error } = await res.json();
  expect(error.code).toBe(code);
  if (message) expect(error.message).toBe(message);
}

// Cada tarjeta va en un <li> de la rejilla (la misma de US-96). El corazón puede ir dentro o al lado del enlace.
function tarjeta(page, titulo) {
  return page.getByRole('main').getByRole('listitem').filter({ hasText: titulo });
}

// Solo las tarjetas de anuncio (las que tienen corazón), no otros <li> de la página como la paginación.
function tarjetasConCorazon(page) {
  return page.getByRole('main').getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: /^(Guardar en|Quitar de) favoritos$/ }) });
}

function corazon(ambito, nombre) {
  return ambito.getByRole('button', { name: nombre, exact: true });
}

async function irAFavoritosDesdeElMenu(page) {
  await page.getByRole('button', { name: new RegExp(centros.b.nombre) }).click();
  await page.getByRole('menuitem', { name: 'Favoritos', exact: true })
    .or(page.getByRole('link', { name: 'Favoritos', exact: true }))
    .click();
  await expect(page).toHaveURL('/favoritos');
  await expect(page.getByRole('heading', { level: 1, name: TEXTOS.titulo })).toBeVisible();
}

// ---------------------------------------------------------------- E2E

test('US-25 · E2E-1 · B guarda un anuncio con el corazón y lo ve en «Favoritos» (CA1, CA3, CA4, CA6, CA16)', async ({ page, cuentas }) => {
  const id = await nuevoAnuncio();
  await entrar(page, cuentas.centroB, cuentas.password);
  await page.goto('/catalogo');

  const enCatalogo = tarjeta(page, BALONES.titulo);
  await expect(corazon(enCatalogo, TEXTOS.guardar)).toBeVisible();
  await corazon(enCatalogo, TEXTOS.guardar).click();

  // CA1: el corazón se llena y sale el aviso verde. CA3: no se abre el detalle.
  await expect(corazon(enCatalogo, TEXTOS.quitar)).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: TEXTOS.guardado })).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo/);
  await expect.poll(() => favoritosDe(centros.b.id)).toEqual([id]);

  // CA4 y CA16: al volver a cargar, el catálogo y el detalle lo traen lleno (`es_favorito` de la API).
  await page.reload();
  await expect(corazon(tarjeta(page, BALONES.titulo), TEXTOS.quitar)).toBeVisible();
  await page.goto(`/anuncios/${id}`);
  await expect(corazon(page.getByRole('main'), TEXTOS.quitar)).toBeVisible();

  // Menú del centro → «Favoritos»: una tarjeta, con el corazón lleno (CA4) y enlace al detalle (CA7, activo).
  await irAFavoritosDesdeElMenu(page);
  const enFavoritos = tarjeta(page, BALONES.titulo);
  await expect(tarjetasConCorazon(page)).toHaveCount(1);
  await expect(corazon(enFavoritos, TEXTOS.quitar)).toBeVisible();
  await expect(enFavoritos.getByRole('link', { name: new RegExp(BALONES.titulo) })).toHaveAttribute('href', `/anuncios/${id}`);
});

test('US-25 · E2E-2 · un favorito pausado sale en gris y sin enlace, y vuelve a la normalidad al reactivarlo (CA7, CA8, CA9)', async ({ page, request, cuentas }) => {
  const id = await nuevoAnuncio();
  const tokenB = await tokenDe(request, cuentas.centroB, cuentas.password);
  expect((await guardarPorApi(request, tokenB, id)).status()).toBe(204);

  // A lo pausa (la pantalla de A no es lo que se prueba: se cambia en la base).
  await cambiarEstado(id, 'pausado');
  await entrar(page, cuentas.centroB, cuentas.password);
  await page.goto('/favoritos');
  await expect(page.getByRole('heading', { level: 1, name: TEXTOS.titulo })).toBeVisible();

  const pausado = tarjeta(page, BALONES.titulo);
  await expect(pausado.getByText(TEXTOS.noDisponible, { exact: true })).toBeVisible();
  await expect(pausado.getByRole('link')).toHaveCount(0);
  await expect(corazon(pausado, TEXTOS.quitar)).toBeVisible();
  // Pulsar la tarjeta no lleva a ningún sitio.
  await pausado.getByText(BALONES.titulo).click();
  await expect(page).toHaveURL('/favoritos');

  // A lo reactiva: vuelve a verse normal y a enlazar al detalle (CA9).
  await cambiarEstado(id, 'activo');
  await page.reload();
  const activo = tarjeta(page, BALONES.titulo);
  await expect(activo.getByText(TEXTOS.noDisponible, { exact: true })).toHaveCount(0);
  await expect(activo.getByRole('link', { name: new RegExp(BALONES.titulo) })).toHaveAttribute('href', `/anuncios/${id}`);
  expect(await favoritosDe(centros.b.id)).toEqual([id]);
});

test('US-25 · E2E-3 · B quita el favorito desde «/favoritos» y queda la pantalla vacía (CA1, CA12)', async ({ page, request, cuentas }) => {
  const id = await nuevoAnuncio();
  const tokenB = await tokenDe(request, cuentas.centroB, cuentas.password);
  expect((await guardarPorApi(request, tokenB, id)).status()).toBe(204);

  await entrar(page, cuentas.centroB, cuentas.password);
  await page.goto('/favoritos');
  await corazon(tarjeta(page, BALONES.titulo), TEXTOS.quitar).click();

  await expect(page.getByRole('status').filter({ hasText: TEXTOS.quitado })).toBeVisible();
  await expect(tarjeta(page, BALONES.titulo)).toHaveCount(0);
  await expect(page.getByText(TEXTOS.vacio, { exact: true })).toBeVisible();
  await expect.poll(() => favoritosDe(centros.b.id)).toEqual([]);

  await page.getByRole('link', { name: TEXTOS.irAlCatalogo, exact: true })
    .or(page.getByRole('button', { name: TEXTOS.irAlCatalogo, exact: true }))
    .click();
  await expect(page).toHaveURL(/\/catalogo/);
});

test('US-25 · E2E-4 · API: propio → 400, retirado → 404; idempotencia y favoritos de cada centro (CA5, CA13, CA14, CA18)', async ({ page, request, cuentas }) => {
  const id = await nuevoAnuncio();
  const retirado = await nuevoAnuncio({ titulo: 'Conos de entrenamiento retirados', estado: 'retirado' });
  const tokenA = await tokenDe(request, cuentas.centroA, cuentas.password);
  const tokenB = await tokenDe(request, cuentas.centroB, cuentas.password);

  // CA14: anuncio propio → 400 ANUNCIO_PROPIO; retirado → 404 NO_ENCONTRADO. No se guarda nada.
  await esperarError(await guardarPorApi(request, tokenA, id), 400, 'ANUNCIO_PROPIO', TEXTOS.propio);
  await esperarError(await guardarPorApi(request, tokenB, retirado), 404, 'NO_ENCONTRADO');
  expect(await favoritosDe(centros.a.id)).toEqual([]);
  expect(await favoritosDe(centros.b.id)).toEqual([]);

  // CA13 contra PostgreSQL: guardar dos veces → 204 y una sola fila; quitar dos veces → 204 y ninguna.
  expect((await guardarPorApi(request, tokenB, id)).status()).toBe(204);
  expect((await guardarPorApi(request, tokenB, id)).status()).toBe(204);
  expect(await favoritosDe(centros.b.id)).toEqual([id]);

  // CA18: A no ve los favoritos de B en su lista.
  const deA = await request.get('/api/favoritos', conToken(tokenA));
  expect(deA.status()).toBe(200);
  expect((await deA.json()).anuncios.map((anuncio) => anuncio.id)).not.toContain(id);

  for (let vez = 0; vez < 2; vez += 1) {
    expect((await request.delete(`/api/favoritos/${id}`, conToken(tokenB))).status()).toBe(204);
  }
  expect(await favoritosDe(centros.b.id)).toEqual([]);

  // CA5: A no ve el corazón en su propio anuncio.
  await entrar(page, cuentas.centroA, cuentas.password);
  await page.goto(`/anuncios/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: BALONES.titulo })).toBeVisible();
  await expect(corazon(page, TEXTOS.guardar)).toHaveCount(0);
  await expect(corazon(page, TEXTOS.quitar)).toHaveCount(0);
});

test('US-25 · E2E-5 · con la API caída, el corazón vuelve a vacío y sale el aviso rojo (CA2)', async ({ page, cuentas }) => {
  const id = await nuevoAnuncio();
  await entrar(page, cuentas.centroB, cuentas.password);
  await page.route(`**/api/favoritos/${id}`, (route) => route.abort('failed'));
  await page.goto('/catalogo');

  const enCatalogo = tarjeta(page, BALONES.titulo);
  await corazon(enCatalogo, TEXTOS.guardar).click();

  await expect(page.getByRole('alert').filter({ hasText: TEXTOS.errorAccion })).toBeVisible();
  await expect(corazon(enCatalogo, TEXTOS.guardar)).toBeVisible();
  await expect(corazon(enCatalogo, TEXTOS.quitar)).toHaveCount(0);
  expect(await favoritosDe(centros.b.id)).toEqual([]);
});
