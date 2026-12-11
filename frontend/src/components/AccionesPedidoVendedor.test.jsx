// #487 · AccionesPedidoVendedor (T33-5): «Rechazar» y «Aceptar» del vendedor en /pedidos/:id, con sus diálogos
// (US-33, US-79) y el aviso de unidades de US-34, con la API simulada con `fetch`.
import '../../pruebas/dialogo.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { conError, enEspera, simularApi } from '../../pruebas/api-simulada.js';
import { callbacks, GRACIA, PEDIDO, pedido, TITULO } from '../../pruebas/pedido.js';
import AccionesPedidoVendedor from './AccionesPedidoVendedor.jsx';

const api = simularApi();
const GENERICO = 'No se ha podido completar la acción. Inténtalo de nuevo.';

beforeEach(() => api.reiniciar());
afterEach(cleanup);

function pintar(datos = PEDIDO) {
  const { llamadas, acciones } = callbacks();
  const { container } = render(<AccionesPedidoVendedor pedido={datos} {...acciones} />);
  return { llamadas, container };
}

const dialogoAceptar = () => within(screen.getByRole('dialog', { name: '¿Aceptar el pedido?' }));
const dialogoRechazo = () => document.querySelector('dialog.dialogo-rechazo');
const enRechazo = () => within(dialogoRechazo());

function abrirRechazo() {
  fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
}

function escribirRechazo(motivo, explicacion) {
  fireEvent.change(enRechazo().getByLabelText('Motivo'), { target: { value: motivo } });
  if (explicacion !== undefined) fireEvent.change(dialogoRechazo().querySelector('textarea'), { target: { value: explicacion } });
}

const rechazar = () => fireEvent.click(enRechazo().getByRole('button', { name: 'Rechazar pedido' }));

describe('AccionesPedidoVendedor · los botones (US-33 CA1, US-79 CA1, US-34)', () => {
  test('sin `aceptar` ni `rechazar` en las acciones no pinta nada (US-108 CA9)', () => {
    const { container } = pintar(pedido({ acciones: ['cancelar'] }));
    assert.equal(container.innerHTML, '');
  });

  test('«Rechazar» y «Aceptar», en ese orden, en el grupo «Responder al pedido»; sin aviso de unidades', () => {
    pintar();
    const grupo = screen.getByRole('group', { name: 'Responder al pedido' });
    assert.deepEqual(within(grupo).getAllByRole('button').map((boton) => boton.textContent), ['Rechazar', 'Aceptar']);
    assert.equal(within(grupo).getByRole('button', { name: 'Aceptar' }).disabled, false);
    assert.equal(screen.queryByRole('status'), null);
  });

  test('US-34: si faltan unidades, el aviso amarillo y «Aceptar» deshabilitado; «Rechazar» sigue activo', () => {
    pintar(pedido({ acciones: ['rechazar', 'cancelar'], anuncio: { ...PEDIDO.anuncio, unidades_disponibles: 3 } }));
    assert.equal(screen.getByRole('status').textContent, 'Este pedido pide 4 unidades y solo te quedan 3.');
    assert.equal(screen.getByRole('button', { name: 'Aceptar' }).disabled, true);
    assert.equal(screen.getByRole('button', { name: 'Rechazar' }).disabled, false);
  });

  test('solo con `rechazar` y unidades de sobra, sale «Rechazar» y no «Aceptar»', () => {
    pintar(pedido({ acciones: ['rechazar'] }));
    assert.deepEqual(screen.getAllByRole('button').map((boton) => boton.textContent), ['Rechazar']);
  });
});

describe('AccionesPedidoVendedor · «Aceptar» (US-33)', () => {
  test('el diálogo con las unidades, el título, el comprador y las que quedarán; «Cancelar» cierra sin enviar', () => {
    pintar();
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    assert.ok(dialogoAceptar().getByText(
      `Te comprometes a entregar 4 unidades de «${TITULO}» a ${GRACIA}. Después tendréis que acordar la entrega y el pago. `
        + 'Quedarán 6 unidades disponibles en el anuncio.',
    ));
    fireEvent.click(dialogoAceptar().getByRole('button', { name: 'Cancelar' }));
    assert.equal(screen.queryByRole('dialog', { name: '¿Aceptar el pedido?' }), null);
    assert.deepEqual(api.peticiones, []);
  });

  test('«Aceptando…» con los botones deshabilitados y, al ir bien, el pedido nuevo y «Pedido aceptado.»', async () => {
    const respuesta = enEspera();
    api.responder('POST /api/pedidos/p1/aceptar', respuesta.responder);
    const { llamadas } = pintar();
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    fireEvent.click(dialogoAceptar().getByRole('button', { name: 'Aceptar pedido' }));

    await waitFor(() => assert.ok(dialogoAceptar().getByRole('button', { name: 'Aceptando…' })));
    assert.equal(screen.getByRole('button', { name: 'Rechazar' }).disabled, true);
    assert.deepEqual(api.peticiones, [{ metodo: 'POST', ruta: '/api/pedidos/p1/aceptar', cuerpo: undefined }]);

    const aceptado = { ...PEDIDO, estado: 'aceptado', acciones: ['cancelar'] };
    respuesta.soltar({ pedido: aceptado });
    await waitFor(() => assert.deepEqual(llamadas.aviso, [{ tipo: 'exito', texto: 'Pedido aceptado.' }]));
    assert.deepEqual(llamadas.actualizado, [aceptado]);
    assert.equal(screen.queryByRole('dialog', { name: '¿Aceptar el pedido?' }), null);
  });

  test('ante un 409 (US-33 CA9), el `message` de la API y recargar; el diálogo se cierra', async () => {
    const mensaje = 'Este pedido ya no está pendiente.';
    api.responder('POST /api/pedidos/p1/aceptar', conError(409, 'TRANSICION_NO_PERMITIDA', mensaje));
    const { llamadas } = pintar();
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    fireEvent.click(dialogoAceptar().getByRole('button', { name: 'Aceptar pedido' }));

    await waitFor(() => assert.deepEqual(llamadas.fallo, [{ mensaje, recargar: true, noEncontrado: undefined }]));
    assert.deepEqual(llamadas.aviso, []);
    assert.equal(screen.queryByRole('dialog', { name: '¿Aceptar el pedido?' }), null);
  });
});

describe('AccionesPedidoVendedor · «Rechazar» (US-79)', () => {
  test('el diálogo «Rechazar el pedido», que el comprador verá el motivo y los motivos del vendedor', () => {
    pintar();
    abrirRechazo();
    assert.equal(dialogoRechazo().open, true);
    assert.ok(enRechazo().getByText('Rechazar el pedido'));
    assert.ok(enRechazo().getByText(`${GRACIA} verá el motivo.`));
    assert.deepEqual([...dialogoRechazo().querySelectorAll('option')].map((opcion) => opcion.textContent), [
      'Elige un motivo', 'Ya no tengo unidades suficientes', 'El material está comprometido con otro centro',
      'No puedo hacer la entrega que se pide', 'No acepto las condiciones de pago', 'Otro motivo',
    ]);
  });

  test('sin motivo no envía nada y sale «Elige un motivo.» (E2E-2)', () => {
    pintar();
    abrirRechazo();
    rechazar();
    assert.ok(enRechazo().getByText('Elige un motivo.'));
    assert.deepEqual(api.peticiones, []);
  });

  test('«Rechazando…» y, al ir bien, el motivo y la explicación recortada en el cuerpo y «Pedido rechazado.»', async () => {
    const respuesta = enEspera();
    api.responder('POST /api/pedidos/p1/rechazar', respuesta.responder);
    const { llamadas } = pintar();
    abrirRechazo();
    escribirRechazo('sin_unidades', '  Se han vendido en la tienda.  ');
    rechazar();

    await waitFor(() => assert.ok(enRechazo().getByRole('button', { name: 'Rechazando…' })));
    assert.deepEqual(api.peticiones, [{
      metodo: 'POST',
      ruta: '/api/pedidos/p1/rechazar',
      cuerpo: { motivo_codigo: 'sin_unidades', motivo_texto: 'Se han vendido en la tienda.' },
    }]);

    const rechazado = { ...PEDIDO, estado: 'rechazado', motivo_codigo: 'sin_unidades', acciones: [] };
    respuesta.soltar({ pedido: rechazado });
    await waitFor(() => assert.deepEqual(llamadas.aviso, [{ tipo: 'exito', texto: 'Pedido rechazado.' }]));
    assert.deepEqual(llamadas.actualizado, [rechazado]);
    await waitFor(() => assert.equal(dialogoRechazo().open, false));
  });

  test('un 400 con errores de campo (US-79 CA8): el mensaje bajo su campo, el diálogo abierto y sin aviso rojo', async () => {
    api.responder('POST /api/pedidos/p1/rechazar', conError(400, 'DATOS_INVALIDOS', 'Revisa los campos marcados.', {
      motivo_texto: 'Explica el motivo (entre 10 y 300 caracteres).',
    }));
    const { llamadas } = pintar();
    abrirRechazo();
    escribirRechazo('entrega_inviable');
    rechazar();

    await waitFor(() => assert.ok(enRechazo().getByText('Explica el motivo (entre 10 y 300 caracteres).')));
    assert.equal(dialogoRechazo().open, true);
    assert.deepEqual(llamadas.fallo, []);
  });

  test('con un 500 el diálogo sigue abierto con lo escrito y sale el aviso genérico; al volver a abrirlo, empieza vacío', async () => {
    api.responder('POST /api/pedidos/p1/rechazar', conError(500, 'ERROR_INTERNO', 'Error.'));
    const { llamadas } = pintar();
    abrirRechazo();
    escribirRechazo('otro', 'No hacemos envíos fuera de Barcelona.');
    rechazar();

    await waitFor(() => assert.deepEqual(llamadas.fallo, [{ mensaje: GENERICO, recargar: undefined, noEncontrado: undefined }]));
    assert.equal(dialogoRechazo().open, true);
    assert.equal(dialogoRechazo().querySelector('textarea').value, 'No hacemos envíos fuera de Barcelona.');

    fireEvent.click(enRechazo().getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => assert.equal(dialogoRechazo().open, false));
    abrirRechazo();
    assert.equal(dialogoRechazo().querySelector('textarea').value, '');
    assert.equal(enRechazo().getByLabelText('Motivo').value, '');
  });

  test('un 404 cierra el diálogo y lleva a «no existe o no tienes acceso»', async () => {
    api.responder('POST /api/pedidos/p1/rechazar', conError(404, 'NO_ENCONTRADO', 'No encontrado.'));
    const { llamadas } = pintar();
    abrirRechazo();
    escribirRechazo('condiciones_pago');
    rechazar();

    await waitFor(() => assert.deepEqual(llamadas.fallo, [{ mensaje: undefined, recargar: undefined, noEncontrado: true }]));
    await waitFor(() => assert.equal(dialogoRechazo().open, false));
  });
});
