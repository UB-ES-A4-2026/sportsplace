// US-116 (T116-3): contador de avisos sin leer. Testing Library sobre jsdom, con `fetch` y el reloj simulados.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

const api = { noLeidos: 0, falla: false, peticiones: [], lecturas: [], leerPendiente: null, leerFalla: false, marcados: 0 };

globalThis.fetch = async (url, { method = 'GET' } = {}) => {
  const ruta = new URL(url, 'http://localhost').pathname;
  api.peticiones.push(`${method} ${ruta}`);
  if (ruta === '/api/avisos/contador') {
    if (api.falla) throw new TypeError('Failed to fetch');
    return Response.json({ no_leidos: api.noLeidos });
  }
  if (ruta === '/api/avisos/leer-todos') return Response.json({ marcados: api.marcados });
  if (ruta.endsWith('/leer')) {
    api.lecturas.push(ruta);
    if (api.leerPendiente) await api.leerPendiente;
    if (api.leerFalla) return Response.json({ error: { code: 'NO_ENCONTRADO' } }, { status: 404 });
    return Response.json({ aviso: { leido: true } });
  }
  return Response.json({ error: { code: 'NO_ENCONTRADO' } }, { status: 404 });
};

let visibilidad = 'visible';
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibilidad });

const { act, cleanup, fireEvent, render, screen } = await import('@testing-library/react');
const { MemoryRouter, Link, Route, Routes } = await import('react-router');
const { default: AvisosProvider } = await import('./AvisosProvider.jsx');
const { useAvisos } = await import('./contexto.js');

const resultado = { marcados: null, fallo: null };

function Consumidor() {
  const { noLeidos, leer, leerTodos } = useAvisos();
  return (
    <div>
      <p data-testid="no-leidos">{noLeidos}</p>
      <button type="button" onClick={() => leer({ id: 'a1', leido: false })}>Leer a1</button>
      <button type="button" onClick={() => leer({ id: 'a2', leido: true })}>Leer a2 leído</button>
      <button type="button" onClick={() => leerTodos().then((n) => { resultado.marcados = n; })}>Leer todos</button>
      <Link to="/otra">Otra</Link>
    </div>
  );
}

async function pintar({ activo = true } = {}) {
  let vista;
  await act(async () => {
    vista = render(
      <MemoryRouter initialEntries={['/una']}>
        <AvisosProvider activo={activo}>
          <Routes>
            <Route path="*" element={<Consumidor />} />
          </Routes>
        </AvisosProvider>
      </MemoryRouter>,
    );
  });
  return vista;
}

const noLeidos = () => Number(screen.getByTestId('no-leidos').textContent);
const contadores = () => api.peticiones.filter((p) => p === 'GET /api/avisos/contador').length;

async function pulsar(nombre) {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: nombre })); });
}

beforeEach(() => {
  Object.assign(api, { noLeidos: 0, falla: false, peticiones: [], lecturas: [], leerPendiente: null, leerFalla: false, marcados: 0 });
  visibilidad = 'visible';
  resultado.marcados = null;
});
afterEach(() => {
  cleanup();
  mock.timers.reset();
});

describe('AvisosProvider · contador (CA1 a CA3)', () => {
  test('al entrar pide el contador', async () => {
    api.noLeidos = 3;
    await pintar();
    assert.equal(noLeidos(), 3);
    assert.equal(contadores(), 1);
  });

  test('sin sesión no pide nada y da 0', async () => {
    api.noLeidos = 3;
    await pintar({ activo: false });
    assert.equal(noLeidos(), 0);
    assert.equal(contadores(), 0);
  });

  test('CA2: en cada cambio de ruta lo vuelve a pedir', async () => {
    await pintar();
    api.noLeidos = 2;
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Otra' })); });
    assert.equal(contadores(), 2);
    assert.equal(noLeidos(), 2);
  });

  test('CA2: cada 30 s con la pestaña visible; oculta, nada; al volver a verla, lo pide', async () => {
    mock.timers.enable({ apis: ['setInterval'] });
    await pintar();
    api.noLeidos = 1;
    await act(async () => { mock.timers.tick(30000); });
    assert.equal(contadores(), 2);
    assert.equal(noLeidos(), 1);

    visibilidad = 'hidden';
    await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')); });
    await act(async () => { mock.timers.tick(120000); });
    assert.equal(contadores(), 2);

    api.noLeidos = 0;
    visibilidad = 'visible';
    await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')); });
    assert.equal(contadores(), 3);
    assert.equal(noLeidos(), 0);
  });

  test('CA3: si el contador falla se queda el último valor', async () => {
    mock.timers.enable({ apis: ['setInterval'] });
    api.noLeidos = 2;
    await pintar();
    api.falla = true;
    await act(async () => { mock.timers.tick(30000); });
    assert.equal(noLeidos(), 2);

    api.falla = false;
    api.noLeidos = 3;
    await act(async () => { mock.timers.tick(30000); });
    assert.equal(noLeidos(), 3);
  });
});

describe('AvisosProvider · leer (CA6 a CA9)', () => {
  test('CA7: pulsar un aviso no leído lo resta al momento, sin esperar a la API', async () => {
    let terminar;
    api.leerPendiente = new Promise((resolver) => { terminar = resolver; });
    api.noLeidos = 2;
    await pintar();

    await pulsar('Leer a1');
    assert.equal(noLeidos(), 1);
    assert.deepEqual(api.lecturas, ['/api/avisos/a1/leer']);

    // Un contador que aún cuenta el aviso no vuelve a subir la insignia.
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Otra' })); });
    assert.equal(noLeidos(), 1);

    // La lectura responde y el siguiente contador ya la cuenta.
    await act(async () => { terminar(); });
    api.noLeidos = 1;
    await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')); });
    assert.equal(noLeidos(), 1);
  });

  test('CA8: pulsar un aviso ya leído no llama a la API', async () => {
    api.noLeidos = 1;
    await pintar();
    await pulsar('Leer a2 leído');
    assert.deepEqual(api.lecturas, []);
    assert.equal(noLeidos(), 1);
  });

  test('si la lectura falla, el aviso vuelve a contar', async () => {
    api.noLeidos = 1;
    api.leerFalla = true;
    await pintar();
    await pulsar('Leer a1');
    assert.equal(noLeidos(), 1);
  });

  test('CA9: «Marcar todos como leídos» deja la insignia en 0 y devuelve cuántos ha marcado', async () => {
    api.noLeidos = 5;
    api.marcados = 5;
    await pintar();
    await pulsar('Leer todos');
    assert.equal(noLeidos(), 0);
    assert.equal(resultado.marcados, 5);
  });

  test('sin sesión, leer no hace nada', async () => {
    await pintar({ activo: false });
    await pulsar('Leer a1');
    assert.deepEqual(api.lecturas, []);
  });

  test('al cerrar la sesión vuelve a 0', async () => {
    api.noLeidos = 4;
    const { rerender } = await pintar();
    assert.equal(noLeidos(), 4);
    await act(async () => {
      rerender(
        <MemoryRouter initialEntries={['/una']}>
          <AvisosProvider activo={false}>
            <Consumidor />
          </AvisosProvider>
        </MemoryRouter>,
      );
    });
    assert.equal(noLeidos(), 0);
  });
});

describe('AvisosProvider · al abrir una conversación (US-47 CA6)', () => {
  test('cuando /mensajes/:id marca la conversación como leída, la campana vuelve a contar', async () => {
    api.noLeidos = 1;
    await pintar();
    assert.equal(noLeidos(), 1);

    // La API ya ha marcado como leídos los avisos de esa conversación: el contador baja a 0.
    api.noLeidos = 0;
    await act(async () => { window.dispatchEvent(new window.Event('sportsplace:conversacion-leida')); });

    assert.equal(contadores(), 2);
    assert.equal(noLeidos(), 0);
  });

  test('sin sesión, el aviso de la conversación no pide nada', async () => {
    await pintar({ activo: false });
    await act(async () => { window.dispatchEvent(new window.Event('sportsplace:conversacion-leida')); });
    assert.equal(contadores(), 0);
  });

  test('al salir de la pantalla deja de escuchar', async () => {
    const { unmount } = await pintar();
    unmount();
    await act(async () => { window.dispatchEvent(new window.Event('sportsplace:conversacion-leida')); });
    assert.equal(contadores(), 1);
  });
});

describe('useAvisos sin proveedor', () => {
  test('da 0 y acciones que no hacen nada', async () => {
    let valor;
    function Sin() {
      valor = useAvisos();
      return null;
    }
    render(<Sin />);
    assert.equal(valor.noLeidos, 0);
    assert.equal(valor.leer(), undefined);
    assert.equal(await valor.leerTodos(), 0);
    assert.equal(valor.refrescar(), undefined);
  });
});
