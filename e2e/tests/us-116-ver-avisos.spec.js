// T116-4 · E2E de US-116 (#438): la campana con el contador de avisos, el panel y la página /avisos
// (docs/especificacion/E07-E09-entrega-y-avisos.md). Los avisos se insertan en la BD con un texto propio de QA y el
// tipo `pedido_nuevo` (US-83), para no depender de que otra historia los genere. El refresco de la campana se prueba
// con el reloj simulado de Playwright (`page.clock`), como pide T116-4.
// Sin omisiones por detección de pieza (decisión de QA, #316 y #321): si falta T116-1 o T116-3, el caso falla.
// Fuera de esta historia, sin caso propio: CA11 (lo generan US-47 y US-83 y lo prueban sus QA), CA12 (no entra en
// el Sprint 3) y CA19 (servicio interno: tests unitarios de T116-1).
import { test, expect, entrar } from '../fixtures.js';
import { createDatabase } from '../../backend/src/database.js';
import { loadTestEnvironment } from '../environment.js';
import { INEXISTENTE, autorizacion, datosCentro, tokenDe } from '../pedidos.js';
import { errorDe, tokenSinConfirmar } from '../pedidos-respuesta.js';

const PREFIJO = 'QA US-116 ·';
const ENLACE = '/pedidos';
const VACIO = 'No tienes avisos.';
const VACIO_SIN_LEER = 'No tienes avisos sin leer.';
const CARGANDO = 'Cargando…';
const FALLO = 'No se ha podido cargar.';
const MARCAR_TODOS = 'Marcar todos como leídos';
const VER_TODOS = 'Ver todos los avisos';

let db;
let centros;

test.beforeAll(async ({ cuentas }) => {
  db = createDatabase({ environment: loadTestEnvironment() });
  centros = {
    a: await datosCentro(db, cuentas.centroA),
    b: await datosCentro(db, cuentas.centroB),
    sinConfirmar: await datosCentro(db, cuentas.sinConfirmar),
  };
});

// Cada caso empieza con la campana de los tres centros vacía (los workers son 1: nadie más crea avisos a la vez).
test.beforeEach(async () => {
  await borrarAvisos();
});

test.afterAll(async () => {
  if (!db) return;
  await borrarAvisos();
  await db.close();
});

async function borrarAvisos() {
  await db.query('DELETE FROM public.avisos WHERE centro_id = ANY($1::uuid[])', [
    [centros.a.id, centros.b.id, centros.sinConfirmar.id],
  ]);
}

// Inserta `n` avisos para `centro`, uno por minuto hacia atrás desde `haceMin` (el 1 es el más antiguo y el n el más
// nuevo). Devuelve sus filas de más nuevo a más antiguo, como las da la API.
async function insertarAvisos(centro, n, { leido = false, haceMin = 1, texto = (i) => `${PREFIJO} aviso ${pad(i)}` } = {}) {
  const { rows } = await db.query(
    `INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id, leido_en, creado_en)
     SELECT $1, 'pedido_nuevo', t.texto, $2, NULL,
            CASE WHEN $3::boolean THEN now() ELSE NULL END,
            now() - make_interval(mins => ($4::int + $5::int - t.i::int))
       FROM unnest($6::text[]) WITH ORDINALITY AS t(texto, i)
     RETURNING id, texto, leido_en, creado_en`,
    [centro.id, ENLACE, leido, haceMin, n, Array.from({ length: n }, (_, i) => texto(i + 1))],
  );
  return rows.sort((x, y) => y.creado_en - x.creado_en);
}

async function insertarAviso(centro, { texto, enlace = ENLACE, leido = false, creadoEn = 'now()' } = {}) {
  const { rows: [fila] } = await db.query(
    `INSERT INTO public.avisos (centro_id, tipo, texto, enlace, leido_en, creado_en)
     VALUES ($1, 'pedido_nuevo', $2, $3, CASE WHEN $4::boolean THEN now() ELSE NULL END, ${creadoEn})
     RETURNING id, texto, leido_en, creado_en`,
    [centro.id, texto, enlace, leido],
  );
  return fila;
}

async function avisoEnBD(id) {
  const { rows: [fila] } = await db.query('SELECT leido_en FROM public.avisos WHERE id = $1', [id]);
  return fila;
}

async function noLeidosEnBD(centro) {
  const { rows: [{ n }] } = await db.query(
    'SELECT count(*)::int AS n FROM public.avisos WHERE centro_id = $1 AND leido_en IS NULL',
    [centro.id],
  );
  return n;
}

function pad(i) {
  return String(i).padStart(2, '0');
}

// ---------------------------------------------------------------- piezas de la web

function campana(page) {
  return page.getByRole('banner').getByRole('button', { name: /^Avisos \(\d+ sin leer\)$/ });
}

// La insignia es el número dentro de la campana; sin no leídos no hay insignia (CA1).
async function esperarInsignia(page, valor) {
  const boton = campana(page);
  if (valor === null) {
    await expect(boton).toHaveAccessibleName('Avisos (0 sin leer)');
    await expect(boton.getByText(/^\d+\+?$/)).toHaveCount(0);
    return;
  }
  await expect(boton.getByText(valor, { exact: true })).toBeVisible();
}

// El panel: lo que contiene «Ver todos los avisos» junto a la campana.
function panel(page) {
  return page.getByRole('dialog').or(page.getByRole('region', { name: 'Avisos' }))
    .or(page.locator('div, section, aside').filter({ has: page.getByRole('link', { name: VER_TODOS }) }).last());
}

function aviso(zona, texto) {
  return zona.getByText(texto, { exact: true });
}

async function esperarNegrita(zona, texto, negrita) {
  const peso = await aviso(zona, texto).evaluate((el) => Number.parseInt(globalThis.getComputedStyle(el).fontWeight, 10));
  if (negrita) expect(peso).toBeGreaterThanOrEqual(600);
  else expect(peso).toBeLessThan(600);
}

function pestanaExacta(page, nombre) {
  return page.getByRole('tab', { name: nombre, exact: true })
    .or(page.getByRole('button', { name: nombre, exact: true }))
    .or(page.getByRole('link', { name: nombre, exact: true }));
}

function avisosDeQA(zona) {
  return zona.getByText(new RegExp(`^${PREFIJO} aviso \\d+$`));
}

// Peticiones de la web a una ruta de la API (método y ruta exactos).
function contarPeticiones(page, metodo, ruta) {
  const vistas = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (req.method() === metodo && (typeof ruta === 'string' ? url.pathname === ruta : ruta.test(url.pathname))) {
      vistas.push(url.pathname + url.search);
    }
  });
  return vistas;
}

async function abrirComo(page, email, password, ruta = '/catalogo') {
  await entrar(page, email, password);
  await page.goto(ruta);
  await expect(campana(page)).toBeVisible();
}

async function cambiarVisibilidad(page, estado) {
  await page.evaluate((valor) => {
    const { document } = globalThis;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => valor });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => valor === 'hidden' });
    document.dispatchEvent(new globalThis.Event('visibilitychange'));
  }, estado);
}

// ---------------------------------------------------------------- API

function contador(request, token) {
  return request.get('/api/avisos/contador', { headers: autorizacion(token) });
}

function lista(request, token, query = '') {
  return request.get(`/api/avisos${query}`, { headers: autorizacion(token) });
}

function leer(request, token, id) {
  return request.post(`/api/avisos/${id}/leer`, { headers: autorizacion(token) });
}

function leerTodos(request, token) {
  return request.post('/api/avisos/leer-todos', { headers: autorizacion(token) });
}

// ================================================================ flujos de la especificación

test.describe('US-116 · Veo mis avisos en la campana y en la página de avisos', () => {
  test('E2E-1 · insignia «3», panel en negrita y pulsar un aviso lo marca leído', async ({ page, cuentas }) => {
    const avisos = await insertarAvisos(centros.b, 3);
    await abrirComo(page, cuentas.centroB, cuentas.password);
    await esperarInsignia(page, '3');
    await expect(campana(page)).toHaveAccessibleName('Avisos (3 sin leer)');

    await campana(page).click();
    const caja = panel(page);
    for (const { texto } of avisos) {
      await expect(aviso(caja, texto)).toBeVisible();
      await esperarNegrita(caja, texto, true);
    }

    const [primero] = avisos;
    await aviso(caja, primero.texto).click();
    await expect(page).toHaveURL(ENLACE);
    await esperarInsignia(page, '2');
    await expect.poll(async () => (await avisoEnBD(primero.id)).leido_en).not.toBeNull();
    expect(await noLeidosEnBD(centros.b)).toBe(2);
  });

  test('E2E-2 · «12», «99+» y «Marcar todos como leídos» deja la campana sin insignia', async ({ page, cuentas }) => {
    await insertarAvisos(centros.b, 12);
    await abrirComo(page, cuentas.centroB, cuentas.password);
    await esperarInsignia(page, '12');

    await insertarAvisos(centros.b, 88, { haceMin: 20, texto: (i) => `${PREFIJO} relleno ${i}` });
    await page.reload();
    await esperarInsignia(page, '99+');
    await expect(campana(page)).toHaveAccessibleName('Avisos (100 sin leer)');

    const marcar = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/avisos/leer-todos');
    await campana(page).click();
    await panel(page).getByRole('button', { name: MARCAR_TODOS }).or(panel(page).getByRole('link', { name: MARCAR_TODOS })).click();
    expect((await marcar).status()).toBe(200);
    await esperarInsignia(page, null);
    expect(await noLeidosEnBD(centros.b)).toBe(0);

    await page.goto('/avisos');
    await pestanaExacta(page, 'Sin leer').click();
    await expect(page.getByRole('main').getByText(VACIO_SIN_LEER, { exact: true })).toBeVisible();
  });

  test('E2E-3 · la insignia sube sola antes de 30 s y con la pestaña oculta no se consulta', async ({ page, cuentas }) => {
    await page.clock.install();
    const consultas = contarPeticiones(page, 'GET', '/api/avisos/contador');
    await abrirComo(page, cuentas.centroB, cuentas.password);
    await esperarInsignia(page, null);
    expect(consultas.length).toBeGreaterThanOrEqual(1);

    // CA2: sin recargar, el siguiente ciclo de 30 s trae el aviso nuevo.
    const nuevo = await insertarAviso(centros.b, { texto: `${PREFIJO} aviso nuevo` });
    await page.clock.fastForward('00:30');
    await esperarInsignia(page, '1');

    // Con la pestaña oculta no hay peticiones, por mucho que pase el tiempo.
    await cambiarVisibilidad(page, 'hidden');
    const antes = consultas.length;
    await page.clock.fastForward('02:00');
    expect(consultas.length).toBe(antes);

    // Al volver a hacerla visible se consulta otra vez.
    await db.query('UPDATE public.avisos SET leido_en = now() WHERE id = $1', [nuevo.id]);
    const vuelta = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/avisos/contador');
    await cambiarVisibilidad(page, 'visible');
    await vuelta;
    await esperarInsignia(page, null);
  });

  test('E2E-4 · 45 avisos en /avisos: 20, 20 y 5, y «Siguiente» deshabilitado al final', async ({ page, cuentas }) => {
    const avisos = await insertarAvisos(centros.b, 45);
    await abrirComo(page, cuentas.centroB, cuentas.password, '/avisos');
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Avisos' })).toBeVisible();

    await expect(avisosDeQA(main)).toHaveCount(20);
    // De más nuevo a más antiguo (CA14): primero el 45 y el último de la página, el 26.
    await expect(avisosDeQA(main).first()).toHaveText(avisos[0].texto);
    await expect(avisosDeQA(main).last()).toHaveText(avisos[19].texto);

    const siguiente = main.getByRole('button', { name: 'Siguiente' }).or(main.getByRole('link', { name: 'Siguiente' }));
    await siguiente.click();
    await expect(avisosDeQA(main)).toHaveCount(20);
    await expect(avisosDeQA(main).first()).toHaveText(avisos[20].texto);

    await siguiente.click();
    await expect(avisosDeQA(main)).toHaveCount(5);
    await expect(avisosDeQA(main).last()).toHaveText(avisos[44].texto);
    await expect(siguiente).toBeDisabled();

    // Recorrer la lista no marca nada como leído (CA6).
    expect(await noLeidosEnBD(centros.b)).toBe(45);
  });

  test('E2E-5 · el aviso de otro centro da 404 y sin token, 401', async ({ request, cuentas }) => {
    const [deA] = await insertarAvisos(centros.a, 1);
    const tokenB = await tokenDe(request, cuentas.centroB, cuentas.password);

    await errorDe(await leer(request, tokenB, deA.id), 404, 'NO_ENCONTRADO');
    expect((await avisoEnBD(deA.id)).leido_en).toBeNull();
    await errorDe(await leer(request, null, deA.id), 401, 'NO_AUTENTICADO');
  });

  // ============================================================== resto de criterios de la web

  test('CA1 · 1 se ve como «1» y 99 como «99»', async ({ page, cuentas }) => {
    await insertarAvisos(centros.b, 1);
    await abrirComo(page, cuentas.centroB, cuentas.password);
    await esperarInsignia(page, '1');

    await insertarAvisos(centros.b, 98, { haceMin: 5, texto: (i) => `${PREFIJO} relleno ${i}` });
    await page.reload();
    await esperarInsignia(page, '99');
  });

  test('CA2 · se consulta al cambiar de ruta', async ({ page, cuentas }) => {
    await abrirComo(page, cuentas.centroB, cuentas.password);
    await insertarAvisos(centros.b, 2);
    const consulta = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/avisos/contador');
    await page.getByRole('banner').getByRole('link', { name: /^Pedidos/ }).click();
    await consulta;
    await esperarInsignia(page, '2');
  });

  test('CA3 · si el contador falla se mantiene el último valor, sin error, y se reintenta', async ({ page, cuentas }) => {
    await page.clock.install();
    await insertarAvisos(centros.b, 2);
    await abrirComo(page, cuentas.centroB, cuentas.password);
    await esperarInsignia(page, '2');

    let fallos = 0;
    await page.route('**/api/avisos/contador', (ruta) => {
      fallos += 1;
      return fallos === 1 ? ruta.abort('failed') : ruta.fulfill({ status: 503, body: '' });
    });
    await page.clock.fastForward('00:30');
    await expect.poll(() => fallos).toBe(1);
    await page.clock.fastForward('00:30');
    await expect.poll(() => fallos).toBe(2);
    await esperarInsignia(page, '2');
    await expect(page.getByRole('alert')).toHaveCount(0);

    await page.unroute('**/api/avisos/contador');
    await insertarAvisos(centros.b, 1, { texto: () => `${PREFIJO} tras el fallo` });
    await page.clock.fastForward('00:30');
    await esperarInsignia(page, '3');
  });

  test('CA4 · el panel pide 10, no marca nada y muestra «Cargando…» y el error con «Reintentar»', async ({ page, cuentas }) => {
    await insertarAvisos(centros.b, 12);
    await abrirComo(page, cuentas.centroB, cuentas.password);
    await esperarInsignia(page, '12');

    // Primera apertura: respuesta retenida para ver «Cargando…» y luego un fallo.
    let soltar;
    const retenida = new Promise((resolve) => { soltar = resolve; });
    const listas = [];
    await page.route(/\/api\/avisos(\?.*)?$/, async (ruta) => {
      listas.push(new URL(ruta.request().url()).searchParams.get('limite'));
      if (listas.length === 1) {
        await retenida;
        return ruta.fulfill({ status: 500, body: '' });
      }
      return ruta.continue();
    });
    const lecturas = contarPeticiones(page, 'POST', /^\/api\/avisos\/.*leer/);

    await campana(page).click();
    await expect(panel(page).getByText(CARGANDO, { exact: true })).toBeVisible();
    soltar();
    await expect(panel(page).getByText(FALLO)).toBeVisible();

    await panel(page).getByRole('button', { name: 'Reintentar' }).click();
    await expect(avisosDeQA(panel(page))).toHaveCount(10);
    expect(listas.every((limite) => limite === '10')).toBe(true);
    expect(lecturas).toHaveLength(0);
    expect(await noLeidosEnBD(centros.b)).toBe(12);
    await esperarInsignia(page, '12');
  });

  test('CA5 · el panel se cierra con Esc, al pulsar fuera, al volver a pulsar la campana y al navegar', async ({ page, cuentas }) => {
    await insertarAvisos(centros.b, 1);
    await abrirComo(page, cuentas.centroB, cuentas.password);
    const verTodos = page.getByRole('link', { name: VER_TODOS });

    await campana(page).click();
    await expect(verTodos).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(verTodos).toBeHidden();

    await campana(page).click();
    await expect(verTodos).toBeVisible();
    await page.getByRole('main').click({ position: { x: 5, y: 5 } });
    await expect(verTodos).toBeHidden();

    await campana(page).click();
    await expect(verTodos).toBeVisible();
    await campana(page).click();
    await expect(verTodos).toBeHidden();

    await campana(page).click();
    await verTodos.click();
    await expect(page).toHaveURL('/avisos');
    await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Avisos' })).toBeVisible();
    await expect(page.getByRole('banner').getByRole('link', { name: VER_TODOS })).toBeHidden();
  });

  test('CA6 a CA8 · pulsar un aviso navega sin esperar la respuesta; si ya estaba leído, solo navega', async ({ page, cuentas }) => {
    const [noLeido] = await insertarAvisos(centros.b, 1);
    const leido = await insertarAviso(centros.b, { texto: `${PREFIJO} ya leído`, enlace: '/mensajes', leido: true });
    await abrirComo(page, cuentas.centroB, cuentas.password);
    await esperarInsignia(page, '1');

    // CA7: la respuesta de «leer» no llega nunca y aun así navega y baja la insignia.
    await page.route('**/api/avisos/*/leer', () => {});
    const lecturas = contarPeticiones(page, 'POST', /^\/api\/avisos\/[^/]+\/leer$/);
    await campana(page).click();
    await esperarNegrita(panel(page), leido.texto, false);
    await aviso(panel(page), noLeido.texto).click();
    await expect(page).toHaveURL(ENLACE);
    await esperarInsignia(page, null);
    expect(lecturas).toEqual([`/api/avisos/${noLeido.id}/leer`]);
    await page.unroute('**/api/avisos/*/leer');

    // CA8: un aviso leído no llama a «leer».
    await campana(page).click();
    await aviso(panel(page), leido.texto).click();
    await expect(page).toHaveURL('/mensajes');
    expect(lecturas).toHaveLength(1);
  });

  test('CA6 y CA9 · en /avisos, pulsar un aviso y «Marcar todos como leídos»', async ({ page, cuentas }) => {
    const avisos = await insertarAvisos(centros.b, 3);
    await abrirComo(page, cuentas.centroB, cuentas.password, '/avisos');
    const main = page.getByRole('main');
    for (const { texto } of avisos) await esperarNegrita(main, texto, true);

    const marcar = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/avisos/leer-todos');
    await main.getByRole('button', { name: MARCAR_TODOS }).click();
    const respuesta = await marcar;
    expect(respuesta.status()).toBe(200);
    expect(await respuesta.json()).toEqual({ marcados: 3 });
    await esperarInsignia(page, null);
    for (const { texto } of avisos) await esperarNegrita(main, texto, false);

    await pestanaExacta(page, 'Todos').click();
    await expect(avisosDeQA(main)).toHaveCount(3);

    await insertarAviso(centros.b, { texto: `${PREFIJO} aviso 99` });
    await page.reload();
    await esperarInsignia(page, '1');
    await aviso(main, `${PREFIJO} aviso 99`).click();
    await expect(page).toHaveURL(ENLACE);
    await esperarInsignia(page, null);
  });

  test('pantallas · vacíos, fecha relativa y pestaña «Sin leer»', async ({ page, cuentas }) => {
    await abrirComo(page, cuentas.centroB, cuentas.password);
    await campana(page).click();
    await expect(panel(page).getByText(VACIO, { exact: true })).toBeVisible();
    // Sin no leídos no se ofrece «Marcar todos como leídos» en el panel.
    await expect(panel(page).getByText(MARCAR_TODOS)).toHaveCount(0);

    await page.goto('/avisos');
    await expect(page.getByRole('main').getByText(VACIO, { exact: true })).toBeVisible();

    await insertarAviso(centros.b, { texto: `${PREFIJO} hace 5 min`, creadoEn: "now() - interval '5 minutes'" });
    await insertarAviso(centros.b, { texto: `${PREFIJO} hace 3 h`, creadoEn: "now() - interval '3 hours'", leido: true });
    await insertarAviso(centros.b, { texto: `${PREFIJO} hace 10 días`, creadoEn: "now() - interval '10 days'", leido: true });
    const { rows: [{ fecha }] } = await db.query(
      "SELECT to_char((now() - interval '10 days') AT TIME ZONE 'Europe/Madrid', 'DD/MM/YYYY') AS fecha",
    );
    await page.reload();
    const main = page.getByRole('main');
    await expect(main.getByText('hace 5 min', { exact: true })).toBeVisible();
    await expect(main.getByText('hace 3 h', { exact: true })).toBeVisible();
    await expect(main.getByText(fecha, { exact: true })).toBeVisible();

    await pestanaExacta(page, 'Sin leer').click();
    await expect(aviso(main, `${PREFIJO} hace 5 min`)).toBeVisible();
    await expect(aviso(main, `${PREFIJO} hace 3 h`)).toHaveCount(0);
  });

  // ============================================================== API (CA13 a CA17)

  test('CA13 y CA14 · contador y lista: forma, orden, filtros y límites', async ({ request, cuentas }) => {
    const token = await tokenDe(request, cuentas.centroB, cuentas.password);
    const avisos = await insertarAvisos(centros.b, 3);
    await insertarAviso(centros.b, { texto: `${PREFIJO} leído`, leido: true, creadoEn: "now() - interval '1 day'" });
    await insertarAvisos(centros.a, 2);

    const c = await contador(request, token);
    expect(c.status()).toBe(200);
    expect(await c.json()).toEqual({ no_leidos: 3 });

    const r = await lista(request, token, '?pagina=1&limite=20&solo_no_leidos=false');
    expect(r.status()).toBe(200);
    const cuerpo = await r.json();
    expect(cuerpo).toMatchObject({ pagina: 1, total: 4, no_leidos: 3 });
    expect(cuerpo.avisos).toHaveLength(4);
    expect(Object.keys(cuerpo.avisos[0]).sort()).toEqual(['creado_en', 'enlace', 'id', 'leido', 'texto', 'tipo']);
    expect(cuerpo.avisos.map((a) => a.id).slice(0, 3)).toEqual(avisos.map((a) => a.id));
    expect(cuerpo.avisos.map((a) => a.leido)).toEqual([false, false, false, true]);
    expect(cuerpo.avisos[0]).toMatchObject({ tipo: 'pedido_nuevo', enlace: ENLACE, texto: avisos[0].texto });
    const fechas = cuerpo.avisos.map((a) => Date.parse(a.creado_en));
    expect([...fechas].sort((x, y) => y - x)).toEqual(fechas);

    const soloNoLeidos = await (await lista(request, token, '?solo_no_leidos=true')).json();
    expect(soloNoLeidos.avisos).toHaveLength(3);
    expect(soloNoLeidos.total).toBe(3);

    const pagina2 = await (await lista(request, token, '?pagina=2&limite=3')).json();
    expect(pagina2).toMatchObject({ pagina: 2, total: 4 });
    expect(pagina2.avisos).toHaveLength(1);
    // Una página después de la última sale vacía, no da error.
    expect(await (await lista(request, token, '?pagina=3&limite=3')).json()).toMatchObject({ avisos: [], pagina: 3, total: 4 });

    expect((await lista(request, token, '?limite=50')).status()).toBe(200);
    for (const [query, campo, mensaje] of [
      ['?limite=51', 'limite', 'Debe ser un número entre 1 y 50.'],
      ['?limite=0', 'limite', 'Debe ser un número entre 1 y 50.'],
      ['?pagina=0', 'pagina', 'Debe ser un número entero mayor que 0.'],
      ['?pagina=1.5', 'pagina', 'Debe ser un número entero mayor que 0.'],
      // Página que no cabe en un entero: 400, no 503 al llegar a OFFSET (revisión de #461).
      [`?pagina=${'9'.repeat(400)}`, 'pagina', 'Debe ser un número entero mayor que 0.'],
      [`?limite=${'9'.repeat(400)}`, 'limite', 'Debe ser un número entre 1 y 50.'],
      ['?solo_no_leidos=si', 'solo_no_leidos', 'Debe ser true o false.'],
    ]) {
      const error = await errorDe(await lista(request, token, query), 400, 'DATOS_INVALIDOS');
      expect(error.details, query).toMatchObject({ [campo]: mensaje });
    }
  });

  test('CA15 · leer es idempotente y no cambia leido_en; inexistente, no UUID y de otro centro, 404', async ({ request, cuentas }) => {
    const token = await tokenDe(request, cuentas.centroB, cuentas.password);
    const [mio] = await insertarAvisos(centros.b, 1);

    const primera = await leer(request, token, mio.id);
    expect(primera.status()).toBe(200);
    const { aviso: leido } = await primera.json();
    expect(leido).toMatchObject({ id: mio.id, leido: true });
    const { leido_en: leidoEn } = await avisoEnBD(mio.id);
    expect(leidoEn).not.toBeNull();

    const segunda = await leer(request, token, mio.id);
    expect(segunda.status()).toBe(200);
    expect((await avisoEnBD(mio.id)).leido_en).toEqual(leidoEn);

    const inexistente = await errorDe(await leer(request, token, INEXISTENTE), 404, 'NO_ENCONTRADO');
    expect(inexistente.message).toBe('Aviso no encontrado.');
    await errorDe(await leer(request, token, 'no-es-un-uuid'), 404, 'NO_ENCONTRADO');
    const [deA] = await insertarAvisos(centros.a, 1);
    await errorDe(await leer(request, token, deA.id), 404, 'NO_ENCONTRADO');
    expect((await avisoEnBD(deA.id)).leido_en).toBeNull();
  });

  test('CA9 y CA16 · leer-todos marca solo los suyos y solo los creados hasta la petición', async ({ request, cuentas }) => {
    const token = await tokenDe(request, cuentas.centroB, cuentas.password);
    await insertarAvisos(centros.b, 4);
    await insertarAviso(centros.b, { texto: `${PREFIJO} ya leído`, leido: true });
    // Creado «después» de la petición: se queda sin leer.
    const futuro = await insertarAviso(centros.b, { texto: `${PREFIJO} posterior`, creadoEn: "now() + interval '1 hour'" });
    await insertarAvisos(centros.a, 2);

    const res = await leerTodos(request, token);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ marcados: 4 });
    expect((await avisoEnBD(futuro.id)).leido_en).toBeNull();
    expect(await noLeidosEnBD(centros.b)).toBe(1);
    expect(await noLeidosEnBD(centros.a)).toBe(2);

    expect(await (await leerTodos(request, token)).json()).toEqual({ marcados: 0 });
  });

  test('CA17 · sin token, 401 en las 4', async ({ request }) => {
    const [suyo] = await insertarAvisos(centros.sinConfirmar, 1);
    for (const res of [
      await contador(request, null), await lista(request, null), await leer(request, null, suyo.id), await leerTodos(request, null),
    ]) {
      await errorDe(res, 401, 'NO_AUTENTICADO');
    }
  });

  // Si Supabase no da sesión a la cuenta sin confirmar, este caso lo cubre backend/test/avisos-api.test.js.
  test('CA17 · sin email confirmado se leen pero no se marcan', async ({ request, cuentas }) => {
    const [suyo] = await insertarAvisos(centros.sinConfirmar, 1);
    const token = await tokenSinConfirmar(request, cuentas);
    test.skip(!token, 'El centro sin confirmar no obtiene token en este entorno.');
    expect((await contador(request, token)).status()).toBe(200);
    expect((await lista(request, token)).status()).toBe(200);
    await errorDe(await leer(request, token, suyo.id), 403, 'EMAIL_NO_CONFIRMADO');
    await errorDe(await leerTodos(request, token), 403, 'EMAIL_NO_CONFIRMADO');
    expect((await avisoEnBD(suyo.id)).leido_en).toBeNull();
  });

  // ============================================================== datos (CA10 y CA18)

  test('CA10 y CA18 · tabla avisos: columnas, tipos cerrados e índice', async () => {
    const { rows: columnas } = await db.query(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'avisos'`,
    );
    const porNombre = Object.fromEntries(columnas.map((c) => [c.column_name, c]));
    for (const [nombre, tipo, nula] of [
      ['id', 'uuid', 'NO'], ['centro_id', 'uuid', 'NO'], ['tipo', 'text', 'NO'], ['texto', 'text', 'NO'],
      ['enlace', 'text', 'NO'], ['referencia_id', 'uuid', 'YES'], ['leido_en', 'timestamp with time zone', 'YES'],
      ['creado_en', 'timestamp with time zone', 'NO'],
    ]) {
      expect(porNombre[nombre], nombre).toMatchObject({ data_type: tipo, is_nullable: nula });
    }

    const { rows: [fk] } = await db.query(
      `SELECT confrelid::regclass::text AS tabla FROM pg_constraint
        WHERE conrelid = 'public.avisos'::regclass AND contype = 'f'
          AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'public.avisos'::regclass AND attname = 'centro_id')]`,
    );
    expect(fk?.tabla).toMatch(/centros$/);

    const { rows: [indice] } = await db.query(
      "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'avisos' AND indexdef ~ 'centro_id, leido_en, creado_en DESC'",
    );
    expect(indice, 'índice (centro_id, leido_en, creado_en desc)').toBeDefined();

    // Tipos de la lista cerrada (S3: los de US-47 y US-83); otro tipo falla. Los límites de texto y enlace (CA10)
    // los aplica crearAviso: van en los tests unitarios de T116-1.
    for (const tipo of ['mensaje_nuevo', 'pedido_nuevo', 'pedido_aceptado', 'pedido_rechazado', 'pedido_rechazado_sin_unidades', 'pedido_cancelado', 'pedido_recibido']) {
      await db.query(
        "INSERT INTO public.avisos (centro_id, tipo, texto, enlace) VALUES ($1, $2, $3, '/pedidos')",
        [centros.b.id, tipo, `${PREFIJO} tipo ${tipo}`],
      );
    }
    await expect(db.query(
      "INSERT INTO public.avisos (centro_id, tipo, texto, enlace) VALUES ($1, 'spam', $2, '/pedidos')",
      [centros.b.id, `${PREFIJO} tipo raro`],
    )).rejects.toThrow();
  });
});
