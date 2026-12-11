import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { contarAvisos, leerAviso, leerTodosLosAvisos, listarAvisos } from './campana.js';

function espia(respuesta) {
  const llamadas = [];
  const llamarApi = async (ruta, opciones) => {
    llamadas.push({ ruta, opciones });
    return respuesta;
  };
  return { llamadas, llamarApi };
}

describe('contarAvisos (US-116 CA13)', () => {
  test('GET /avisos/contador con la señal; devuelve `no_leidos`', async () => {
    const { llamadas, llamarApi } = espia({ no_leidos: 7 });
    const control = new AbortController();
    assert.equal(await contarAvisos({ signal: control.signal }, llamarApi), 7);
    assert.deepEqual(llamadas, [{ ruta: '/avisos/contador', opciones: { signal: control.signal } }]);
    assert.equal(await contarAvisos(undefined, espia({ no_leidos: 0 }).llamarApi), 0);
  });
});

describe('listarAvisos (US-116 CA4 y CA14)', () => {
  test('la campana pide solo `limite=10`', async () => {
    const respuesta = { avisos: [], pagina: 1, total: 0, no_leidos: 0 };
    const { llamadas, llamarApi } = espia(respuesta);
    assert.deepEqual(await listarAvisos({ limite: 10 }, {}, llamarApi), respuesta);
    assert.equal(llamadas[0].ruta, '/avisos?limite=10');
  });

  test('/avisos pide la página, 20 y, en «Sin leer», `solo_no_leidos=true`', async () => {
    const { llamadas, llamarApi } = espia({});
    const control = new AbortController();
    await listarAvisos({ pagina: 2, limite: 20, soloNoLeidos: true }, { signal: control.signal }, llamarApi);
    await listarAvisos({ pagina: 1, limite: 20, soloNoLeidos: false }, undefined, llamarApi);
    await listarAvisos(undefined, undefined, llamarApi);
    assert.deepEqual(llamadas.map(({ ruta }) => ruta), [
      '/avisos?pagina=2&limite=20&solo_no_leidos=true',
      '/avisos?pagina=1&limite=20',
      '/avisos',
    ]);
    assert.equal(llamadas[0].opciones.signal, control.signal);
  });
});

describe('leerAviso y leerTodosLosAvisos (US-116 CA15 y CA16)', () => {
  test('POST /avisos/:id/leer con el id codificado; devuelve el aviso', async () => {
    const aviso = { id: 'a 1', leido: true };
    const { llamadas, llamarApi } = espia({ aviso });
    assert.deepEqual(await leerAviso('a 1', llamarApi), aviso);
    assert.deepEqual(llamadas, [{ ruta: '/avisos/a%201/leer', opciones: { method: 'POST' } }]);
  });

  test('POST /avisos/leer-todos; devuelve cuántos ha marcado', async () => {
    const { llamadas, llamarApi } = espia({ marcados: 3 });
    assert.equal(await leerTodosLosAvisos(llamarApi), 3);
    assert.deepEqual(llamadas, [{ ruta: '/avisos/leer-todos', opciones: { method: 'POST' } }]);
  });

  test('los fallos de la API llegan a quien llama', async () => {
    const fallo = new Error('red');
    const fallar = async () => { throw fallo; };
    await assert.rejects(contarAvisos({}, fallar), fallo);
    await assert.rejects(listarAvisos({}, {}, fallar), fallo);
    await assert.rejects(leerAviso('x', fallar), fallo);
    await assert.rejects(leerTodosLosAvisos(fallar), fallo);
  });
});
