// US-65 CA7: el número de conversaciones sin leer de la cabecera. Testing Library sobre jsdom con la API simulada.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

const api = { respuesta: () => Promise.resolve(3), llamadas: 0 };

mock.module(new URL('../api/mensajes.js', import.meta.url).href, {
  namedExports: {
    contarNoLeidas: () => {
      api.llamadas += 1;
      return api.respuesta();
    },
  },
});

const { act, cleanup, renderHook, waitFor } = await import('@testing-library/react');
const { EVENTO_LEIDA, REFRESCO_NO_LEIDAS_MS } = await import('./bandeja.js');
const { default: useNoLeidas } = await import('./useNoLeidas.js');

beforeEach(() => {
  api.respuesta = () => Promise.resolve(3);
  api.llamadas = 0;
});
afterEach(() => {
  cleanup();
  mock.timers.reset();
});

describe('useNoLeidas (US-65 CA7)', () => {
  test('con sesión pide el número y lo devuelve', async () => {
    const { result } = renderHook(() => useNoLeidas(true, '/catalogo'));
    await waitFor(() => assert.equal(result.current, 3));
    assert.equal(api.llamadas, 1);
  });

  test('sin sesión no pide nada y devuelve 0', () => {
    const { result } = renderHook(() => useNoLeidas(false, '/'));
    assert.equal(result.current, 0);
    assert.equal(api.llamadas, 0);
  });

  test('vuelve a pedirlo al cambiar de página', async () => {
    const { result, rerender } = renderHook(({ clave }) => useNoLeidas(true, clave), { initialProps: { clave: '/catalogo' } });
    await waitFor(() => assert.equal(result.current, 3));
    api.respuesta = () => Promise.resolve(1);
    rerender({ clave: '/perfil' });
    await waitFor(() => assert.equal(result.current, 1));
    assert.equal(api.llamadas, 2);
  });

  test('vuelve a pedirlo cuando una conversación se marca como leída', async () => {
    const { result } = renderHook(() => useNoLeidas(true, '/mensajes/c1'));
    await waitFor(() => assert.equal(result.current, 3));
    api.respuesta = () => Promise.resolve(0);
    act(() => window.dispatchEvent(new window.Event(EVENTO_LEIDA)));
    await waitFor(() => assert.equal(result.current, 0));
  });

  test('vuelve a pedirlo cada 60 s', async () => {
    // Con el reloj simulado, waitFor (que también usa setInterval) no avanza: se esperan las promesas con act.
    mock.timers.enable({ apis: ['setInterval'] });
    const { result } = renderHook(() => useNoLeidas(true, '/catalogo'));
    await act(async () => {});
    assert.equal(result.current, 3);
    api.respuesta = () => Promise.resolve(5);
    await act(async () => mock.timers.tick(REFRESCO_NO_LEIDAS_MS - 1));
    assert.equal(api.llamadas, 1);
    await act(async () => mock.timers.tick(1));
    assert.equal(api.llamadas, 2);
    assert.equal(result.current, 5);
  });

  test('si la API falla o no da un número, se queda en 0', async () => {
    api.respuesta = () => Promise.reject(new Error('caída'));
    const { result, rerender } = renderHook(({ clave }) => useNoLeidas(true, clave), { initialProps: { clave: 'a' } });
    await waitFor(() => assert.equal(api.llamadas, 1));
    assert.equal(result.current, 0);
    api.respuesta = () => Promise.resolve('7');
    rerender({ clave: 'b' });
    await waitFor(() => assert.equal(api.llamadas, 2));
    assert.equal(result.current, 0);
  });
});
