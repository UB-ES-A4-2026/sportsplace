// T44-2 (US-44): tarjeta «Valoración» y diálogo «Valorar a <otro centro>», con Testing Library sobre jsdom.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ErrorApi } from '../api/cliente.js';
import TarjetaValoracion from './TarjetaValoracion.jsx';

afterEach(cleanup);

const LES_CORTS = 'Club Esportiu Les Corts';
const GRACIA = 'Escola de Bàsquet Gràcia';
const COMENTARIO = 'Material en buen estado y muy puntuales en la recogida.';

// Pedido P1 de E2E-1: Gràcia (comprador) ha recibido los balones de Les Corts.
const P1 = {
  id: 'p1',
  estado: 'recibido',
  mi_papel: 'comprador',
  comprador: { id: 'c-gracia', nombre: GRACIA },
  vendedor: { id: 'c-corts', nombre: LES_CORTS },
  puedo_valorar: true,
  valorable_hasta: '2026-12-31',
  mi_valoracion: null,
  valoracion_recibida: null,
};

const valoracion = (cambios = {}) => ({
  id: 'v1', pedido_id: 'p1', puntuacion: 4, comentario: COMENTARIO, rol_autor: 'comprador',
  centro_autor: { id: 'c-gracia', nombre: GRACIA }, centro_valorado: { id: 'c-corts', nombre: LES_CORTS },
  creada_en: '2026-12-08T10:15:00.000Z', ...cambios,
});

// El <dialog> de jsdom no tiene showModal: se busca por su clase y se consulta con `hidden`.
const dialogo = () => document.querySelector('dialog.dialogo-valoracion');
const enDialogo = () => within(dialogo());
const estrella = (etiqueta) => enDialogo().getByLabelText(etiqueta, { hidden: true });
const comentario = () => enDialogo().getByLabelText('Comentario (opcional)', { hidden: true });
const publicar = () => enDialogo().getByRole('button', { name: /^(Publicar valoración|Publicando…)$/, hidden: true });

function pintar(pedido = P1, valorar = async (id, cuerpo) => valoracion({ pedido_id: id, ...cuerpo })) {
  const llamadas = { actualizado: [], aviso: [], fallo: [], peticiones: [] };
  render(
    <TarjetaValoracion
      pedido={pedido}
      valorar={async (...args) => { llamadas.peticiones.push(args); return valorar(...args); }}
      onActualizado={(valor) => llamadas.actualizado.push(valor)}
      onAviso={(valor) => llamadas.aviso.push(valor)}
      onFallo={(valor) => llamadas.fallo.push(valor)}
    />,
  );
  return llamadas;
}

async function enviar() {
  await act(async () => { fireEvent.click(publicar()); });
}

describe('US-44 · tarjeta «Valoración» (pantalla y CA2)', () => {
  test('sin tarjeta si el pedido no está recibido', () => {
    pintar({ ...P1, estado: 'aceptado' });
    assert.equal(screen.queryByRole('heading', { name: 'Valoración' }), null);
  });

  test('puedo valorar: la pregunta con el plazo y «Valorar a <otro centro>»', () => {
    pintar();
    assert.ok(screen.getByRole('heading', { level: 2, name: 'Valoración' }));
    assert.ok(screen.getByText('¿Qué tal ha ido con Club Esportiu Les Corts? Tienes hasta el 31/12/2026 para valorar.'));
    assert.ok(screen.getByRole('button', { name: 'Valorar a Club Esportiu Les Corts' }));
  });

  test('CA1: el vendedor valora al comprador', () => {
    pintar({ ...P1, mi_papel: 'vendedor' });
    assert.ok(screen.getByRole('button', { name: `Valorar a ${GRACIA}` }));
  });

  test('ya valorado: «Ya has valorado este pedido.», «Tu valoración», estrellas, comentario y fecha, sin botón', () => {
    pintar({ ...P1, puedo_valorar: false, mi_valoracion: valoracion() });
    assert.ok(screen.getByText('Ya has valorado este pedido.'));
    assert.ok(screen.getByRole('heading', { level: 3, name: 'Tu valoración' }));
    assert.ok(screen.getByText('4 de 5 estrellas'));
    assert.ok(screen.getByText(COMENTARIO));
    assert.ok(screen.getByText('08/12/2026'));
    assert.equal(screen.queryByRole('button', { name: /^Valorar a/ }), null);
  });

  test('CA3: plazo terminado sin valorar', () => {
    pintar({ ...P1, puedo_valorar: false });
    assert.ok(screen.getByText('El plazo para valorar este pedido ha terminado.'));
    assert.equal(screen.queryByRole('button', { name: /^Valorar a/ }), null);
  });

  test('la valoración del otro centro, sin comentario', () => {
    pintar({ ...P1, puedo_valorar: false, mi_valoracion: valoracion(), valoracion_recibida: valoracion({ id: 'v2', puntuacion: 5, comentario: null }) });
    assert.ok(screen.getByRole('heading', { level: 3, name: `Valoración de ${LES_CORTS}` }));
    assert.ok(screen.getByText('5 de 5 estrellas'));
  });

  test('CA17: el comentario se enseña como texto, sin interpretar HTML', () => {
    const html = '<b>Muy bien</b> & <i>rápidos</i>';
    const { container } = render(<TarjetaValoracion pedido={{ ...P1, puedo_valorar: false, mi_valoracion: valoracion({ comentario: html }) }} />);
    assert.ok(screen.getByText(html));
    assert.equal(container.querySelector('b'), null);
  });
});

describe('US-44 · diálogo «Valorar a <otro centro>»', () => {
  test('al pulsar el botón se abre con las estrellas, el comentario, el contador y el aviso', () => {
    pintar();
    fireEvent.click(screen.getByRole('button', { name: 'Valorar a Club Esportiu Les Corts' }));
    assert.ok(enDialogo().getByRole('heading', { name: 'Valorar a Club Esportiu Les Corts', hidden: true }));
    for (const etiqueta of ['1 estrella', '2 estrellas', '3 estrellas', '4 estrellas', '5 estrellas']) assert.ok(estrella(etiqueta));
    assert.ok(enDialogo().getByText('0/500'));
    assert.ok(enDialogo().getByText('Tu valoración será pública en el perfil de Club Esportiu Les Corts y no se podrá modificar.'));
    assert.ok(enDialogo().getByRole('button', { name: 'Cancelar', hidden: true }));
  });

  test('CA6: sin estrellas, «Elige de 1 a 5 estrellas.» y no envía nada', async () => {
    const llamadas = pintar();
    fireEvent.change(comentario(), { target: { value: 'Todo correcto.' } });
    await enviar();
    assert.ok(enDialogo().getByText('Elige de 1 a 5 estrellas.'));
    assert.equal(llamadas.peticiones.length, 0);
    // Al elegir una estrella, el error se va.
    fireEvent.click(estrella('3 estrellas'));
    assert.equal(enDialogo().queryByText('Elige de 1 a 5 estrellas.'), null);
  });

  test('CA7: con 501 caracteres, el error y no envía; el contador lo cuenta', async () => {
    const llamadas = pintar();
    fireEvent.click(estrella('3 estrellas'));
    fireEvent.change(comentario(), { target: { value: 'a'.repeat(501) } });
    assert.ok(enDialogo().getByText('501/500'));
    await enviar();
    assert.ok(enDialogo().getByText('El comentario no puede superar los 500 caracteres.'));
    assert.equal(llamadas.peticiones.length, 0);
    fireEvent.change(comentario(), { target: { value: 'a'.repeat(500) } });
    assert.equal(enDialogo().queryByText('El comentario no puede superar los 500 caracteres.'), null);
  });

  test('CA8: publica, «Valoración publicada.» y la tarjeta recibe el pedido con mi valoración', async () => {
    const llamadas = pintar();
    fireEvent.click(estrella('4 estrellas'));
    fireEvent.change(comentario(), { target: { value: `  ${COMENTARIO}  ` } });
    await enviar();
    assert.deepEqual(llamadas.peticiones, [['p1', { puntuacion: 4, comentario: COMENTARIO }]]);
    assert.deepEqual(llamadas.aviso, [{ tipo: 'exito', texto: 'Valoración publicada.' }]);
    assert.equal(llamadas.actualizado[0].mi_valoracion.puntuacion, 4);
    assert.equal(llamadas.actualizado[0].puedo_valorar, false);
  });

  test('CA8: «Publicando…» deshabilitado mientras se envía', async () => {
    let soltar;
    const espera = new Promise((resolver) => { soltar = resolver; });
    pintar(P1, async () => { await espera; return valoracion(); });
    fireEvent.click(estrella('5 estrellas'));
    await act(async () => { fireEvent.click(publicar()); });
    assert.equal(publicar().textContent, 'Publicando…');
    assert.equal(publicar().disabled, true);
    // Un segundo envío no lanza otra petición.
    fireEvent.submit(publicar().closest('form'));
    await act(async () => { soltar(); });
  });

  test('CA8: con la red caída o 500, el aviso dentro y lo escrito se queda', async () => {
    const llamadas = pintar(P1, async () => { throw new ErrorApi(500, { code: 'ERROR_INTERNO', message: 'Error' }); });
    fireEvent.click(estrella('4 estrellas'));
    fireEvent.change(comentario(), { target: { value: COMENTARIO } });
    await enviar();
    assert.equal(enDialogo().getByRole('alert', { hidden: true }).textContent, 'No se ha podido publicar la valoración. Inténtalo de nuevo.');
    assert.equal(comentario().value, COMENTARIO);
    assert.equal(publicar().textContent, 'Publicar valoración');
    assert.deepEqual(llamadas.fallo, []);
  });

  test('409: el mensaje de la API va a la pantalla, que recarga el pedido', async () => {
    const llamadas = pintar(P1, async () => { throw new ErrorApi(409, { code: 'VALORACION_YA_EXISTE', message: 'Ya has valorado este pedido.' }); });
    fireEvent.click(estrella('2 estrellas'));
    await enviar();
    assert.deepEqual(llamadas.fallo, [{ mensaje: 'Ya has valorado este pedido.', recargar: true, noEncontrado: undefined }]);
  });

  test('400 con campo: el error bajo su campo', async () => {
    pintar(P1, async () => {
      throw new ErrorApi(400, { code: 'DATOS_INVALIDOS', message: 'Revisa los campos marcados.', details: { comentario: 'El comentario no puede superar los 500 caracteres.' } });
    });
    fireEvent.click(estrella('2 estrellas'));
    await enviar();
    assert.ok(enDialogo().getByText('El comentario no puede superar los 500 caracteres.'));
  });

  test('404: la pantalla enseña que el pedido no existe', async () => {
    const llamadas = pintar(P1, async () => { throw new ErrorApi(404, { code: 'NO_ENCONTRADO', message: 'No' }); });
    fireEvent.click(estrella('1 estrella'));
    await enviar();
    assert.equal(llamadas.fallo[0].noEncontrado, true);
  });

  test('«Cancelar» cierra sin enviar y al volver a abrir empieza vacío', () => {
    const llamadas = pintar();
    fireEvent.click(screen.getByRole('button', { name: 'Valorar a Club Esportiu Les Corts' }));
    fireEvent.change(comentario(), { target: { value: 'Borrador' } });
    fireEvent.click(enDialogo().getByRole('button', { name: 'Cancelar', hidden: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Valorar a Club Esportiu Les Corts' }));
    assert.equal(comentario().value, '');
    assert.equal(llamadas.peticiones.length, 0);
  });

  test('Esc o pulsar fuera del diálogo lo cierran sin enviar', () => {
    pintar();
    fireEvent.click(screen.getByRole('button', { name: 'Valorar a Club Esportiu Les Corts' }));
    fireEvent(dialogo(), new window.Event('cancel', { cancelable: true }));
    fireEvent.click(dialogo());
    assert.ok(dialogo());
  });
});
