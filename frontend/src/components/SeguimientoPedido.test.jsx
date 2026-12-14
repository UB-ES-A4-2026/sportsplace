// #487 · SeguimientoPedido: el panel del comprador en /pedidos/:id, con los 3 pasos (Pedido enviado → Respuesta del
// vendedor → Material recibido), la frase de US-108 CA5 y lo que toca en cada estado: el contacto del vendedor (CA7),
// «He recibido el material» (US-42), el motivo y «Buscar material parecido» (US-79) y «Cancelar pedido» (US-39).
// Los pasos de cada estado ya se prueban en pedidos/vistas.test.js: aquí, lo que se pinta y lo que oye el lector.
import '../../pruebas/dialogo.js';
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { callbacks, LES_CORTS, pedido } from '../../pruebas/pedido.js';
import SeguimientoPedido from './SeguimientoPedido.jsx';

afterEach(cleanup);

const COMPRADOR = { mi_papel: 'comprador', acciones: ['cancelar'] };
const ACEPTADO = { ...COMPRADOR, estado: 'aceptado', respondido_en: '2026-12-01T10:00:00Z', acciones: ['recibir', 'cancelar'] };

function pintar(cambios) {
  const { acciones } = callbacks();
  render(<MemoryRouter><SeguimientoPedido pedido={pedido(cambios)} acciones={acciones} /></MemoryRouter>);
  return screen.getByRole('region', { name: '¿En qué punto está tu pedido?' });
}

// Cada paso con su texto y lo que oye el lector («Pedido enviado (hecho)») y cuál es el actual (aria-current="step").
// El círculo (icono o número) es decorativo y se mira aparte.
function pasos(panel) {
  return within(panel).getAllByRole('listitem').map((paso) => {
    const texto = paso.querySelector('.pedido-paso-texto').textContent;
    return `${texto}${paso.getAttribute('aria-current') === 'step' ? ' ←' : ''}`;
  });
}

const circulos = (panel) => [...panel.querySelectorAll('.pedido-paso-circulo')].map((circulo) => ({
  icono: Boolean(circulo.querySelector('svg')), numero: circulo.textContent, oculto: circulo.getAttribute('aria-hidden'),
}));

const botones = (panel) => within(panel).queryAllByRole('button').map((boton) => boton.textContent);
const frase = (panel) => panel.querySelector('.pedido-situacion-frase').textContent;

describe('SeguimientoPedido · pendiente y aceptado', () => {
  test('pendiente: el título solo para el lector, la respuesta del vendedor en espera, la frase y «Cancelar pedido»', () => {
    const panel = pintar(COMPRADOR);
    const titulo = within(panel).getByRole('heading', { level: 2, name: '¿En qué punto está tu pedido?' });
    assert.ok(titulo.classList.contains('s2-solo-lectores'));
    assert.deepEqual(pasos(panel), [
      'Pedido enviado (hecho)', 'Respuesta del vendedor (en espera) ←', 'Material recibido (todavía no)',
    ]);
    // Los pasos hechos y en espera llevan icono; el que aún no ha llegado, su número. Todos ocultos al lector.
    assert.deepEqual(circulos(panel), [
      { icono: true, numero: '', oculto: 'true' }, { icono: true, numero: '', oculto: 'true' }, { icono: false, numero: '3', oculto: 'true' },
    ]);
    assert.equal(frase(panel), `Esperando la respuesta de ${LES_CORTS}.`);
    assert.equal(within(panel).queryByRole('link'), null);
    assert.deepEqual(botones(panel), ['Cancelar pedido']);
  });

  test('aceptado: «Aceptado», el contacto del vendedor, «¿Ya tienes el material en tu centro?» y los botones en orden', () => {
    const panel = pintar(ACEPTADO);
    assert.deepEqual(pasos(panel), ['Pedido enviado (hecho)', 'Aceptado (hecho)', 'Material recibido (todavía no) ←']);
    assert.equal(frase(panel), 'Pedido aceptado. Acordad la entrega y el pago.');
    assert.deepEqual(within(panel).getAllByRole('link').map((enlace) => enlace.getAttribute('href')), [
      'mailto:lescorts@example.com', 'tel:933445566',
    ]);
    assert.ok(within(panel).getByText('¿Ya tienes el material en tu centro?'));
    assert.deepEqual(botones(panel), ['He recibido el material', 'Cancelar pedido']);
  });

  test('aceptado sin `recibir` (p. ej., con una incidencia abierta): ni la pregunta ni el botón', () => {
    const panel = pintar({ ...ACEPTADO, acciones: [] });
    assert.equal(within(panel).queryByText('¿Ya tienes el material en tu centro?'), null);
    assert.deepEqual(botones(panel), []);
  });
});

describe('SeguimientoPedido · recibido, rechazado y cancelado', () => {
  test('recibido: los 3 pasos hechos, «Material recibido.» y el contacto; sin botones', () => {
    const panel = pintar({ ...ACEPTADO, estado: 'recibido', recibido_en: '2026-12-03T18:00:00Z', acciones: [] });
    assert.deepEqual(pasos(panel), ['Pedido enviado (hecho)', 'Aceptado (hecho)', 'Material recibido (hecho) ←']);
    assert.equal(frase(panel), 'Material recibido.');
    assert.equal(within(panel).getAllByRole('link').length, 2);
    assert.deepEqual(botones(panel), []);
  });

  test('rechazado (US-79 CA5): «Rechazado» como paso actual, el motivo y «Buscar material parecido» → /catalogo', () => {
    const panel = pintar({
      ...COMPRADOR, estado: 'rechazado', respondido_en: '2026-12-01T10:00:00Z', cerrado_por: 'vendedor', acciones: [],
      motivo_codigo: 'entrega_inviable', motivo_texto: 'Solo entregamos en Barcelona.',
    });
    assert.deepEqual(pasos(panel), ['Pedido enviado (hecho)', 'Rechazado (no) ←', 'Material recibido (todavía no)']);
    assert.equal(frase(panel), `${LES_CORTS} ha rechazado el pedido.`);
    assert.ok(within(panel).getByText('No puedo hacer la entrega que se pide'));
    assert.ok(within(panel).getByText('Solo entregamos en Barcelona.'));
    assert.equal(within(panel).getByRole('link', { name: 'Buscar material parecido' }).getAttribute('href'), '/catalogo');
  });

  test('rechazado por el sistema (US-34 CA5): el motivo de las unidades agotadas y la frase del rechazo automático', () => {
    const panel = pintar({ ...COMPRADOR, estado: 'rechazado', cerrado_por: 'sistema', acciones: [], motivo_codigo: 'anuncio_sin_stock' });
    assert.ok(within(panel).getByText('Se han agotado las unidades del anuncio'));
    assert.ok(within(panel).getByText('El pedido se ha rechazado automáticamente porque ya no quedan unidades suficientes.'));
  });

  test('cancelado por el vendedor: «Cancelado» como paso actual, la frase y el motivo; sin «Buscar material parecido»', () => {
    const panel = pintar({
      ...COMPRADOR, estado: 'cancelado', cancelado_en: '2026-12-02T09:00:00Z', cerrado_por: 'vendedor', acciones: [],
      motivo_codigo: 'material_no_disponible',
    });
    assert.deepEqual(pasos(panel), ['Pedido enviado (hecho)', 'Cancelado (no) ←', 'Material recibido (todavía no)']);
    assert.equal(frase(panel), `Pedido cancelado por ${LES_CORTS}.`);
    assert.ok(within(panel).getByText('El material ya no está disponible'));
    assert.equal(within(panel).queryByRole('link'), null);
  });
});
