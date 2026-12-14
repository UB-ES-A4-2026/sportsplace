import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  TEXTOS, autorDe, filaDeValoracion, filasDelReparto, formatearMedia, rellenoEstrellas, resumenDelAnuncio, textoEstrellas,
  textoRol, textoTotal, totalDePaginas,
} from './valoraciones.js';

describe('valoraciones · media y total (CA2, CA3 y CA4)', () => {
  test('la media se muestra con coma y un decimal', () => {
    assert.equal(formatearMedia(4.3), '4,3');
    assert.equal(formatearMedia(5), '5,0');
    assert.equal(formatearMedia(1), '1,0');
  });

  test('sin media (null o no numérica) no hay texto', () => {
    assert.equal(formatearMedia(null), null);
    assert.equal(formatearMedia(undefined), null);
    assert.equal(formatearMedia(Number.NaN), null);
    assert.equal(formatearMedia('4.3'), null);
  });

  test('«1 valoración» y «2 valoraciones»', () => {
    assert.equal(textoTotal(1), '1 valoración');
    assert.equal(textoTotal(2), '2 valoraciones');
    assert.equal(textoTotal(0), '0 valoraciones');
  });
});

describe('valoraciones · resumen en el detalle del anuncio', () => {
  test('«★ 4,3 (12 valoraciones)» con enlace a /centros/:id#valoraciones', () => {
    assert.deepEqual(resumenDelAnuncio({ id: 'c 1', valoracion_media: 4.3, total_valoraciones: 12 }), {
      conMedia: true, estrella: '★', texto: '4,3 (12 valoraciones)', enlace: '/centros/c%201#valoraciones',
    });
  });

  test('una sola valoración de 5: «5,0 (1 valoración)»', () => {
    assert.equal(resumenDelAnuncio({ id: 'c1', valoracion_media: 5, total_valoraciones: 1 }).texto, '5,0 (1 valoración)');
  });

  test('sin id del centro, sin enlace', () => {
    assert.equal(resumenDelAnuncio({ valoracion_media: 4, total_valoraciones: 2 }).enlace, null);
  });

  test('CA3: sin valoraciones (media null, total 0 o sin datos), «Sin valoraciones» sin enlace', () => {
    const sin = { conMedia: false, texto: 'Sin valoraciones', enlace: null };
    assert.deepEqual(resumenDelAnuncio({ id: 'c1', valoracion_media: null, total_valoraciones: 0 }), sin);
    assert.deepEqual(resumenDelAnuncio({ id: 'c1', valoracion_media: 4, total_valoraciones: 0 }), sin);
    assert.deepEqual(resumenDelAnuncio({ id: 'c1' }), sin);
    assert.deepEqual(resumenDelAnuncio(undefined), sin);
  });
});

describe('valoraciones · estrellas (CA6)', () => {
  test('4,3 → 4 llenas y la quinta al 30 %', () => {
    assert.deepEqual(rellenoEstrellas(4.3), [1, 1, 1, 1, 0.3]);
  });

  test('5 → todas llenas; 1 → solo la primera; 2,5 → dos y media', () => {
    assert.deepEqual(rellenoEstrellas(5), [1, 1, 1, 1, 1]);
    assert.deepEqual(rellenoEstrellas(1), [1, 0, 0, 0, 0]);
    assert.deepEqual(rellenoEstrellas(2.5), [1, 1, 0.5, 0, 0]);
  });

  test('sin media, todas vacías', () => {
    assert.deepEqual(rellenoEstrellas(null), [0, 0, 0, 0, 0]);
  });

  test('texto para el lector: «4,3 de 5 estrellas» y «4 de 5 estrellas»', () => {
    assert.equal(textoEstrellas(4.3), '4,3 de 5 estrellas');
    assert.equal(textoEstrellas(4), '4 de 5 estrellas');
  });
});

describe('valoraciones · reparto', () => {
  test('5 barras de 5 a 1 con «5 ★ · 7» y el ancho sobre el total', () => {
    const filas = filasDelReparto({ 1: 1, 2: 0, 3: 1, 4: 3, 5: 7 }, 12);
    assert.deepEqual(filas.map((f) => f.texto), ['5 ★ · 7', '4 ★ · 3', '3 ★ · 1', '2 ★ · 0', '1 ★ · 1']);
    assert.deepEqual(filas.map((f) => f.porcentaje), [58, 25, 8, 0, 8]);
  });

  test('sin reparto o con total 0, todo a 0', () => {
    assert.deepEqual(filasDelReparto(undefined, 0).map((f) => [f.cantidad, f.porcentaje]), [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
  });
});

describe('valoraciones · cada valoración', () => {
  const base = {
    id: 'v1', puntuacion: 4, comentario: 'Material en buen estado.', rol_autor: 'comprador',
    centro_autor: { id: 'c-2', nombre: 'Escuela Deportiva Sur', eliminado: false },
    creada_en: '2026-12-01T10:00:00+00:00', respuesta: null,
  };

  test('«como comprador» y «como vendedor»', () => {
    assert.equal(textoRol('comprador'), 'como comprador');
    assert.equal(textoRol('vendedor'), 'como vendedor');
  });

  test('el autor enlaza a su perfil; eliminado o sin datos, «Centro eliminado» sin enlace (CA5)', () => {
    assert.deepEqual(autorDe(base), { nombre: 'Escuela Deportiva Sur', enlace: '/centros/c-2', eliminado: false });
    assert.deepEqual(autorDe({ centro_autor: { id: 'c-2', nombre: 'X', eliminado: true } }),
      { nombre: TEXTOS.centroEliminado, enlace: null, eliminado: true });
    assert.equal(autorDe({}).nombre, 'Centro eliminado');
    assert.equal(autorDe({ centro_autor: { nombre: 'Sin id' } }).enlace, null);
  });

  test('fila con fecha dd/mm/aaaa, comentario y sin respuesta', () => {
    assert.deepEqual(filaDeValoracion(base), {
      id: 'v1', puntuacion: 4, autor: { nombre: 'Escuela Deportiva Sur', enlace: '/centros/c-2', eliminado: false },
      rol: 'como comprador', fecha: '01/12/2026', comentario: 'Material en buen estado.', respuesta: null,
    });
  });

  test('comentario vacío o nulo → sin comentario; sin fecha → texto vacío', () => {
    assert.equal(filaDeValoracion({ ...base, comentario: '   ' }).comentario, null);
    assert.equal(filaDeValoracion({ ...base, comentario: null }).comentario, null);
    assert.equal(filaDeValoracion({ ...base, creada_en: null }).fecha, '');
  });

  test('la respuesta (US-46) se acepta como texto o como { texto }', () => {
    assert.equal(filaDeValoracion({ ...base, respuesta: 'Gracias.' }).respuesta, 'Gracias.');
    assert.equal(filaDeValoracion({ ...base, respuesta: { texto: 'Gracias.' } }).respuesta, 'Gracias.');
    assert.equal(filaDeValoracion({ ...base, respuesta: { texto: '  ' } }).respuesta, null);
    assert.equal(filaDeValoracion({ ...base, respuesta: '' }).respuesta, null);
    assert.equal(filaDeValoracion({ ...base, respuesta: { otro: 1 } }).respuesta, null);
  });

  test('páginas de 10 (CA8)', () => {
    assert.equal(totalDePaginas(0), 0);
    assert.equal(totalDePaginas(10), 1);
    assert.equal(totalDePaginas(12), 2);
  });
});
