// /pedidos (US-109) con «Pendiente de valorar» (US-44 CA10, T44-2), con la API simulada con `fetch`.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

const fila = (id, titulo, cambios = {}) => ({
  id,
  anuncio: { id: `a-${id}`, titulo, foto_principal_url: null },
  otro_centro: { id: 'c2', nombre: 'Club Esportiu Les Corts' },
  unidades: 4,
  modalidad: 'venta',
  total_centimos: 3400,
  estado: 'recibido',
  pagado_en: '2026-12-02T10:00:00Z',
  creado_en: '2026-12-01T08:30:00Z',
  metodo_entrega: 'recogida',
  puedo_valorar: false,
  ...cambios,
});

const PEDIDOS = [
  fila('p1', 'Balones de baloncesto talla 7', { puedo_valorar: true }),
  fila('p2', 'Petos de entrenamiento', { puedo_valorar: false }),
  fila('p3', 'Conos de entrenamiento', { estado: 'aceptado', pagado_en: null, foto: null }),
  fila('p4', 'Vallas de atletismo', { estado: 'pendiente', pagado_en: null, modalidad: 'donacion', total_centimos: 0, anuncio: { id: 'a4', titulo: 'Vallas de atletismo', foto_principal_url: 'https://x/v.jpg' } }),
];

// GET /api/pedidos responde lo que diga `api.lista(rol, pagina)`; el contador, `api.pendientes`.
const api = { lista: null, pendientes: 0, pedidas: [] };

globalThis.fetch = async (url) => {
  const direccion = new URL(url, 'http://localhost');
  if (direccion.pathname === '/api/pedidos/contador') return Response.json({ recibidos_pendientes: api.pendientes });
  if (direccion.pathname === '/api/pedidos') {
    const rol = direccion.searchParams.get('rol');
    const pagina = Number(direccion.searchParams.get('pagina'));
    api.pedidas.push(`${rol}#${pagina}`);
    return api.lista(rol, pagina);
  }
  return Response.json({ error: { code: 'NO_ENCONTRADO', message: 'No' } }, { status: 404 });
};

const { act, cleanup, fireEvent, render, screen, within } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes, useLocation } = await import('react-router');
const { default: PedidosPage } = await import('./PedidosPage.jsx');

function Ubicacion() {
  const { pathname, search } = useLocation();
  return <span data-testid="url">{`${pathname}${search}`}</span>;
}

async function pintar(ruta = '/pedidos?pestana=realizados') {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[ruta]}>
        <Ubicacion />
        <Routes>
          <Route path="pedidos" element={<PedidosPage />} />
          <Route path="pedidos/:id" element={<p>Detalle del pedido</p>} />
        </Routes>
      </MemoryRouter>,
    );
  });
}

const url = () => screen.getByTestId('url').textContent;
const filaDe = (titulo) => screen.getAllByRole('row').find((tr) => tr.textContent.includes(titulo));

beforeEach(() => {
  api.lista = () => Response.json({ pedidos: PEDIDOS, pagina: 1, por_pagina: 20, total: PEDIDOS.length });
  api.pendientes = 0;
  api.pedidas = [];
});
afterEach(cleanup);

describe('/pedidos · «Pendiente de valorar» (US-44 CA10)', () => {
  test('sale solo en los pedidos que aún puedo valorar, en la columna del estado', async () => {
    await pintar();
    const pendiente = within(filaDe('Balones de baloncesto talla 7')).getByText('Pendiente de valorar');
    assert.ok(pendiente.closest('td.pedidos-estado'));
    assert.equal(within(filaDe('Petos de entrenamiento')).queryByText('Pendiente de valorar'), null);
    assert.equal(within(filaDe('Conos de entrenamiento')).queryByText('Pendiente de valorar'), null);
  });

  test('pulsar la fila lleva al pedido para valorarlo', async () => {
    await pintar();
    await act(async () => { fireEvent.click(filaDe('Balones de baloncesto talla 7')); });
    assert.equal(url(), '/pedidos/p1');
  });
});

describe('/pedidos · la pantalla en la que va la etiqueta (US-109)', () => {
  test('pestañas: «Recibidos» con sus pendientes, y cambiar de pestaña cambia la URL', async () => {
    api.pendientes = 2;
    await pintar('/pedidos?pestana=recibidos');
    assert.match(screen.getByRole('tab', { name: /Recibidos/ }).textContent, /2 pendientes/);
    await act(async () => { fireEvent.click(screen.getByRole('tab', { name: 'Realizados' })); });
    assert.equal(url(), '/pedidos?pestana=realizados');
    await act(async () => { fireEvent.keyDown(screen.getByRole('tab', { name: 'Realizados' }), { key: 'ArrowRight' }); });
    assert.equal(url(), '/pedidos?pestana=recibidos');
    // Otra tecla no hace nada y pulsar la pestaña activa tampoco.
    await act(async () => { fireEvent.keyDown(screen.getByRole('tab', { name: /Recibidos/ }), { key: 'Enter' }); });
    await act(async () => { fireEvent.click(screen.getByRole('tab', { name: /Recibidos/ })); });
    assert.equal(url(), '/pedidos?pestana=recibidos');
  });

  test('sin pedidos: el texto de cada pestaña y, en «Realizados», «Ir al catálogo»', async () => {
    api.lista = () => Response.json({ pedidos: [], pagina: 1, por_pagina: 20, total: 0 });
    await pintar('/pedidos?pestana=recibidos');
    assert.ok(screen.getByText('Todavía no has recibido pedidos. Cuando otro centro pida tu material, aparecerá aquí.'));
    cleanup();
    await pintar('/pedidos?pestana=realizados');
    assert.ok(screen.getByText('Todavía no has hecho pedidos.'));
    assert.equal(screen.getByRole('link', { name: 'Ir al catálogo' }).getAttribute('href'), '/catalogo');
  });

  test('con la API caída: «No se ha podido cargar. » y «Reintentar» vuelve a pedirla', async () => {
    let falla = true;
    api.lista = () => (falla
      ? Response.json({ error: { code: 'ERROR_INTERNO', message: 'Error' } }, { status: 500 })
      : Response.json({ pedidos: PEDIDOS, pagina: 1, por_pagina: 20, total: PEDIDOS.length }));
    await pintar();
    assert.match(screen.getByRole('alert').textContent, /No se ha podido cargar\./);
    falla = false;
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })); });
    assert.ok(filaDe('Balones de baloncesto talla 7'));
  });

  test('con más de 20, «Siguiente» y «Anterior» cambian de página', async () => {
    api.lista = (rol, pagina) => Response.json({ pedidos: pagina === 1 ? PEDIDOS : [fila('p21', 'Red de portería')], pagina, por_pagina: 20, total: 21 });
    await pintar();
    assert.ok(screen.getByText('Página 1 de 2'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Siguiente' })); });
    assert.equal(url(), '/pedidos?pestana=realizados&pagina=2');
    assert.ok(filaDe('Red de portería'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Anterior' })); });
    assert.equal(url(), '/pedidos?pestana=realizados');
  });

  test('el enlace del título lleva al pedido sin pasar por el clic de la fila', async () => {
    await pintar();
    await act(async () => { fireEvent.click(within(filaDe('Petos de entrenamiento')).getByRole('link', { name: 'Petos de entrenamiento' })); });
    assert.equal(url(), '/pedidos/p2');
  });
});
