import { PLANTILLAS_PEDIDO } from '../avisos/plantillas.js';
import { ApiError, errorInterno } from '../errors.js';
import { crearAviso } from '../services/avisos.js';
import { aPedido } from '../services/serializar-pedido.js';
import { comprobarTransicion, papelEn, transicionNoPermitida } from '../services/transiciones-pedido.js';
import { motivoDelPapel } from '../validation/cancelar-pedido.js';
import { validarMetodoPago } from '../validation/pedidos.js';
import { createAceptarPedido } from './aceptar-pedido.js';
import { createValoracionesRepository } from './valoraciones.js';
import { puedeValorar } from '../services/plazo-valoracion.js';
import { anuncioNoEncontrado } from './anuncios.js';
import { databaseUnavailable } from './centros.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const esIdDePedido = (id) => typeof id === 'string' && UUID.test(id);

// US-108 CA11 y CA14: un id que no es uuid, un pedido que no existe o uno en el
// que el centro no es ni comprador ni vendedor responden igual, sin revelar nada.
export function pedidoNoEncontrado() {
  return new ApiError(404, 'NO_ENCONTRADO', 'Pedido no encontrado.');
}

// La fila se lee con to_jsonb(p): las columnas que añaden US-33, US-79, US-80…
// en sus propias migraciones aparecen solas, y mientras no existan salen null.
// Privacidad: solo el email de contacto; si el centro no tiene, null. Nunca el de acceso.
const CENTRO = (alias) => `jsonb_build_object(
  'id', ${alias}.id, 'nombre', ${alias}.nombre, 'localidad', ${alias}.localidad,
  'email', ${alias}.email_contacto, 'telefono', ${alias}.telefono)`;

const SELECT_DETALLE = `SELECT to_jsonb(p) AS fila,
       jsonb_build_object('id', a.id, 'estado', a.estado,
         'unidades_disponibles', a.unidades_disponibles) AS anuncio,
       (SELECT f.ruta FROM public.anuncio_fotos f
         WHERE f.anuncio_id = a.id ORDER BY f.es_principal DESC, f.orden LIMIT 1) AS ruta_foto,
       ${CENTRO('cc')} AS comprador,
       ${CENTRO('cv')} || jsonb_build_object('direccion', cv.direccion, 'codigo_postal', cv.codigo_postal) AS vendedor,
       yo.id AS centro_id
FROM public.pedidos p
JOIN public.anuncios a ON a.id = p.anuncio_id
JOIN public.centros cc ON cc.id = p.comprador_centro_id
JOIN public.centros cv ON cv.id = p.vendedor_centro_id
JOIN public.centros yo ON yo.usuario_id = $1 AND yo.id IN (cc.id, cv.id)
WHERE p.id = $2`;

// Transiciones de E06 y E07 que solo tocan el pedido. El SET se aplica con el
// estado de origen en el WHERE («Reglas comunes de la API para toda transición»).
const TRANSICIONES = Object.freeze({
  // US-80 CA4: la marca se pone una vez y no se quita.
  marcar_pagado: `UPDATE public.pedidos SET pagado_en = now(), actualizado_en = now()
    WHERE id = $1 AND modalidad = 'venta' AND estado IN ('aceptado', 'recibido') AND pagado_en IS NULL
    RETURNING id`,
  // US-42 CA4 y CA7: no toca el stock del anuncio, ya restado al aceptar (US-34).
  recibir: `UPDATE public.pedidos SET estado = 'recibido', recibido_en = now(), actualizado_en = now()
    WHERE id = $1 AND estado = 'aceptado'
    RETURNING id`,
});

// US-83 CA3 y CA5: cada transición crea un aviso al otro centro con el cliente
// de su transacción; si la transición falla, el ROLLBACK se lleva el aviso.
// `autor_centro_id` es el centro que actúa: crearAviso (US-116 CA11) no le avisa.
// CA7: los nombres y el título se copian en el texto del pedido ya actualizado.
// Con nombres de hasta 160 caracteres (registro) y el título cortado a 60, el
// texto más largo cabe en los 300 de avisos.texto.
function avisar(client, { destinatario, autor, plantilla }) {
  return crearAviso(client, { centro_id: destinatario.id, autor_centro_id: autor.id, ...plantilla });
}

// Avisos de las transiciones que pasan por `transicion`. marcar_pagado no avisa
// (decisión pendiente de US-83: tipo pedido_cobrado).
const AVISOS_TRANSICION = Object.freeze({
  // US-42 → al vendedor.
  recibir: (pedido) => ({
    destinatario: pedido.vendedor,
    autor: pedido.comprador,
    plantilla: PLANTILLAS_PEDIDO.pedidoRecibido({
      pedidoId: pedido.id, comprador: pedido.comprador.nombre, titulo: pedido.anuncio.titulo,
    }),
  }),
});

// E06: si el UPDATE condicional no cambia nada, el 409 lleva el estado real
// del pedido, releído en la misma transacción, no el leído antes (#368, #373).
async function estadoReal(client, id, porDefecto) {
  const { rows: [actual] } = await client.query('SELECT estado FROM public.pedidos WHERE id = $1', [id]);
  return actual?.estado ?? porDefecto;
}

function pedidoPendiente(id) {
  return new ApiError(409, 'PEDIDO_YA_PENDIENTE', 'Ya tienes un pedido pendiente en este anuncio.', { pedido_id: id });
}

function comprobarAnuncio(anuncio, unidades) {
  if (!anuncio || anuncio.estado === 'retirado') throw anuncioNoEncontrado();
  if (anuncio.comprador_id === anuncio.centro_id) {
    throw new ApiError(403, 'PEDIDO_PROPIO', 'No puedes pedir tu propio anuncio.');
  }
  if (anuncio.estado !== 'activo') {
    throw new ApiError(409, 'ANUNCIO_NO_DISPONIBLE', 'Este anuncio ya no está disponible.');
  }
  if (unidades > anuncio.unidades_disponibles) {
    const disponibles = anuncio.unidades_disponibles;
    throw new ApiError(409, 'UNIDADES_INSUFICIENTES', `Solo quedan ${disponibles} unidades disponibles.`, {
      unidades_disponibles: disponibles,
    });
  }
}

async function insertarPedido(client, anuncio, datos, metodoPago) {
  const precio = anuncio.precio_unitario_centimos;
  const parametros = [anuncio.id, anuncio.comprador_id, anuncio.centro_id, anuncio.titulo,
    datos.unidades, anuncio.modalidad, precio, datos.mensaje, metodoPago, datos.metodo_entrega, datos.direccion_envio];

  // El índice resuelve envíos concurrentes del mismo comprador. Si el pedido
  // deja de estar pendiente entre el conflicto y la lectura, se puede crear otro.
  for (;;) {
    const { rows: [creado] } = await client.query(
      `INSERT INTO public.pedidos (
         anuncio_id, comprador_centro_id, vendedor_centro_id, titulo_anuncio, unidades,
         modalidad, precio_unitario_centimos, total_centimos, mensaje, metodo_pago, metodo_entrega, direccion_envio
       ) VALUES ($1, $2, $3, $4, $5::integer, $6, $7::integer,
                 ($5::integer)::bigint * COALESCE($7::integer, 0), $8, $9, $10, $11)
       ON CONFLICT (anuncio_id, comprador_centro_id) WHERE estado = 'pendiente' DO NOTHING
       RETURNING id`,
      parametros,
    );
    if (creado) return creado.id;

    const { rows: [pendiente] } = await client.query(
      `SELECT id FROM public.pedidos
       WHERE anuncio_id = $1 AND comprador_centro_id = $2 AND estado = 'pendiente'`,
      [anuncio.id, anuncio.comprador_id],
    );
    if (pendiente) throw pedidoPendiente(pendiente.id);
  }
}

// US-109 CA3: cada pestaña filtra por la columna del papel del centro, y el otro
// centro es el del papel contrario.
const PAPELES = {
  recibidos: { propio: 'vendedor_centro_id', otro: 'comprador_centro_id' },
  realizados: { propio: 'comprador_centro_id', otro: 'vendedor_centro_id' },
};
export const POR_PAGINA_PEDIDOS = 20;

function aResumen(fila, urlFoto) {
  return {
    id: fila.id,
    anuncio: { id: fila.anuncio_id, titulo: fila.titulo_anuncio, foto_principal_url: fila.ruta_foto ? urlFoto(fila.ruta_foto) : null },
    otro_centro: { id: fila.otro_id, nombre: fila.otro_nombre },
    unidades: fila.unidades,
    modalidad: fila.modalidad,
    total_centimos: Number(fila.total_centimos),
    estado: fila.estado,
    metodo_entrega: fila.metodo_entrega ?? null, // US-40 CA18
    pagado_en: fila.pagado_en ? new Date(fila.pagado_en).toISOString() : null,
    creado_en: new Date(fila.creado_en).toISOString(),
  };
}

export function createPedidosRepository(database, { urlFoto = () => null, ahora = () => new Date() } = {}) {
  const aceptarPedido = createAceptarPedido(database);
  const valoraciones = createValoracionesRepository(database, { ahora });

  async function consultar(sql, values) {
    try {
      return await database.query(sql, values);
    } catch (error) {
      console.error(`Error de PostgreSQL en pedidos: ${error?.code ?? 'error desconocido'}`);
      throw databaseUnavailable();
    }
  }

  function aDetalle(rows) {
    if (rows.length === 0) throw pedidoNoEncontrado();
    const { fila, anuncio, ruta_foto: rutaFoto, comprador, vendedor, centro_id: centroId } = rows[0];
    const fotoPrincipal = rutaFoto ? urlFoto(rutaFoto) : null;
    return aPedido({ fila, anuncio: { ...anuncio, foto_principal_url: fotoPrincipal }, comprador, vendedor }, centroId);
  }

  // Bloquea el pedido, comprueba papel, estado y bloqueo de la acción con la
  // misma tabla que calcula `acciones` y aplica la transición. Con el bloqueo,
  // la segunda de dos peticiones simultáneas ya ve el estado nuevo (US-42 CA14).
  async function transicion(usuarioId, id, accion) {
    if (!esIdDePedido(id)) throw pedidoNoEncontrado();
    try {
      return await database.transaction(async (client) => {
        const { rows } = await client.query(`${SELECT_DETALLE} FOR UPDATE OF p`, [usuarioId, id]);
        const pedido = aDetalle(rows);
        const incidenciaAbierta = rows[0].fila.incidencia_abierta === true;
        comprobarTransicion({ ...pedido, incidencia_abierta: incidenciaAbierta }, rows[0].centro_id, accion);
        const { rows: actualizados } = await client.query(TRANSICIONES[accion], [id]);
        if (actualizados.length === 0) throw transicionNoPermitida(await estadoReal(client, id, pedido.estado));
        const { rows: despues } = await client.query(SELECT_DETALLE, [usuarioId, id]);
        const actualizado = aDetalle(despues);
        if (AVISOS_TRANSICION[accion]) await avisar(client, AVISOS_TRANSICION[accion](actualizado));
        return actualizado;
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      console.error(`No se pudo aplicar ${accion} al pedido: ${error?.code ?? 'error desconocido'}`);
      if (typeof error?.code === 'string' && error.code.startsWith('23')) throw errorInterno();
      throw databaseUnavailable();
    }
  }

  return {
    async crear(usuarioId, datos) {
      try {
        return await database.transaction(async (client) => {
          // Mismo orden de bloqueo que aceptarPedido: anuncio antes que pedidos.
          // El stock y el precio que se validan son los vigentes bajo ese bloqueo.
          const { rows: [anuncio] } = await client.query(
            `SELECT a.id, a.centro_id, a.titulo, a.estado, a.unidades_disponibles,
                    a.modalidad, a.precio_unitario_centimos, yo.id AS comprador_id
             FROM public.anuncios a
             JOIN public.centros yo ON yo.usuario_id = $1
             WHERE a.id = $2 FOR UPDATE OF a`,
            [usuarioId, datos.anuncio_id],
          );
          comprobarAnuncio(anuncio, datos.unidades);
          const metodoPago = validarMetodoPago(datos, anuncio.modalidad);
          const id = await insertarPedido(client, anuncio, datos, metodoPago);
          const { rows } = await client.query(SELECT_DETALLE, [usuarioId, id]);
          const pedido = aDetalle(rows);
          // US-83 CA1: pedido_nuevo → al vendedor.
          await avisar(client, {
            destinatario: pedido.vendedor,
            autor: pedido.comprador,
            plantilla: PLANTILLAS_PEDIDO.pedidoNuevo({
              pedidoId: pedido.id, comprador: pedido.comprador.nombre, unidades: pedido.unidades, titulo: pedido.anuncio.titulo,
            }),
          });
          return pedido;
        });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        console.error(`No se pudo crear el pedido: ${error?.code ?? 'error desconocido'}`);
        if (typeof error?.code === 'string' && error.code.startsWith('23')) throw errorInterno();
        throw databaseUnavailable();
      }
    },

    // US-108 (CA10-CA14): el pedido visto por el centro de la sesión, que tiene
    // que ser su comprador o su vendedor.
    // US-83 CA6 (T83-2): solo si el pedido se puede ver, se marcan leídos los
    // avisos no leídos de ese centro que apuntan a él (también los de US-118).
    // Un 404 no marca nada, ni siquiera avisos de otro centro con ese id.
    // Lectura y marcado van en una transacción que bloquea antes la fila del
    // pedido (FOR SHARE). Las transiciones la bloquean FOR UPDATE y crean su
    // aviso en esa misma transacción, así que una espera a la otra: o el GET
    // termina antes y el aviso de la transición se crea después, sin leer, o la
    // transición termina antes y el GET ya ve el estado nuevo al marcar su aviso.
    // Nunca se marca leído un aviso de un cambio que la respuesta no muestra.
    async obtener(usuarioId, id) {
      if (!esIdDePedido(id)) throw pedidoNoEncontrado();
      try {
        const pedido = await database.transaction(async (client) => {
          const { rows: visibles } = await client.query(
            `SELECT p.id FROM public.pedidos p
             JOIN public.centros yo ON yo.usuario_id = $1
               AND yo.id IN (p.comprador_centro_id, p.vendedor_centro_id)
             WHERE p.id = $2 FOR SHARE OF p`,
            [usuarioId, id],
          );
          if (visibles.length === 0) throw pedidoNoEncontrado();
          // Consulta nueva tras obtener el bloqueo: lee lo ya confirmado.
          const { rows } = await client.query(SELECT_DETALLE, [usuarioId, id]);
          const pedido = aDetalle(rows);
          await client.query(
            `UPDATE public.avisos SET leido_en = now()
             WHERE centro_id = $1 AND referencia_id = $2 AND leido_en IS NULL`,
            [rows[0].centro_id, id],
          );
          return pedido;
        });
        return await valoraciones.anadirDetalle(pedido);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        console.error(`Error de PostgreSQL en pedidos: ${error?.code ?? 'error desconocido'}`);
        throw databaseUnavailable();
      }
    },

    // US-44: la visibilidad y la validacion se ordenan dentro de la operacion.
    valorar(usuarioId, id, cuerpo) {
      return valoraciones.crear(usuarioId, id, cuerpo);
    },

    // US-80 CA4 y CA5: el vendedor marca como cobrada una venta aceptada o recibida.
    marcarPagado(usuarioId, id) {
      return transicion(usuarioId, id, 'marcar_pagado');
    },

    // US-42 CA4, CA11 y CA12: el comprador confirma que ha recibido el material.
    recibir(usuarioId, id) {
      return transicion(usuarioId, id, 'recibir');
    },

    async aceptar(usuarioId, id) {
      if (!esIdDePedido(id)) throw pedidoNoEncontrado();
      const { rows: [centro] } = await consultar(
        'SELECT id FROM public.centros WHERE usuario_id = $1',
        [usuarioId],
      );
      if (!centro) throw pedidoNoEncontrado();
      return aceptarPedido({
        pedidoId: id,
        centroId: centro.id,
        comprobar: (pedido) => comprobarTransicion(pedido, centro.id, 'aceptar'),
        obtenerResultado: async (client, { rechazados }) => {
          const pedido = aDetalle((await client.query(SELECT_DETALLE, [usuarioId, id])).rows);
          // US-83 CA1: pedido_aceptado → al comprador.
          await avisar(client, {
            destinatario: pedido.comprador,
            autor: pedido.vendedor,
            plantilla: PLANTILLAS_PEDIDO.pedidoAceptado({
              pedidoId: pedido.id, vendedor: pedido.vendedor.nombre, titulo: pedido.anuncio.titulo,
            }),
          });
          // US-83 CA3: cada pedido rechazado por el sistema (US-34 CA4) avisa a su
          // comprador; el vendedor que acepta no recibe nada de esos rechazos.
          for (const rechazado of rechazados) {
            await avisar(client, {
              destinatario: { id: rechazado.comprador_centro_id },
              autor: pedido.vendedor,
              plantilla: PLANTILLAS_PEDIDO.pedidoRechazadoSinUnidades({
                pedidoId: rechazado.id, titulo: rechazado.titulo_anuncio,
              }),
            });
          }
          return pedido;
        },
      });
    },

    async rechazar(usuarioId, id, { motivo_codigo: motivoCodigo, motivo_texto: motivoTexto }) {
      if (!esIdDePedido(id)) throw pedidoNoEncontrado();
      try {
        return await database.transaction(async (client) => {
          // Rechazar un pendiente solo bloquea el pedido y conserva el stock.
          const { rows: [fila] } = await client.query(
            `SELECT p.estado, p.comprador_centro_id, p.vendedor_centro_id, yo.id AS centro_id
             FROM public.pedidos p
             JOIN public.centros yo ON yo.usuario_id = $1
               AND yo.id IN (p.comprador_centro_id, p.vendedor_centro_id)
             WHERE p.id = $2 FOR UPDATE OF p`,
            [usuarioId, id],
          );
          if (!fila) throw pedidoNoEncontrado();
          comprobarTransicion({
            estado: fila.estado,
            comprador: { id: fila.comprador_centro_id },
            vendedor: { id: fila.vendedor_centro_id },
          }, fila.centro_id, 'rechazar');

          const { rowCount } = await client.query(
            `UPDATE public.pedidos
             SET estado = 'rechazado', motivo_codigo = $2, motivo_texto = $3,
                 cerrado_por = 'vendedor', respondido_en = now(), actualizado_en = now()
             WHERE id = $1 AND estado = 'pendiente'`,
            [id, motivoCodigo, motivoTexto],
          );
          if (rowCount === 0) {
            // Con el FOR UPDATE no debería pasar; si pasa, se informa del estado real.
            throw transicionNoPermitida(await estadoReal(client, id, fila.estado));
          }
          const pedido = aDetalle((await client.query(SELECT_DETALLE, [usuarioId, id])).rows);
          // US-83 CA1: pedido_rechazado → al comprador.
          await avisar(client, {
            destinatario: pedido.comprador,
            autor: pedido.vendedor,
            plantilla: PLANTILLAS_PEDIDO.pedidoRechazado({
              pedidoId: pedido.id, vendedor: pedido.vendedor.nombre, titulo: pedido.anuncio.titulo,
            }),
          });
          return pedido;
        });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        console.error(`No se pudo rechazar el pedido: ${error?.code ?? 'error desconocido'}`);
        if (typeof error?.code === 'string' && error.code.startsWith('23')) throw errorInterno();
        throw databaseUnavailable();
      }
    },

    // US-39 (CA5, CA8-CA10): comprador o vendedor cancelan un pedido pendiente o
    // aceptado, sin cobrar. Mismo orden de bloqueo que aceptarPedido (anuncio y
    // después pedido): cancelar y aceptar a la vez se esperan, y el segundo ya ve
    // el estado nuevo y responde 409 (CA10). Si estaba aceptado, las unidades
    // vuelven al anuncio en la misma transacción (CA9, US-34 CA6).
    async cancelar(usuarioId, id, { motivo_codigo: motivoCodigo, motivo_texto: motivoTexto }) {
      if (!esIdDePedido(id)) throw pedidoNoEncontrado();
      try {
        return await database.transaction(async (client) => {
          const { rows: [encontrado] } = await client.query(
            `SELECT p.anuncio_id FROM public.pedidos p
             JOIN public.centros yo ON yo.usuario_id = $1
               AND yo.id IN (p.comprador_centro_id, p.vendedor_centro_id)
             WHERE p.id = $2`,
            [usuarioId, id],
          );
          if (!encontrado) throw pedidoNoEncontrado(); // CA7: tercero o inexistente.

          const { rows: [anuncio] } = await client.query(
            'SELECT estado FROM public.anuncios WHERE id = $1 FOR UPDATE',
            [encontrado.anuncio_id],
          );
          // Con el anuncio bloqueado, el pedido se lee de nuevo (otra petición pudo cambiarlo).
          const { rows: [fila] } = await client.query(
            `SELECT p.estado, p.unidades, p.comprador_centro_id, p.vendedor_centro_id,
                    to_jsonb(p) ->> 'pagado_en' AS pagado_en,
                    (to_jsonb(p) ->> 'incidencia_abierta')::boolean AS incidencia_abierta,
                    yo.id AS centro_id
             FROM public.pedidos p
             JOIN public.centros yo ON yo.usuario_id = $1
               AND yo.id IN (p.comprador_centro_id, p.vendedor_centro_id)
             WHERE p.id = $2 FOR UPDATE OF p`,
            [usuarioId, id],
          );
          if (!anuncio || !fila) throw pedidoNoEncontrado();
          const pedido = {
            estado: fila.estado,
            pagado_en: fila.pagado_en,
            incidencia_abierta: fila.incidencia_abierta === true,
            comprador: { id: fila.comprador_centro_id },
            vendedor: { id: fila.vendedor_centro_id },
          };
          const papel = papelEn(pedido, fila.centro_id);
          motivoDelPapel(motivoCodigo, papel); // CA6
          comprobarTransicion(pedido, fila.centro_id, 'cancelar'); // CA8

          const { rowCount } = await client.query(
            `UPDATE public.pedidos
             SET estado = 'cancelado', motivo_codigo = $2, motivo_texto = $3, cerrado_por = $4,
                 cancelado_en = now(), actualizado_en = now()
             WHERE id = $1 AND estado IN ('pendiente', 'aceptado') AND pagado_en IS NULL`,
            [id, motivoCodigo, motivoTexto, papel],
          );
          if (rowCount === 0) {
            // Con el FOR UPDATE no debería pasar; si pasa, se informa del estado real.
            throw transicionNoPermitida(await estadoReal(client, id, fila.estado));
          }

          // CA9 y US-34 CA6: un aceptado devuelve sus unidades; si el anuncio estaba
          // reservado, vuelve a activo. Un pendiente no toca el anuncio.
          if (fila.estado === 'aceptado') {
            await client.query(
              `UPDATE public.anuncios
               SET unidades_disponibles = unidades_disponibles + $2,
                   estado = CASE WHEN estado = 'reservado' THEN 'activo' ELSE estado END,
                   actualizado_en = now()
               WHERE id = $1`,
              [encontrado.anuncio_id, fila.unidades],
            );
          }
          const cancelado = aDetalle((await client.query(SELECT_DETALLE, [usuarioId, id])).rows);
          // US-83 CA1: pedido_cancelado → al otro centro; el texto nombra al que cancela.
          const [quienCancela, otro] = papel === 'comprador'
            ? [cancelado.comprador, cancelado.vendedor]
            : [cancelado.vendedor, cancelado.comprador];
          await avisar(client, {
            destinatario: otro,
            autor: quienCancela,
            plantilla: PLANTILLAS_PEDIDO.pedidoCancelado({
              pedidoId: cancelado.id, centro: quienCancela.nombre, titulo: cancelado.anuncio.titulo,
            }),
          });
          return cancelado;
        });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        console.error(`No se pudo cancelar el pedido: ${error?.code ?? 'error desconocido'}`);
        if (typeof error?.code === 'string' && error.code.startsWith('23')) throw errorInterno();
        throw databaseUnavailable();
      }
    },

    // US-109 (CA3, CA4, CA10, CA11, CA13): pedidos del centro de la sesión con el
    // papel de la pestaña; primero los pendientes y, en cada grupo, del más nuevo
    // al más antiguo. Una página mayor que la última devuelve la lista vacía.
    // `pagado_en` llega con US-80: se lee de to_jsonb para no depender de la columna.
    async listar(usuarioId, { rol, pagina }) {
      const { propio, otro } = PAPELES[rol];
      const centro = 'SELECT c.id FROM public.centros c WHERE c.usuario_id = $1';
      const { rows: [{ total }] } = await consultar(
        `SELECT count(*)::integer AS total FROM public.pedidos p WHERE p.${propio} = (${centro})`,
        [usuarioId],
      );
      const { rows } = await consultar(
        `SELECT p.id, p.anuncio_id, p.titulo_anuncio, p.unidades, p.modalidad, p.total_centimos,
                p.estado, p.metodo_entrega, p.creado_en, to_jsonb(p) ->> 'pagado_en' AS pagado_en,
                p.recibido_en,
                EXISTS (SELECT 1 FROM public.valoraciones v
                  WHERE v.pedido_id = p.id AND v.centro_autor_id = p.${propio}) AS ya_valorado,
                o.id AS otro_id, o.nombre AS otro_nombre,
                (SELECT f.ruta FROM public.anuncio_fotos f
                  WHERE f.anuncio_id = p.anuncio_id ORDER BY f.es_principal DESC, f.orden LIMIT 1) AS ruta_foto
         FROM public.pedidos p
         JOIN public.centros o ON o.id = p.${otro}
         WHERE p.${propio} = (${centro})
         ORDER BY (p.estado = 'pendiente') DESC, p.creado_en DESC, p.id DESC
         LIMIT $2 OFFSET $3`,
        [usuarioId, POR_PAGINA_PEDIDOS, (pagina - 1) * POR_PAGINA_PEDIDOS],
      );
      const instante = ahora();
      return { pedidos: rows.map((fila) => ({ ...aResumen(fila, urlFoto),
        puedo_valorar: puedeValorar(fila, fila.ya_valorado === true, instante) })),
      pagina, total, por_pagina: POR_PAGINA_PEDIDOS };
    },

    // US-109 CA9 y CA12: pedidos recibidos en `pendiente` del centro de la sesión.
    async contador(usuarioId) {
      const { rows: [{ n }] } = await consultar(
        `SELECT count(*)::integer AS n FROM public.pedidos p
         WHERE p.vendedor_centro_id = (SELECT c.id FROM public.centros c WHERE c.usuario_id = $1)
           AND p.estado = 'pendiente'`,
        [usuarioId],
      );
      return { recibidos_pendientes: n };
    },
  };
}
