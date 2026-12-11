// #487 · AccionesCierrePedido (T42-2): «Marcar como cobrado» (US-80) y «He recibido el material» (US-42) de
// /pedidos/:id, con su diálogo de confirmación y la API simulada con `fetch`.
import '../../pruebas/dialogo.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { conError, correcta, enEspera, simularApi, sinConexion } from '../../pruebas/api-simulada.js';
import { callbacks, GRACIA, pedido, TITULO } from '../../pruebas/pedido.js';
import AccionesCierrePedido from './AccionesCierrePedido.jsx';

const api = simularApi();
const GENERICO = 'No se ha podido completar la acción. Inténtalo de nuevo.';

// Venta aceptada y sin cobrar: Les Corts (vendedor) puede marcarla como cobrada; Gràcia (comprador), recibirla.
const COBRABLE = pedido({ estado: 'aceptado', respondido_en: '2026-12-01T10:00:00Z', acciones: ['marcar_pagado', 'cancelar'] });
const RECIBIBLE = pedido({ ...COBRABLE, mi_papel: 'comprador', acciones: ['recibir', 'cancelar'] });

beforeEach(() => api.reiniciar());
afterEach(cleanup);

function pintar(datos, props = {}) {
  const { llamadas, acciones } = callbacks();
  const { container } = render(<AccionesCierrePedido pedido={datos} {...acciones} {...props} />);
  return { llamadas, container };
}

const dialogo = () => document.querySelector('dialog');
const enDialogo = () => within(dialogo());

describe('AccionesCierrePedido · qué botones salen (US-108 CA9)', () => {
  test('sin `marcar_pagado` ni `recibir` en las acciones no pinta nada', () => {
    const { container } = pintar(pedido({ acciones: ['aceptar', 'rechazar', 'cancelar'] }));
    assert.equal(container.innerHTML, '');
  });

  test('con las dos acciones salen los dos botones; con `solo`, únicamente el que se pide', () => {
    const ambas = pedido({ ...COBRABLE, acciones: ['marcar_pagado', 'recibir'] });
    pintar(ambas);
    assert.deepEqual(screen.getAllByRole('button').map((boton) => boton.textContent), ['Marcar como cobrado', 'He recibido el material']);
    cleanup();

    pintar(ambas, { solo: 'recibir' });
    assert.deepEqual(screen.getAllByRole('button').map((boton) => boton.textContent), ['He recibido el material']);
  });
});

describe('AccionesCierrePedido · «Marcar como cobrado» (US-80)', () => {
  test('el diálogo «¿Has cobrado este pedido?» con el total, el comprador y la forma de pago; «Cancelar» cierra sin enviar', () => {
    pintar(COBRABLE);
    assert.equal(dialogo().open, false);
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como cobrado' }));

    assert.equal(dialogo().open, true);
    assert.ok(screen.getByRole('dialog', { name: '¿Has cobrado este pedido?' }));
    assert.ok(enDialogo().getByText(`Confirma que has recibido 34,00 € de ${GRACIA} por transferencia bancaria. No se puede deshacer.`));
    assert.ok(enDialogo().getByRole('button', { name: 'Sí, lo he cobrado' }));

    fireEvent.click(enDialogo().getByRole('button', { name: 'Cancelar' }));
    assert.equal(dialogo().open, false);
    assert.deepEqual(api.peticiones, []);
  });

  test('«Guardando…» con los botones deshabilitados y, al ir bien, el pedido nuevo y «Pedido marcado como cobrado.»', async () => {
    const respuesta = enEspera();
    api.responder('POST /api/pedidos/p1/marcar-pagado', respuesta.responder);
    const { llamadas } = pintar(COBRABLE);
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como cobrado' }));
    fireEvent.click(enDialogo().getByRole('button', { name: 'Sí, lo he cobrado' }));

    await waitFor(() => assert.ok(enDialogo().getByRole('button', { name: 'Guardando…' })));
    assert.equal(enDialogo().getByRole('button', { name: 'Guardando…' }).disabled, true);
    assert.equal(enDialogo().getByRole('button', { name: 'Cancelar' }).disabled, true);
    assert.equal(screen.getByRole('button', { name: 'Marcar como cobrado' }).disabled, true);
    assert.deepEqual(api.peticiones, [{ metodo: 'POST', ruta: '/api/pedidos/p1/marcar-pagado', cuerpo: undefined }]);

    const cobrado = { ...COBRABLE, pagado_en: '2026-12-02T10:00:00Z', acciones: ['cancelar'] };
    respuesta.soltar({ pedido: cobrado });
    await waitFor(() => assert.deepEqual(llamadas.aviso, [{ tipo: 'exito', texto: 'Pedido marcado como cobrado.' }]));
    assert.deepEqual(llamadas.actualizado, [cobrado]);
    assert.deepEqual(llamadas.fallo, []);
    // `onAviso` llega antes de que React vuelva a pintar: el `<dialog>` se cierra en un `useEffect`.
    await waitFor(() => assert.equal(dialogo().open, false));
  });

  test('ante un 409, el `message` de la API y recargar el pedido; el diálogo se cierra sin aviso verde', async () => {
    const mensaje = 'Este pedido ya está marcado como pagado.';
    api.responder('POST /api/pedidos/p1/marcar-pagado', conError(409, 'YA_PAGADO', mensaje));
    const { llamadas } = pintar(COBRABLE);
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como cobrado' }));
    fireEvent.click(enDialogo().getByRole('button', { name: 'Sí, lo he cobrado' }));

    await waitFor(() => assert.deepEqual(llamadas.fallo, [{ mensaje, recargar: true }]));
    assert.deepEqual(llamadas.aviso, []);
    assert.deepEqual(llamadas.actualizado, []);
    await waitFor(() => assert.equal(dialogo().open, false));
    await waitFor(() => assert.equal(screen.getByRole('button', { name: 'Marcar como cobrado' }).disabled, false));
  });
});

describe('AccionesCierrePedido · «He recibido el material» (US-42)', () => {
  test('el diálogo con las unidades y el título; al confirmar, POST /recibir y «Pedido marcado como recibido.»', async () => {
    const recibido = { ...RECIBIBLE, estado: 'recibido', recibido_en: '2026-12-03T18:00:00Z', acciones: [] };
    api.responder('POST /api/pedidos/p1/recibir', correcta({ pedido: recibido }));
    const { llamadas } = pintar(RECIBIBLE);
    fireEvent.click(screen.getByRole('button', { name: 'He recibido el material' }));

    assert.ok(screen.getByRole('dialog', { name: '¿Confirmas que has recibido el material?' }));
    assert.ok(enDialogo().getByText(`Confirmas que has recibido 4 unidades de «${TITULO}».`));
    fireEvent.click(enDialogo().getByRole('button', { name: 'Sí, lo he recibido' }));

    await waitFor(() => assert.deepEqual(llamadas.aviso, [{ tipo: 'exito', texto: 'Pedido marcado como recibido.' }]));
    assert.deepEqual(api.peticiones.map(({ metodo, ruta }) => `${metodo} ${ruta}`), ['POST /api/pedidos/p1/recibir']);
    assert.deepEqual(llamadas.actualizado, [recibido]);
  });

  test('un 404 lleva a «no existe o no tienes acceso»; sin conexión, el aviso genérico', async () => {
    api.responder('POST /api/pedidos/p1/recibir', conError(404, 'NO_ENCONTRADO', 'No encontrado.'));
    const { llamadas } = pintar(RECIBIBLE);
    fireEvent.click(screen.getByRole('button', { name: 'He recibido el material' }));
    fireEvent.click(enDialogo().getByRole('button', { name: 'Sí, lo he recibido' }));
    await waitFor(() => assert.deepEqual(llamadas.fallo, [{ noEncontrado: true }]));
    // Antes de volver a pulsar, el diálogo cerrado y el botón otra vez activo (el repintado va detrás de `onFallo`).
    await waitFor(() => assert.equal(dialogo().open, false));
    await waitFor(() => assert.equal(screen.getByRole('button', { name: 'He recibido el material' }).disabled, false));

    api.responder('POST /api/pedidos/p1/recibir', sinConexion());
    fireEvent.click(screen.getByRole('button', { name: 'He recibido el material' }));
    fireEvent.click(enDialogo().getByRole('button', { name: 'Sí, lo he recibido' }));
    await waitFor(() => assert.deepEqual(llamadas.fallo[1], { mensaje: GENERICO }));
    assert.deepEqual(llamadas.aviso, []);
  });
});
