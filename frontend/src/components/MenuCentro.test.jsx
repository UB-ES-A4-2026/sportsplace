// US-25 (T25-2): «Favoritos» en el menú del centro. Testing Library sobre jsdom, con el centro simulado.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';

mock.module(new URL('../centro/useCentro.js', import.meta.url).href, {
  namedExports: { useCentro: () => ({ centro: { id: 'c-1', nombre: 'Escuela Deportiva Sur' } }) },
});
mock.module(new URL('../auth/useAuth.js', import.meta.url).href, {
  namedExports: { useAuth: () => ({ usuario: { id: 'u-1' }, cargando: false, cerrarSesion: async () => {} }) },
});

const { cleanup, fireEvent, render, screen } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes } = await import('react-router');
const { default: MenuCentro } = await import('./MenuCentro.jsx');

function pintar() {
  return render(
    <MemoryRouter initialEntries={['/catalogo']}>
      <MenuCentro />
      <Routes>
        <Route path="catalogo" element={<p>Pantalla del catálogo</p>} />
        <Route path="favoritos" element={<p>Pantalla de favoritos</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('MenuCentro · «Favoritos» (US-25)', () => {
  test('el menú lleva «Mi perfil», «Favoritos» y «Cerrar sesión», en ese orden', () => {
    pintar();
    fireEvent.click(screen.getByRole('button', { name: /Escuela Deportiva Sur/ }));

    const opciones = [...document.querySelectorAll('.menu-centro-opciones > *')].map((opcion) => opcion.textContent);
    assert.deepEqual(opciones.slice(0, 2), ['Mi perfil', 'Favoritos']);
    assert.match(opciones.at(-1), /Cerrar sesión/);
  });

  test('«Favoritos» lleva a /favoritos y cierra el menú', () => {
    pintar();
    const boton = screen.getByRole('button', { name: /Escuela Deportiva Sur/ });
    fireEvent.click(boton);

    fireEvent.click(screen.getByRole('link', { name: 'Favoritos' }));

    assert.ok(screen.getByText('Pantalla de favoritos'));
    assert.equal(boton.getAttribute('aria-expanded'), 'false');
  });
});
