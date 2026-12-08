// US-45 (T45-2): sección «Valoraciones» de /centros/:id. Testing Library sobre jsdom, con `fetch` simulado: así las
// llamadas pasan de verdad por api/centros.js y api/cliente.js.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

const api = { paginas: {}, fallo: false, pedidas: [] };

function valoracion(id, cambios = {}) {
  return {
    id,
    puntuacion: 4,
    comentario: `Comentario ${id}`,
    rol_autor: 'comprador',
    centro_autor: { id: `autor-${id}`, nombre: `Centro ${id}`, eliminado: false },
    creada_en: '2026-12-01T10:00:00+00:00',
    respuesta: null,
    ...cambios,
  };
}

const RESUMEN = { media: 4.3, total: 12, reparto: { 1: 1, 2: 0, 3: 1, 4: 3, 5: 7 } };

function respuesta(valoraciones, { pagina = 1, resumen = RESUMEN } = {}) {
  return { resumen, valoraciones, pagina, por_pagina: 10, total: resumen.total };
}

globalThis.fetch = async (url) => {
  const direccion = new URL(url, 'http://localhost');
  const pagina = Number(direccion.searchParams.get('pagina'));
  api.pedidas.push(`${direccion.pathname}?pagina=${pagina}`);
  if (api.fallo) throw new TypeError('Failed to fetch');
  const datos = api.paginas[pagina];
  return Response.json(typeof datos === 'function' ? await datos() : datos);
};

const { act, cleanup, fireEvent, render, screen, within } = await import('@testing-library/react');
const { MemoryRouter } = await import('react-router');
const { default: ValoracionesCentro } = await import('./ValoracionesCentro.jsx');

let desplazamientos;

async function pintar(ruta = '/centros/c-1') {
  let vista;
  await act(async () => {
    vista = render(<MemoryRouter initialEntries={[ruta]}><ValoracionesCentro centroId="c-1" /></MemoryRouter>);
  });
  return vista;
}

beforeEach(() => {
  api.paginas = { 1: respuesta([valoracion('v1'), valoracion('v2')]) };
  api.fallo = false;
  api.pedidas = [];
  desplazamientos = 0;
  window.HTMLElement.prototype.scrollIntoView = () => { desplazamientos += 1; };
});
afterEach(cleanup);

describe('ValoracionesCentro · resumen y reparto (CA1-CA4 y pantalla)', () => {
  test('título «Valoraciones» en la sección #valoraciones, con «4,3», las estrellas y «12 valoraciones»', async () => {
    const { container } = await pintar();

    const seccion = container.querySelector('section#valoraciones');
    assert.ok(seccion);
    assert.ok(within(seccion).getByRole('heading', { level: 2, name: 'Valoraciones' }));
    assert.equal(seccion.querySelector('.valoraciones-media').textContent, '4,3');
    assert.ok(screen.getByRole('img', { name: '4,3 de 5 estrellas' }));
    assert.ok(screen.getByText('12 valoraciones'));
    assert.deepEqual(api.pedidas, ['/api/centros/c-1/valoraciones?pagina=1']);
  });

  test('reparto de 5 a 1: «5 ★ · 7», «4 ★ · 3», «3 ★ · 1», «2 ★ · 0», «1 ★ · 1»', async () => {
    await pintar();
    const reparto = screen.getByRole('list', { name: 'Reparto por estrellas' });
    assert.deepEqual(within(reparto).getAllByRole('listitem').map((li) => li.textContent),
      ['5 ★ · 7', '4 ★ · 3', '3 ★ · 1', '2 ★ · 0', '1 ★ · 1']);
  });

  test('una sola valoración de 5: «5,0» y «1 valoración»', async () => {
    api.paginas[1] = respuesta([valoracion('v1', { puntuacion: 5 })], { resumen: { media: 5, total: 1, reparto: { 5: 1 } } });
    const { container } = await pintar();
    assert.equal(container.querySelector('.valoraciones-media').textContent, '5,0');
    assert.ok(screen.getByText('1 valoración'));
  });

  test('CA3: sin valoraciones, solo «Sin valoraciones» (sin reparto ni lista)', async () => {
    api.paginas[1] = respuesta([], { resumen: { media: null, total: 0, reparto: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } } });
    const { container } = await pintar();
    assert.ok(screen.getByText('Sin valoraciones'));
    assert.ok(screen.queryByRole('list') === null);
    assert.ok(container.querySelector('.valoraciones-media') === null);
  });

  test('sin `resumen` en la respuesta, también «Sin valoraciones»', async () => {
    api.paginas[1] = { valoraciones: [], pagina: 1, total: 0 };
    await pintar();
    assert.ok(screen.getByText('Sin valoraciones'));
  });
});

describe('ValoracionesCentro · cada valoración (CA7, CA9 y pantalla)', () => {
  test('en el orden de la API: autor con enlace a su perfil, «como comprador» o «como vendedor», fecha y estrellas', async () => {
    api.paginas[1] = respuesta([
      valoracion('v1', { rol_autor: 'vendedor', puntuacion: 5, creada_en: '2026-12-03T10:00:00+00:00' }),
      valoracion('v2'),
    ]);
    await pintar();

    const filas = screen.getAllByRole('listitem').filter((li) => li.classList.contains('valoracion'));
    assert.deepEqual(filas.map((li) => li.querySelector('.valoracion-autor a').textContent), ['Centro v1', 'Centro v2']);
    assert.equal(within(filas[0]).getByRole('link', { name: 'Centro v1' }).getAttribute('href'), '/centros/autor-v1');
    assert.equal(filas[0].querySelector('.valoracion-rol').textContent.trim(), 'como vendedor');
    assert.equal(filas[1].querySelector('.valoracion-rol').textContent.trim(), 'como comprador');
    assert.ok(within(filas[0]).getByText('03/12/2026'));
    assert.ok(within(filas[0]).getByRole('img', { name: '5 de 5 estrellas' }));
    assert.ok(within(filas[1]).getByText('Comentario v2'));
  });

  test('sin comentario: «Sin comentario»; un <script> se ve como texto; los saltos de línea se conservan', async () => {
    api.paginas[1] = respuesta([
      valoracion('v1', { comentario: null }),
      valoracion('v2', { comentario: '<script>alert(1)</script>' }),
      valoracion('v3', { comentario: 'Línea uno\nLínea dos' }),
    ]);
    const { container } = await pintar();
    assert.ok(screen.getByText('Sin comentario'));
    assert.ok(screen.getByText('<script>alert(1)</script>'));
    assert.ok(container.querySelector('script') === null);
    assert.ok([...container.querySelectorAll('.valoracion-comentario')].some((p) => p.textContent === 'Línea uno\nLínea dos'));
  });

  test('CA5: un autor eliminado sale como «Centro eliminado», sin enlace', async () => {
    api.paginas[1] = respuesta([valoracion('v1', { centro_autor: { id: 'x', nombre: 'Borrado', eliminado: true } })]);
    await pintar();
    assert.ok(screen.getByText('Centro eliminado'));
    assert.ok(screen.queryByRole('link', { name: 'Centro eliminado' }) === null);
  });

  test('debajo del autor, «como comprador · dd/mm/aaaa»; sin fecha, solo el papel', async () => {
    api.paginas[1] = respuesta([valoracion('v1'), valoracion('v2', { creada_en: null })]);
    const { container } = await pintar();
    const metas = [...container.querySelectorAll('.valoracion-meta')].map((p) => p.textContent);
    assert.deepEqual(metas, ['como comprador · 01/12/2026', 'como comprador']);
  });

  test('[US-46] si hay respuesta, sale debajo con «Respuesta del centro»', async () => {
    api.paginas[1] = respuesta([valoracion('v1', { respuesta: { texto: 'Gracias por el pedido.' } })]);
    await pintar();
    assert.ok(screen.getByText('Respuesta del centro'));
    assert.ok(screen.getByText('Gracias por el pedido.'));
  });
});

describe('ValoracionesCentro · páginas, carga y error (CA8 y CA10)', () => {
  test('de 10 en 10: «Siguiente» pide la 2, deshabilitado en la última; el resumen no cambia', async () => {
    api.paginas[1] = respuesta(Array.from({ length: 10 }, (_, i) => valoracion(`p1-${i}`)));
    api.paginas[2] = respuesta([valoracion('p2-0'), valoracion('p2-1')], { pagina: 2 });
    await pintar();

    assert.ok(screen.getByText('Página 1 de 2'));
    assert.equal(screen.getByRole('button', { name: 'Anterior' }).disabled, true);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Siguiente' })); });

    assert.ok(screen.getByText('Página 2 de 2'));
    assert.ok(screen.getByText('Comentario p2-1'));
    assert.equal(screen.getByRole('button', { name: 'Siguiente' }).disabled, true);
    assert.ok(screen.getByText('12 valoraciones'));
    assert.deepEqual(api.pedidas.at(-1), '/api/centros/c-1/valoraciones?pagina=2');

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Anterior' })); });
    assert.ok(screen.getByText('Página 1 de 2'));
  });

  test('con 10 o menos no hay paginación', async () => {
    api.paginas[1] = respuesta([valoracion('v1'), valoracion('v2')], { resumen: { media: 4, total: 2, reparto: { 4: 2 } } });
    await pintar();
    // assert.ok y no assert.equal: si fallara, comparar un elemento del DOM agota la memoria.
    assert.ok(screen.queryByRole('navigation', { name: 'Páginas de valoraciones' }) === null);
  });

  test('mientras carga, «Cargando…»', async () => {
    let terminar;
    api.paginas[1] = () => new Promise((resolver) => { terminar = () => resolver(respuesta([])); });
    await pintar();
    assert.equal(screen.getByRole('status').textContent, 'Cargando…');
    await act(async () => { terminar(); });
    assert.ok(screen.queryByText('Cargando…') === null);
  });

  test('con la API caída: «No se ha podido cargar. » y «Reintentar» vuelve a pedir la misma página', async () => {
    api.fallo = true;
    await pintar();
    assert.equal(screen.getByRole('alert').textContent, 'No se ha podido cargar. ');

    api.fallo = false;
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })); });
    assert.ok(screen.getByText('12 valoraciones'));
    assert.deepEqual(api.pedidas, ['/api/centros/c-1/valoraciones?pagina=1', '/api/centros/c-1/valoraciones?pagina=1']);
  });

  test('desde el anuncio (#valoraciones), la vista baja a la sección; sin el ancla, no', async () => {
    await pintar('/centros/c-1#valoraciones');
    assert.equal(desplazamientos, 1);
    cleanup();
    desplazamientos = 0;
    await pintar('/centros/c-1');
    assert.equal(desplazamientos, 0);
  });
});
