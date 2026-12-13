// #487 · PanelPedidoVendedor: el panel de la situación del vendedor en /pedidos/:id, según el estado del pedido
// (frase de US-108 CA5, botones de US-33/US-79/US-39, contacto de CA7 y motivo de US-79). Las acciones ya tienen sus
// propios tests (AccionesPedidoVendedor, AccionesCancelacion): aquí se mira qué sale en cada estado y en qué orden.
import '../../pruebas/dialogo.js';
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { callbacks, GRACIA, LES_CORTS, PEDIDO, pedido } from '../../pruebas/pedido.js';
import PanelPedidoVendedor from './PanelPedidoVendedor.jsx';

afterEach(cleanup);

function pintar(datos) {
  const { acciones } = callbacks();
  render(<MemoryRouter><PanelPedidoVendedor pedido={datos} acciones={acciones} /></MemoryRouter>);
  return screen.getByRole('region', { name: titulo(datos) });
}

// El panel se llama como su frase (aria-labelledby al h2).
function titulo(datos) {
  return {
    pendiente: `${GRACIA} te ha pedido este material. Acepta o rechaza el pedido.`,
    aceptado: datos.modalidad === 'donacion' ? 'Pedido aceptado. Acordad la entrega.' : 'Pedido aceptado. Acordad la entrega y el pago.',
    recibido: 'Material recibido.',
    rechazado: `${LES_CORTS} ha rechazado el pedido.`,
    cancelado: `Pedido cancelado por ${datos.cerrado_por === 'vendedor' ? LES_CORTS : GRACIA}.`,
  }[datos.estado];
}

const botones = (panel) => within(panel).queryAllByRole('button').map((boton) => boton.textContent);
const ACEPTADO = { estado: 'aceptado', respondido_en: '2026-12-01T10:00:00Z', acciones: ['marcar_pagado', 'cancelar'] };

describe('PanelPedidoVendedor · pendiente', () => {
  test('la frase de CA5 y, en el orden en que se ven, «Rechazar», «Aceptar» y «Cancelar pedido» al final (#411)', () => {
    const panel = pintar(PEDIDO);
    assert.ok(within(panel).getByRole('heading', { level: 2, name: titulo(PEDIDO) }));
    assert.deepEqual(botones(panel), ['Rechazar', 'Aceptar', 'Cancelar pedido']);
    assert.ok(!panel.classList.contains('pedido-panel--faltan'));
    assert.equal(within(panel).queryByRole('link'), null);
  });

  test('si faltan unidades (US-34), el aviso bajo la frase y el panel marcado como «faltan»', () => {
    const panel = pintar(pedido({ acciones: ['rechazar', 'cancelar'], anuncio: { ...PEDIDO.anuncio, unidades_disponibles: 2 } }));
    assert.ok(panel.classList.contains('pedido-panel--faltan'));
    assert.equal(within(panel).getByRole('status').textContent, 'Este pedido pide 4 unidades y solo te quedan 2.');
  });

  test('pendiente sin acciones: solo la frase, sin botones', () => {
    const panel = pintar(pedido({ acciones: [] }));
    assert.ok(within(panel).getByRole('heading', { level: 2, name: titulo(PEDIDO) }));
    assert.deepEqual(botones(panel), []);
  });
});

describe('PanelPedidoVendedor · aceptado y recibido (US-108 CA7)', () => {
  test('aceptado: «Ya puedes contactar con …:», el email y el teléfono del comprador y «Cancelar pedido»', () => {
    const datos = pedido(ACEPTADO);
    const panel = pintar(datos);
    assert.ok(panel.classList.contains('pedido-panel--contacto'));
    assert.ok(within(panel).getByText(`Ya puedes contactar con ${GRACIA}:`));
    assert.deepEqual(within(panel).getAllByRole('link').map((enlace) => enlace.getAttribute('href')), [
      'mailto:gracia@example.com', 'tel:+34600112233',
    ]);
    assert.deepEqual(botones(panel), ['Cancelar pedido']);
  });

  test('aceptada una donación, la frase sin el pago', () => {
    const datos = pedido({ ...ACEPTADO, modalidad: 'donacion', acciones: [] });
    const panel = pintar(datos);
    assert.ok(within(panel).getByRole('heading', { level: 2, name: 'Pedido aceptado. Acordad la entrega.' }));
  });

  test('aceptado sin email ni teléfono del comprador: ni «Ya puedes contactar» ni botones de contacto', () => {
    const datos = pedido({ ...ACEPTADO, comprador: { ...PEDIDO.comprador, email: null, telefono: null } });
    const panel = pintar(datos);
    assert.ok(!panel.classList.contains('pedido-panel--contacto'));
    assert.equal(within(panel).queryByText(/^Ya puedes contactar/), null);
    assert.equal(within(panel).queryByRole('link'), null);
  });

  test('recibido: «Material recibido.» con el contacto, pero sin «Ya puedes contactar» ni «Cancelar pedido»', () => {
    const datos = pedido({ ...ACEPTADO, estado: 'recibido', recibido_en: '2026-12-03T18:00:00Z', acciones: [] });
    const panel = pintar(datos);
    assert.equal(within(panel).queryByText(/^Ya puedes contactar/), null);
    assert.equal(within(panel).getAllByRole('link').length, 2);
    assert.deepEqual(botones(panel), []);
  });
});

describe('PanelPedidoVendedor · rechazado y cancelado (US-79)', () => {
  test('rechazado: la frase y «Motivo» con su texto; sin contacto ni «Buscar material parecido» (es del comprador)', () => {
    const datos = pedido({
      estado: 'rechazado', respondido_en: '2026-12-01T10:00:00Z', cerrado_por: 'vendedor', acciones: [],
      motivo_codigo: 'sin_unidades', motivo_texto: 'Se han vendido en la tienda.',
    });
    const panel = pintar(datos);
    assert.ok(within(panel).getByRole('heading', { level: 3, name: 'Motivo' }));
    assert.ok(within(panel).getByText('Ya no tengo unidades suficientes'));
    assert.ok(within(panel).getByText('Se han vendido en la tienda.'));
    assert.equal(within(panel).queryByRole('link'), null);
    assert.deepEqual(botones(panel), []);
  });

  test('cancelado por el comprador: «Pedido cancelado por …» y su motivo', () => {
    const datos = pedido({
      estado: 'cancelado', cancelado_en: '2026-12-02T09:00:00Z', cerrado_por: 'comprador', acciones: [],
      motivo_codigo: 'otra_opcion',
    });
    const panel = pintar(datos);
    assert.ok(within(panel).getByText('Hemos encontrado otra opción'));
    assert.equal(within(panel).queryByRole('link'), null);
  });
});
