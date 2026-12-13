// US-44 CA1-CA4, CA11-CA14 y CA16: HTTP + PostgreSQL real, solo Supabase local.
// CA14 fuerza el choque UNIQUE con una transaccion retenida y pg_blocking_pids.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pausa } from 'node:timers/promises';
import { loadTestEnvironment } from '../../e2e/environment.js';
import { createDatabase } from '../src/database.js';
import { createPedidosRepository } from '../src/repositories/pedidos.js';
import { startApi } from '../test/helpers.js';

const environment = loadTestEnvironment(); // rechaza destinos externos e ignora .env/variables heredadas
const connection = (applicationName) => {
  const url = new URL(environment.DATABASE_URL);
  url.searchParams.set('application_name', applicationName);
  return createDatabase({ environment: { ...environment, DATABASE_URL: url.toString() } });
};
const db = connection('sportsplace-t44-api');
const bloqueo = connection('sportsplace-t44-bloqueo');
const observador = connection('sportsplace-t44-observador');
const ahora = new Date('2026-12-04T12:00:00Z');
const pedidos = [];
let anuncio;
let api;
let liberarBloqueo = () => {};
let transaccionRetenida;
let peticionConcurrente;
const correcto = (texto) => console.log(`OK ${texto}`);

try {
  const centro = async (email) => (await db.query('SELECT id, usuario_id, nombre FROM public.centros WHERE email = $1', [email])).rows[0];
  const vendedor = await centro(environment.E2E_CENTRO_A_EMAIL);
  const comprador = await centro(environment.E2E_CENTRO_B_EMAIL);
  const tercero = await centro(environment.E2E_SIN_CONFIRMAR_EMAIL);
  assert.ok(vendedor?.usuario_id && comprador?.usuario_id && tercero?.usuario_id, 'Falta la semilla local.');
  const cuentas = { comprador: { id: comprador.usuario_id, email_confirmado: true },
    vendedor: { id: vendedor.usuario_id, email_confirmado: true },
    tercero: { id: tercero.usuario_id, email_confirmado: true },
    pendiente: { id: comprador.usuario_id, email_confirmado: false } };
  api = await startApi({ auth: { getUser: async (token) => cuentas[token] ?? null },
    pedidos: createPedidosRepository(db, { ahora: () => ahora }) });
  anuncio = randomUUID();
  await db.query(`INSERT INTO public.anuncios (id, centro_id, titulo, descripcion,
      categoria, deporte, unidades_disponibles, estado_material, modalidad, publicado_en)
    VALUES ($1, $2, 'Balones de prueba US-44', 'Material deportivo de pruebas en buen estado.',
      'balones', 'baloncesto', 10, 'buen_estado', 'donacion', now())`, [anuncio, vendedor.id]);
  const nuevoPedido = async (estado = 'recibido', recibidoEn = '2026-12-01T12:00:00Z') => {
    const id = randomUUID();
    await db.query(`INSERT INTO public.pedidos (id, anuncio_id, comprador_centro_id, vendedor_centro_id,
        titulo_anuncio, unidades, modalidad, total_centimos, metodo_entrega, estado, recibido_en)
      VALUES ($1, $2, $3, $4, 'Balones de prueba US-44', 1, 'donacion', 0, 'recogida', $5, $6)`,
    [id, anuncio, comprador.id, vendedor.id, estado, estado === 'recibido' ? recibidoEn : null]);
    pedidos.push(id);
    return id;
  };
  const p1 = await nuevoPedido();
  const aceptado = await nuevoPedido('aceptado');
  const vencido = await nuevoPedido('recibido', '2026-01-01T12:00:00Z');
  const sinValorar = await nuevoPedido();
  const unicode = await nuevoPedido();
  const concurrente = await nuevoPedido();
  const request = (ruta, token = 'comprador', body) => fetch(`${api.baseUrl}/api${ruta}`, {
    method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(15_000),
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const publicar = (id, token = 'comprador', body = { puntuacion: 4 }) => request(`/pedidos/${id}/valoracion`, token, body);
  const esperarError = async (respuesta, status, code) => {
    assert.equal(respuesta.status, status);
    assert.equal((await respuesta.json()).error.code, code);
  };

  let response = await publicar(p1, 'comprador', { puntuacion: 4, comentario: ' <script>texto plano</script> ', centro_autor_id: vendedor.id });
  assert.equal(response.status, 201);
  const propia = (await response.json()).valoracion;
  assert.equal(propia.centro_autor.id, comprador.id);
  assert.equal(propia.centro_valorado.id, vendedor.id);
  assert.equal(propia.comentario, '<script>texto plano</script>');
  assert.equal('autor_usuario_id' in propia, false);
  let detalle = (await (await request(`/pedidos/${p1}`)).json()).pedido;
  assert.equal(detalle.mi_valoracion.id, propia.id);
  assert.equal(detalle.valoracion_recibida, null);
  assert.equal(detalle.puedo_valorar, false);
  assert.equal(detalle.valorable_hasta, '2026-12-31');
  detalle = (await (await request(`/pedidos/${p1}`, 'vendedor')).json()).pedido;
  assert.equal(detalle.mi_valoracion, null);
  assert.equal(detalle.valoracion_recibida.id, propia.id);
  assert.equal(detalle.puedo_valorar, true);
  response = await publicar(p1, 'vendedor', { puntuacion: 5 });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).valoracion.comentario, null);
  assert.equal((await db.query('SELECT count(*)::integer AS n FROM public.valoraciones WHERE pedido_id = $1', [p1])).rows[0].n, 2);
  correcto('US-44 CA1, CA7, CA11, CA12 y CA17: dos partes, detalle por papel, texto plano y datos privados excluidos');

  await esperarError(await publicar(p1), 409, 'VALORACION_YA_EXISTE');
  await esperarError(await publicar(aceptado), 409, 'PEDIDO_NO_VALORABLE');
  await esperarError(await publicar(vencido), 409, 'PLAZO_VALORACION_TERMINADO');
  await esperarError(await publicar(p1, 'tercero', { puntuacion: 0 }), 404, 'NO_ENCONTRADO');
  await esperarError(await publicar('incorrecto'), 404, 'NO_ENCONTRADO');
  await esperarError(await publicar(randomUUID()), 404, 'NO_ENCONTRADO');
  await esperarError(await publicar(p1, null), 401, 'NO_AUTENTICADO');
  await esperarError(await publicar(p1, 'pendiente'), 403, 'EMAIL_NO_CONFIRMADO');
  await esperarError(await publicar(aceptado, 'comprador', { puntuacion: 0 }), 400, 'DATOS_INVALIDOS');
  await esperarError(await publicar(sinValorar, 'comprador', { puntuacion: 4, comentario: 'x'.repeat(501) }), 400, 'DATOS_INVALIDOS');
  correcto('US-44 CA2-CA4, CA6-CA7, CA13 y CA16: errores HTTP, code y precedencia');

  response = await publicar(unicode, 'comprador', { puntuacion: 4, comentario: '🏀'.repeat(500) });
  assert.equal(response.status, 201);
  assert.equal((await db.query('SELECT char_length(comentario) AS n FROM public.valoraciones WHERE pedido_id = $1', [unicode])).rows[0].n, 500);
  const lista = (await (await request('/pedidos?rol=realizados')).json()).pedidos;
  assert.equal(lista.find((p) => p.id === sinValorar).puedo_valorar, true);
  for (const id of [p1, aceptado, vencido, unicode]) assert.equal(lista.find((p) => p.id === id).puedo_valorar, false);
  correcto('US-44 CA7, CA10 y CA12: Unicode real y puedo_valorar en la bandeja');

  let notificarInsercion;
  let falloInsercion;
  const insertada = new Promise((resolve, reject) => { notificarInsercion = resolve; falloInsercion = reject; });
  const liberar = new Promise((resolve) => { liberarBloqueo = resolve; });
  transaccionRetenida = bloqueo.transaction(async (cliente) => {
    const { rows: [{ pid }] } = await cliente.query('SELECT pg_backend_pid() AS pid');
    await cliente.query(`INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
        autor_usuario_id, rol_autor, puntuacion) VALUES ($1, $2, $3, $4, 'comprador', 4)`,
    [concurrente, comprador.id, vendedor.id, comprador.usuario_id]);
    notificarInsercion(pid);
    await liberar;
  });
  transaccionRetenida.catch(falloInsercion);
  const pidBloqueador = await insertada;
  peticionConcurrente = publicar(concurrente);
  const finEspera = Date.now() + 10_000;
  let bloqueada = false;
  while (Date.now() < finEspera && !bloqueada) {
    const { rows } = await observador.query(`SELECT query, wait_event FROM pg_stat_activity
      WHERE application_name = $1 AND $2::integer = ANY(pg_blocking_pids(pid))`,
    ['sportsplace-t44-api', pidBloqueador]);
    bloqueada = rows.some((fila) => fila.query.trim().startsWith('INSERT INTO public.valoraciones') && fila.wait_event === 'transactionid');
    if (!bloqueada) await pausa(20);
  }
  liberarBloqueo();
  await transaccionRetenida;
  assert.equal(bloqueada, true, 'La peticion no llego a bloquearse en el INSERT UNIQUE.');
  await esperarError(await peticionConcurrente, 409, 'VALORACION_YA_EXISTE');
  assert.equal((await db.query('SELECT count(*)::integer AS n FROM public.valoraciones WHERE pedido_id = $1', [concurrente])).rows[0].n, 1);
  correcto('US-44 CA14: bloqueo UNIQUE observado con pg_blocking_pids, COMMIT, HTTP409 y una sola fila');
} catch (error) {
  console.error(`Integracion de valoraciones fallida: ${error.message}`);
  process.exitCode = 1;
} finally {
  liberarBloqueo();
  if (transaccionRetenida) await transaccionRetenida.catch(() => {});
  if (peticionConcurrente) await peticionConcurrente.catch(() => {});
  if (api) await api.close();
  try {
    if (pedidos.length) {
      await db.query('DELETE FROM public.valoraciones WHERE pedido_id = ANY($1::uuid[])', [pedidos]);
      await db.query('DELETE FROM public.pedidos WHERE id = ANY($1::uuid[])', [pedidos]);
    }
    if (anuncio) await db.query('DELETE FROM public.anuncios WHERE id = $1', [anuncio]);
  } finally {
    await Promise.all([db.close(), bloqueo.close(), observador.close()]);
  }
}
