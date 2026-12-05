import { ApiError, errorInterno } from '../errors.js';
import { databaseUnavailable } from './centros.js';
import { esUuid } from '../validation/mensajes.js';
import { validarValoracion } from '../validation/valoraciones.js';
import { fechaMadrid, puedeValorar, valorableHasta } from '../services/plazo-valoracion.js';

const noEncontrado = () => new ApiError(404, 'NO_ENCONTRADO', 'Pedido no encontrado.');
export const valoracionYaExiste = () => new ApiError(409, 'VALORACION_YA_EXISTE', 'Ya has valorado este pedido.');

export function aValoracion(fila) {
  return {
    id: fila.id, pedido_id: fila.pedido_id, puntuacion: fila.puntuacion,
    comentario: fila.comentario ?? null, rol_autor: fila.rol_autor,
    centro_autor: { id: fila.centro_autor_id, nombre: fila.autor_nombre },
    centro_valorado: { id: fila.centro_valorado_id, nombre: fila.valorado_nombre },
    creada_en: new Date(fila.creada_en).toISOString(),
  };
}

export function createValoracionesRepository(database, { ahora = () => new Date() } = {}) {
  async function ejecutar(operacion) {
    try { return await operacion(); }
    catch (error) {
      if (error instanceof ApiError) throw error;
      if (error?.code === '23505' && error.constraint === 'valoraciones_pedido_autor_unica') {
        throw valoracionYaExiste();
      }
      console.error(`No se pudo consultar o publicar la valoración: ${error?.code ?? 'error desconocido'}`);
      if (typeof error?.code === 'string' && error.code.startsWith('23')) throw errorInterno();
      throw databaseUnavailable();
    }
  }

  return {
    async crear(usuarioId, pedidoId, cuerpo) {
      if (!esUuid(pedidoId)) throw noEncontrado();
      return ejecutar(() => database.transaction(async (cliente) => {
        // CA13: visibilidad antes de validar el cuerpo; no revela pedidos ajenos.
        const { rows: [pedido] } = await cliente.query(
          `SELECT p.estado, p.recibido_en, p.comprador_centro_id, p.vendedor_centro_id,
                  cc.nombre AS comprador_nombre, cv.nombre AS vendedor_nombre, yo.id AS centro_id
           FROM public.pedidos p
           JOIN public.centros cc ON cc.id = p.comprador_centro_id
           JOIN public.centros cv ON cv.id = p.vendedor_centro_id
           JOIN public.centros yo ON yo.usuario_id = $1 AND yo.id IN (cc.id, cv.id)
           WHERE p.id = $2`,
          [usuarioId, pedidoId],
        );
        if (!pedido) throw noEncontrado();
        const datos = validarValoracion(cuerpo);
        if (pedido.estado !== 'recibido') {
          throw new ApiError(409, 'PEDIDO_NO_VALORABLE', 'Solo puedes valorar pedidos recibidos.');
        }
        const limite = valorableHasta(pedido.recibido_en);
        if (limite === null) throw errorInterno();
        if (fechaMadrid(ahora()) > limite) {
          throw new ApiError(409, 'PLAZO_VALORACION_TERMINADO', 'El plazo para valorar este pedido ha terminado.');
        }
        const { rows: previas } = await cliente.query(
          'SELECT id FROM public.valoraciones WHERE pedido_id = $1 AND centro_autor_id = $2',
          [pedidoId, pedido.centro_id],
        );
        if (previas.length) throw valoracionYaExiste();
        const comprador = pedido.centro_id === pedido.comprador_centro_id;
        const valoradoId = comprador ? pedido.vendedor_centro_id : pedido.comprador_centro_id;
        // CA14: el UNIQUE resuelve la carrera aun si las dos lecturas no vieron
        // una previa. No bloqueamos el pedido: la contencion es la clave unica.
        const { rows: [creada] } = await cliente.query(
          `INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
             autor_usuario_id, rol_autor, puntuacion, comentario)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, pedido_id, centro_autor_id, centro_valorado_id,
                     rol_autor, puntuacion, comentario, creada_en`,
          [pedidoId, pedido.centro_id, valoradoId, usuarioId, comprador ? 'comprador' : 'vendedor', datos.puntuacion, datos.comentario],
        );
        return aValoracion({ ...creada,
          autor_nombre: comprador ? pedido.comprador_nombre : pedido.vendedor_nombre,
          valorado_nombre: comprador ? pedido.vendedor_nombre : pedido.comprador_nombre });
      }));
    },

    // US-44 CA12: el GET del pedido ya ha comprobado su visibilidad.
    async anadirDetalle(pedido) {
      if (pedido.estado !== 'recibido') {
        return { ...pedido, mi_valoracion: null, valoracion_recibida: null, puedo_valorar: false, valorable_hasta: null };
      }
      return ejecutar(async () => {
        const centroId = pedido.mi_papel === 'comprador' ? pedido.comprador.id : pedido.vendedor.id;
        const { rows } = await database.query(
          `SELECT v.id, v.pedido_id, v.centro_autor_id, v.centro_valorado_id,
                  v.rol_autor, v.puntuacion, v.comentario, v.creada_en,
                  ca.nombre AS autor_nombre, cv.nombre AS valorado_nombre
           FROM public.valoraciones v
           JOIN public.centros ca ON ca.id = v.centro_autor_id
           JOIN public.centros cv ON cv.id = v.centro_valorado_id
           WHERE v.pedido_id = $1`,
          [pedido.id],
        );
        const mia = rows.find((fila) => fila.centro_autor_id === centroId);
        const recibida = rows.find((fila) => fila.centro_valorado_id === centroId);
        return { ...pedido, mi_valoracion: mia ? aValoracion(mia) : null,
          valoracion_recibida: recibida ? aValoracion(recibida) : null,
          puedo_valorar: puedeValorar(pedido, Boolean(mia), ahora()),
          valorable_hasta: valorableHasta(pedido.recibido_en) };
      });
    },
  };
}
