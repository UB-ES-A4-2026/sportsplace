// US-25 (T25-2): corazón de favorito. Testing Library sobre jsdom, con `fetch` simulado.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

const api = { llamadas: [], fallo: null, pendiente: null };

// La API de favoritos, simulada con `fetch`: así pasan de verdad por api/anuncios.js y api/cliente.js.
// `fallo`: 'red' (sin conexión) o el código de error que devuelve la API.
globalThis.fetch = async (url, { method }) => {
  api.llamadas.push([method, url.replace('/api/favoritos/', '')]);
  if (api.pendiente) await api.pendiente;
  if (api.fallo === 'red') throw new TypeError('Failed to fetch');
  if (api.fallo) return Response.json({ error: { code: api.fallo, message: 'Error' } }, { status: 409 });
  return new Response(null, { status: 204 });
};

const { act, cleanup, fireEvent, render, screen } = await import('@testing-library/react');
const { default: BotonFavorito } = await import('./BotonFavorito.jsx');

beforeEach(() => {
  api.llamadas = [];
  api.fallo = null;
  api.pendiente = null;
});
afterEach(cleanup);

async function pulsar(nombre) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: nombre }));
  });
}

describe('BotonFavorito · tarjeta', () => {
  test('vacío: «Guardar en favoritos» como nombre y tooltip', () => {
    render(<BotonFavorito anuncioId="a-1" esFavorito={false} />);
    const boton = screen.getByRole('button', { name: 'Guardar en favoritos' });
    assert.equal(boton.getAttribute('title'), 'Guardar en favoritos');
    assert.equal(boton.dataset.favorito, 'false');
  });

  test('CA1: al pulsarlo se llena, llama a PUT y avisa en verde', async () => {
    const avisos = [];
    const cambios = [];
    render(<BotonFavorito anuncioId="a-1" esFavorito={false} onAviso={(a) => avisos.push(a)} onCambiado={(v) => cambios.push(v)} />);

    await pulsar('Guardar en favoritos');

    assert.ok(screen.getByRole('button', { name: 'Quitar de favoritos' }));
    assert.deepEqual(api.llamadas, [['PUT', 'a-1']]);
    assert.deepEqual(avisos, [{ tipo: 'exito', texto: 'Guardado en favoritos.' }]);
    assert.deepEqual(cambios, [true]);
  });

  test('CA1: lleno, al pulsarlo se vacía, llama a DELETE y avisa «Quitado de favoritos.»', async () => {
    const avisos = [];
    render(<BotonFavorito anuncioId="a-2" esFavorito onAviso={(a) => avisos.push(a)} />);

    await pulsar('Quitar de favoritos');

    assert.ok(screen.getByRole('button', { name: 'Guardar en favoritos' }));
    assert.deepEqual(api.llamadas, [['DELETE', 'a-2']]);
    assert.deepEqual(avisos, [{ tipo: 'exito', texto: 'Quitado de favoritos.' }]);
  });

  test('el cambio es optimista: el corazón se llena antes de que responda la API', async () => {
    let terminar;
    api.pendiente = new Promise((resolver) => { terminar = resolver; });
    render(<BotonFavorito anuncioId="a-1" esFavorito={false} />);

    fireEvent.click(screen.getByRole('button', { name: 'Guardar en favoritos' }));
    assert.ok(screen.getByRole('button', { name: 'Quitar de favoritos' }));

    // Un segundo clic mientras va la petición no lanza otra.
    fireEvent.click(screen.getByRole('button', { name: 'Quitar de favoritos' }));
    assert.equal(api.llamadas.length, 1);

    await act(async () => { terminar(); });
    assert.ok(screen.getByRole('button', { name: 'Quitar de favoritos' }));
  });

  test('CA2: si la API falla, vuelve a vacío y avisa en rojo; no avisa del cambio', async () => {
    api.fallo = 'red';
    const avisos = [];
    const cambios = [];
    render(<BotonFavorito anuncioId="a-1" esFavorito={false} onAviso={(a) => avisos.push(a)} onCambiado={(v) => cambios.push(v)} />);

    await pulsar('Guardar en favoritos');

    assert.ok(screen.getByRole('button', { name: 'Guardar en favoritos' }));
    assert.deepEqual(avisos, [{ tipo: 'error', texto: 'No se ha podido completar la acción. Inténtalo de nuevo.' }]);
    assert.deepEqual(cambios, []);
  });

  test('CA11: con 500 favoritos, el aviso del límite', async () => {
    api.fallo = 'LIMITE_FAVORITOS';
    const avisos = [];
    render(<BotonFavorito anuncioId="a-1" esFavorito={false} onAviso={(a) => avisos.push(a)} />);

    await pulsar('Guardar en favoritos');

    assert.equal(avisos[0].texto, 'Has llegado al máximo de 500 favoritos. Quita alguno para guardar otro.');
  });

  test('funciona sin onAviso ni onCambiado', async () => {
    render(<BotonFavorito anuncioId="a-1" esFavorito={false} />);
    await pulsar('Guardar en favoritos');
    api.fallo = 'red';
    await pulsar('Quitar de favoritos');
    assert.ok(screen.getByRole('button', { name: 'Quitar de favoritos' }));
  });

  test('CA4: si cambia `es_favorito` de la API (otra carga), el corazón lo sigue', () => {
    const { rerender } = render(<BotonFavorito anuncioId="a-1" esFavorito={false} />);
    rerender(<BotonFavorito anuncioId="a-1" esFavorito />);
    assert.ok(screen.getByRole('button', { name: 'Quitar de favoritos' }));
  });
});

describe('BotonFavorito · detalle (con texto)', () => {
  test('lleva el texto visible y cambia igual', async () => {
    render(<BotonFavorito anuncioId="a-3" esFavorito={false} conTexto />);
    const boton = screen.getByRole('button', { name: 'Guardar en favoritos' });
    assert.equal(boton.textContent, 'Guardar en favoritos');
    assert.equal(boton.getAttribute('title'), null);

    await pulsar('Guardar en favoritos');

    assert.equal(screen.getByRole('button', { name: 'Quitar de favoritos' }).dataset.favorito, 'true');
  });
});
