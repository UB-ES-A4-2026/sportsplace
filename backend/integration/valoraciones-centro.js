// US-45 CA1-CA3, CA7-CA9 y CA11-CA15: consulta de producción en PostgreSQL real.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadTestEnvironment } from '../../e2e/environment.js';
import { createDatabase } from '../src/database.js';
import { createCentrosRepository } from '../src/repositories/centros.js';
import { createAnunciosRepository } from '../src/repositories/anuncios.js';
import { startApi } from '../test/helpers.js';

const db = createDatabase({ environment: loadTestEnvironment() }); // solo base local aislada
const environment = loadTestEnvironment();
const pedidos = [];
const anuncios = [];
let api;
let favorito;
const limpiarPedidos = async () => {
  if (!pedidos.length) return;
  await db.query('DELETE FROM public.valoraciones WHERE pedido_id = ANY($1::uuid[])', [pedidos]);
  await db.query('DELETE FROM public.pedidos WHERE id = ANY($1::uuid[])', [pedidos]);
  pedidos.length = 0;
};

try {
  const centro = async (email) => (await db.query('SELECT id, usuario_id FROM public.centros WHERE email = $1', [email])).rows[0];
  const a = await centro(environment.E2E_CENTRO_A_EMAIL);
  const b = await centro(environment.E2E_CENTRO_B_EMAIL);
  assert.ok(a?.usuario_id && b?.usuario_id, 'Falta la semilla local.');
  for (const propietario of [a, b]) {
    const id = randomUUID();
    await db.query(`INSERT INTO public.anuncios (id, centro_id, titulo, descripcion, categoria, deporte,
        unidades_disponibles, estado_material, modalidad, publicado_en)
      VALUES ($1, $2, 'Balones US-45', 'Material deportivo de prueba en buen estado.', 'balones',
        'baloncesto', 10, 'buen_estado', 'donacion', now())`, [id, propietario.id]);
    anuncios.push(id);
  }
  await db.query('INSERT INTO public.favoritos (centro_id, anuncio_id) VALUES ($1, $2)', [b.id, anuncios[0]]);
  favorito = b.id;
  const centros = createCentrosRepository(db);
  const catalogo = createAnunciosRepository(db);
  api = await startApi({ centros, anuncios: catalogo, auth: { getUser: async (token) => ({
    id: b.usuario_id, email_confirmado: token !== 'pendiente',
  }) } });
  const request = (path, token = 'ok') => fetch(`${api.baseUrl}/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(10_000),
  });
  const sembrar = async (puntuaciones) => {
    await limpiarPedidos();
    const ids = [];
    for (const [indice, puntuacion] of puntuaciones.entries()) {
      const rol = indice % 2 === 0 ? 'comprador' : 'vendedor';
      const vendedor = rol === 'comprador' ? a : b;
      const comprador = rol === 'comprador' ? b : a;
      const pedido = randomUUID();
      await db.query(`INSERT INTO public.pedidos (id, anuncio_id, comprador_centro_id, vendedor_centro_id,
          titulo_anuncio, unidades, modalidad, total_centimos, metodo_entrega, estado, recibido_en)
        VALUES ($1, $2, $3, $4, 'Balones US-45', 1, 'donacion', 0, 'recogida', 'recibido', now())`,
      [pedido, anuncios[rol === 'comprador' ? 0 : 1], comprador.id, vendedor.id]);
      pedidos.push(pedido);
      const valoracion = randomUUID();
      await db.query(`INSERT INTO public.valoraciones (id, pedido_id, centro_autor_id, centro_valorado_id,
          autor_usuario_id, rol_autor, puntuacion, comentario, creada_en)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '2026-12-01T10:00:00Z')`,
      [valoracion, pedido, b.id, a.id, b.usuario_id, rol, puntuacion, indice === 0 ? '<script>alert(1)</script>\nlínea' : null]);
      ids.push(valoracion);
    }
    return ids.sort();
  };

  // CA2 exige probar el AVG y ROUND de la consulta real, no una copia en JS.
  for (const [puntuaciones, media] of [
    [[4, 4, 4, 5], 4.3], [Array(19).fill(4).concat(Array(6).fill(5)), 4.2],
    [[4, 4, 5], 4.3], [[5], 5], [[], null],
  ]) {
    await sembrar(puntuaciones);
    const pagina = await centros.valoraciones(a.id, 1);
    assert.equal(pagina.resumen.media, media);
    assert.equal(pagina.total, puntuaciones.length);
    const detalle = await catalogo.obtenerCatalogo(b.usuario_id, anuncios[0]);
    assert.equal(detalle.centro.valoracion_media, media);
    assert.equal(detalle.centro.total_valoraciones, puntuaciones.length);
    assert.equal(detalle.es_favorito, true, 'No se pierde US-25 al añadir US-45.');
  }
  console.log('OK US-45 CA1-CA3 y CA13: PostgreSQL 4,25→4,3; 4,24→4,2; 13/3→4,3; 5→5; vacío→null; detalle conserva favoritos');

  const ids = await sembrar(Array(8).fill(4).concat(Array(4).fill(5)));
  const pagina1 = await centros.valoraciones(a.id, 1);
  const pagina2 = await centros.valoraciones(a.id, 2);
  const pagina3 = await centros.valoraciones(a.id, 3);
  assert.equal(pagina1.valoraciones.length, 10);
  assert.equal(pagina2.valoraciones.length, 2);
  assert.deepEqual(pagina3.valoraciones, []);
  assert.deepEqual([...pagina1.valoraciones, ...pagina2.valoraciones].map((v) => v.id), ids);
  assert.deepEqual(pagina1.resumen, pagina2.resumen);
  assert.deepEqual(pagina1.resumen, pagina3.resumen);
  assert.deepEqual(pagina1.resumen.reparto, { 1: 0, 2: 0, 3: 0, 4: 8, 5: 4 });
  assert.deepEqual(new Set([...pagina1.valoraciones, ...pagina2.valoraciones].map((v) => v.rol_autor)), new Set(['comprador', 'vendedor']));
  const response = await request(`/centros/${a.id}/valoraciones`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(JSON.stringify(body).includes('autor_usuario_id'), false);
  assert.equal(JSON.stringify(body).includes('pedido_id'), false);
  const comentario = body.valoraciones.find((v) => v.comentario !== null)
    ?? pagina2.valoraciones.find((v) => v.comentario !== null);
  assert.equal(comentario.comentario, '<script>alert(1)</script>\nlínea');
  for (const v of body.valoraciones) {
    assert.deepEqual(Object.keys(v).sort(), ['id', 'puntuacion', 'comentario', 'rol_autor', 'centro_autor', 'creada_en', 'respuesta'].sort());
    assert.equal(v.respuesta, null);
    assert.equal(v.centro_autor.eliminado, false);
  }
  const vacio = await centros.valoraciones(b.id, 1);
  assert.equal(vacio.resumen.media, null);
  assert.deepEqual(vacio.resumen.reparto, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  for (const [path, token, status, code] of [
    [`/centros/${a.id}/valoraciones`, null, 401, 'NO_AUTENTICADO'],
    [`/centros/${a.id}/valoraciones`, 'pendiente', 403, 'EMAIL_NO_CONFIRMADO'],
    ['/centros/abc/valoraciones', 'ok', 404, 'NO_ENCONTRADO'],
    [`/centros/${randomUUID()}/valoraciones`, 'ok', 404, 'NO_ENCONTRADO'],
    [`/centros/${a.id}/valoraciones?pagina=0`, 'ok', 400, 'DATOS_INVALIDOS'],
  ]) {
    const result = await request(path, token);
    assert.equal(result.status, status);
    assert.equal((await result.json()).error.code, code);
  }
  console.log('OK US-45 CA7-CA9 y CA11-CA15: paginación estable, reparto completo, dos papeles, privacidad, texto plano y errores HTTP');
} finally {
  await api?.close();
  await limpiarPedidos();
  if (favorito) await db.query('DELETE FROM public.favoritos WHERE centro_id = $1 AND anuncio_id = $2', [favorito, anuncios[0]]);
  if (anuncios.length) await db.query('DELETE FROM public.anuncios WHERE id = ANY($1::uuid[])', [anuncios]);
  await db.close();
}
