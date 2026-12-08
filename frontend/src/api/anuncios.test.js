import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  cambiarReservaOEntrega,
  crearAnuncio,
  editarAnuncio,
  guardarFavorito,
  listarCatalogo,
  listarFavoritos,
  listarMisAnuncios,
  obtenerAnuncio,
  obtenerAnuncioDelCatalogo,
  pausarAnuncio,
  quitarFavorito,
  reactivarAnuncio,
  retirarAnuncio,
} from './anuncios.js';

describe('crearAnuncio', () => {
  const fotos = {
    fotos: [
      { id: 'a', archivo: new File(['uno'], 'balones1.jpg', { type: 'image/jpeg' }) },
      { id: 'b', archivo: new File(['dos'], 'balones2.png', { type: 'image/png' }) },
    ],
    principalId: 'b',
  };

  test('CA15-CA16 y US-13 CA12: POST /anuncios en multipart y devuelve el `anuncio` de la respuesta', async () => {
    const llamadas = [];
    const anuncio = { id: '6b1f0c1e-2a4d-4c7e-9f53-0d2b7c1a9e10', estado: 'activo' };
    const cuerpo = { titulo: 'Balones de fútbol talla 5' };

    const resultado = await crearAnuncio(cuerpo, fotos, async (ruta, opciones) => {
      llamadas.push({ ruta, opciones });
      return { anuncio };
    });

    assert.equal(llamadas.length, 1);
    assert.equal(llamadas[0].ruta, '/anuncios');
    assert.equal(llamadas[0].opciones.method, 'POST');
    const formulario = llamadas[0].opciones.body;
    assert.ok(formulario instanceof FormData);
    assert.deepEqual(JSON.parse(formulario.get('datos')), cuerpo);
    assert.deepEqual(formulario.getAll('fotos').map((f) => f.name), ['balones1.jpg', 'balones2.png']);
    assert.equal(formulario.get('foto_principal'), '2');
    assert.equal(resultado, anuncio);
  });

  test('si la API falla, el error llega al formulario', async () => {
    const error = new Error('fallo');
    await assert.rejects(crearAnuncio({}, fotos, async () => { throw error; }), error);
  });
});

describe('obtenerAnuncio', () => {
  test('CA20: GET /anuncios/:id (id escapado) y devuelve el `anuncio`', async () => {
    const llamadas = [];
    const anuncio = { id: 'x' };
    const signal = new AbortController().signal;
    const resultado = await obtenerAnuncio('no es/uuid', { signal }, async (ruta, opciones) => {
      llamadas.push({ ruta, opciones });
      return { anuncio };
    });
    assert.deepEqual(llamadas, [{ ruta: '/anuncios/no%20es%2Fuuid', opciones: { signal } }]);
    assert.equal(resultado, anuncio);
  });
});

const ID = '6b1f0c1e-2a4d-4c7e-9f53-0d2b7c1a9e10';

for (const [nombre, llamar, accion, estado] of [
  ['pausarAnuncio', pausarAnuncio, 'pausar', 'pausado'],
  ['reactivarAnuncio', reactivarAnuncio, 'reactivar', 'activo'],
]) {
  test(`${nombre} hace POST /anuncios/:id/${accion} sin cuerpo y devuelve el anuncio (US-16 CA6, CA7)`, async () => {
    const llamadas = [];
    const anuncio = await llamar(ID, async (...args) => {
      llamadas.push(args);
      return { anuncio: { id: ID, estado } };
    });
    assert.deepEqual(llamadas, [[`/anuncios/${ID}/${accion}`, { method: 'POST' }]]);
    assert.deepEqual(anuncio, { id: ID, estado });
  });

  test(`${nombre} codifica el id en la ruta`, async () => {
    let ruta;
    await llamar('a/b?c', async (r) => {
      ruta = r;
      return { anuncio: {} };
    });
    assert.equal(ruta, `/anuncios/a%2Fb%3Fc/${accion}`);
  });

  test(`${nombre} deja pasar el error de la API`, async () => {
    const fallo = new Error('409');
    await assert.rejects(llamar('x', async () => { throw fallo; }), fallo);
  });
}

describe('listarMisAnuncios', () => {
  test('CA11: GET /anuncios/mios con pagina y por_pagina, y devuelve la respuesta entera', async () => {
    const llamadas = [];
    const respuesta = { anuncios: [], total: 0, pagina: 2, por_pagina: 20 };
    const signal = new AbortController().signal;

    const resultado = await listarMisAnuncios({ pagina: 2, porPagina: 20 }, { signal }, async (ruta, opciones) => {
      llamadas.push({ ruta, opciones });
      return respuesta;
    });

    assert.deepEqual(llamadas, [{ ruta: '/anuncios/mios?pagina=2&por_pagina=20', opciones: { signal } }]);
    assert.equal(resultado, respuesta);
  });
});

test('retirarAnuncio hace DELETE /anuncios/:id sin cuerpo (US-70 CA7)', async () => {
  const llamadas = [];
  await retirarAnuncio('6b1f0c1e-2a4d-4c7e-9f53-0d2b7c1a9e10', async (...args) => {
    llamadas.push(args);
    return null;
  });
  assert.deepEqual(llamadas, [['/anuncios/6b1f0c1e-2a4d-4c7e-9f53-0d2b7c1a9e10', { method: 'DELETE' }]]);
});

test('retirarAnuncio codifica el id en la ruta', async () => {
  let ruta;
  await retirarAnuncio('a/b?c', async (r) => { ruta = r; });
  assert.equal(ruta, '/anuncios/a%2Fb%3Fc');
});

test('retirarAnuncio deja pasar el error de la API', async () => {
  const fallo = new Error('409');
  await assert.rejects(retirarAnuncio('x', async () => { throw fallo; }), fallo);
});

describe('editarAnuncio', () => {
  test('US-15 CA11: PATCH /anuncios/:id (id escapado) con el FormData y devuelve el `anuncio`', async () => {
    const llamadas = [];
    const anuncio = { id: 'a/1' };
    const formulario = new FormData();

    const resultado = await editarAnuncio('a/1', formulario, async (ruta, opciones) => {
      llamadas.push({ ruta, opciones });
      return { anuncio };
    });

    assert.deepEqual(llamadas, [{ ruta: '/anuncios/a%2F1', opciones: { method: 'PATCH', body: formulario } }]);
    assert.equal(resultado, anuncio);
  });
});

for (const [accion, estado] of [['reservar', 'reservado'], ['quitar-reserva', 'activo'], ['entregar', 'entregado']]) {
  test(`cambiarReservaOEntrega hace POST /anuncios/:id/${accion} sin cuerpo y devuelve el anuncio (US-17 CA7)`, async () => {
    const id = '6b1f0c1e-2a4d-4c7e-9f53-0d2b7c1a9e10';
    const llamadas = [];
    const anuncio = await cambiarReservaOEntrega(id, accion, async (...args) => {
      llamadas.push(args);
      return { anuncio: { id, estado } };
    });
    assert.deepEqual(llamadas, [[`/anuncios/${id}/${accion}`, { method: 'POST' }]]);
    assert.deepEqual(anuncio, { id, estado });
  });
}

test('cambiarReservaOEntrega codifica el id en la ruta', async () => {
  let ruta;
  await cambiarReservaOEntrega('a/b?c', 'reservar', async (r) => {
    ruta = r;
    return { anuncio: {} };
  });
  assert.equal(ruta, '/anuncios/a%2Fb%3Fc/reservar');
});

test('cambiarReservaOEntrega deja pasar el error de la API', async () => {
  const fallo = new Error('409');
  await assert.rejects(cambiarReservaOEntrega('x', 'entregar', async () => { throw fallo; }), fallo);
});

function espia(respuesta = { anuncios: [], pagina: 1, por_pagina: 20, total: 0, total_paginas: 0 }) {
  const llamadas = [];
  const llamarApi = async (ruta, opciones) => {
    llamadas.push({ ruta, opciones });
    return respuesta;
  };
  return { llamadas, llamarApi };
}

describe('listarCatalogo', () => {
  test('US-96 CA16: sin parámetros pide GET /catalogo y devuelve la respuesta tal cual', async () => {
    const respuesta = { anuncios: [{ id: 'a1' }], pagina: 1, por_pagina: 20, total: 1, total_paginas: 1 };
    const { llamadas, llamarApi } = espia(respuesta);
    assert.deepEqual(await listarCatalogo({}, {}, llamarApi), respuesta);
    assert.equal(llamadas[0].ruta, '/catalogo');
  });

  test('envía la búsqueda, los filtros y la página con los nombres de la URL', async () => {
    const { llamadas, llamarApi } = espia();
    await listarCatalogo({ q: 'balon futbol', categoria: 'balones', estado_material: 'nuevo,usado', pagina: '2' }, {}, llamarApi);
    assert.equal(llamadas[0].ruta, '/catalogo?q=balon+futbol&categoria=balones&estado_material=nuevo,usado&pagina=2');
  });

  test('pasa la señal para poder cancelar la petición al cambiar de página', async () => {
    const { llamadas, llamarApi } = espia();
    const control = new AbortController();
    await listarCatalogo({ pagina: '3' }, { signal: control.signal }, llamarApi);
    assert.equal(llamadas[0].opciones.signal, control.signal);
  });

  test('los errores de la API llegan a la pantalla (CA15)', async () => {
    const fallo = new Error('No disponible');
    await assert.rejects(listarCatalogo({}, {}, async () => { throw fallo; }), fallo);
  });
});

describe('obtenerAnuncioDelCatalogo (US-24 CA12)', () => {
  test('GET /catalogo/:id con el id codificado y devuelve la respuesta tal cual', async () => {
    const llamadas = [];
    const respuesta = { id: 'a b', titulo: 'Balones de fútbol talla 5', es_propio: false };
    const controlador = new AbortController();

    const resultado = await obtenerAnuncioDelCatalogo('a b', { signal: controlador.signal }, async (ruta, opciones) => {
      llamadas.push({ ruta, opciones });
      return respuesta;
    });

    assert.deepEqual(llamadas, [{ ruta: '/catalogo/a%20b', opciones: { signal: controlador.signal } }]);
    assert.equal(resultado, respuesta);
  });
});

describe('favoritos (US-25 CA13 y CA15)', () => {
  function registrar(respuesta = null) {
    const llamadas = [];
    const llamarApi = async (ruta, opciones) => {
      llamadas.push({ ruta, opciones });
      return respuesta;
    };
    return { llamadas, llamarApi };
  }

  test('guardarFavorito hace PUT /favoritos/:id con el id codificado', async () => {
    const { llamadas, llamarApi } = registrar();
    assert.equal(await guardarFavorito('a b', llamarApi), undefined);
    assert.deepEqual(llamadas, [{ ruta: '/favoritos/a%20b', opciones: { method: 'PUT' } }]);
  });

  test('quitarFavorito hace DELETE /favoritos/:id', async () => {
    const { llamadas, llamarApi } = registrar();
    await quitarFavorito('6b1f0c1e', llamarApi);
    assert.deepEqual(llamadas, [{ ruta: '/favoritos/6b1f0c1e', opciones: { method: 'DELETE' } }]);
  });

  test('un fallo de la API llega a quien llama, para deshacer el cambio (CA2)', async () => {
    const fallo = new Error('red');
    await assert.rejects(guardarFavorito('x', async () => { throw fallo; }), fallo);
    await assert.rejects(quitarFavorito('x', async () => { throw fallo; }), fallo);
  });

  test('listarFavoritos pide la página 1 sin parámetro y las demás con ?pagina=N, con la señal', async () => {
    const respuesta = { anuncios: [], pagina: 1, por_pagina: 20, total: 0, total_paginas: 0 };
    const { llamadas, llamarApi } = registrar(respuesta);
    const control = new AbortController();

    assert.deepEqual(await listarFavoritos(1, { signal: control.signal }, llamarApi), respuesta);
    await listarFavoritos(3, {}, llamarApi);
    await listarFavoritos(2, undefined, llamarApi);

    assert.deepEqual(llamadas.map(({ ruta }) => ruta), ['/favoritos', '/favoritos?pagina=3', '/favoritos?pagina=2']);
    assert.equal(llamadas[0].opciones.signal, control.signal);
  });
});
