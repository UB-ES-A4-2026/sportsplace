// T44-2 (US-44 CA10): «Pendiente de valorar» en /pedidos, con la API simulada con `fetch`.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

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
  fila('p3', 'Conos de entrenamiento', { estado: 'aceptado', pagado_en: null }),
];

globalThis.fetch = async (url) => {
  const ruta = new URL(url, 'http://localhost').pathname;
  if (ruta === '/api/pedidos/contador') return Response.json({ recibidos_pendientes: 0 });
  if (ruta === '/api/pedidos') return Response.json({ pedidos: PEDIDOS, pagina: 1, por_pagina: 20, total: PEDIDOS.length });
  return Response.json({ error: { code: 'NO_ENCONTRADO', message: 'No' } }, { status: 404 });
};

const { act, cleanup, render, screen, within } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes } = await import('react-router');
const { default: PedidosPage } = await import('./PedidosPage.jsx');

afterEach(cleanup);

describe('/pedidos · «Pendiente de valorar» (US-44 CA10)', () => {
  test('sale solo en los pedidos que aún puedo valorar, en la columna del estado', async () => {
    await act(async () => {
      render(
        <MemoryRouter initialEntries={['/pedidos?pestana=realizados']}>
          <Routes><Route path="pedidos" element={<PedidosPage />} /></Routes>
        </MemoryRouter>,
      );
    });

    const filaDe = (titulo) => screen.getAllByRole('row').find((tr) => tr.textContent.includes(titulo));
    const pendiente = within(filaDe('Balones de baloncesto talla 7')).getByText('Pendiente de valorar');
    assert.ok(pendiente.closest('td.pedidos-estado'));
    assert.equal(within(filaDe('Petos de entrenamiento')).queryByText('Pendiente de valorar'), null);
    assert.equal(within(filaDe('Conos de entrenamiento')).queryByText('Pendiente de valorar'), null);
  });
});
