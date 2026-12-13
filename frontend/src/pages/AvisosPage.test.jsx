// US-116 (T116-3): pantalla /avisos. Testing Library sobre jsdom, con `fetch` simulado.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

const HACE_3_H = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();

function aviso(n, cambios = {}) {
  return { id: `a${n}`, tipo: 'pedido_nuevo', texto: `Aviso ${n}`, enlace: '/pedidos', leido: false, creado_en: HACE_3_H, ...cambios };
}

const api = {};

function reiniciar() {
  Object.assign(api, { todos: [], noLeidos: 0, listas: [], lecturas: [], falla: 0, leerTodosFalla: false });
}

// GET /api/avisos devuelve la página pedida de `api.todos` (o solo los no leídos) con su total.
globalThis.fetch = async (url, { method = 'GET' } = {}) => {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  if (pathname === '/api/avisos/contador') return Response.json({ no_leidos: api.noLeidos });
  if (pathname === '/api/avisos' && method === 'GET') {
    api.listas.push(searchParams.toString());
    if (api.falla > 0) {
      api.falla -= 1;
      throw new TypeError('Failed to fetch');
    }
    const pagina = Number(searchParams.get('pagina'));
    const limite = Number(searchParams.get('limite'));
    const todos = searchParams.get('solo_no_leidos') === 'true' ? api.todos.filter((a) => !a.leido) : api.todos;
    return Response.json({
      avisos: todos.slice((pagina - 1) * limite, pagina * limite), pagina, total: todos.length, no_leidos: api.noLeidos,
    });
  }
  if (pathname === '/api/avisos/leer-todos') {
    if (api.leerTodosFalla) throw new TypeError('Failed to fetch');
    const marcados = api.noLeidos;
    api.noLeidos = 0;
    return Response.json({ marcados });
  }
  if (pathname.endsWith('/leer')) {
    api.lecturas.push(pathname);
    return Response.json({ aviso: { leido: true } });
  }
  return new Response('', { status: 404 });
};

const { act, cleanup, fireEvent, render, screen, within } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes, useLocation } = await import('react-router');
const { default: AvisosProvider } = await import('../avisos/AvisosProvider.jsx');
const { useAvisos } = await import('../avisos/contexto.js');
const { default: AvisosPage } = await import('./AvisosPage.jsx');

function Ubicacion() {
  const { pathname, search } = useLocation();
  const { noLeidos } = useAvisos();
  return (
    <>
      <span data-testid="url">{`${pathname}${search}`}</span>
      <span data-testid="insignia">{noLeidos}</span>
    </>
  );
}

async function pintar(ruta = '/avisos') {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[ruta]}>
        <AvisosProvider activo>
          <Ubicacion />
          <Routes>
            <Route path="avisos" element={<AvisosPage />} />
            <Route path="pedidos" element={<p>Pantalla de pedidos</p>} />
          </Routes>
        </AvisosProvider>
      </MemoryRouter>,
    );
  });
}

const url = () => screen.getByTestId('url').textContent;
const insignia = () => Number(screen.getByTestId('insignia').textContent);
const filas = () => screen.queryAllByRole('listitem');
const pestana = (nombre) => screen.getByRole('tab', { name: nombre });

async function pulsar(elemento) {
  await act(async () => { fireEvent.click(elemento); });
}

beforeEach(reiniciar);
afterEach(cleanup);

describe('/avisos · lista y pestañas', () => {
  test('título «Avisos», pestaña «Todos» elegida y los avisos con su fecha', async () => {
    api.todos = [aviso(1), aviso(2, { leido: true })];
    api.noLeidos = 1;
    await pintar();

    assert.ok(screen.getByRole('heading', { level: 1, name: 'Avisos' }));
    assert.equal(pestana('Todos').getAttribute('aria-selected'), 'true');
    assert.deepEqual(api.listas, ['pagina=1&limite=20']);
    assert.equal(filas().length, 2);
    assert.ok(filas()[0].classList.contains('aviso-fila-sin-leer'));
    assert.equal(filas()[1].classList.contains('aviso-fila-sin-leer'), false);
    assert.equal(within(filas()[0]).getByText('hace 3 h').textContent, 'hace 3 h');
  });

  test('«Sin leer» pide solo los no leídos y cambia la URL; vacía, su texto', async () => {
    api.todos = [aviso(1, { leido: true })];
    await pintar();
    await pulsar(pestana('Sin leer'));

    assert.equal(url(), '/avisos?pestana=sin-leer');
    assert.equal(api.listas.at(-1), 'pagina=1&limite=20&solo_no_leidos=true');
    assert.ok(screen.getByText('No tienes avisos sin leer.'));

    await pulsar(pestana('Todos'));
    assert.equal(url(), '/avisos');
    await pulsar(pestana('Todos'));
    assert.equal(url(), '/avisos');
  });

  test('sin avisos: «No tienes avisos.»', async () => {
    await pintar();
    assert.ok(screen.getByText('No tienes avisos.'));
    assert.equal(screen.queryByRole('button', { name: 'Marcar todos como leídos' }), null);
  });

  test('las flechas cambian de pestaña y llevan el foco', async () => {
    await pintar();
    await act(async () => { fireEvent.keyDown(pestana('Todos'), { key: 'ArrowRight' }); });
    assert.equal(url(), '/avisos?pestana=sin-leer');
    assert.equal(document.activeElement, pestana('Sin leer'));
    await act(async () => { fireEvent.keyDown(pestana('Sin leer'), { key: 'ArrowLeft' }); });
    assert.equal(url(), '/avisos');
    await act(async () => { fireEvent.keyDown(pestana('Todos'), { key: 'Enter' }); });
    assert.equal(url(), '/avisos');
  });

  test('con la API caída: «No se ha podido cargar. » y «Reintentar»', async () => {
    api.falla = 1;
    api.todos = [aviso(1)];
    await pintar();
    assert.equal(screen.getByRole('alert').textContent, 'No se ha podido cargar. Reintentar');
    await pulsar(screen.getByRole('button', { name: 'Reintentar' }));
    assert.equal(filas().length, 1);
  });
});

describe('/avisos · páginas de 20 (E2E-4)', () => {
  test('45 avisos: 20, 20 y 5, con «Siguiente» deshabilitado al final; «Anterior» vuelve', async () => {
    api.todos = Array.from({ length: 45 }, (_, i) => aviso(i + 1));
    api.noLeidos = 45;
    await pintar();

    assert.equal(filas().length, 20);
    assert.equal(screen.getByRole('button', { name: 'Anterior' }).disabled, true);
    await pulsar(screen.getByRole('button', { name: 'Siguiente' }));
    assert.equal(url(), '/avisos?pagina=2');
    assert.equal(filas().length, 20);
    assert.ok(screen.getByText('Aviso 21'));
    await pulsar(screen.getByRole('button', { name: 'Siguiente' }));
    assert.equal(filas().length, 5);
    assert.ok(screen.getByText('Página 3 de 3'));
    assert.equal(screen.getByRole('button', { name: 'Siguiente' }).disabled, true);

    await pulsar(screen.getByRole('button', { name: 'Anterior' }));
    assert.equal(url(), '/avisos?pagina=2');
    // Ver la lista no marca nada como leído (CA6).
    assert.deepEqual(api.lecturas, []);
  });

  test('una página mayor que la última va a la última', async () => {
    api.todos = Array.from({ length: 25 }, (_, i) => aviso(i + 1));
    await pintar('/avisos?pagina=9');
    assert.equal(url(), '/avisos?pagina=2');
    assert.equal(filas().length, 5);
  });
});

describe('/avisos · marcar como leídos (CA6, CA7 y CA9)', () => {
  test('pulsar un aviso no leído lo marca, baja la insignia y va a su enlace', async () => {
    api.todos = [aviso(1), aviso(2)];
    api.noLeidos = 2;
    await pintar();
    assert.equal(insignia(), 2);

    await pulsar(screen.getByText('Aviso 1'));

    assert.deepEqual(api.lecturas, ['/api/avisos/a1/leer']);
    assert.equal(url(), '/pedidos');
  });

  test('el aviso pulsado deja de ir en negrita si la página sigue', async () => {
    api.todos = [aviso(1, { enlace: '/avisos' })];
    api.noLeidos = 1;
    await pintar();
    await pulsar(screen.getByText('Aviso 1'));
    assert.equal(filas()[0].classList.contains('aviso-fila-sin-leer'), false);
  });

  test('«Marcar todos como leídos»: insignia a 0, sin negrita y sin el botón', async () => {
    api.todos = [aviso(1), aviso(2), aviso(3)];
    api.noLeidos = 3;
    await pintar();

    await pulsar(screen.getByRole('button', { name: 'Marcar todos como leídos' }));

    assert.equal(insignia(), 0);
    assert.equal(document.querySelectorAll('.aviso-fila-sin-leer').length, 0);
    assert.equal(screen.queryByRole('button', { name: 'Marcar todos como leídos' }), null);
  });

  test('si falla «Marcar todos como leídos», el aviso rojo', async () => {
    api.todos = [aviso(1)];
    api.noLeidos = 1;
    api.leerTodosFalla = true;
    await pintar();
    await pulsar(screen.getByRole('button', { name: 'Marcar todos como leídos' }));
    assert.equal(screen.getByRole('alert').textContent, 'No se ha podido completar la acción. Inténtalo de nuevo.');
    assert.equal(insignia(), 1);
  });
});
