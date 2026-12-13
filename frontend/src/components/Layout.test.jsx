// Diseño S2 (#304): botón «Menú» de la cabecera en móvil. Testing Library sobre jsdom, con la sesión, el contador de
// pedidos y el centro simulados (useAuth, useContadorPedidos y useCentro).
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

const estado = { usuario: { id: 'u-1', email: 'centro@ejemplo.test' }, pendientes: 0, noLeidas: 0, avisos: 0 };

// US-116: la campana pide el contador de avisos a la API (`fetch` simulado).
globalThis.fetch = async (url) => {
  if (new URL(url, 'http://localhost').pathname === '/api/avisos/contador') return Response.json({ no_leidos: estado.avisos });
  return new Response('', { status: 404 });
};

mock.module(new URL('../auth/useAuth.js', import.meta.url).href, {
  namedExports: { useAuth: () => ({ usuario: estado.usuario, cargando: false, cerrarSesion: async () => {} }) },
});
mock.module(new URL('../pedidos/useContadorPedidos.js', import.meta.url).href, {
  defaultExport: () => estado.pendientes,
});
mock.module(new URL('../mensajes/useNoLeidas.js', import.meta.url).href, {
  defaultExport: () => estado.noLeidas,
});
mock.module(new URL('../centro/useCentro.js', import.meta.url).href, {
  namedExports: { useCentro: () => ({ centro: { id: 'c-1', nombre: 'Club Natació Exemple' } }) },
});

const { act, cleanup, fireEvent, render, screen } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes } = await import('react-router');
const { default: Layout } = await import('./Layout.jsx');

function pintar(ruta = '/catalogo') {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="catalogo" element={<p>Pantalla del catálogo</p>} />
          <Route path="mis-anuncios" element={<p>Pantalla de mis anuncios</p>} />
          <Route path="/" element={<p>Portada</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const botonMenu = () => screen.getByRole('button', { name: 'Menú' });
const menu = () => screen.getByRole('navigation', { name: 'Principal' });
const punto = (contenedor) => contenedor.querySelector('.cabecera-boton-menu-aviso');

beforeEach(() => {
  estado.usuario = { id: 'u-1', email: 'centro@ejemplo.test' };
  estado.pendientes = 0;
  estado.noLeidas = 0;
  estado.avisos = 0;
});
afterEach(cleanup);

describe('Layout · «Menú» de la cabecera en móvil', () => {
  test('con sesión empieza cerrado y al pulsarlo se abre (aria-expanded y clase «abierto»)', () => {
    pintar();
    assert.equal(botonMenu().getAttribute('aria-expanded'), 'false');
    assert.equal(menu().classList.contains('abierto'), false);

    fireEvent.click(botonMenu());

    assert.equal(botonMenu().getAttribute('aria-expanded'), 'true');
    assert.equal(menu().classList.contains('abierto'), true);
  });

  test('vuelve a cerrarse al pulsarlo otra vez', () => {
    pintar();
    fireEvent.click(botonMenu());
    fireEvent.click(botonMenu());

    assert.equal(botonMenu().getAttribute('aria-expanded'), 'false');
    assert.equal(menu().classList.contains('abierto'), false);
  });

  test('Esc lo cierra y el foco vuelve a «Menú»', () => {
    pintar();
    fireEvent.click(botonMenu());
    screen.getByRole('link', { name: 'Mis anuncios' }).focus();

    fireEvent.keyDown(document, { key: 'Escape' });

    assert.equal(botonMenu().getAttribute('aria-expanded'), 'false');
    assert.equal(document.activeElement, botonMenu());
  });

  test('se cierra al navegar a otra ruta', () => {
    pintar();
    fireEvent.click(botonMenu());

    fireEvent.click(screen.getByRole('link', { name: 'Mis anuncios' }));

    assert.ok(screen.getByText('Pantalla de mis anuncios'));
    assert.equal(botonMenu().getAttribute('aria-expanded'), 'false');
    assert.equal(menu().classList.contains('abierto'), false);
  });

  test('el punto rojo sale con pedidos pendientes y el menú cerrado', () => {
    estado.pendientes = 3;
    const { container } = pintar();
    assert.ok(punto(container));

    fireEvent.click(botonMenu());
    assert.equal(punto(container), null);
  });

  test('sin pedidos pendientes no hay punto rojo', () => {
    const { container } = pintar();
    assert.equal(punto(container), null);
  });

  test('el punto rojo también sale con conversaciones sin leer', () => {
    estado.noLeidas = 2;
    const { container } = pintar();
    assert.ok(punto(container));
  });

  test('sin sesión no hay «Menú» y se ven «Registro» y «Entrar»', () => {
    estado.usuario = null;
    pintar('/');

    assert.equal(screen.queryByRole('button', { name: 'Menú' }), null);
    assert.ok(screen.getByRole('link', { name: 'Registro' }));
    assert.ok(screen.getByRole('link', { name: 'Entrar' }));
  });
});

describe('Layout · «Mensajes» con la burbuja de no leídas (US-65 CA1 y CA7)', () => {
  const enlaceMensajes = () => screen.getByRole('link', { name: /^Mensajes/ });

  test('«Mensajes» lleva a /mensajes y, sin conversaciones sin leer, no lleva burbuja', () => {
    pintar();
    assert.equal(enlaceMensajes().getAttribute('href'), '/mensajes');
    assert.equal(enlaceMensajes().textContent, 'Mensajes');
  });

  test('con conversaciones sin leer muestra su número («sin leer» solo para el lector de pantalla)', () => {
    estado.noLeidas = 2;
    pintar();
    assert.equal(enlaceMensajes().textContent, 'Mensajes2 sin leer');
    assert.equal(enlaceMensajes().querySelector('.contador-mensajes').firstChild.textContent, '2');
  });

  test('con 100 o más, «99+»', () => {
    estado.noLeidas = 140;
    pintar();
    assert.equal(enlaceMensajes().querySelector('.contador-mensajes').firstChild.textContent, '99+');
  });

  test('sin sesión no hay «Mensajes»', () => {
    estado.usuario = null;
    pintar('/');
    assert.equal(screen.queryByRole('link', { name: /^Mensajes/ }), null);
  });
});

describe('Layout · campana de avisos (US-116)', () => {
  const campana = () => screen.getByRole('button', { name: /^Avisos \(\d+ sin leer\)$/ });

  test('va entre «Mensajes» y «Publicar anuncio», con «Avisos (0 sin leer)» y sin insignia', async () => {
    await act(async () => { pintar(); });
    const acciones = campana().closest('.menu-acciones');
    assert.ok(acciones.firstElementChild.contains(campana()));
    assert.equal(acciones.children[1].textContent, 'Publicar anuncio');
    assert.equal(campana().getAttribute('aria-label'), 'Avisos (0 sin leer)');
    assert.equal(campana().querySelector('.campana-insignia'), null);
  });

  test('con avisos sin leer: la insignia y el punto rojo de «Menú»', async () => {
    estado.avisos = 4;
    let vista;
    await act(async () => { vista = pintar(); });
    assert.equal(campana().querySelector('.campana-insignia').textContent, '4');
    assert.ok(punto(vista.container));
  });

  test('sin sesión no hay campana', async () => {
    estado.usuario = null;
    await act(async () => { pintar('/'); });
    assert.equal(screen.queryByRole('button', { name: /^Avisos/ }), null);
  });
});
