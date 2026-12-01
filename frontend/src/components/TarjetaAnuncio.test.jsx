// US-25 (T25-2): corazón en la tarjeta del catálogo. Testing Library sobre jsdom, con la API de favoritos simulada.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';

const llamadas = [];

mock.module(new URL('../api/anuncios.js', import.meta.url).href, {
  namedExports: {
    guardarFavorito: async (id) => { llamadas.push(['PUT', id]); },
    quitarFavorito: async (id) => { llamadas.push(['DELETE', id]); },
  },
});

const { act, cleanup, fireEvent, render, screen } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes } = await import('react-router');
const { default: TarjetaAnuncio } = await import('./TarjetaAnuncio.jsx');

const ANUNCIO = {
  id: 'a-1',
  titulo: 'Balones de fútbol talla 5',
  modalidad: 'venta',
  precio_unitario_centimos: 1250,
  estado: 'activo',
  estado_material: 'buen_estado',
  unidades_disponibles: 12,
  foto_principal_url: null,
  publicado_en: '2026-11-20T10:00:00.000Z',
  centro: { id: 'c-a', nombre: 'Club Deportivo Norte', localidad: 'Madrid' },
  es_favorito: false,
};

function pintar(props) {
  return render(
    <MemoryRouter initialEntries={['/catalogo']}>
      <Routes>
        <Route path="catalogo" element={<ul><li><TarjetaAnuncio anuncio={ANUNCIO} {...props} /></li></ul>} />
        <Route path="anuncios/:id" element={<p>Detalle del anuncio</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  llamadas.length = 0;
});

describe('TarjetaAnuncio · corazón de favorito (US-25)', () => {
  test('sin `onAviso` (otras pantallas) no lleva corazón', () => {
    pintar();
    assert.equal(screen.queryByRole('button'), null);
    assert.equal(screen.getByRole('link').getAttribute('href'), '/anuncios/a-1');
  });

  test('con `onAviso`, el corazón va al lado del enlace, no dentro', () => {
    pintar({ onAviso: () => {} });
    const corazon = screen.getByRole('button', { name: 'Guardar en favoritos' });
    assert.equal(screen.getByRole('link').contains(corazon), false);
  });

  test('CA3: pulsar el corazón guarda el favorito y no abre el detalle', async () => {
    const avisos = [];
    pintar({ onAviso: (aviso) => avisos.push(aviso) });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar en favoritos' }));
    });

    assert.deepEqual(llamadas, [['PUT', 'a-1']]);
    assert.equal(screen.queryByText('Detalle del anuncio'), null);
    assert.ok(screen.getByRole('button', { name: 'Quitar de favoritos' }));
    assert.equal(avisos[0].texto, 'Guardado en favoritos.');
  });

  test('CA4: con `es_favorito` de la API, el corazón sale lleno', () => {
    render(
      <MemoryRouter>
        <TarjetaAnuncio anuncio={{ ...ANUNCIO, es_favorito: true }} onAviso={() => {}} />
      </MemoryRouter>,
    );
    assert.ok(screen.getByRole('button', { name: 'Quitar de favoritos' }));
  });

  test('CA5: un anuncio propio no lleva corazón', () => {
    render(
      <MemoryRouter>
        <TarjetaAnuncio anuncio={{ ...ANUNCIO, es_propio: true }} onAviso={() => {}} />
      </MemoryRouter>,
    );
    assert.equal(screen.queryByRole('button'), null);
  });
});
