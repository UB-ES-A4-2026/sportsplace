// T44-2 (US-44): la tarjeta «Valoración» dentro de /pedidos/:id, con la API simulada con `fetch`.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

const LES_CORTS = 'Club Esportiu Les Corts';
const COMENTARIO = 'Material en buen estado y muy puntuales en la recogida.';

// E2E-1 de US-44: Gràcia ha recibido los 4 balones de Les Corts y aún puede valorar.
const RECIBIDO = {
  id: 'p1',
  anuncio: { id: 'a1', titulo: 'Balones de baloncesto talla 7', foto_principal_url: null, estado: 'activo' },
  comprador: { id: 'c1', nombre: 'Escola de Bàsquet Gràcia', localidad: 'Barcelona' },
  vendedor: { id: 'c2', nombre: LES_CORTS, localidad: 'Barcelona' },
  mi_papel: 'comprador',
  unidades: 4,
  modalidad: 'venta',
  precio_unitario_centimos: 850,
  total_centimos: 3400,
  metodo_pago: 'transferencia',
  mensaje: null,
  estado: 'recibido',
  cerrado_por: null,
  creado_en: '2026-12-01T08:30:00Z',
  respondido_en: '2026-12-01T10:00:00Z',
  recibido_en: '2026-12-03T18:00:00Z',
  cancelado_en: null,
  pagado_en: '2026-12-02T10:00:00Z',
  entrega: { metodo: 'recogida', direccion_envio: null, direccion_recogida: null },
  acciones: [],
  puedo_valorar: true,
  valorable_hasta: '2027-01-02',
  mi_valoracion: null,
  valoracion_recibida: null,
};

const api = { pedido: RECIBIDO, cargas: 0, publicar: null };

// GET /api/pedidos/p1 devuelve `api.pedido`; POST .../valoracion responde lo que diga `api.publicar`.
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const ruta = new URL(url, 'http://localhost').pathname;
  if (method === 'POST' && ruta === '/api/pedidos/p1/valoracion') return api.publicar(JSON.parse(body));
  if (ruta === '/api/pedidos/p1') {
    api.cargas += 1;
    return Response.json({ pedido: api.pedido });
  }
  return Response.json({ error: { code: 'NO_ENCONTRADO', message: 'No' } }, { status: 404 });
};

const { act, cleanup, fireEvent, render, screen, within } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes } = await import('react-router');
const { default: PedidoPage } = await import('./PedidoPage.jsx');

async function pintar() {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/pedidos/p1']}>
        <Routes><Route path="pedidos/:id" element={<PedidoPage />} /></Routes>
      </MemoryRouter>,
    );
  });
}

const dialogo = () => within(document.querySelector('dialog.dialogo-valoracion'));

beforeEach(() => {
  api.pedido = RECIBIDO;
  api.cargas = 0;
  api.publicar = async ({ puntuacion, comentario }) => Response.json({
    valoracion: {
      id: 'v1', pedido_id: 'p1', puntuacion, comentario: comentario ?? null, rol_autor: 'comprador',
      centro_autor: { id: 'c1', nombre: 'Escola de Bàsquet Gràcia' }, centro_valorado: { id: 'c2', nombre: LES_CORTS },
      creada_en: '2026-12-08T10:15:00.000Z',
    },
  }, { status: 201 });
});
afterEach(cleanup);

describe('/pedidos/:id · tarjeta «Valoración» (US-44)', () => {
  test('va en la columna izquierda, debajo de «Datos del pedido» y antes de la columna derecha en el DOM', async () => {
    await pintar();
    const valoracion = screen.getByRole('heading', { level: 2, name: 'Valoración' });
    const datos = screen.getByRole('heading', { level: 2, name: 'Datos del pedido' });
    assert.ok(valoracion.closest('.pedido-columna--principal'));
    assert.ok(datos.compareDocumentPosition(valoracion) & window.Node.DOCUMENT_POSITION_FOLLOWING);
    const lateral = document.querySelector('.pedido-columna--lateral');
    assert.ok(valoracion.compareDocumentPosition(lateral) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  });

  test('CA2: con el pedido aceptado no hay tarjeta', async () => {
    api.pedido = { ...RECIBIDO, estado: 'aceptado', recibido_en: null, puedo_valorar: false, valorable_hasta: null };
    await pintar();
    assert.ok(screen.getByRole('heading', { level: 1, name: /^Pedido de / }));
    assert.equal(screen.queryByRole('heading', { name: 'Valoración' }), null);
  });

  test('CA8: publica, aviso verde «Valoración publicada.» y la tarjeta enseña mi valoración sin recargar', async () => {
    await pintar();
    fireEvent.click(screen.getByRole('button', { name: `Valorar a ${LES_CORTS}` }));
    fireEvent.click(dialogo().getByLabelText('4 estrellas', { hidden: true }));
    fireEvent.change(dialogo().getByLabelText('Comentario (opcional)', { hidden: true }), { target: { value: COMENTARIO } });
    await act(async () => {
      fireEvent.click(dialogo().getByRole('button', { name: 'Publicar valoración', hidden: true }));
    });

    assert.equal(screen.getByRole('status').textContent, 'Valoración publicada.');
    assert.ok(screen.getByText('Ya has valorado este pedido.'));
    assert.ok(screen.getByText(COMENTARIO));
    assert.equal(screen.queryByRole('button', { name: `Valorar a ${LES_CORTS}` }), null);
    assert.equal(api.cargas, 1);
  });

  test('409: aviso rojo con el mensaje de la API y el pedido se vuelve a cargar', async () => {
    api.publicar = async () => Response.json(
      { error: { code: 'PLAZO_VALORACION_TERMINADO', message: 'El plazo para valorar este pedido ha terminado.' } },
      { status: 409 },
    );
    await pintar();
    api.pedido = { ...RECIBIDO, puedo_valorar: false };
    fireEvent.click(screen.getByRole('button', { name: `Valorar a ${LES_CORTS}` }));
    fireEvent.click(dialogo().getByLabelText('3 estrellas', { hidden: true }));
    await act(async () => {
      fireEvent.click(dialogo().getByRole('button', { name: 'Publicar valoración', hidden: true }));
    });

    assert.equal(screen.getByRole('alert').textContent, 'El plazo para valorar este pedido ha terminado.');
    assert.equal(api.cargas, 2);
    assert.ok(screen.getAllByText('El plazo para valorar este pedido ha terminado.').length >= 2);
  });
});
