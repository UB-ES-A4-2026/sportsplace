// US-47 CA1-CA8: API y PostgreSQL real, exclusivamente en Supabase local aislado.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pausa } from 'node:timers/promises';
import pg from 'pg';
import { loadTestEnvironment } from '../../e2e/environment.js';
import { createDatabase } from '../src/database.js';
import { createAvisosRepository } from '../src/repositories/avisos.js';
import { createConversacionesRepository } from '../src/repositories/conversaciones.js';
import { bloquearAvisosConversacion } from '../src/services/avisos-mensajes.js';
import { startApi } from '../test/helpers.js';

const environment = loadTestEnvironment(); // rechaza destinos externos; no usa .env compartido
const connection = (name) => {
  const url = new URL(environment.DATABASE_URL);
  url.searchParams.set('application_name', name);
  return createDatabase({ environment: { ...environment, DATABASE_URL: url.toString() },
    poolFactory: (config) => new pg.Pool({ ...config, query_timeout: 15_000, statement_timeout: 15_000 }) });
};
const db = connection('sportsplace-us47-api');
const bloqueo = connection('sportsplace-us47-bloqueo');
const observador = connection('sportsplace-us47-observador');
const anuncios = [];
const conversaciones = [];
const pendientes = [];
const bloqueos = [];
const apis = [];
const fallo = { punto: null, detectado: false };

async function retener(conversacionId, centroId) {
  let entrar;
  let rechazar;
  let liberar;
  const entrada = new Promise((resolve, reject) => { entrar = resolve; rechazar = reject; });
  const salida = new Promise((resolve) => { liberar = resolve; });
  const transaccion = bloqueo.transaction(async (client) => {
    await bloquearAvisosConversacion(client, conversacionId, centroId);
    entrar();
    await salida;
  });
  transaccion.catch(rechazar);
  const retenido = { liberar, transaccion };
  bloqueos.push(retenido);
  await entrada;
  return retenido;
}
async function esperarBloqueados(cantidad) {
  const limite = Date.now() + 5_000;
  while (Date.now() < limite) {
    const { rows: [{ n }] } = await observador.query(`SELECT count(*)::integer AS n FROM pg_stat_activity
      WHERE application_name = 'sportsplace-us47-api' AND wait_event = 'advisory'
        AND cardinality(pg_blocking_pids(pid)) > 0`);
    if (n >= cantidad) return;
    await pausa(25);
  }
  throw new Error(`No se observaron ${cantidad} peticiones bloqueadas en PostgreSQL.`);
}
function iniciar(promise) {
  promise.catch(() => {});
  pendientes.push(promise);
  return promise;
}

try {
  const centro = async (email) => (await db.query('SELECT id, usuario_id, nombre FROM public.centros WHERE email = $1', [email])).rows[0];
  const a = await centro(environment.E2E_CENTRO_A_EMAIL);
  const b = await centro(environment.E2E_CENTRO_B_EMAIL);
  const c = await centro(environment.E2E_SIN_CONFIRMAR_EMAIL);
  assert.ok(a?.usuario_id && b?.usuario_id && c?.usuario_id, 'Falta la semilla local.');
  const cuentas = { a: { id: a.usuario_id, email_confirmado: true }, b: { id: b.usuario_id, email_confirmado: true },
    c: { id: c.usuario_id, email_confirmado: true }, pendiente: { id: b.usuario_id, email_confirmado: false } };
  const auth = { getUser: async (token) => cuentas[token] ?? null };
  const api = await startApi({ auth, conversaciones: createConversacionesRepository(db), avisos: createAvisosRepository(db) });
  apis.push(api);
  const dbConFallo = { query: (...args) => db.query(...args), transaction: (operation) => db.transaction((client) => operation({
    query: async (sql, values) => {
      const resultado = await client.query(sql, values);
      const punto = sql.startsWith('INSERT INTO public.avisos') ? 'aviso'
        : sql.startsWith('INSERT INTO public.mensajes') ? 'mensaje'
          : sql.startsWith('UPDATE public.avisos SET leido_en') ? 'lectura' : null;
      if (punto && fallo.punto === punto) {
        fallo.detectado = true;
        throw Object.assign(new Error('fallo controlado después de la escritura real'), { code: punto === 'mensaje' ? '23514' : '08006' });
      }
      return resultado;
    },
  })) };
  const apiConFallo = await startApi({ auth, conversaciones: createConversacionesRepository(dbConFallo) });
  apis.push(apiConFallo);
  const request = (path, token = 'b', body, servidor = api) => fetch(`${servidor.baseUrl}/api${path}`, {
    method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(20_000),
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const error = async (res, status, code) => {
    assert.equal(res.status, status);
    assert.equal((await res.json()).error.code, code);
  };
  const nuevoAnuncio = async (titulo = 'Balones de baloncesto talla 7', estado = 'activo') => {
    const id = randomUUID();
    await db.query(`INSERT INTO public.anuncios (id, centro_id, titulo, descripcion, categoria, deporte,
        unidades_disponibles, estado_material, modalidad, estado, publicado_en)
      VALUES ($1, $2, $3, 'Material deportivo de prueba en buen estado.', 'balones', 'baloncesto',
        10, 'buen_estado', 'donacion', $4, now())`, [id, a.id, titulo, estado]);
    anuncios.push(id);
    return id;
  };
  const abrir = async (anuncioId) => {
    const res = await request('/conversaciones', 'b', { anuncio_id: anuncioId, texto: '¿Siguen disponibles?' });
    assert.equal(res.status, 201);
    const datos = await res.json();
    conversaciones.push(datos.conversacion.id);
    return datos;
  };
  const enviar = (id, token = 'b', servidor = api) => request(`/conversaciones/${id}/mensajes`, token, { texto: 'Otro mensaje.' }, servidor);
  const avisosDe = async (id) => (await db.query('SELECT * FROM public.avisos WHERE referencia_id = $1 ORDER BY creado_en, id', [id])).rows;
  const contador = async (token) => (await (await request('/avisos/contador', token)).json()).no_leidos;
  const numeroAvisos = async () => (await db.query('SELECT count(*)::integer AS n FROM public.avisos WHERE centro_id = ANY($1::uuid[])', [[a.id, b.id]])).rows[0].n;
  const titulo = 'Balones de baloncesto talla 7';
  const anuncio = await nuevoAnuncio(titulo);
  const primera = await abrir(anuncio);
  const id = primera.conversacion.id;
  let filas = await avisosDe(id);
  assert.equal(filas.length, 1);
  const avisoInicial = filas[0].id;
  assert.equal(filas[0].centro_id, a.id);
  assert.equal(filas[0].tipo, 'mensaje_nuevo');
  assert.equal(filas[0].contador, 1);
  assert.equal(filas[0].texto, `${b.nombre} te ha escrito sobre «${titulo}».`);
  assert.equal(filas[0].enlace, `/mensajes/${id}`);
  assert.equal(filas[0].referencia_id, id);
  assert.equal(await contador('a'), 1);
  assert.equal(await contador('b'), 0);
  // Abrir el remitente no lee los avisos del destinatario.
  assert.equal((await request(`/conversaciones/${id}`, 'b')).status, 200);
  assert.equal((await avisosDe(id))[0].leido_en, null);
  await db.query("UPDATE public.avisos SET creado_en = '2020-01-01' WHERE id = $1", [avisoInicial]);
  for (let n = 0; n < 2; n++) {
    const res = await enviar(id);
    assert.equal(res.status, 201);
    await res.json();
  }
  filas = await avisosDe(id);
  assert.equal(filas.length, 1);
  assert.equal(filas[0].id, avisoInicial);
  assert.equal(filas[0].contador, 3);
  assert.equal(filas[0].texto, `${b.nombre} te ha enviado 3 mensajes sobre «${titulo}».`);
  assert.ok(new Date(filas[0].creado_en) > new Date('2020-01-01'));
  assert.equal(await contador('a'), 1);
  const publico = (await (await request('/avisos', 'a')).json()).avisos[0];
  assert.deepEqual(Object.keys(publico).sort(), ['id', 'tipo', 'texto', 'enlace', 'leido', 'creado_en'].sort());
  console.log('OK US-47 CA1-CA3, CA5 y CA8: primer aviso, contador 3 con el mismo id, fecha, enlace y campana 1; autor sin aviso');

  const segunda = await abrir(await nuevoAnuncio('Petos de entrenamiento talla M'));
  await db.query(`INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
    VALUES ($1, 'pedido_nuevo', 'Aviso de otro tipo.', '/pedidos/' || $2::text, $2::uuid)`, [a.id, id]);
  const lectura = await request(`/conversaciones/${id}`, 'a');
  assert.equal(lectura.status, 200);
  assert.equal((await lectura.json()).mensajes.length, 3);
  filas = await avisosDe(id);
  assert.ok(filas.find((fila) => fila.id === avisoInicial).leido_en);
  assert.equal(filas.find((fila) => fila.tipo === 'pedido_nuevo').leido_en, null);
  assert.equal((await avisosDe(segunda.conversacion.id))[0].leido_en, null);
  let res = await enviar(id);
  assert.equal(res.status, 201);
  await res.json();
  const nuevo = (await avisosDe(id)).find((fila) => fila.tipo === 'mensaje_nuevo' && fila.leido_en === null);
  assert.notEqual(nuevo.id, avisoInicial);
  assert.equal(nuevo.contador, 1);
  assert.equal(nuevo.texto, `${b.nombre} te ha escrito sobre «${titulo}».`);
  res = await enviar(id, 'a');
  assert.equal(res.status, 201);
  await res.json();
  assert.equal((await avisosDe(id)).find((fila) => fila.centro_id === b.id).texto, `${a.nombre} te ha escrito sobre «${titulo}».`);
  assert.equal((await request(`/conversaciones/${id}?despues=${primera.mensaje.id}`, 'b')).status, 200);
  assert.ok((await avisosDe(id)).find((fila) => fila.centro_id === b.id).leido_en);
  console.log('OK US-47 CA1 y CA6: ambas direcciones; lectura por GET/sondeo solo del centro y tipo correctos; nuevo grupo tras leer');

  for (const [tituloLargo, esperado] of [['x'.repeat(60), 'x'.repeat(60)],
    ['🏀'.repeat(61), `${'🏀'.repeat(57)}…`], ['<script>alert(1)</script>', '<script>alert(1)</script>']]) {
    const conversacion = await abrir(await nuevoAnuncio(tituloLargo));
    assert.equal((await avisosDe(conversacion.conversacion.id))[0].texto, `${b.nombre} te ha escrito sobre «${esperado}».`);
  }
  console.log('OK US-47 CA2 y CA4: borde 60/61, Unicode y texto plano en PostgreSQL');

  const antes = await numeroAvisos();
  for (const [path, token, body, status, code] of [
    [`/conversaciones/${id}`, null, undefined, 401, 'NO_AUTENTICADO'],
    [`/conversaciones/${id}`, 'invalido', undefined, 401, 'NO_AUTENTICADO'],
    [`/conversaciones/${id}`, 'pendiente', undefined, 403, 'EMAIL_NO_CONFIRMADO'],
    [`/conversaciones/${id}`, 'c', undefined, 404, 'NO_ENCONTRADO'],
    ['/conversaciones/no-uuid', 'a', undefined, 404, 'NO_ENCONTRADO'],
    [`/conversaciones/${randomUUID()}`, 'a', undefined, 404, 'NO_ENCONTRADO'],
    [`/conversaciones/${id}?antes=no-uuid`, 'a', undefined, 400, 'DATOS_INVALIDOS'],
    [`/conversaciones/${id}?antes=${segunda.mensaje.id}`, 'a', undefined, 400, 'DATOS_INVALIDOS'],
    [`/conversaciones/${id}/mensajes`, null, { texto: 'Hola' }, 401, 'NO_AUTENTICADO'],
    [`/conversaciones/${id}/mensajes`, 'pendiente', { texto: 'Hola' }, 403, 'EMAIL_NO_CONFIRMADO'],
    [`/conversaciones/${id}/mensajes`, 'c', { texto: 'Hola' }, 404, 'NO_ENCONTRADO'],
    [`/conversaciones/${id}/mensajes`, 'b', { texto: ' ' }, 400, 'DATOS_INVALIDOS'],
    [`/conversaciones/${id}/mensajes`, 'b', { texto: 'Ho\u0000la' }, 400, 'DATOS_INVALIDOS'],
    ['/conversaciones', 'a', { anuncio_id: anuncio, texto: 'Hola' }, 409, 'ANUNCIO_PROPIO'],
    ['/conversaciones', 'b', { anuncio_id: anuncio, texto: 'Otra' }, 409, 'CONVERSACION_YA_EXISTE'],
    ['/conversaciones', 'b', { anuncio_id: randomUUID(), texto: 'Hola' }, 404, 'NO_ENCONTRADO'],
    ['/conversaciones', 'b', { anuncio_id: await nuevoAnuncio('Material pausado de prueba', 'pausado'), texto: 'Hola' }, 409, 'ANUNCIO_NO_DISPONIBLE'],
  ]) await error(await request(path, token, body), status, code);
  assert.equal(await numeroAvisos(), antes);
  assert.equal((await avisosDe(id)).find((fila) => fila.id === nuevo.id).leido_en, null);
  console.log('OK US-47 CA6 y CA7: 400/401/403/404/409 conservan los avisos y no marcan leído');

  // Fallos después de ejecutar realmente INSERT/UPDATE: el rollback se consulta fuera de la transacción.
  for (const punto of ['aviso', 'mensaje']) {
    const anuncioFallido = await nuevoAnuncio(`Material para rollback ${punto}`);
    fallo.punto = punto;
    fallo.detectado = false;
    await error(await request('/conversaciones', 'b', { anuncio_id: anuncioFallido, texto: 'Hola' }, apiConFallo),
      punto === 'mensaje' ? 500 : 503, punto === 'mensaje' ? 'ERROR_INTERNO' : 'BASE_DATOS_NO_DISPONIBLE');
    assert.equal(fallo.detectado, true);
    assert.equal((await db.query('SELECT count(*)::integer AS n FROM public.conversaciones WHERE anuncio_id = $1', [anuncioFallido])).rows[0].n, 0);
    assert.equal(await numeroAvisos(), antes);
  }
  fallo.punto = 'lectura';
  fallo.detectado = false;
  await error(await request(`/conversaciones/${id}`, 'a', undefined, apiConFallo), 503, 'BASE_DATOS_NO_DISPONIBLE');
  assert.equal(fallo.detectado, true);
  assert.equal((await avisosDe(id)).find((fila) => fila.id === nuevo.id).leido_en, null);
  fallo.punto = null;
  console.log('OK US-47 CA6 y CA7: fallos reales después de escribir revierten conversación, mensaje y aviso; un GET fallido no lee');

  const agrupada = await abrir(await nuevoAnuncio('Material para concurrencia de envíos'));
  const grupoId = agrupada.conversacion.id;
  const retenido = await retener(grupoId, a.id);
  const uno = iniciar(enviar(grupoId));
  await esperarBloqueados(1);
  const dos = iniciar(enviar(grupoId));
  await esperarBloqueados(2);
  retenido.liberar();
  await retenido.transaccion;
  for (const respuesta of [await uno, await dos]) { assert.equal(respuesta.status, 201); await respuesta.json(); }
  filas = await avisosDe(grupoId);
  assert.equal(filas.length, 1);
  assert.equal(filas[0].contador, 3);
  console.log('OK US-47 CA3: dos POST concurrentes bloqueados de forma forzada con pg_blocking_pids; un aviso y contador 3');

  const carrera = await abrir(await nuevoAnuncio('Material para apertura simultánea'));
  const carreraId = carrera.conversacion.id;
  const viejo = (await avisosDe(carreraId))[0].id;
  const aperturaRetenida = await retener(carreraId, a.id);
  const apertura = iniciar(request(`/conversaciones/${carreraId}`, 'a'));
  await esperarBloqueados(1); // GET está primero en la cola de la misma clave.
  const envio = iniciar(enviar(carreraId));
  await esperarBloqueados(2);
  aperturaRetenida.liberar();
  await aperturaRetenida.transaccion;
  const abierta = await apertura;
  const enviado = await envio;
  assert.equal(abierta.status, 200);
  assert.equal(enviado.status, 201);
  const respuestaAbierta = await abierta.json();
  const mensajeNuevo = (await enviado.json()).mensaje;
  assert.equal(respuestaAbierta.mensajes.some((mensaje) => mensaje.id === mensajeNuevo.id), false);
  filas = await avisosDe(carreraId);
  assert.ok(filas.find((fila) => fila.id === viejo).leido_en);
  const posterior = filas.find((fila) => fila.leido_en === null);
  assert.ok(posterior);
  assert.notEqual(posterior.id, viejo);
  assert.equal(posterior.contador, 1);
  assert.equal((await request(`/conversaciones/${carreraId}`, 'a')).status, 200);
  assert.equal((await avisosDe(carreraId)).some((fila) => fila.leido_en === null), false);
  console.log('OK US-47 CA3 y CA6: GET delante del envío, orden forzado en PostgreSQL; el mensaje posterior conserva un aviso nuevo sin leer');

  // Llegar al límite con datos locales propios: un 429 no crea ni agrupa un aviso.
  const recientes = (await db.query("SELECT count(*)::integer AS n FROM public.mensajes WHERE centro_autor_id = $1 AND creado_en > clock_timestamp() - interval '1 minute'", [b.id])).rows[0].n;
  await db.query(`INSERT INTO public.mensajes (conversacion_id, centro_autor_id, autor_usuario_id, tipo, texto, creado_en)
    SELECT $1, $2, $3, 'texto', 'Mensaje para cuota local', clock_timestamp() FROM generate_series(1, $4::integer)`,
  [id, b.id, b.usuario_id, Math.max(0, 30 - recientes)]);
  const antesCuota = await numeroAvisos();
  const contadorAntes = (await avisosDe(id)).find((fila) => fila.id === nuevo.id).contador;
  await error(await enviar(id), 429, 'DEMASIADOS_INTENTOS');
  await error(await request('/conversaciones', 'b', { anuncio_id: await nuevoAnuncio('Material para cuota de apertura'), texto: 'Hola' }), 429, 'DEMASIADOS_INTENTOS');
  await error(await request('/conversaciones', 'b', { anuncio_id: anuncio, texto: 'Duplicado con cuota completa' }), 409, 'CONVERSACION_YA_EXISTE');
  assert.equal(await numeroAvisos(), antesCuota);
  assert.equal((await avisosDe(id)).find((fila) => fila.id === nuevo.id).contador, contadorAntes);
  console.log('OK US-47 CA7: 429 no crea avisos ni incrementa grupos; se conserva prioridad del 409 de duplicado');
} finally {
  for (const retenido of bloqueos) retenido.liberar();
  await Promise.allSettled(bloqueos.map((retenido) => retenido.transaccion));
  await Promise.allSettled(pendientes);
  for (const api of apis) await api.close();
  if (anuncios.length) {
    const ids = (await db.query('SELECT id FROM public.conversaciones WHERE anuncio_id = ANY($1::uuid[])', [anuncios])).rows.map((row) => row.id);
    const referencias = [...new Set([...conversaciones, ...ids])];
    if (referencias.length) {
      await db.query('DELETE FROM public.avisos WHERE referencia_id = ANY($1::uuid[])', [referencias]);
      await db.query('DELETE FROM public.mensajes WHERE conversacion_id = ANY($1::uuid[])', [referencias]);
      await db.query('DELETE FROM public.conversaciones WHERE id = ANY($1::uuid[])', [referencias]);
    }
    await db.query('DELETE FROM public.anuncios WHERE id = ANY($1::uuid[])', [anuncios]);
  }
  await Promise.all([db.close(), bloqueo.close(), observador.close()]);
}
