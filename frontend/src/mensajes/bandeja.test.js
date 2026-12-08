import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  fechaRelativa,
  filaDeConversacion,
  parametrosDeBandeja,
  resumenDe,
  rolDeUrl,
  rutaDeBandeja,
  rutaDeConversacion,
  rutaDeVuelta,
  TEXTOS,
  textoContador,
  vacioDe,
} from './bandeja.js';

// 1 de diciembre de 2026, 12:20 en Madrid (11:20 UTC).
const AHORA = new Date('2026-12-01T11:20:00Z');

function conversacion(cambios = {}) {
  return {
    id: 'c1',
    soy: 'vendedor',
    anuncio: { id: 'a1', titulo: 'Balones de fútbol talla 5', foto_principal_url: 'https://x/foto.jpg', estado: 'activo' },
    otro_centro: { id: 'o1', nombre: 'Escuela Deportiva Sur', eliminado: false },
    ultimo_mensaje: { texto_resumen: '¿Siguen disponibles?', es_mio: false, creado_en: '2026-12-01T09:05:00Z' },
    sin_leer: true,
    ...cambios,
  };
}

describe('rolDeUrl y parámetros de la bandeja (CA3)', () => {
  test('«comprador» y «vendedor» se respetan; sin rol o con otro valor es «todas»', () => {
    assert.equal(rolDeUrl('comprador'), 'comprador');
    assert.equal(rolDeUrl('vendedor'), 'vendedor');
    assert.equal(rolDeUrl('todas'), 'todas');
    assert.equal(rolDeUrl(null), 'todas');
    assert.equal(rolDeUrl('otro'), 'todas');
  });

  test('«Todas» y la página 1 no se escriben en la URL', () => {
    assert.equal(parametrosDeBandeja('todas').toString(), '');
    assert.equal(parametrosDeBandeja('comprador').toString(), 'rol=comprador');
    assert.equal(parametrosDeBandeja('vendedor', 2).toString(), 'rol=vendedor&pagina=2');
    assert.equal(parametrosDeBandeja('otro', 3).toString(), 'pagina=3');
    assert.equal(rutaDeBandeja('todas', 1), '/mensajes');
    assert.equal(rutaDeBandeja('comprador', 2), '/mensajes?rol=comprador&pagina=2');
  });
});

describe('rutaDeVuelta: «← Mensajes» conserva pestaña y página (CA2)', () => {
  test('vuelve a la bandeja con la búsqueda que traía', () => {
    assert.equal(rutaDeVuelta('?rol=comprador&pagina=2'), '/mensajes?rol=comprador&pagina=2');
    assert.equal(rutaDeVuelta('?pagina=2'), '/mensajes?pagina=2');
    assert.equal(rutaDeVuelta('?'), '/mensajes');
  });

  test('sin búsqueda, o con valores que no son de la bandeja, vuelve a /mensajes', () => {
    assert.equal(rutaDeVuelta(undefined), '/mensajes');
    assert.equal(rutaDeVuelta('https://otra.web'), '/mensajes');
    assert.equal(rutaDeVuelta('?rol=otro&pagina=abc&x=1'), '/mensajes');
  });

  test('la fila lleva a /mensajes/:id', () => {
    assert.equal(rutaDeConversacion('c 1'), '/mensajes/c%201');
  });
});

describe('textoContador: burbuja de la cabecera (CA7)', () => {
  test('sin burbuja con 0; el número hasta 99 y «99+» desde 100', () => {
    assert.equal(textoContador(0), null);
    assert.equal(textoContador(1), '1');
    assert.equal(textoContador(99), '99');
    assert.equal(textoContador(100), '99+');
    assert.equal(textoContador(undefined), null);
  });
});

describe('fechaRelativa (pantalla, punto 2)', () => {
  test('hoy → «hh:mm» en hora de Madrid', () => {
    assert.equal(fechaRelativa('2026-12-01T09:05:00Z', AHORA), '10:05');
    assert.equal(fechaRelativa('2026-11-30T23:30:00Z', AHORA), '00:30');
  });

  test('el día anterior → «Ayer»', () => {
    assert.equal(fechaRelativa('2026-11-30T08:00:00Z', AHORA), 'Ayer');
    assert.equal(fechaRelativa('2026-11-29T23:30:00Z', AHORA), 'Ayer');
  });

  test('antes → «dd/mm/aaaa»', () => {
    assert.equal(fechaRelativa('2026-11-29T08:00:00Z', AHORA), '29/11/2026');
    assert.equal(fechaRelativa('2025-12-01T08:00:00Z', AHORA), '01/12/2025');
  });

  test('una fecha que no se entiende no se muestra', () => {
    assert.equal(fechaRelativa('no es una fecha', AHORA), '');
  });
});

describe('resumenDe (pantalla, punto 2)', () => {
  test('el resumen del otro centro tal cual; el mío con «Tú: » delante', () => {
    assert.equal(resumenDe({ texto_resumen: 'Hola', es_mio: false }), 'Hola');
    assert.equal(resumenDe({ texto_resumen: 'Hola', es_mio: true }), 'Tú: Hola');
    assert.equal(resumenDe(null), '');
  });

  test('como mucho 80 caracteres y «…»', () => {
    const largo = 'á'.repeat(85);
    assert.equal(resumenDe({ texto_resumen: largo, es_mio: false }), `${'á'.repeat(80)}…`);
    assert.equal(resumenDe({ texto_resumen: 'b'.repeat(80), es_mio: false }), 'b'.repeat(80));
  });
});

describe('filaDeConversacion (CA5, CA8, CA11)', () => {
  test('datos de la fila de una conversación sin leer', () => {
    assert.deepEqual(filaDeConversacion(conversacion(), AHORA), {
      id: 'c1',
      ruta: '/mensajes/c1',
      foto: 'https://x/foto.jpg',
      centro: 'Escuela Deportiva Sur',
      centroEliminado: false,
      titulo: 'Balones de fútbol talla 5',
      retirado: false,
      resumen: '¿Siguen disponibles?',
      fecha: '10:05',
      fechaIso: '2026-12-01T09:05:00Z',
      sinLeer: true,
    });
  });

  test('CA8: «Centro eliminado» y anuncio retirado; sin foto ni mensaje', () => {
    const fila = filaDeConversacion(conversacion({
      anuncio: { id: 'a1', titulo: 'Petos', foto_principal_url: null, estado: 'retirado' },
      otro_centro: { id: null, nombre: 'Club que ya no está', eliminado: true },
      ultimo_mensaje: null,
      sin_leer: false,
    }), AHORA);
    assert.equal(fila.centro, TEXTOS.centroEliminado);
    assert.equal(fila.centroEliminado, true);
    assert.equal(fila.retirado, true);
    assert.equal(fila.foto, null);
    assert.equal(fila.resumen, '');
    assert.equal(fila.fecha, '');
    assert.equal(fila.fechaIso, null);
    assert.equal(fila.sinLeer, false);
  });

  test('sin datos del anuncio ni del centro no falla', () => {
    const fila = filaDeConversacion({ id: 'c2' }, AHORA);
    assert.equal(fila.titulo, '');
    assert.equal(fila.centro, '');
    assert.equal(fila.foto, null);
  });
});

describe('vacioDe (pantalla, punto 4, y CA10)', () => {
  test('«Todas» con su texto y «Ir al catálogo»', () => {
    assert.deepEqual(vacioDe('todas'), {
      texto: 'Todavía no tienes conversaciones. Cuando escribas a un centro desde un anuncio, aparecerá aquí.',
      enlace: { texto: 'Ir al catálogo', ruta: '/catalogo' },
    });
  });

  test('«Como vendedor» y «Como comprador» con su texto', () => {
    assert.deepEqual(vacioDe('vendedor'), { texto: 'Nadie te ha escrito todavía sobre tus anuncios.', enlace: null });
    assert.deepEqual(vacioDe('comprador'), { texto: 'Todavía no has escrito a ningún centro.', enlace: null });
  });
});
