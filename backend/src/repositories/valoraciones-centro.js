import { ApiError } from '../errors.js';

export function createValoracionesCentroRepository(database) {
  return {
    async listar(centroId, pagina) {
      try {
        // Una sola sentencia conserva el mismo snapshot para resumen y página.
        const { rows } = await database.query(`
          SELECT resumen.*, COALESCE(lista.valoraciones, '[]'::jsonb) AS valoraciones
          FROM public.centros c
          CROSS JOIN LATERAL (
            SELECT ROUND(AVG(v.puntuacion)::numeric, 1)::float8 AS media,
              count(*)::integer AS total,
              jsonb_build_object(
                '1', count(*) FILTER (WHERE v.puntuacion = 1),
                '2', count(*) FILTER (WHERE v.puntuacion = 2),
                '3', count(*) FILTER (WHERE v.puntuacion = 3),
                '4', count(*) FILTER (WHERE v.puntuacion = 4),
                '5', count(*) FILTER (WHERE v.puntuacion = 5)) AS reparto
            FROM public.valoraciones v WHERE v.centro_valorado_id = c.id
          ) resumen
          CROSS JOIN LATERAL (
            SELECT jsonb_agg(fila.dto ORDER BY fila.creada_en DESC, fila.id) AS valoraciones
            FROM (
              SELECT v.id, v.creada_en, jsonb_build_object(
                'id', v.id, 'puntuacion', v.puntuacion, 'comentario', v.comentario,
                'rol_autor', v.rol_autor,
                'centro_autor', jsonb_build_object('id', autor.id, 'nombre', autor.nombre, 'eliminado', false),
                'creada_en', v.creada_en, 'respuesta', NULL) AS dto
              FROM public.valoraciones v JOIN public.centros autor ON autor.id = v.centro_autor_id
              WHERE v.centro_valorado_id = c.id
              ORDER BY v.creada_en DESC, v.id LIMIT 10 OFFSET $2
            ) fila
          ) lista
          WHERE c.id = $1`, [centroId, (pagina - 1) * 10]);
        if (!rows[0]) throw new ApiError(404, 'NO_ENCONTRADO', 'Centro no encontrado.');
        const { media, total, reparto, valoraciones } = rows[0];
        return { resumen: { media, total, reparto }, valoraciones, pagina, por_pagina: 10, total };
      } catch (error) {
        if (error instanceof ApiError) throw error;
        console.error(`No se pudieron leer las valoraciones: ${error?.code ?? 'error desconocido'}`);
        throw new ApiError(503, 'BASE_DATOS_NO_DISPONIBLE', 'No se ha podido cargar. Inténtalo más tarde.');
      }
    },
  };
}
