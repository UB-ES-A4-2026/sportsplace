import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  columnaConversaciones, filaDeConversacion, resultadoDeLaCarga, TEXTOS, textoConversaciones, tituloDeLaPantalla,
} from './conversacionesAnuncio.js';

describe('textoConversaciones (US-77 CA1)', () => {
  test('0 o sin dato → «Sin conversaciones»; 1 → singular; más → plural', () => {
    assert.equal(textoConversaciones(0), 'Sin conversaciones');
    assert.equal(textoConversaciones(undefined), 'Sin conversaciones');
    assert.equal(textoConversaciones(1), '1 conversación');
    assert.equal(textoConversaciones(3), '3 conversaciones');
  });
});

describe('columnaConversaciones (US-77 CA1, CA10)', () => {
  test('con conversaciones: enlace a /mis-anuncios/:id/conversaciones', () => {
    assert.deepEqual(columnaConversaciones({ id: 'a 1', num_conversaciones: 3, conversaciones_sin_leer: 0 }), {
      texto: '3 conversaciones', enlace: '/mis-anuncios/a%201/conversaciones', sinLeer: false,
    });
  });

  test('punto azul solo si alguna está sin leer', () => {
    assert.equal(columnaConversaciones({ id: 'a1', num_conversaciones: 1, conversaciones_sin_leer: 1 }).sinLeer, true);
  });

  test('sin conversaciones (o sin los contadores): texto sin enlace y sin punto', () => {
    assert.deepEqual(columnaConversaciones({ id: 'a1', num_conversaciones: 0, conversaciones_sin_leer: 0 }), {
      texto: 'Sin conversaciones', enlace: null, sinLeer: false,
    });
    assert.deepEqual(columnaConversaciones({ id: 'a1' }), { texto: 'Sin conversaciones', enlace: null, sinLeer: false });
  });
});

describe('filaDeConversacion (US-77 CA2, CA11, CA13)', () => {
  const conversacion = {
    id: 'c 1',
    otro_centro: { id: 'b1', nombre: 'CE Gràcia Bàsquet', eliminado: false },
    ultimo_mensaje: { texto_resumen: 'Hola, ¿los balones…', es_mio: false, creado_en: '2026-11-10T09:15:00.000Z' },
    sin_leer: true,
  };

  test('centro, resumen, fecha en hora de Madrid, punto y enlace a /mensajes/:id', () => {
    assert.deepEqual(filaDeConversacion(conversacion), {
      id: 'c 1',
      enlace: '/mensajes/c%201',
      centro: 'CE Gràcia Bàsquet',
      resumen: 'Hola, ¿los balones…',
      fecha: '10/11/2026 10:15',
      sinLeer: true,
    });
  });

  test('si el último mensaje es mío, «Tú: » delante; leída sin punto', () => {
    const fila = filaDeConversacion({
      ...conversacion, ultimo_mensaje: { ...conversacion.ultimo_mensaje, es_mio: true }, sin_leer: false,
    });
    assert.equal(fila.resumen, `${TEXTOS.tu}Hola, ¿los balones…`);
    assert.equal(fila.sinLeer, false);
  });

  test('centro eliminado → «Centro eliminado»', () => {
    const fila = filaDeConversacion({ ...conversacion, otro_centro: { id: 'b1', nombre: 'X', eliminado: true } });
    assert.equal(fila.centro, 'Centro eliminado');
  });
});

describe('tituloDeLaPantalla y resultadoDeLaCarga (US-77 CA3)', () => {
  test('título con el del anuncio', () => {
    assert.equal(tituloDeLaPantalla('Balones de baloncesto Molten talla 7'), 'Conversaciones sobre Balones de baloncesto Molten talla 7');
  });

  test('404 → no existe; otro fallo → error', () => {
    assert.deepEqual(resultadoDeLaCarga({ status: 404 }), { noExiste: true });
    assert.deepEqual(resultadoDeLaCarga({ status: 503 }), { error: true });
    assert.deepEqual(resultadoDeLaCarga(undefined), { error: true });
  });
});
