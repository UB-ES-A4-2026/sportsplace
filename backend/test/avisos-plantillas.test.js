import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PLANTILLAS_PEDIDO, recortarTitulo, TITULO_MAXIMO, unidadesEnTexto,
} from '../src/avisos/plantillas.js';

// US-83 CA1, CA2 y CA7 (T83-1): textos de los avisos de pedido, con los datos
// de ejemplo de E07-E09 («Decisiones comunes»).
const P1 = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const A = 'Polideportivo Montjuïc Sport';
const B = 'Club Bàsquet Gràcia';
const TITULO = 'Balones de baloncesto talla 7';

test('US-83 CA1 y US-47 CA4: un título de más de 60 caracteres se corta a 57 y se añade «…»', () => {
  assert.equal(TITULO_MAXIMO, 60);
  assert.equal(recortarTitulo(TITULO), TITULO);
  const sesenta = 'x'.repeat(60);
  assert.equal(recortarTitulo(sesenta), sesenta);
  const largo = `${'Petos de entrenamiento reversibles '.repeat(2)}talla M`;
  assert.equal(recortarTitulo(largo), `${largo.slice(0, 57)}…`);
  assert.equal([...recortarTitulo(largo)].length, 58);
  // Los emojis y las letras con tilde cuentan como un carácter.
  assert.equal(recortarTitulo(`${'⚽'.repeat(61)}`), `${'⚽'.repeat(57)}…`);
  assert.equal(recortarTitulo('à'.repeat(60)), 'à'.repeat(60));
});

test('US-83 CA1: «1 unidad» y, desde 2, «{n} unidades»', () => {
  assert.equal(unidadesEnTexto(1), '1 unidad');
  assert.equal(unidadesEnTexto(2), '2 unidades');
  assert.equal(unidadesEnTexto(4), '4 unidades');
});

test('US-83 CA1: pedido_nuevo al vendedor, con las unidades (E2E-1 y E2E-3)', () => {
  assert.deepEqual(PLANTILLAS_PEDIDO.pedidoNuevo({ pedidoId: P1, comprador: B, unidades: 4, titulo: TITULO }), {
    tipo: 'pedido_nuevo',
    texto: 'Club Bàsquet Gràcia te ha pedido 4 unidades de «Balones de baloncesto talla 7».',
    enlace: `/pedidos/${P1}`,
    referencia_id: P1,
  });
  assert.equal(
    PLANTILLAS_PEDIDO.pedidoNuevo({ pedidoId: P1, comprador: B, unidades: 1, titulo: TITULO }).texto,
    'Club Bàsquet Gràcia te ha pedido 1 unidad de «Balones de baloncesto talla 7».',
  );
});

test('US-83 CA1: pedido_aceptado y pedido_rechazado al comprador (E2E-2 y E2E-3)', () => {
  const aceptado = PLANTILLAS_PEDIDO.pedidoAceptado({ pedidoId: P1, vendedor: A, titulo: TITULO });
  assert.equal(aceptado.tipo, 'pedido_aceptado');
  assert.equal(aceptado.texto, 'Polideportivo Montjuïc Sport ha aceptado tu pedido de «Balones de baloncesto talla 7».');
  const rechazado = PLANTILLAS_PEDIDO.pedidoRechazado({ pedidoId: P1, vendedor: A, titulo: TITULO });
  assert.equal(rechazado.tipo, 'pedido_rechazado');
  assert.equal(rechazado.texto, 'Polideportivo Montjuïc Sport ha rechazado tu pedido de «Balones de baloncesto talla 7».');
});

test('US-83 CA1: pedido_rechazado_sin_unidades sin nombre de centro (E2E-6)', () => {
  const aviso = PLANTILLAS_PEDIDO.pedidoRechazadoSinUnidades({ pedidoId: P1, titulo: 'Petos de entrenamiento' });
  assert.equal(aviso.tipo, 'pedido_rechazado_sin_unidades');
  assert.equal(aviso.texto, 'Tu pedido de «Petos de entrenamiento» se ha rechazado porque ya no quedan unidades suficientes.');
});

test('US-83 CA1: pedido_cancelado con el centro que cancela y pedido_recibido al vendedor (E2E-2 y E2E-3)', () => {
  const cancelado = PLANTILLAS_PEDIDO.pedidoCancelado({ pedidoId: P1, centro: B, titulo: TITULO });
  assert.equal(cancelado.tipo, 'pedido_cancelado');
  assert.equal(cancelado.texto, 'Club Bàsquet Gràcia ha cancelado el pedido de «Balones de baloncesto talla 7».');
  const recibido = PLANTILLAS_PEDIDO.pedidoRecibido({ pedidoId: P1, comprador: B, titulo: TITULO });
  assert.equal(recibido.tipo, 'pedido_recibido');
  assert.equal(recibido.texto, 'Club Bàsquet Gràcia ha confirmado que ha recibido «Balones de baloncesto talla 7».');
});

test('US-83 CA2: todos llevan al pedido y lo guardan como referencia; los tipos son los de la lista de US-116', () => {
  const datos = { pedidoId: P1, comprador: B, vendedor: A, centro: B, unidades: 2, titulo: TITULO };
  const avisos = Object.values(PLANTILLAS_PEDIDO).map((plantilla) => plantilla(datos));
  assert.deepEqual(avisos.map((aviso) => aviso.tipo), [
    'pedido_nuevo', 'pedido_aceptado', 'pedido_rechazado', 'pedido_rechazado_sin_unidades',
    'pedido_cancelado', 'pedido_recibido',
  ]);
  for (const aviso of avisos) {
    assert.equal(aviso.enlace, `/pedidos/${P1}`);
    assert.equal(aviso.referencia_id, P1);
  }
});

test('US-83 CA1 y CA7: el título largo sale cortado en el texto, que no pasa de 300 caracteres', () => {
  const titulo = 'Lote de material de atletismo: vallas, testigos, conos y cronómetros digitales';
  const centro = 'C'.repeat(150);
  const aviso = PLANTILLAS_PEDIDO.pedidoNuevo({ pedidoId: P1, comprador: centro, unidades: 12, titulo });
  assert.ok(aviso.texto.includes(`«${titulo.slice(0, 57)}…»`));
  assert.ok([...aviso.texto].length <= 300);
});
