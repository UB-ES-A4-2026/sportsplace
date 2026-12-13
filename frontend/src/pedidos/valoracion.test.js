import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  COMENTARIO_MAX, TEXTOS, cuerpoDeLaValoracion, datosDeLaValoracion, estadoDeLaValoracion, etiquetaEstrellas,
  fechaDelPlazo, longitudComentario, pedidoConMiValoracion, pendienteDeValorar, resultadoDelFalloAlValorar,
  textoAvisoPublica, textoPregunta, textoPuntuacion, textoValoracionDe, textoValorarA, validarValoracion,
} from './valoracion.js';

const LES_CORTS = 'Club Esportiu Les Corts';
const GRACIA = 'Escola de Bàsquet Gràcia';

// Pedido P1 de E2E-1: Gràcia (comprador) pide 4 balones a Les Corts y ya lo ha recibido.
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

const VALORACION = {
  id: 'v1', pedido_id: 'p1', puntuacion: 4, comentario: 'Material en buen estado y muy puntuales en la recogida.',
  rol_autor: 'comprador', centro_autor: { id: 'c-gracia', nombre: GRACIA }, centro_valorado: { id: 'c-corts', nombre: LES_CORTS },
  creada_en: '2026-12-08T10:15:00.000Z',
};

describe('valoración · textos de la especificación (US-44)', () => {
  test('botón, título, pregunta con el plazo y aviso del diálogo', () => {
    assert.equal(textoValorarA(LES_CORTS), 'Valorar a Club Esportiu Les Corts');
    assert.equal(textoValoracionDe(GRACIA), 'Valoración de Escola de Bàsquet Gràcia');
    assert.equal(
      textoPregunta(LES_CORTS, '2026-12-31'),
      '¿Qué tal ha ido con Club Esportiu Les Corts? Tienes hasta el 31/12/2026 para valorar.',
    );
    assert.equal(
      textoAvisoPublica(LES_CORTS),
      'Tu valoración será pública en el perfil de Club Esportiu Les Corts y no se podrá modificar.',
    );
  });

  test('mensajes de la tarjeta y del diálogo', () => {
    assert.equal(TEXTOS.yaValorado, 'Ya has valorado este pedido.');
    assert.equal(TEXTOS.plazoTerminado, 'El plazo para valorar este pedido ha terminado.');
    assert.equal(TEXTOS.publicada, 'Valoración publicada.');
    assert.equal(TEXTOS.sinEstrellas, 'Elige de 1 a 5 estrellas.');
    assert.equal(TEXTOS.comentarioLargo, 'El comentario no puede superar los 500 caracteres.');
    assert.equal(TEXTOS.fallo, 'No se ha podido publicar la valoración. Inténtalo de nuevo.');
    assert.equal(TEXTOS.pendiente, 'Pendiente de valorar');
  });

  test('etiquetas de las estrellas, en singular con una', () => {
    assert.deepEqual([1, 2, 5].map(etiquetaEstrellas), ['1 estrella', '2 estrellas', '5 estrellas']);
    assert.equal(textoPuntuacion(4), '4 de 5 estrellas');
  });
});

describe('valoración · fecha del plazo (CA3 y CA12)', () => {
  test('«aaaa-mm-dd» de Madrid se enseña como «dd/mm/aaaa» sin mover el día', () => {
    assert.equal(fechaDelPlazo('2026-12-31'), '31/12/2026');
    assert.equal(fechaDelPlazo('2027-01-01'), '01/01/2027');
  });

  test('sin fecha, texto vacío', () => {
    assert.equal(fechaDelPlazo(null), '');
    assert.equal(fechaDelPlazo(undefined), '');
    assert.equal(fechaDelPlazo('2026-12'), '');
  });
});

describe('valoración · validación (CA6 y CA7)', () => {
  test('sin estrellas, «Elige de 1 a 5 estrellas.»', () => {
    assert.deepEqual(validarValoracion({ puntuacion: null, comentario: '' }), { puntuacion: TEXTOS.sinEstrellas });
    assert.deepEqual(validarValoracion({ puntuacion: 0, comentario: '' }), { puntuacion: TEXTOS.sinEstrellas });
    assert.deepEqual(validarValoracion({ puntuacion: 6, comentario: '' }), { puntuacion: TEXTOS.sinEstrellas });
  });

  test('de 1 a 5 estrellas y sin comentario, correcto', () => {
    for (const puntuacion of [1, 2, 3, 4, 5]) assert.deepEqual(validarValoracion({ puntuacion, comentario: '' }), {});
    assert.deepEqual(validarValoracion({ puntuacion: 3 }), {});
  });

  test('500 caracteres se aceptan y 501 no', () => {
    assert.deepEqual(validarValoracion({ puntuacion: 3, comentario: 'a'.repeat(COMENTARIO_MAX) }), {});
    assert.deepEqual(
      validarValoracion({ puntuacion: 3, comentario: 'a'.repeat(COMENTARIO_MAX + 1) }),
      { comentario: TEXTOS.comentarioLargo },
    );
  });

  test('los espacios de los extremos no cuentan y un emoji cuenta 1', () => {
    assert.equal(longitudComentario(`  ${'a'.repeat(500)}  `), 500);
    assert.equal(longitudComentario('⚽👍'), 2);
    assert.equal(longitudComentario(undefined), 0);
  });

  test('los dos errores a la vez', () => {
    assert.deepEqual(
      validarValoracion({ puntuacion: null, comentario: 'b'.repeat(501) }),
      { puntuacion: TEXTOS.sinEstrellas, comentario: TEXTOS.comentarioLargo },
    );
  });
});

describe('valoración · cuerpo de la petición (CA7 y CA11)', () => {
  test('con comentario, recortado', () => {
    assert.deepEqual(cuerpoDeLaValoracion({ puntuacion: 4, comentario: '  Muy bien.  ' }), { puntuacion: 4, comentario: 'Muy bien.' });
  });

  test('vacío o solo de espacios, sin comentario', () => {
    assert.deepEqual(cuerpoDeLaValoracion({ puntuacion: 5, comentario: '   ' }), { puntuacion: 5 });
    assert.deepEqual(cuerpoDeLaValoracion({ puntuacion: 5 }), { puntuacion: 5 });
  });
});

describe('valoración · qué enseña la tarjeta (pantalla, puntos 1-4)', () => {
  test('CA2: sin tarjeta si el pedido no está recibido', () => {
    for (const estado of ['pendiente', 'aceptado', 'rechazado', 'cancelado']) {
      assert.equal(estadoDeLaValoracion({ ...P1, estado }), null);
    }
    assert.equal(estadoDeLaValoracion(null), null);
  });

  test('puedo valorar: el comprador valora al vendedor', () => {
    assert.deepEqual(estadoDeLaValoracion(P1), {
      otroCentro: LES_CORTS, puedoValorar: true, valorableHasta: '2026-12-31', mia: null, plazoTerminado: false, recibida: null,
    });
  });

  test('CA1: el vendedor valora al comprador', () => {
    assert.equal(estadoDeLaValoracion({ ...P1, mi_papel: 'vendedor' }).otroCentro, GRACIA);
  });

  test('ya he valorado: mi valoración y sin botón aunque la API diga lo contrario', () => {
    const estado = estadoDeLaValoracion({ ...P1, mi_valoracion: VALORACION, puedo_valorar: true });
    assert.equal(estado.puedoValorar, false);
    assert.equal(estado.mia, VALORACION);
    assert.equal(estado.plazoTerminado, false);
  });

  test('CA3: sin valorar y sin poder hacerlo, el plazo ha terminado', () => {
    const estado = estadoDeLaValoracion({ ...P1, puedo_valorar: false, valorable_hasta: '2026-11-01' });
    assert.equal(estado.plazoTerminado, true);
    assert.equal(estado.puedoValorar, false);
  });

  test('la valoración del otro centro, si la hay', () => {
    const recibida = { ...VALORACION, id: 'v2', puntuacion: 5, comentario: null };
    assert.equal(estadoDeLaValoracion({ ...P1, valoracion_recibida: recibida }).recibida, recibida);
  });

  test('sin datos del otro centro, nombre vacío; sin `valorable_hasta`, null', () => {
    const estado = estadoDeLaValoracion({ estado: 'recibido', mi_papel: 'comprador' });
    assert.equal(estado.otroCentro, '');
    assert.equal(estado.valorableHasta, null);
    assert.equal(estado.recibida, null);
  });
});

describe('valoración · tras publicar (CA8)', () => {
  test('el pedido pasa a tener mi valoración y ya no se puede valorar', () => {
    const pedido = pedidoConMiValoracion(P1, VALORACION);
    assert.equal(pedido.mi_valoracion, VALORACION);
    assert.equal(pedido.puedo_valorar, false);
    assert.equal(pedido.id, 'p1');
  });

  test('datos para pintar una valoración', () => {
    assert.deepEqual(datosDeLaValoracion(VALORACION), { puntuacion: 4, comentario: VALORACION.comentario, fecha: '08/12/2026' });
    assert.deepEqual(datosDeLaValoracion({ puntuacion: 5, comentario: null }), { puntuacion: 5, comentario: null, fecha: '' });
  });
});

describe('valoración · fallos al publicar (CA8 y CA13)', () => {
  test('409: el mensaje de la API y recargar', () => {
    assert.deepEqual(
      resultadoDelFalloAlValorar({ status: 409, message: 'Ya has valorado este pedido.' }),
      { mensaje: 'Ya has valorado este pedido.', recargar: true },
    );
    assert.deepEqual(resultadoDelFalloAlValorar({ status: 409 }), { mensaje: TEXTOS.fallo, recargar: true });
  });

  test('400 con campos: el error bajo su campo', () => {
    assert.deepEqual(
      resultadoDelFalloAlValorar({ status: 400, details: { puntuacion: TEXTOS.sinEstrellas, otro: 'x' } }),
      { errores: { puntuacion: TEXTOS.sinEstrellas } },
    );
    assert.deepEqual(
      resultadoDelFalloAlValorar({ status: 400, details: { comentario: TEXTOS.comentarioLargo } }),
      { errores: { comentario: TEXTOS.comentarioLargo } },
    );
  });

  test('400 sin campos conocidos, como un fallo cualquiera', () => {
    assert.deepEqual(resultadoDelFalloAlValorar({ status: 400, details: { x: 'y' } }), { mensaje: TEXTOS.fallo, conservar: true });
  });

  test('404: el pedido ya no se ve', () => {
    assert.deepEqual(resultadoDelFalloAlValorar({ status: 404 }), { noEncontrado: true });
  });

  test('red caída, 500 o 503: el aviso y el diálogo sigue abierto', () => {
    for (const fallo of [{ status: 0 }, { status: 500 }, { status: 503 }, undefined]) {
      assert.deepEqual(resultadoDelFalloAlValorar(fallo), { mensaje: TEXTOS.fallo, conservar: true });
    }
  });
});

describe('valoración · «Pendiente de valorar» en /pedidos (CA10)', () => {
  test('solo con `puedo_valorar` a true', () => {
    assert.equal(pendienteDeValorar({ puedo_valorar: true }), true);
    assert.equal(pendienteDeValorar({ puedo_valorar: false }), false);
    assert.equal(pendienteDeValorar({}), false);
    assert.equal(pendienteDeValorar(undefined), false);
  });
});
