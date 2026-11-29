import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/errors.js';
import { createConversacionesRepository } from '../src/repositories/conversaciones.js';

const ID = '0f4e5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b';
const CENTRO = 'centro-de-la-sesion';
const fila = {
  id: ID, centro_comprador_id: CENTRO,
  anuncio_id: 'anuncio-1', titulo: 'Balones de fútbol', estado: 'retirado', foto_ruta: 'centro/foto.jpg',
  otro_centro_id: 'otro-centro', otro_centro_nombre: 'Centro vendedor', otro_centro_eliminado: false,
  mensaje_id: 'mensaje-1', tipo: 'texto', texto: 'Hola', centro_autor_id: 'otro-centro',
  mensaje_creado_en: new Date('2026-11-29T10:00:00Z'), sin_leer: true,
};
function fakeDatabase(...respuestas) {
  const consultas = [];
  return {
    consultas,
    async query(sql, values) {
      consultas.push({ sql: sql.replace(/\s+/g, ' ').trim(), values });
      assert.ok(respuestas.length, 'Consulta inesperada');
      const respuesta = respuestas.shift();
      if (respuesta instanceof Error) throw respuesta;
      return { rows: respuesta };
    },
  };
}
const conLista = (filas = [fila], total = filas.length) => fakeDatabase([{ id: CENTRO }], [{ total }], filas);
async function errorDe(promesa, status, code) {
  await assert.rejects(promesa, (error) => {
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    return true;
  });
}

test('US-65 CA8 y CA11: DTO público explícito, foto y fecha ISO, también en anuncio retirado', async () => {
  const db = conLista([{ ...fila, email: 'privado', telefono: 'privado', direccion: 'privada', autor_usuario_id: 'privado' }]);
  const resultado = await createConversacionesRepository(db, { urlFoto: (ruta) => `https://storage.test/${ruta}` }).listar('usuario-1');
  assert.deepEqual(resultado, {
    conversaciones: [{
      id: ID, soy: 'comprador',
      anuncio: { id: 'anuncio-1', titulo: fila.titulo, estado: 'retirado', foto_principal_url: 'https://storage.test/centro/foto.jpg' },
      otro_centro: { id: 'otro-centro', nombre: 'Centro vendedor', eliminado: false },
      ultimo_mensaje: { texto_resumen: 'Hola', es_mio: false, creado_en: '2026-11-29T10:00:00.000Z' },
      sin_leer: true,
    }], pagina: 1, total: 1, por_pagina: 20,
  });
  assert.deepEqual(db.consultas[0].values, ['usuario-1']);
});

test('US-65 CA3 y CA16: lista y total comparten filtro de pertenencia, con los tres roles', async () => {
  for (const [rol, filtro] of [['todas', '$1 IN (conv.centro_comprador_id, conv.centro_vendedor_id)'],
    ['comprador', 'conv.centro_comprador_id = $1'], ['vendedor', 'conv.centro_vendedor_id = $1'],
    ['x OR true', '$1 IN (conv.centro_comprador_id, conv.centro_vendedor_id)']]) {
    const db = conLista();
    await createConversacionesRepository(db).listar('usuario-1', { rol, pagina: 2 });
    const [centro, total, lista] = db.consultas;
    assert.match(centro.sql, /WHERE usuario_id = \$1$/);
    assert.equal(total.sql.slice(total.sql.lastIndexOf('WHERE ') + 6), filtro);
    assert.ok(lista.sql.includes(`WHERE ${filtro} ORDER BY`));
    assert.deepEqual(total.values, [CENTRO]);
    assert.deepEqual(lista.values, [CENTRO, 2]);
    assert.equal(lista.sql.includes('x OR true'), false);
  }
});

test('US-65 CA4 y CA12: orden estable, 20 por página y página excesiva vacía sin cambiar total', async () => {
  const db = conLista([], 25);
  const resultado = await createConversacionesRepository(db).listar('usuario-1', { rol: 'todas', pagina: 3 });
  assert.deepEqual(resultado, { conversaciones: [], pagina: 3, total: 25, por_pagina: 20 });
  assert.match(db.consultas[2].sql, /ORDER BY conv\.ultimo_mensaje_en DESC NULLS LAST, conv\.id DESC LIMIT 20 OFFSET \(\(\$2::bigint - 1\) \* 20\)$/);
  const grande = conLista([], 25);
  await createConversacionesRepository(grande).listar('usuario-1', { pagina: Number.MAX_SAFE_INTEGER });
  assert.deepEqual(grande.consultas[2].values, [CENTRO, Number.MAX_SAFE_INTEGER]);
});

test('US-65 CA5 y CA13: EXISTS de mensajes ajenos posteriores a la marca de cada rol, compartido en contador y lista', async () => {
  const lista = conLista();
  await createConversacionesRepository(lista).listar('usuario-1');
  const contador = fakeDatabase([{ id: CENTRO }], [{ total: 127 }]);
  assert.deepEqual(await createConversacionesRepository(contador).contarNoLeidas('usuario-1'), { total: 127 });
  for (const sql of [lista.consultas[2].sql, contador.consultas[1].sql]) {
    assert.match(sql, /EXISTS \( SELECT 1 FROM public\.mensajes pendiente/);
    assert.match(sql, /pendiente\.centro_autor_id = CASE WHEN conv\.centro_comprador_id = \$1 THEN conv\.centro_vendedor_id ELSE conv\.centro_comprador_id END/);
    assert.match(sql, /THEN conv\.leida_hasta_comprador ELSE conv\.leida_hasta_vendedor END IS NULL/);
    assert.match(sql, /pendiente\.creado_en > CASE/);
  }
  assert.deepEqual(contador.consultas[1].values, [CENTRO]);
  assert.match(contador.consultas[1].sql, /WHERE \$1 IN \(conv\.centro_comprador_id, conv\.centro_vendedor_id\)/);
  assert.doesNotMatch(contador.consultas[1].sql, /LIMIT|OFFSET/);
});

test('US-65 CA5 y CA11: último mensaje propio no oculta sin_leer; resumen Unicode de 80 caracteres', async () => {
  const db = conLista([{ ...fila, texto: '🏀'.repeat(81), centro_autor_id: CENTRO }]);
  const { conversaciones: [conversacion] } = await createConversacionesRepository(db).listar('usuario-1');
  assert.equal(conversacion.ultimo_mensaje.texto_resumen, `${'🏀'.repeat(80)}…`);
  assert.equal(conversacion.ultimo_mensaje.es_mio, true);
  assert.equal(conversacion.sin_leer, true);
  assert.match(db.consultas[2].sql, /ORDER BY creado_en DESC, id DESC LIMIT 1/);
});

test('US-65 CA8 y CA11: vendedor, centro eliminado, oferta y ausencia de foto o mensajes', async () => {
  const db = conLista([{ ...fila, centro_comprador_id: 'otro', otro_centro_eliminado: true,
    otro_centro_nombre: 'Nombre privado anterior', tipo: 'oferta', texto: null, foto_ruta: null }]);
  const { conversaciones: [conversacion] } = await createConversacionesRepository(db).listar('usuario-1');
  assert.equal(conversacion.soy, 'vendedor');
  assert.deepEqual(conversacion.otro_centro, { id: 'otro-centro', nombre: 'Centro eliminado', eliminado: true });
  assert.equal(conversacion.ultimo_mensaje.texto_resumen, 'Oferta');
  assert.equal(conversacion.anuncio.foto_principal_url, null);
  const sinMensaje = conLista([{ ...fila, mensaje_id: null, texto: null, sin_leer: false }]);
  assert.equal((await createConversacionesRepository(sinMensaje).listar('usuario-1')).conversaciones[0].ultimo_mensaje, null);
  assert.doesNotMatch(db.consultas[2].sql, /a\.estado\s*(?:=|<>|IN)/);
});

test('US-65 CA6 y CA14: lectura atómica con sesión, pertenencia y GREATEST en ambas marcas', async () => {
  const db = fakeDatabase([{ id: ID }]);
  await createConversacionesRepository(db).marcarLeida('usuario-1', ID);
  const { sql, values } = db.consultas[0];
  assert.deepEqual(values, ['usuario-1', ID]);
  assert.match(sql, /yo\.usuario_id = \$1 AND yo\.id IN \(conv\.centro_comprador_id, conv\.centro_vendedor_id\)/);
  assert.match(sql, /THEN GREATEST\(conv\.leida_hasta_comprador, now\(\)\) ELSE conv\.leida_hasta_comprador END/);
  assert.match(sql, /THEN GREATEST\(conv\.leida_hasta_vendedor, now\(\)\) ELSE conv\.leida_hasta_vendedor END/);
});

test('US-65 CA14: UUID inválido no consulta y un tercero/inexistente recibe 404 sin modificar marcas', async () => {
  const db = fakeDatabase([]);
  const repo = createConversacionesRepository(db);
  await errorDe(repo.marcarLeida('usuario-1', 'no-es-uuid'), 404, 'NO_ENCONTRADO');
  assert.deepEqual(db.consultas, []);
  await errorDe(repo.marcarLeida('usuario-1', ID), 404, 'NO_ENCONTRADO');
  assert.equal(db.consultas.length, 1);
});

test('US-65 CA9, CA11 y CA13: caída en cada consulta da 503 sin exponer SQL ni conexión', async () => {
  const fallo = new Error('postgresql://secreto:clave@host');
  for (const respuestas of [[fallo], [[{ id: CENTRO }], fallo], [[{ id: CENTRO }], [{ total: 1 }], fallo]]) {
    await errorDe(createConversacionesRepository(fakeDatabase(...respuestas)).listar('usuario-1'), 503, 'BASE_DATOS_NO_DISPONIBLE');
  }
  for (const respuestas of [[fallo], [[{ id: CENTRO }], fallo]]) {
    await errorDe(createConversacionesRepository(fakeDatabase(...respuestas)).contarNoLeidas('usuario-1'), 503, 'BASE_DATOS_NO_DISPONIBLE');
  }
  await errorDe(createConversacionesRepository(fakeDatabase(fallo)).marcarLeida('usuario-1', ID), 503, 'BASE_DATOS_NO_DISPONIBLE');
});

test('US-65 CA11, CA13 y CA14: integridad inesperada da 500 y ApiError se conserva', async () => {
  const integridad = Object.assign(new Error('detalle privado'), { code: '23514' });
  for (const accion of ['listar', 'contarNoLeidas', 'marcarLeida']) {
    await errorDe(createConversacionesRepository(fakeDatabase(integridad))[accion]('usuario-1', accion === 'marcarLeida' ? ID : undefined), 500, 'ERROR_INTERNO');
    const original = new ApiError(503, 'BASE_DATOS_NO_DISPONIBLE', 'Error público');
    await assert.rejects(createConversacionesRepository(fakeDatabase(original))[accion]('usuario-1', accion === 'marcarLeida' ? ID : undefined), (error) => error === original);
  }
});

test('US-65 CA11 y CA13: una cuenta sin centro asociado conserva el error de servicio', async () => {
  for (const accion of ['listar', 'contarNoLeidas']) {
    await errorDe(createConversacionesRepository(fakeDatabase([]))[accion]('usuario-sin-centro'), 503, 'BASE_DATOS_NO_DISPONIBLE');
  }
});
