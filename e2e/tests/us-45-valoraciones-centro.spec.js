// T45-3 · E2E de US-45 (#452): ver la media y las valoraciones de un centro (docs/especificacion/E08-valoraciones.md).
// Papeles de la base común de E06: A («Les Corts») es el centro valorado y B («Gràcia») el que mira y el que escribe
// las valoraciones. Las valoraciones se insertan en la BD (la pantalla de valorar es de US-44, T44-3), cada una en su
// pedido recibido entre A y B: «como comprador» si B compró a A y «como vendedor» si B le vendió.
// Cada caso empieza sin valoraciones de A ni de B, para que la media y los recuentos no dependan de otros specs.
// No se repite lo que ya cubre T45-1 (#468) con dobles: la página sin resultados y el 404 de un centro inexistente o de
// un id que no es UUID. El redondeo de CA2 y el empate por id de CA7 dependen de PostgreSQL (los tests de T45-1 usan
// una BD simulada), así que van aquí contra la base real.
// El 403 EMAIL_NO_CONFIRMADO lo cubren los tests del backend: con `enable_confirmations`, el centro sin confirmar no
// obtiene token (#370). CA5 (centro eliminado) depende de US-11 y no entra en el Sprint 3.
import { test, expect, entrar } from '../fixtures.js';
import { createDatabase } from '../../backend/src/database.js';
import { loadTestEnvironment } from '../environment.js';
import { A1, autorizacion, datosCentro, insertarAnuncio, insertarPedido, retirarAnuncios, tokenDe } from '../pedidos.js';
import { anuncioConPedido, cambiarEstado, errorDe } from '../pedidos-respuesta.js';

const SIN_VALORACIONES = 'Sin valoraciones';
const PAGINA_INVALIDA = 'La página debe ser un número mayor que 0.';
const SCRIPT = '<script>alert(1)</script>';

let db;
let centros;
const creados = [];

test.beforeAll(async ({ cuentas }) => {
  db = createDatabase({ environment: loadTestEnvironment() });
  centros = {
    a: await usuarioDe(await datosCentro(db, cuentas.centroA)),
    b: await usuarioDe(await datosCentro(db, cuentas.centroB)),
  };
});

test.beforeEach(async () => {
  await borrarValoraciones();
});

test.afterAll(async () => {
  if (!db) return;
  // Las valoraciones apuntan a los pedidos: se borran antes de que retirarAnuncios borre los pedidos.
  await borrarValoraciones();
  await retirarAnuncios(db, creados);
  await db.close();
});

// ---------------------------------------------------------------- utilidades

async function usuarioDe(centro) {
  const { rows: [{ usuario_id: usuarioId }] } = await db.query('SELECT usuario_id FROM public.centros WHERE id = $1', [centro.id]);
  return { ...centro, usuarioId };
}

async function borrarValoraciones() {
  if (!centros) return;
  await db.query(
    'DELETE FROM public.valoraciones WHERE centro_valorado_id = ANY($1::uuid[]) OR centro_autor_id = ANY($1::uuid[])',
    [[centros.a.id, centros.b.id]],
  );
}

// Valoraciones que B deja a A, de la más antigua a la más reciente (`hace` minutos). Cada una en su pedido recibido:
// con `rol: 'comprador'`, B compró a A; con `rol: 'vendedor'`, A compró a B.
async function valoracionesParaA(lista) {
  for (const [i, { puntuacion, comentario = null, rol = 'comprador' }] of lista.entries()) {
    const vendedor = rol === 'comprador' ? centros.a : centros.b;
    const comprador = rol === 'comprador' ? centros.b : centros.a;
    const titulo = `${A1.titulo} · QA US-45 ${crypto.randomUUID().slice(0, 8)}`;
    const { id } = await anuncioConPedido(db, creados, { vendedor, comprador, anuncio: { ...A1, titulo }, unidades: 1 });
    await cambiarEstado(db, id, 'aceptado');
    await db.query(
      "UPDATE public.pedidos SET estado = 'recibido', recibido_en = now() - interval '2 days', actualizado_en = now() WHERE id = $1",
      [id],
    );
    await db.query(
      `INSERT INTO public.valoraciones
         (pedido_id, centro_autor_id, centro_valorado_id, autor_usuario_id, rol_autor, puntuacion, comentario, creada_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now() - make_interval(mins => $8))`,
      [id, centros.b.id, centros.a.id, centros.b.usuarioId, rol, puntuacion, comentario, lista.length - i],
    );
  }
}

// Muchas valoraciones de B a A de una vez (solo API): un anuncio de A con un pedido recibido por valoración.
// `creadaEn`: expresión SQL común a todas (para el empate de CA7).
async function valoracionesEnBloque(puntuaciones, creadaEn = 'now()') {
  const anuncioId = await anuncioDe(centros.a);
  const pedidos = [];
  // Se insertan ya recibidos: solo puede haber un pedido pendiente por anuncio y comprador.
  const ahora = new Date().toISOString();
  for (const puntuacion of puntuaciones) {
    const id = await insertarPedido(db, {
      anuncioId, compradorId: centros.b.id, vendedorId: centros.a.id, unidades: 1,
      estado: 'recibido', respondido_en: ahora, recibido_en: ahora, actualizado_en: ahora,
    });
    pedidos.push({ id, puntuacion });
  }
  await db.query(
    `INSERT INTO public.valoraciones
       (pedido_id, centro_autor_id, centro_valorado_id, autor_usuario_id, rol_autor, puntuacion, creada_en)
     SELECT p.id, $2, $3, $4, 'comprador', p.puntuacion, ${creadaEn}
       FROM jsonb_to_recordset($1::jsonb) AS p(id uuid, puntuacion int)`,
    [JSON.stringify(pedidos), centros.b.id, centros.a.id, centros.b.usuarioId],
  );
}

// Un anuncio activo de `centro`, para ver «Ofrecido por» en su detalle.
async function anuncioDe(centro) {
  const id = await insertarAnuncio(db, { centro_id: centro.id, titulo: `${A1.titulo} · QA US-45 detalle` });
  creados.push(id);
  return id;
}

function valoracionesApi(request, token, centroId, pagina = 1) {
  return request.get(`/api/centros/${centroId}/valoraciones?pagina=${pagina}`, { headers: autorizacion(token) });
}

const seccion = (page) => page.getByRole('main').getByRole('region', { name: 'Valoraciones' });
// Las valoraciones de la lista son las filas con estrellas; las del reparto no las tienen.
const filas = (page) => seccion(page).getByRole('listitem').filter({ has: page.getByRole('img', { name: /de 5 estrellas$/ }) });
const reparto = (page) => seccion(page).getByRole('list', { name: 'Reparto por estrellas' }).getByRole('listitem');

async function verPerfil(page, cuentas, centroId) {
  await entrar(page, cuentas.centroB, cuentas.password);
  await page.goto(`/centros/${centroId}`);
  await expect(seccion(page)).toBeVisible();
}

// ---------------------------------------------------------------- flujos e2e

test('US-45 · E2E-1 · «★ 4,3 (3 valoraciones)» en el anuncio lleva al resumen, el reparto y la lista (CA1, CA2, CA4, CA6, CA7)', async ({ page, cuentas }) => {
  await valoracionesParaA([
    { puntuacion: 4, comentario: 'La primera: bien.', rol: 'comprador' },
    { puntuacion: 5, comentario: 'La segunda: genial.', rol: 'vendedor' },
    { puntuacion: 4, comentario: 'La tercera: puntuales.', rol: 'comprador' },
  ]);
  const anuncioId = await anuncioDe(centros.a);

  await entrar(page, cuentas.centroB, cuentas.password);
  await page.goto(`/anuncios/${anuncioId}`);
  const resumen = page.getByRole('main').getByRole('link', { name: '4,3 (3 valoraciones)' });
  await expect(resumen).toHaveText('★ 4,3 (3 valoraciones)');
  await resumen.click();
  await expect(page).toHaveURL(new RegExp(`/centros/${centros.a.id}#valoraciones$`));

  const valoraciones = seccion(page);
  await expect(valoraciones.getByText('4,3', { exact: true })).toBeVisible();
  await expect(valoraciones.getByRole('img', { name: '4,3 de 5 estrellas' })).toBeVisible();
  await expect(valoraciones.getByText('3 valoraciones', { exact: true })).toBeVisible();
  await expect(reparto(page)).toHaveText(['5 ★ · 1', '4 ★ · 2', '3 ★ · 0', '2 ★ · 0', '1 ★ · 0']);

  // CA7: la más reciente primero; cada una con su autor (enlace a su perfil), su papel, sus estrellas y su comentario.
  await expect(filas(page)).toHaveCount(3);
  await expect(filas(page).locator('.valoracion-comentario')).toHaveText(['La tercera: puntuales.', 'La segunda: genial.', 'La primera: bien.']);
  await expect(filas(page).nth(0)).toContainText('como comprador');
  await expect(filas(page).nth(1)).toContainText('como vendedor');
  await expect(filas(page).nth(1).getByRole('img', { name: '5 de 5 estrellas' })).toBeVisible();
  await expect(filas(page).nth(0).getByRole('link', { name: centros.b.nombre })).toHaveAttribute('href', `/centros/${centros.b.id}`);
});

test('US-45 · E2E-2 · una sola valoración de 5: «5,0» y «1 valoración» (CA2, CA4)', async ({ page, cuentas }) => {
  await valoracionesParaA([{ puntuacion: 5 }]);
  await verPerfil(page, cuentas, centros.a.id);
  await expect(seccion(page).getByText('5,0', { exact: true })).toBeVisible();
  await expect(seccion(page).getByText('1 valoración', { exact: true })).toBeVisible();
  // Sin comentario: «Sin comentario» en lugar del texto.
  await expect(filas(page)).toHaveCount(1);
  await expect(filas(page).first()).toContainText('Sin comentario');
});

test('US-45 · E2E-3 · sin valoraciones: «Sin valoraciones» en el perfil y en el anuncio, y media null (CA3)', async ({ page, request, cuentas }) => {
  // B no tiene valoraciones: A mira su perfil y un anuncio suyo.
  const anuncioId = await anuncioDe(centros.b);
  await entrar(page, cuentas.centroA, cuentas.password);
  await page.goto(`/centros/${centros.b.id}`);
  await expect(seccion(page).getByText(SIN_VALORACIONES, { exact: true })).toBeVisible();
  await expect(seccion(page).getByRole('list')).toHaveCount(0);

  await page.goto(`/anuncios/${anuncioId}`);
  await expect(page.getByRole('main').getByText(SIN_VALORACIONES, { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: /valoraci/ })).toHaveCount(0);

  const token = await tokenDe(request, cuentas.centroA, cuentas.password);
  const res = await valoracionesApi(request, token, centros.b.id);
  expect(res.status()).toBe(200);
  const cuerpo = await res.json();
  expect(cuerpo.resumen).toEqual({ media: null, total: 0, reparto: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  expect(cuerpo.valoraciones).toEqual([]);
});

test('US-45 · E2E-4 · 12 valoraciones: 10 y «Siguiente», luego 2 con «Siguiente» deshabilitado; página 0 → 400 (CA8, CA12)', async ({ page, request, cuentas }) => {
  await valoracionesParaA(Array.from({ length: 12 }, (_, i) => ({ puntuacion: (i % 5) + 1, comentario: `Valoración ${i + 1}` })));
  await verPerfil(page, cuentas, centros.a.id);
  await expect(filas(page)).toHaveCount(10);
  await expect(filas(page).first()).toContainText('Valoración 12');
  const siguiente = seccion(page).getByRole('button', { name: 'Siguiente' });
  await expect(siguiente).toBeEnabled();
  await siguiente.click();
  await expect(filas(page)).toHaveCount(2);
  await expect(filas(page).locator('.valoracion-comentario')).toHaveText(['Valoración 2', 'Valoración 1']);
  await expect(siguiente).toBeDisabled();
  // CA8: el resumen y el reparto no cambian al pasar de página.
  await expect(seccion(page).getByText('12 valoraciones', { exact: true })).toBeVisible();
  await expect(reparto(page)).toHaveText(['5 ★ · 2', '4 ★ · 2', '3 ★ · 2', '2 ★ · 3', '1 ★ · 3']);

  const token = await tokenDe(request, cuentas.centroB, cuentas.password);
  const error = await errorDe(await valoracionesApi(request, token, centros.a.id, 0), 400, 'DATOS_INVALIDOS');
  expect(error.message).toBe(PAGINA_INVALIDA);
});

test('US-45 · E2E-5 · si fallan: «No se ha podido cargar.» y «Reintentar»; el comentario es texto; la API no da usuario ni pedido; sin token 401 (CA9, CA10, CA14, CA15)', async ({ page, request, cuentas }) => {
  await valoracionesParaA([{ puntuacion: 3, comentario: SCRIPT }]);
  page.on('dialog', (dialogo) => {
    throw new Error(`El comentario se ha ejecutado: ${dialogo.message()}`);
  });
  const ruta = `**/api/centros/${centros.a.id}/valoraciones**`;
  await page.route(ruta, (peticion) => peticion.abort('failed'));

  await entrar(page, cuentas.centroB, cuentas.password);
  await page.goto(`/centros/${centros.a.id}`);
  await expect(seccion(page).getByRole('alert')).toHaveText('No se ha podido cargar.');
  // CA10: el resto del perfil se sigue viendo.
  await expect(page.getByRole('heading', { level: 1, name: centros.a.nombre })).toBeVisible();

  await page.unroute(ruta);
  await seccion(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(filas(page)).toHaveCount(1);
  await expect(filas(page).locator('.valoracion-comentario')).toHaveText(SCRIPT);

  const token = await tokenDe(request, cuentas.centroB, cuentas.password);
  const res = await valoracionesApi(request, token, centros.a.id);
  expect(res.status()).toBe(200);
  const [valoracion] = (await res.json()).valoraciones;
  expect(valoracion).not.toHaveProperty('autor_usuario_id');
  expect(valoracion).not.toHaveProperty('pedido_id');
  expect(valoracion).toMatchObject({ rol_autor: 'comprador', centro_autor: { id: centros.b.id, nombre: centros.b.nombre }, respuesta: null });

  await errorDe(await valoracionesApi(request, null, centros.a.id), 401, 'NO_AUTENTICADO');
});

// ---------------------------------------------------------------- criterios que dependen de PostgreSQL

test('US-45 · CA2 y CA7 · redondeo de PostgreSQL (4,25 → 4,3; 4,24 → 4,2; 13/3 → 4,3) y empate por id', async ({ request, cuentas }) => {
  const token = await tokenDe(request, cuentas.centroB, cuentas.password);
  const resumen = async () => (await (await valoracionesApi(request, token, centros.a.id)).json()).resumen;

  // CA2: mitad hacia arriba con ROUND(numeric), no con la media en coma flotante.
  for (const [puntuaciones, media] of [
    [[5, 5, 4, 3], 4.3], // 17/4 = 4,25
    [[...Array(6).fill(5), ...Array(19).fill(4)], 4.2], // 106/25 = 4,24
    [[5, 4, 4], 4.3], // 13/3 = 4,333…
  ]) {
    await borrarValoraciones();
    await valoracionesEnBloque(puntuaciones);
    expect(await resumen(), puntuaciones.join(',')).toMatchObject({ media, total: puntuaciones.length });
  }

  // CA7: con la misma fecha, de menor a mayor id.
  await borrarValoraciones();
  await valoracionesEnBloque([3, 4, 5], "timestamptz '2026-12-01 10:00:00+00'");
  const { valoraciones } = await (await valoracionesApi(request, token, centros.a.id)).json();
  expect(valoraciones.map((v) => v.id)).toEqual(valoraciones.map((v) => v.id).sort());
  expect(valoraciones).toHaveLength(3);
});
