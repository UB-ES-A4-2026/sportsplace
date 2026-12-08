import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  contarNoLeidas, conversacionDelAnuncio, conversacionesDelAnuncio, crearConversacion, enviarMensaje, listarConversaciones, marcarLeida,
  obtenerConversacion,
} from './mensajes.js';

function espia(respuesta) {
  const llamadas = [];
  const llamarApi = async (ruta, opciones) => {
    llamadas.push({ ruta, opciones });
    return respuesta;
  };
  return { llamadas, llamarApi };
}

describe('conversacionDelAnuncio (CA3, CA19)', () => {
  test('pide GET /anuncios/:id/conversacion y devuelve `conversacion` (o null)', async () => {
    const { llamadas, llamarApi } = espia({ conversacion: { id: 'c1' } });
    const controlador = new AbortController();
    assert.deepEqual(await conversacionDelAnuncio('a 1', { signal: controlador.signal }, llamarApi), { id: 'c1' });
    assert.equal(llamadas[0].ruta, '/anuncios/a%201/conversacion');
    assert.equal(llamadas[0].opciones.signal, controlador.signal);

    assert.equal(await conversacionDelAnuncio('a1', {}, espia({ conversacion: null }).llamarApi), null);
  });
});

describe('crearConversacion (CA20)', () => {
  test('POST /conversaciones con `anuncio_id` y `texto`; devuelve la respuesta entera', async () => {
    const respuesta = { conversacion: { id: 'c1' }, mensaje: { id: 'm1', texto: 'Hola' } };
    const { llamadas, llamarApi } = espia(respuesta);
    assert.deepEqual(await crearConversacion({ anuncioId: 'a1', texto: 'Hola' }, llamarApi), respuesta);
    assert.deepEqual(llamadas[0], { ruta: '/conversaciones', opciones: { method: 'POST', body: { anuncio_id: 'a1', texto: 'Hola' } } });
  });
});

describe('obtenerConversacion (CA14, CA22)', () => {
  test('sin opciones, sin parámetros; con `antes` o `despues`, en la consulta', async () => {
    const { llamadas, llamarApi } = espia({ conversacion: {}, mensajes: [], hay_anteriores: false });
    await obtenerConversacion('c1', {}, llamarApi);
    await obtenerConversacion('c1', { antes: 'm5' }, llamarApi);
    await obtenerConversacion('c1', { despues: 'm9' }, llamarApi);
    assert.deepEqual(llamadas.map((llamada) => llamada.ruta), [
      '/conversaciones/c1', '/conversaciones/c1?antes=m5', '/conversaciones/c1?despues=m9',
    ]);
  });
});

describe('enviarMensaje (CA12, CA25)', () => {
  test('POST /conversaciones/:id/mensajes con `texto` y devuelve el `mensaje`', async () => {
    const { llamadas, llamarApi } = espia({ mensaje: { id: 'm2', texto: '¿Seguro?' } });
    assert.deepEqual(await enviarMensaje('c1', '¿Seguro?', llamarApi), { id: 'm2', texto: '¿Seguro?' });
    assert.deepEqual(llamadas[0], { ruta: '/conversaciones/c1/mensajes', opciones: { method: 'POST', body: { texto: '¿Seguro?' } } });
  });
});

describe('listarConversaciones (US-65 CA11)', () => {
  test('pide GET /conversaciones con `rol` y `pagina`; por defecto «todas» y la página 1', async () => {
    const respuesta = { conversaciones: [], pagina: 1, total: 0, por_pagina: 20 };
    const { llamadas, llamarApi } = espia(respuesta);
    const controlador = new AbortController();
    assert.deepEqual(await listarConversaciones({ rol: 'vendedor', pagina: 2 }, { signal: controlador.signal }, llamarApi), respuesta);
    assert.equal(llamadas[0].ruta, '/conversaciones?rol=vendedor&pagina=2');
    assert.equal(llamadas[0].opciones.signal, controlador.signal);

    await listarConversaciones(undefined, undefined, llamarApi);
    assert.equal(llamadas[1].ruta, '/conversaciones?rol=todas&pagina=1');
  });
});

describe('contarNoLeidas (US-65 CA13)', () => {
  test('pide GET /conversaciones/no-leidas y devuelve `total`', async () => {
    const { llamadas, llamarApi } = espia({ total: 3 });
    assert.equal(await contarNoLeidas(undefined, llamarApi), 3);
    assert.equal(llamadas[0].ruta, '/conversaciones/no-leidas');
  });
});

describe('conversacionesDelAnuncio (US-77 CA8, CA9)', () => {
  test('pide GET /anuncios/:id/conversaciones con la señal y devuelve la lista', async () => {
    const lista = [{ id: 'c1' }];
    const { llamadas, llamarApi } = espia({ conversaciones: lista });
    const controlador = new AbortController();
    assert.deepEqual(await conversacionesDelAnuncio('a 1', { signal: controlador.signal }, llamarApi), lista);
    assert.equal(llamadas[0].ruta, '/anuncios/a%201/conversaciones');
    assert.equal(llamadas[0].opciones.signal, controlador.signal);
  });

  test('sin opciones también funciona', async () => {
    const { llamadas, llamarApi } = espia({ conversaciones: [] });
    assert.deepEqual(await conversacionesDelAnuncio('a1', undefined, llamarApi), []);
    assert.equal(llamadas[0].opciones.signal, undefined);
  });
});

describe('marcarLeida (US-77 CA7, US-65 CA6, CA14)', () => {
  test('POST /conversaciones/:id/leida sin cuerpo y no devuelve nada (204)', async () => {
    const { llamadas, llamarApi } = espia(null);
    assert.equal(await marcarLeida('c 1', llamarApi), undefined);
    assert.deepEqual(llamadas[0], { ruta: '/conversaciones/c%201/leida', opciones: { method: 'POST' } });
  });
});
