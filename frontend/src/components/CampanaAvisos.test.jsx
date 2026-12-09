// US-116 (T116-3): campana de avisos y su panel. Testing Library sobre jsdom, con `fetch` simulado.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

const HACE_5_MIN = new Date(Date.now() - 5 * 60 * 1000).toISOString();

function aviso(id, cambios = {}) {
  return { id, tipo: 'pedido_nuevo', texto: `Aviso ${id}`, enlace: '/pedidos', leido: false, creado_en: HACE_5_MIN, ...cambios };
}

const api = {};

function reiniciar() {
  Object.assign(api, {
    noLeidos: 0, avisos: [], listas: [], lecturas: [], listaFalla: 0, listaPendiente: null, leerTodosFalla: false, leidosTodos: 0,
  });
}

globalThis.fetch = async (url, { method = 'GET' } = {}) => {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  if (pathname === '/api/avisos/contador') return Response.json({ no_leidos: api.noLeidos });
  if (pathname === '/api/avisos' && method === 'GET') {
    api.listas.push(searchParams.toString());
    if (api.listaPendiente) await api.listaPendiente;
    if (api.listaFalla > 0) {
      api.listaFalla -= 1;
      return new Response('', { status: 500 });
    }
    return Response.json({ avisos: api.avisos, pagina: 1, total: api.avisos.length, no_leidos: api.noLeidos });
  }
  if (pathname === '/api/avisos/leer-todos') {
    if (api.leerTodosFalla) throw new TypeError('Failed to fetch');
    api.leidosTodos += 1;
    const marcados = api.noLeidos;
    api.noLeidos = 0;
    return Response.json({ marcados });
  }
  if (pathname.endsWith('/leer')) {
    api.lecturas.push(pathname);
    api.noLeidos = Math.max(0, api.noLeidos - 1);
    return Response.json({ aviso: { leido: true } });
  }
  return new Response('', { status: 404 });
};

const { act, cleanup, fireEvent, render, screen, within } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes, useLocation } = await import('react-router');
const { default: AvisosProvider } = await import('../avisos/AvisosProvider.jsx');
const { default: CampanaAvisos } = await import('./CampanaAvisos.jsx');

function Pantalla() {
  const { pathname } = useLocation();
  return (
    <>
      <header><CampanaAvisos /></header>
      <main><p data-testid="ruta">{pathname}</p></main>
    </>
  );
}

async function pintar() {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/catalogo']}>
        <AvisosProvider activo>
          <Routes><Route path="*" element={<Pantalla />} /></Routes>
        </AvisosProvider>
      </MemoryRouter>,
    );
  });
}

const campana = () => screen.getByRole('button', { name: /^Avisos \(\d+ sin leer\)$/ });
const panel = () => screen.queryByRole('region', { name: 'Avisos' });
const ruta = () => screen.getByTestId('ruta').textContent;

async function abrir() {
  await act(async () => { fireEvent.click(campana()); });
}

beforeEach(reiniciar);
afterEach(cleanup);

describe('CampanaAvisos · insignia (CA1)', () => {
  test('sin no leídos: «Avisos (0 sin leer)» y sin número', async () => {
    await pintar();
    assert.equal(campana().getAttribute('aria-label'), 'Avisos (0 sin leer)');
    assert.equal(campana().querySelector('.campana-insignia'), null);
  });

  test('con 3: el número y «Avisos (3 sin leer)»', async () => {
    api.noLeidos = 3;
    await pintar();
    assert.equal(campana().getAttribute('aria-label'), 'Avisos (3 sin leer)');
    assert.equal(campana().querySelector('.campana-insignia').textContent, '3');
  });

  test('con 100: «99+», pero el nombre dice el número real', async () => {
    api.noLeidos = 100;
    await pintar();
    assert.equal(campana().getAttribute('aria-label'), 'Avisos (100 sin leer)');
    assert.equal(campana().querySelector('.campana-insignia').textContent, '99+');
  });
});

describe('CampanaAvisos · panel (CA4)', () => {
  test('pide los 10 últimos, enseña «Cargando…» y no marca nada', async () => {
    let soltar;
    api.listaPendiente = new Promise((resolver) => { soltar = resolver; });
    api.noLeidos = 2;
    api.avisos = [aviso('a1'), aviso('a2', { leido: true })];
    await pintar();
    await abrir();

    assert.equal(campana().getAttribute('aria-expanded'), 'true');
    assert.equal(within(panel()).getByRole('status').textContent, 'Cargando…');
    await act(async () => { soltar(); });

    assert.deepEqual(api.listas, ['limite=10']);
    assert.ok(within(panel()).getByRole('heading', { name: 'Avisos' }));
    const [noLeido, leido] = within(panel()).getAllByRole('listitem');
    assert.ok(noLeido.classList.contains('aviso-fila-sin-leer'));
    assert.equal(leido.classList.contains('aviso-fila-sin-leer'), false);
    assert.ok(within(noLeido).getByText('hace 5 min'));
    assert.deepEqual(api.lecturas, []);
    assert.equal(within(panel()).getByRole('link', { name: 'Ver todos los avisos' }).getAttribute('href'), '/avisos');
  });

  test('si falla: «No se ha podido cargar. » y «Reintentar» lo vuelve a pedir', async () => {
    api.listaFalla = 1;
    api.avisos = [aviso('a1')];
    await pintar();
    await abrir();
    assert.equal(within(panel()).getByRole('alert').textContent, 'No se ha podido cargar. Reintentar');

    await act(async () => { fireEvent.click(within(panel()).getByRole('button', { name: 'Reintentar' })); });
    assert.ok(within(panel()).getByText('Aviso a1'));
    assert.equal(api.listas.length, 2);
  });

  test('sin avisos: «No tienes avisos.» y sin «Marcar todos como leídos»', async () => {
    await pintar();
    await abrir();
    assert.ok(within(panel()).getByText('No tienes avisos.'));
    assert.equal(within(panel()).queryByRole('button', { name: 'Marcar todos como leídos' }), null);
  });
});

describe('CampanaAvisos · pulsar un aviso (CA6 a CA8)', () => {
  test('uno no leído: lo marca, va a su enlace, baja la insignia y cierra el panel', async () => {
    api.noLeidos = 2;
    api.avisos = [aviso('a1', { enlace: '/pedidos/p-1' })];
    await pintar();
    await abrir();

    await act(async () => { fireEvent.click(within(panel()).getByText('Aviso a1')); });

    assert.equal(ruta(), '/pedidos/p-1');
    assert.deepEqual(api.lecturas, ['/api/avisos/a1/leer']);
    assert.equal(campana().getAttribute('aria-label'), 'Avisos (1 sin leer)');
    assert.equal(panel(), null);
  });

  test('uno ya leído: solo navega', async () => {
    api.noLeidos = 1;
    api.avisos = [aviso('a2', { leido: true, enlace: '/mensajes' })];
    await pintar();
    await abrir();
    await act(async () => { fireEvent.click(within(panel()).getByText('Aviso a2')); });
    assert.equal(ruta(), '/mensajes');
    assert.deepEqual(api.lecturas, []);
    assert.equal(campana().getAttribute('aria-label'), 'Avisos (1 sin leer)');
  });

  test('un aviso cuyo enlace es la página actual también cierra el panel', async () => {
    api.avisos = [aviso('a3', { leido: true, enlace: '/catalogo' })];
    await pintar();
    await abrir();
    await act(async () => { fireEvent.click(within(panel()).getByText('Aviso a3')); });
    assert.equal(panel(), null);
  });
});

describe('CampanaAvisos · «Marcar todos como leídos» (CA9)', () => {
  test('deja la campana sin insignia y los avisos sin negrita', async () => {
    api.noLeidos = 2;
    api.avisos = [aviso('a1'), aviso('a2')];
    await pintar();
    await abrir();

    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Marcar todos como leídos' }));
    });

    assert.equal(api.leidosTodos, 1);
    assert.equal(campana().getAttribute('aria-label'), 'Avisos (0 sin leer)');
    assert.equal(panel().querySelectorAll('.aviso-fila-sin-leer').length, 0);
    assert.equal(within(panel()).queryByRole('button', { name: 'Marcar todos como leídos' }), null);
  });

  test('si falla, el aviso rojo y la insignia sigue igual', async () => {
    api.noLeidos = 2;
    api.avisos = [aviso('a1')];
    api.leerTodosFalla = true;
    await pintar();
    await abrir();
    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Marcar todos como leídos' }));
    });
    assert.equal(within(panel()).getByRole('alert').textContent, 'No se ha podido completar la acción. Inténtalo de nuevo.');
    assert.equal(campana().getAttribute('aria-label'), 'Avisos (2 sin leer)');
  });
});

describe('CampanaAvisos · cerrar el panel (CA5)', () => {
  test('con Esc, y el foco vuelve a la campana', async () => {
    await pintar();
    await abrir();
    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
    assert.equal(panel(), null);
    assert.equal(document.activeElement, campana());
  });

  test('otra tecla no lo cierra; pulsar fuera, sí', async () => {
    await pintar();
    await abrir();
    await act(async () => { fireEvent.keyDown(document, { key: 'Enter' }); });
    assert.ok(panel());
    await act(async () => { fireEvent.pointerDown(screen.getByTestId('ruta')); });
    assert.equal(panel(), null);
  });

  test('pulsar dentro no lo cierra; volver a pulsar la campana, sí', async () => {
    await pintar();
    await abrir();
    await act(async () => { fireEvent.pointerDown(within(panel()).getByRole('heading', { name: 'Avisos' })); });
    assert.ok(panel());
    await abrir();
    assert.equal(panel(), null);
    assert.equal(campana().getAttribute('aria-expanded'), 'false');
  });

  test('«Ver todos los avisos» lleva a /avisos y lo cierra', async () => {
    await pintar();
    await abrir();
    await act(async () => { fireEvent.click(within(panel()).getByRole('link', { name: 'Ver todos los avisos' })); });
    assert.equal(ruta(), '/avisos');
    assert.equal(panel(), null);
  });
});
