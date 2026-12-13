// US-25 (T25-2): pantalla /favoritos. Testing Library sobre jsdom, con `fetch` simulado.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

const api = { paginas: {}, fallo: null, pedidas: [], quitados: [], falloQuitar: null };

function anuncio(id, cambios = {}) {
  return {
    id,
    titulo: `Anuncio ${id}`,
    modalidad: 'venta',
    precio_unitario_centimos: 1250,
    estado: 'activo',
    estado_material: 'buen_estado',
    unidades_disponibles: 12,
    foto_principal_url: null,
    publicado_en: '2026-11-20T10:00:00.000Z',
    centro: { id: 'c-a', nombre: 'Club Deportivo Norte', localidad: 'Madrid' },
    distancia_km: null,
    es_favorito: true,
    disponible: true,
    ...cambios,
  };
}

function pagina(anuncios, { pagina: numero = 1, total = anuncios.length, totalPaginas } = {}) {
  return { anuncios, pagina: numero, por_pagina: 20, total, total_paginas: totalPaginas ?? Math.ceil(total / 20) };
}

// La API, simulada con `fetch`: GET /api/favoritos[?pagina=N] devuelve `api.paginas[N]` (un objeto o una función que
// lo devuelve) y DELETE /api/favoritos/:id responde 204, o falla sin conexión con `falloQuitar`.
globalThis.fetch = async (url, { method }) => {
  if (method === 'DELETE') {
    if (api.falloQuitar) throw new TypeError('Failed to fetch');
    api.quitados.push(url.replace('/api/favoritos/', ''));
    return new Response(null, { status: 204 });
  }
  const numero = Number(new URL(url, 'http://localhost').searchParams.get('pagina') ?? 1);
  api.pedidas.push(numero);
  if (api.fallo) throw new TypeError('Failed to fetch');
  const datos = api.paginas[numero] ?? pagina([], { pagina: numero, total: 0 });
  return Response.json(typeof datos === 'function' ? await datos() : datos);
};

const { act, cleanup, fireEvent, render, screen, within } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes, useLocation } = await import('react-router');
const { default: FavoritosPage } = await import('./FavoritosPage.jsx');

function Ubicacion() {
  const { pathname, search } = useLocation();
  return <span data-testid="url">{`${pathname}${search}`}</span>;
}

async function pintar(ruta = '/favoritos') {
  let vista;
  await act(async () => {
    vista = render(
      <MemoryRouter initialEntries={[ruta]}>
        <Ubicacion />
        <Routes>
          <Route path="favoritos" element={<FavoritosPage />} />
          <Route path="catalogo" element={<p>Pantalla del catálogo</p>} />
        </Routes>
      </MemoryRouter>,
    );
  });
  return vista;
}

const url = () => screen.getByTestId('url').textContent;
const tarjeta = (titulo) => screen.getByText(titulo).closest('li');

beforeEach(() => {
  api.paginas = {};
  api.fallo = null;
  api.pedidas = [];
  api.quitados = [];
  api.falloQuitar = null;
  // scrollIntoView no existe en jsdom.
  window.HTMLElement.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

describe('/favoritos · lista (CA6, CA7 y CA8)', () => {
  test('título «Mis favoritos», «N anuncios guardados» y una tarjeta por favorito con el corazón lleno', async () => {
    api.paginas[1] = pagina([anuncio('a-1'), anuncio('a-2')]);
    await pintar();

    assert.ok(screen.getByRole('heading', { level: 1, name: 'Mis favoritos' }));
    assert.ok(screen.getByText('2 anuncios guardados'));
    const enlace = within(tarjeta('Anuncio a-1')).getByRole('link', { name: /Anuncio a-1/ });
    assert.equal(enlace.getAttribute('href'), '/anuncios/a-1');
    assert.equal(within(tarjeta('Anuncio a-1')).getByRole('button').getAttribute('aria-label'), 'Quitar de favoritos');
  });

  test('CA7: reservado con «Reservado»; pausado en gris, «Ya no está disponible», sin enlace y con el corazón lleno', async () => {
    api.paginas[1] = pagina([
      anuncio('a-1', { estado: 'reservado' }),
      anuncio('a-2', { estado: 'pausado', disponible: false }),
    ]);
    await pintar();

    const reservado = tarjeta('Anuncio a-1');
    assert.ok(within(reservado).getByText('Reservado'));
    assert.equal(within(reservado).queryByText('Ya no está disponible'), null);

    const pausado = tarjeta('Anuncio a-2');
    assert.ok(within(pausado).getByText('Ya no está disponible'));
    assert.equal(within(pausado).queryByRole('link'), null);
    assert.ok(pausado.querySelector('.tarjeta-anuncio-no-disponible'));
    assert.ok(within(pausado).getByRole('button', { name: 'Quitar de favoritos' }));
  });

  test('«1 anuncio guardado» en singular', async () => {
    api.paginas[1] = pagina([anuncio('a-1')]);
    await pintar();
    assert.ok(screen.getByText('1 anuncio guardado'));
  });
});

describe('/favoritos · quitar (CA1 y CA12)', () => {
  test('al quitar el único favorito, sale «Quitado de favoritos.», la tarjeta se va y queda el vacío', async () => {
    let quedan = [anuncio('a-1')];
    api.paginas[1] = () => pagina(quedan);
    await pintar();
    quedan = [];

    await act(async () => {
      fireEvent.click(within(tarjeta('Anuncio a-1')).getByRole('button', { name: 'Quitar de favoritos' }));
    });

    assert.deepEqual(api.quitados, ['a-1']);
    assert.ok(screen.getByRole('status').textContent.includes('Quitado de favoritos.'));
    assert.equal(screen.queryByText('Anuncio a-1'), null);
    assert.ok(screen.getByText(
      'Todavía no has guardado ningún anuncio. Pulsa el corazón de un anuncio del catálogo para guardarlo aquí.',
    ));
    // La página se ha vuelto a pedir para que el total cuadre.
    assert.deepEqual(api.pedidas, [1, 1]);
  });

  test('si la API falla al quitar, la tarjeta se queda, el corazón vuelve a lleno y sale el aviso rojo', async () => {
    api.paginas[1] = pagina([anuncio('a-1')]);
    api.falloQuitar = true;
    await pintar();

    await act(async () => {
      fireEvent.click(within(tarjeta('Anuncio a-1')).getByRole('button', { name: 'Quitar de favoritos' }));
    });

    assert.ok(screen.getByText('Anuncio a-1'));
    assert.ok(within(tarjeta('Anuncio a-1')).getByRole('button', { name: 'Quitar de favoritos' }));
    assert.equal(screen.getByRole('alert').textContent, 'No se ha podido completar la acción. Inténtalo de nuevo.');
  });

  test('si falla la recarga tras quitar, se queda la lista sin el anuncio quitado', async () => {
    let llamadas = 0;
    api.paginas[1] = () => {
      llamadas += 1;
      if (llamadas > 1) throw new Error('red');
      return pagina([anuncio('a-1'), anuncio('a-2')]);
    };
    await pintar();

    await act(async () => {
      fireEvent.click(within(tarjeta('Anuncio a-1')).getByRole('button', { name: 'Quitar de favoritos' }));
    });

    assert.equal(screen.queryByText('Anuncio a-1'), null);
    assert.ok(screen.getByText('Anuncio a-2'));
    assert.ok(screen.getByText('1 anuncio guardado'));
  });
});

describe('/favoritos · vacío, error y paginación', () => {
  test('CA12: sin favoritos, el texto y «Ir al catálogo» → /catalogo', async () => {
    await pintar();
    assert.ok(screen.getByText(
      'Todavía no has guardado ningún anuncio. Pulsa el corazón de un anuncio del catálogo para guardarlo aquí.',
    ));
    const irAlCatalogo = screen.getByRole('link', { name: 'Ir al catálogo' });
    assert.equal(irAlCatalogo.getAttribute('href'), '/catalogo');
  });

  test('con la API caída: «No se ha podido cargar. » y «Reintentar» vuelve a pedirla', async () => {
    api.fallo = true;
    await pintar();
    assert.equal(screen.getByRole('alert').textContent, 'No se ha podido cargar. ');

    api.fallo = null;
    api.paginas[1] = pagina([anuncio('a-1')]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    });
    assert.ok(screen.getByText('Anuncio a-1'));
  });

  test('mientras carga, «Cargando…»', async () => {
    let terminar;
    api.paginas[1] = () => new Promise((resolver) => { terminar = () => resolver(pagina([])); });
    await pintar();
    assert.equal(screen.getByRole('status').textContent, 'Cargando…');
    await act(async () => { terminar(); });
    assert.equal(screen.queryByText('Cargando…'), null);
  });

  test('con más de 20, «Siguiente» va a ?pagina=2 y «Anterior» vuelve', async () => {
    const primeros = Array.from({ length: 20 }, (_, i) => anuncio(`p1-${i}`));
    api.paginas[1] = pagina(primeros, { total: 21 });
    api.paginas[2] = pagina([anuncio('p2-0')], { pagina: 2, total: 21 });
    await pintar();
    assert.ok(screen.getByText('Página 1 de 2'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    });
    assert.equal(url(), '/favoritos?pagina=2');
    assert.ok(screen.getByText('Anuncio p2-0'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    });
    assert.equal(url(), '/favoritos');
  });

  test('una página mayor que la última carga la última y corrige la URL', async () => {
    api.paginas[9] = pagina([], { pagina: 9, total: 3, totalPaginas: 1 });
    api.paginas[1] = pagina([anuncio('a-1'), anuncio('a-2'), anuncio('a-3')]);
    await pintar('/favoritos?pagina=9');
    assert.equal(url(), '/favoritos');
    assert.ok(screen.getByText('3 anuncios guardados'));
  });

  test('?pagina=abc se quita de la URL y carga la página 1', async () => {
    api.paginas[1] = pagina([anuncio('a-1')]);
    await pintar('/favoritos?pagina=abc');
    assert.equal(url(), '/favoritos');
    assert.deepEqual(api.pedidas, [1]);
  });
});
