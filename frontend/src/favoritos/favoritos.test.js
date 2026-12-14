import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  TEXTOS, avisoDeFallo, avisoTrasCambio, estadoDelFavorito, etiquetaCorazon, llevaCorazon, textoGuardados,
} from './favoritos.js';

describe('favoritos · textos de los CA de US-25', () => {
  test('los textos son los de la especificación', () => {
    assert.equal(TEXTOS.guardado, 'Guardado en favoritos.');
    assert.equal(TEXTOS.quitado, 'Quitado de favoritos.');
    assert.equal(TEXTOS.errorAccion, 'No se ha podido completar la acción. Inténtalo de nuevo.');
    assert.equal(TEXTOS.limite, 'Has llegado al máximo de 500 favoritos. Quita alguno para guardar otro.');
    assert.equal(TEXTOS.titulo, 'Mis favoritos');
    assert.equal(TEXTOS.noDisponible, 'Ya no está disponible');
    assert.equal(
      TEXTOS.vacio,
      'Todavía no has guardado ningún anuncio. Pulsa el corazón de un anuncio del catálogo para guardarlo aquí.',
    );
    assert.equal(TEXTOS.irAlCatalogo, 'Ir al catálogo');
  });

  test('el corazón vacío dice «Guardar en favoritos» y el lleno «Quitar de favoritos»', () => {
    assert.equal(etiquetaCorazon(false), 'Guardar en favoritos');
    assert.equal(etiquetaCorazon(true), 'Quitar de favoritos');
  });
});

describe('favoritos · avisos (CA1, CA2 y CA11)', () => {
  test('aviso verde al guardar y al quitar', () => {
    assert.deepEqual(avisoTrasCambio(true), { tipo: 'exito', texto: 'Guardado en favoritos.' });
    assert.deepEqual(avisoTrasCambio(false), { tipo: 'exito', texto: 'Quitado de favoritos.' });
  });

  test('aviso rojo genérico con cualquier fallo, también sin código', () => {
    const generico = { tipo: 'error', texto: TEXTOS.errorAccion };
    assert.deepEqual(avisoDeFallo({ code: 'SIN_CONEXION' }), generico);
    assert.deepEqual(avisoDeFallo({ code: 'NO_ENCONTRADO' }), generico);
    assert.deepEqual(avisoDeFallo(new Error('x')), generico);
    assert.deepEqual(avisoDeFallo(undefined), generico);
  });

  test('con 500 favoritos (409 LIMITE_FAVORITOS), el texto del límite', () => {
    assert.deepEqual(avisoDeFallo({ code: 'LIMITE_FAVORITOS' }), { tipo: 'error', texto: TEXTOS.limite });
  });
});

describe('favoritos · reglas de pantalla', () => {
  test('CA5: un anuncio propio no lleva corazón; el resto sí', () => {
    assert.equal(llevaCorazon({ es_propio: true }), false);
    assert.equal(llevaCorazon({ es_propio: false }), true);
    assert.equal(llevaCorazon({}), true);
    assert.equal(llevaCorazon(undefined), true);
  });

  test('«N anuncios guardados», en singular con uno', () => {
    assert.equal(textoGuardados(0), '0 anuncios guardados');
    assert.equal(textoGuardados(1), '1 anuncio guardado');
    assert.equal(textoGuardados(21), '21 anuncios guardados');
  });

  test('CA7: activo normal, reservado con «Reservado» y no disponible en gris', () => {
    assert.equal(estadoDelFavorito({ estado: 'activo', disponible: true }), 'normal');
    assert.equal(estadoDelFavorito({ estado: 'reservado', disponible: true }), 'reservado');
    assert.equal(estadoDelFavorito({ estado: 'pausado', disponible: false }), 'noDisponible');
    assert.equal(estadoDelFavorito({ estado: 'entregado', disponible: false }), 'noDisponible');
    assert.equal(estadoDelFavorito({ estado: 'activo', unidades_disponibles: 0, disponible: false }), 'noDisponible');
  });
});
