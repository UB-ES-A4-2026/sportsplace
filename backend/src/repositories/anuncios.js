import { ApiError, errorInterno } from '../errors.js';
import { transicionNoPermitida } from '../services/transiciones-anuncio.js';
import { POR_PAGINA_CATALOGO } from '../validation/catalogo.js';
import { fotosNoPertenecen } from '../validation/fotos.js';
import { databaseUnavailable } from './centros.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const esUuid = (id) => typeof id === 'string' && UUID.test(id);
export const esIdDeAnuncio = esUuid;

// «Propiedad»: un anuncio que no existe, es de otro centro o está retirado
// responde exactamente igual (404), para no revelar si existe.
export function anuncioNoEncontrado() {
  return new ApiError(404, 'NO_ENCONTRADO', 'Anuncio no encontrado.');
}

// US-15 (CA15, CA20): un anuncio entregado ya no se puede modificar.
export function anuncioNoEditable() {
  return new ApiError(409, 'ANUNCIO_NO_EDITABLE', 'Este anuncio ya no se puede editar.');
}

const fecha = (valor) => (valor === null || valor === undefined ? null : new Date(valor).toISOString());

// Fila de la tabla → objeto `anuncio` de la API («Base común»). `fotos` ya
// viene en el formato de la API y ordenado por `orden` (US-13). La modalidad y
// el precio son los de la fila (US-14).
export function aAnuncio(fila, fotos = []) {
  return {
    id: fila.id,
    centro_id: fila.centro_id,
    titulo: fila.titulo,
    descripcion: fila.descripcion,
    categoria: fila.categoria,
    deporte: fila.deporte,
    unidades_disponibles: fila.unidades_disponibles,
    estado_material: fila.estado_material,
    modalidad: fila.modalidad,
    precio_unitario_centimos: fila.precio_unitario_centimos,
    estado: fila.estado,
    fotos,
    publicado_en: fecha(fila.publicado_en),
    creado_en: fecha(fila.creado_en),
    actualizado_en: fecha(fila.actualizado_en),
  };
}

// Fila de `anuncio_fotos` → foto del objeto `anuncio` (US-13 CA17).
export function aFoto(fila, urlFoto) {
  return { id: fila.id, url: urlFoto(fila.ruta), orden: fila.orden, es_principal: fila.es_principal };
}

// Fila de la tabla → `resumen` de la lista «Mis anuncios» (US-18, CA12). `foto_principal_url`
// la añade listarMios (US-13); sin fotos, null. La modalidad y el precio son los de la fila (US-14, CA7).
export function aResumen(fila) {
  return {
    id: fila.id,
    titulo: fila.titulo,
    categoria: fila.categoria,
    deporte: fila.deporte,
    unidades_disponibles: fila.unidades_disponibles,
    modalidad: fila.modalidad,
    precio_unitario_centimos: fila.precio_unitario_centimos,
    estado: fila.estado,
    foto_principal_url: fila.foto_principal_url ?? null,
    num_conversaciones: fila.num_conversaciones ?? 0,
    conversaciones_sin_leer: fila.conversaciones_sin_leer ?? 0,
    publicado_en: fecha(fila.publicado_en),
    actualizado_en: fecha(fila.actualizado_en),
  };
}

// Fila de la consulta del catálogo → tarjeta de `GET /api/catalogo` (E04 US-96 CA16).
// Solo lo que muestra la tarjeta: nunca la descripción ni los datos de contacto o
// la dirección del centro (CA21). `distancia_km` lo calculará US-23; hasta
// entonces, null. `es_favorito` es el de los favoritos del centro (US-25 CA16).
export function aTarjetaCatalogo(fila) {
  return {
    id: fila.id,
    titulo: fila.titulo,
    modalidad: fila.modalidad,
    precio_unitario_centimos: fila.precio_unitario_centimos,
    estado: fila.estado,
    estado_material: fila.estado_material,
    unidades_disponibles: fila.unidades_disponibles,
    foto_principal_url: fila.foto_principal_url ?? null,
    publicado_en: fecha(fila.publicado_en),
    centro: { id: fila.centro_id, nombre: fila.centro_nombre, localidad: fila.centro_localidad },
    distancia_km: null,
    es_favorito: fila.es_favorito === true,
  };
}

// US-25 CA14: errores de PUT /api/favoritos/:anuncio_id.
export const MAXIMO_FAVORITOS = 500;
export function anuncioPropio() {
  return new ApiError(400, 'ANUNCIO_PROPIO', 'No puedes guardar tus propios anuncios.');
}
export function limiteFavoritos() {
  return new ApiError(409, 'LIMITE_FAVORITOS',
    `Has llegado al máximo de ${MAXIMO_FAVORITOS} favoritos. Quita alguno para guardar otro.`);
}

// US-25 CA7: un favorito está disponible si el anuncio se podría pedir
// (`activo` o `reservado` con unidades); `pausado`, `entregado` o sin
// unidades, no. Los retirados no llegan (se borran sus favoritos).
const esDisponible = (fila) => ['activo', 'reservado'].includes(fila.estado) && fila.unidades_disponibles > 0;

const COLUMNAS = `id, centro_id, titulo, descripcion, categoria, deporte,
  unidades_disponibles, estado_material, modalidad, precio_unitario_centimos,
  estado, publicado_en, creado_en, actualizado_en`;

// Clase 23 de PostgreSQL: una restricción (CHECK, UNIQUE, FK) ha rechazado los
// datos. Con los datos ya validados es un fallo del servidor (500), no una caída (503).
const esViolacionDeRestriccion = (error) => typeof error?.code === 'string' && error.code.startsWith('23');

// `urlFoto(ruta)` construye la URL pública de una foto del bucket (US-13 CA17).
export function createAnunciosRepository(database, { urlFoto = () => null } = {}) {
  async function consultar(sql, values) {
    try {
      return await database.query(sql, values);
    } catch (error) {
      console.error(`Error de PostgreSQL en anuncios: ${error?.code ?? 'error desconocido'}`);
      throw databaseUnavailable();
    }
  }

  // Fotos de varios anuncios en una consulta, en su orden: id → [foto].
  async function fotosDe(anuncioIds) {
    const porAnuncio = new Map(anuncioIds.map((id) => [id, []]));
    if (anuncioIds.length === 0) return porAnuncio;
    const { rows } = await consultar(
      `SELECT id, anuncio_id, ruta, orden, es_principal
       FROM public.anuncio_fotos
       WHERE anuncio_id = ANY($1::uuid[])
       ORDER BY anuncio_id, orden`,
      [anuncioIds],
    );
    for (const fila of rows) porAnuncio.get(fila.anuncio_id)?.push(aFoto(fila, urlFoto));
    return porAnuncio;
  }

  return {
    fotosDe,

    // US-24: detalle para el marketplace, sin los datos privados del centro.
    // La ficha del propietario sigue usando obtener y su contrato de E03.
    async obtenerCatalogo(usuarioId, id) {
      if (!esIdDeAnuncio(id)) throw anuncioNoEncontrado();
      const { rows } = await consultar(
        `SELECT a.id, a.titulo, a.descripcion, a.categoria, a.deporte,
                a.estado_material, a.unidades_disponibles, a.modalidad,
                a.precio_unitario_centimos, a.estado, a.publicado_en,
                c.id AS centro_id, c.nombre AS centro_nombre, c.localidad AS centro_localidad,
                valoraciones.media AS valoracion_media, valoraciones.total AS total_valoraciones,
                c.id = yo.id AS es_propio,
                (SELECT p.id FROM public.pedidos p
                 WHERE p.anuncio_id = a.id AND p.comprador_centro_id = yo.id
                   AND p.estado = 'pendiente') AS mi_pedido_pendiente_id,
                EXISTS (SELECT 1 FROM public.favoritos f
                        WHERE f.centro_id = yo.id AND f.anuncio_id = a.id) AS es_favorito,
                CASE
                  WHEN c.latitud IS NULL OR c.longitud IS NULL
                    OR yo.latitud IS NULL OR yo.longitud IS NULL THEN NULL
                  ELSE ROUND((6371 * 2 * asin(sqrt(LEAST(1.0, GREATEST(0.0,
                    power(sin(radians(c.latitud::double precision - yo.latitud::double precision) / 2), 2)
                    + cos(radians(yo.latitud::double precision)) * cos(radians(c.latitud::double precision))
                    * power(sin(radians(c.longitud::double precision - yo.longitud::double precision) / 2), 2)
                  )))))::numeric, 1)::double precision
                END AS distancia_km
         FROM public.anuncios a
         JOIN public.centros c ON c.id = a.centro_id
         JOIN public.centros yo ON yo.usuario_id = $1
         CROSS JOIN LATERAL (
           SELECT ROUND(AVG(v.puntuacion)::numeric, 1)::float8 AS media, count(*)::integer AS total
           FROM public.valoraciones v WHERE v.centro_valorado_id = c.id
         ) valoraciones
         WHERE a.id = $2 AND a.estado IN ('activo', 'reservado') AND a.unidades_disponibles > 0`,
        [usuarioId, id],
      );
      if (rows.length === 0) throw anuncioNoEncontrado();
      const fila = rows[0];
      const porAnuncio = await fotosDe([fila.id]);
      const fotos = porAnuncio.get(fila.id)
        .sort((a, b) => Number(b.es_principal) - Number(a.es_principal) || a.orden - b.orden)
        .map(({ url, orden, es_principal }) => ({ url, orden, es_principal }));
      return {
        id: fila.id,
        titulo: fila.titulo,
        descripcion: fila.descripcion,
        categoria: fila.categoria,
        deporte: fila.deporte,
        estado_material: fila.estado_material,
        unidades_disponibles: fila.unidades_disponibles,
        modalidad: fila.modalidad,
        precio_unitario_centimos: fila.precio_unitario_centimos,
        estado: fila.estado,
        publicado_en: fecha(fila.publicado_en),
        fotos,
        centro: { id: fila.centro_id, nombre: fila.centro_nombre, localidad: fila.centro_localidad,
          valoracion_media: fila.valoracion_media ?? null, total_valoraciones: fila.total_valoraciones ?? 0 },
        distancia_km: fila.distancia_km,
        es_favorito: fila.es_favorito === true, // US-25 CA4 y CA16.
        es_propio: fila.es_propio,
        mi_pedido_pendiente_id: fila.mi_pedido_pendiente_id ?? null,
      };
    },

    // US-13: centro de la sesión, necesario para la ruta de las fotos en Storage
    // antes de crear el anuncio. Una cuenta sin centro no debería existir
    // (US-01 crea los dos juntos).
    async centroDe(usuarioId) {
      const { rows } = await consultar('SELECT id FROM public.centros WHERE usuario_id = $1', [usuarioId]);
      if (rows.length === 0) throw new Error('La cuenta de la sesión no tiene centro.');
      return rows[0].id;
    },

    // US-12 y US-13: crea el anuncio `activo` del centro y sus fotos en una
    // única transacción (CA19, CA20): o se guardan todas las filas o ninguna.
    // Con su modalidad y su precio en céntimos (US-14, CA11).
    // `id` lo genera el servidor antes, porque forma parte de la ruta de las
    // fotos; publicado_en, creado_en y actualizado_en toman la misma hora (now()).
    async crear({ id, centroId, datos, fotos }) {
      try {
        return await database.transaction(async (client) => {
          const { rows } = await client.query(
            `INSERT INTO public.anuncios (
               id, centro_id, titulo, descripcion, categoria, deporte,
               unidades_disponibles, estado_material, modalidad, precio_unitario_centimos,
               estado, publicado_en
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'activo', now())
             RETURNING ${COLUMNAS}`,
            [
              id, centroId, datos.titulo, datos.descripcion, datos.categoria, datos.deporte,
              datos.unidades_disponibles, datos.estado_material,
              datos.modalidad, datos.precio_unitario_centimos ?? null,
            ],
          );
          const { rows: filasFotos } = await client.query(
            `INSERT INTO public.anuncio_fotos (id, anuncio_id, ruta, tipo_mime, bytes, orden, es_principal)
             SELECT f.id, $1, f.ruta, f.tipo_mime, f.bytes, f.orden, f.es_principal
             FROM unnest($2::uuid[], $3::text[], $4::text[], $5::integer[], $6::smallint[], $7::boolean[])
               AS f(id, ruta, tipo_mime, bytes, orden, es_principal)
             RETURNING id, ruta, orden, es_principal`,
            [
              id,
              fotos.map((foto) => foto.id),
              fotos.map((foto) => foto.ruta),
              fotos.map((foto) => foto.tipo_mime),
              fotos.map((foto) => foto.bytes),
              fotos.map((foto) => foto.orden),
              fotos.map((foto) => foto.es_principal),
            ],
          );
          filasFotos.sort((a, b) => a.orden - b.orden);
          return aAnuncio(rows[0], filasFotos.map((fila) => aFoto(fila, urlFoto)));
        });
      } catch (error) {
        console.error(`No se pudo crear el anuncio: ${error?.code ?? 'error desconocido'}`);
        if (esViolacionDeRestriccion(error)) throw errorInterno();
        throw databaseUnavailable();
      }
    },

    // US-12 (CA20, CA24): solo los anuncios del centro de la sesión que no están
    // retirados, con sus fotos en orden (US-13).
    async obtener(usuarioId, id) {
      if (typeof id !== 'string' || !UUID.test(id)) throw anuncioNoEncontrado();
      const { rows } = await consultar(
        `SELECT a.id, a.centro_id, a.titulo, a.descripcion, a.categoria, a.deporte,
                a.unidades_disponibles, a.estado_material,
                a.modalidad, a.precio_unitario_centimos, a.estado,
                a.publicado_en, a.creado_en, a.actualizado_en
         FROM public.anuncios a
         JOIN public.centros c ON c.id = a.centro_id
         WHERE a.id = $2 AND c.usuario_id = $1 AND a.estado <> 'retirado'`,
        [usuarioId, id],
      );
      if (rows.length === 0) throw anuncioNoEncontrado();
      const fotos = await fotosDe([rows[0].id]);
      return aAnuncio(rows[0], fotos.get(rows[0].id));
    },

    // US-15 (CA15, CA17, CA20): antes de subir las fotos nuevas, comprueba que
    // el anuncio es del centro de la sesión y se puede editar, y devuelve su
    // centro (para la ruta de las fotos) y los ids de sus fotos actuales.
    async paraEditar(usuarioId, id) {
      if (!esIdDeAnuncio(id)) throw anuncioNoEncontrado();
      const { rows } = await consultar(
        `SELECT a.centro_id, a.estado,
                COALESCE(array_agg(f.id) FILTER (WHERE f.id IS NOT NULL), '{}') AS foto_ids
         FROM public.anuncios a
         JOIN public.centros c ON c.id = a.centro_id
         LEFT JOIN public.anuncio_fotos f ON f.anuncio_id = a.id
         WHERE a.id = $2 AND c.usuario_id = $1 AND a.estado <> 'retirado'
         GROUP BY a.id`,
        [usuarioId, id],
      );
      if (rows.length === 0) throw anuncioNoEncontrado();
      if (rows[0].estado === 'entregado') throw anuncioNoEditable();
      return { centroId: rows[0].centro_id, fotoIds: rows[0].foto_ids };
    },

    // US-15 (CA7-CA9, CA12-CA17, CA19, CA20): sustituye los datos (con la
    // modalidad y el precio de US-14) y las fotos del anuncio en una transacción, sin tocar `estado` ni `publicado_en` y
    // renovando `actualizado_en` aunque no cambie nada. `fotos` es la lista
    // final en orden: las conservadas solo llevan `id`, `orden` y
    // `es_principal`; las nuevas, además, `ruta`, `tipo_mime` y `bytes`.
    // El anuncio se bloquea (FOR UPDATE) y se vuelve a comprobar dentro de la
    // transacción, por si otra persona lo ha entregado o ha cambiado sus fotos
    // desde paraEditar. Las fotos se borran y se vuelven a insertar con el mismo
    // id, ruta y creado_en: así el orden y la principal cambian sin chocar con
    // las restricciones UNIQUE. Devuelve el anuncio y las rutas de las fotos
    // quitadas, que se borran de Storage después de confirmar (CA16).
    async editar(usuarioId, id, { datos, fotos }) {
      if (!esIdDeAnuncio(id)) throw anuncioNoEncontrado();
      try {
        return await database.transaction(async (client) => {
          const { rows: actual } = await client.query(
            `SELECT a.estado
             FROM public.anuncios a
             JOIN public.centros c ON c.id = a.centro_id
             WHERE a.id = $2 AND c.usuario_id = $1 AND a.estado <> 'retirado'
             FOR UPDATE OF a`,
            [usuarioId, id],
          );
          if (actual.length === 0) throw anuncioNoEncontrado();
          if (actual[0].estado === 'entregado') throw anuncioNoEditable();

          const { rows } = await client.query(
            `UPDATE public.anuncios
             SET titulo = $2, descripcion = $3, categoria = $4, deporte = $5,
                 unidades_disponibles = $6, estado_material = $7,
                 modalidad = $8, precio_unitario_centimos = $9, actualizado_en = now()
             WHERE id = $1
             RETURNING ${COLUMNAS}`,
            [
              id, datos.titulo, datos.descripcion, datos.categoria, datos.deporte,
              datos.unidades_disponibles, datos.estado_material,
              datos.modalidad, datos.precio_unitario_centimos,
            ],
          );

          const { rows: anteriores } = await client.query(
            `DELETE FROM public.anuncio_fotos WHERE anuncio_id = $1
             RETURNING id, ruta, tipo_mime, bytes, creado_en`,
            [id],
          );
          const porId = new Map(anteriores.map((fila) => [fila.id, fila]));
          const finales = fotos.map((foto) => {
            if (foto.ruta) return { ...foto, creado_en: null };
            const anterior = porId.get(foto.id);
            if (!anterior) throw fotosNoPertenecen();
            return { ...anterior, orden: foto.orden, es_principal: foto.es_principal };
          });
          const conservadas = new Set(finales.map((foto) => foto.id));

          const { rows: filasFotos } = await client.query(
            `INSERT INTO public.anuncio_fotos (id, anuncio_id, ruta, tipo_mime, bytes, orden, es_principal, creado_en)
             SELECT f.id, $1, f.ruta, f.tipo_mime, f.bytes, f.orden, f.es_principal, COALESCE(f.creado_en, now())
             FROM unnest($2::uuid[], $3::text[], $4::text[], $5::integer[], $6::smallint[], $7::boolean[], $8::timestamptz[])
               AS f(id, ruta, tipo_mime, bytes, orden, es_principal, creado_en)
             RETURNING id, ruta, orden, es_principal`,
            [
              id,
              finales.map((foto) => foto.id),
              finales.map((foto) => foto.ruta),
              finales.map((foto) => foto.tipo_mime),
              finales.map((foto) => foto.bytes),
              finales.map((foto) => foto.orden),
              finales.map((foto) => foto.es_principal),
              finales.map((foto) => foto.creado_en),
            ],
          );
          filasFotos.sort((a, b) => a.orden - b.orden);
          return {
            anuncio: aAnuncio(rows[0], filasFotos.map((fila) => aFoto(fila, urlFoto))),
            rutasQuitadas: anteriores.filter((fila) => !conservadas.has(fila.id)).map((fila) => fila.ruta),
          };
        });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        console.error(`No se pudo editar el anuncio: ${error?.code ?? 'error desconocido'}`);
        if (esViolacionDeRestriccion(error)) throw errorInterno();
        throw databaseUnavailable();
      }
    },

    // E03 «Estados del anuncio y transiciones» (US-16; después US-17 y US-70).
    // Cambia el estado en un único UPDATE que solo actúa si el estado actual está
    // en `desde`: con dos peticiones a la vez, la segunda ya no lo encuentra y
    // recibe 409 (US-16 CA10). Renueva actualizado_en y no toca ningún otro dato
    // ni publicado_en (US-16 CA5). entregado_en y retirado_en solo tienen valor
    // en su estado, como exigen los CHECK de la tabla.
    async transicionar(usuarioId, id, { desde, hacia }) {
      if (typeof id !== 'string' || !UUID.test(id)) throw anuncioNoEncontrado();
      const centro = 'SELECT c.id FROM public.centros c WHERE c.usuario_id = $1';
      const { rows } = await consultar(
        `UPDATE public.anuncios
         SET estado = $3::text,
             actualizado_en = now(),
             entregado_en = CASE WHEN $3::text = 'entregado' THEN now() END,
             retirado_en = CASE WHEN $3::text = 'retirado' THEN now() END
         WHERE id = $2 AND centro_id = (${centro}) AND estado = ANY($4::text[])
         RETURNING ${COLUMNAS}`,
        [usuarioId, id, hacia, [...desde]],
      );
      if (rows.length > 0) {
        const fotos = await fotosDe([rows[0].id]);
        return aAnuncio(rows[0], fotos.get(rows[0].id));
      }

      // No ha cambiado nada: o no es un anuncio visible del centro (404, como en
      // «Propiedad») o su estado no permite la acción (409 con el estado actual).
      const { rows: [actual] } = await consultar(
        `SELECT estado FROM public.anuncios
         WHERE id = $2 AND centro_id = (${centro}) AND estado <> 'retirado'`,
        [usuarioId, id],
      );
      if (!actual) throw anuncioNoEncontrado();
      throw transicionNoPermitida(actual.estado);
    },

    // US-18 (CA3, CA4, CA10, CA14): anuncios del centro de la sesión salvo los
    // retirados, del último modificado al más antiguo (a igualdad, id
    // descendente). Si se pide una página mayor que la última, se devuelve la
    // última, con su número en `pagina`.
    async listarMios(usuarioId, { pagina, porPagina }) {
      const centro = 'SELECT c.id FROM public.centros c WHERE c.usuario_id = $1';
      const { rows: [{ total }] } = await consultar(
        `SELECT count(*)::integer AS total
         FROM public.anuncios a
         WHERE a.centro_id = (${centro}) AND a.estado <> 'retirado'`,
        [usuarioId],
      );
      const ultima = Math.max(1, Math.ceil(total / porPagina));
      const paginaServida = Math.min(pagina, ultima);

      const { rows } = await consultar(
        `SELECT a.id, a.titulo, a.categoria, a.deporte, a.unidades_disponibles,
                a.modalidad, a.precio_unitario_centimos, a.estado, a.publicado_en, a.actualizado_en,
                (SELECT count(*)::integer FROM public.conversaciones cv
                 WHERE cv.anuncio_id = a.id AND cv.centro_vendedor_id = a.centro_id) AS num_conversaciones,
                (SELECT count(*)::integer FROM public.conversaciones cv
                 WHERE cv.anuncio_id = a.id AND cv.centro_vendedor_id = a.centro_id
                   AND EXISTS (SELECT 1 FROM public.mensajes m
                     WHERE m.conversacion_id = cv.id AND m.centro_autor_id = cv.centro_comprador_id
                       AND (cv.leida_hasta_vendedor IS NULL OR m.creado_en > cv.leida_hasta_vendedor))
                ) AS conversaciones_sin_leer
         FROM public.anuncios a
         WHERE a.centro_id = (${centro}) AND a.estado <> 'retirado'
         ORDER BY a.actualizado_en DESC, a.id DESC
         LIMIT $2 OFFSET $3`,
        [usuarioId, porPagina, (paginaServida - 1) * porPagina],
      );
      const fotos = await fotosDe(rows.map((fila) => fila.id));
      const principal = (id) => fotos.get(id).find((foto) => foto.es_principal)?.url ?? null;
      return {
        anuncios: rows.map((fila) => aResumen({ ...fila, foto_principal_url: principal(fila.id) })),
        total,
        pagina: paginaServida,
        por_pagina: porPagina,
      };
    },

    // E04 US-96: catálogo de anuncios de otros centros (CA4-CA7, CA16-CA20, CA24).
    // Solo `activo` y `reservado` con unidades, nunca los del centro de la sesión.
    // Orden: publicado_en descendente y, a igual fecha, id ascendente, para que
    // las páginas no se solapen (CA5); lo sirve el índice de T21-1 (CA22).
    // Una página mayor que la última responde vacía con el total real (CA18).
    // Filtros de US-22, US-73 y US-74: distintos se combinan con Y y los
    // estados de material, con O. Las donaciones cuentan como 0 € (US-73 CA7).
    async listarCatalogo(usuarioId, {
      pagina, q, categoria, deporte, estado_material: estadosMaterial, precio_min: precioMin,
      precio_max: precioMax, modalidad,
    }) {
      const filtros = [
        "a.estado IN ('activo', 'reservado') AND a.unidades_disponibles > 0",
        'a.centro_id IS DISTINCT FROM (SELECT c.id FROM public.centros c WHERE c.usuario_id = $1)',
      ];
      const valores = [usuarioId];
      const ligar = (valor) => {
        valores.push(valor);
        return `$${valores.length}`;
      };
      if (categoria) filtros.push(`a.categoria = ${ligar(categoria)}`);
      if (deporte) filtros.push(`a.deporte = ${ligar(deporte)}`);
      if (estadosMaterial) filtros.push(`a.estado_material = ANY(${ligar(estadosMaterial)}::text[])`);
      const precio = 'COALESCE(a.precio_unitario_centimos, 0)';
      if (precioMin !== undefined) filtros.push(`${precio} >= ${ligar(precioMin * 100)}`);
      if (precioMax !== undefined) filtros.push(`${precio} <= ${ligar(precioMax * 100)}`);
      if (modalidad) filtros.push(`a.modalidad = ${ligar(modalidad)}`);
      for (const palabra of q ? q.split(' ') : []) {
        valores.push(palabra);
        const termino = `NULLIF(public.normalizar_busqueda_catalogo($${valores.length}), '')`;
        // Escapar después de transliterar. Con ! como escape, la barra inversa
        // se busca literalmente igual que %, _ y el propio signo !.
        const literal = `replace(replace(replace(${termino}, '!', '!!'), '%', '!%'), '_', '!_')`;
        filtros.push(`a.busqueda_catalogo LIKE ('%' || ${literal} || '%') ESCAPE '!'`);
      }
      const visibles = filtros.join('\n           AND ');
      const { rows: [{ total }] } = await consultar(
        `SELECT count(*)::integer AS total
         FROM public.anuncios a
         WHERE ${visibles}`,
        valores,
      );

      const { rows } = await consultar(
        `SELECT a.id, a.titulo, a.modalidad, a.precio_unitario_centimos, a.estado,
                a.estado_material, a.unidades_disponibles, a.publicado_en,
                a.centro_id, cv.nombre AS centro_nombre, cv.localidad AS centro_localidad,
                f.anuncio_id IS NOT NULL AS es_favorito
         FROM public.anuncios a
         JOIN public.centros cv ON cv.id = a.centro_id
         LEFT JOIN public.centros yo ON yo.usuario_id = $1
         LEFT JOIN public.favoritos f ON f.centro_id = yo.id AND f.anuncio_id = a.id
         WHERE ${visibles}
         ORDER BY a.publicado_en DESC, a.id ASC
         LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`,
        [...valores, POR_PAGINA_CATALOGO, (pagina - 1) * POR_PAGINA_CATALOGO],
      );
      const fotos = await fotosDe(rows.map((fila) => fila.id));
      const principal = (id) => fotos.get(id).find((foto) => foto.es_principal)?.url ?? null;
      return {
        anuncios: rows.map((fila) => aTarjetaCatalogo({ ...fila, foto_principal_url: principal(fila.id) })),
        pagina,
        por_pagina: POR_PAGINA_CATALOGO,
        total,
        total_paginas: Math.ceil(total / POR_PAGINA_CATALOGO),
      };
    },

    // US-10 (CA6, CA12, CA15, CA17): anuncios visibles en el perfil de un
    // centro, solo `activo` y `reservado`, del último publicado al más antiguo
    // (a igualdad, id descendente). Una página sin resultados devuelve la
    // lista vacía con la página pedida. Nunca pausados, entregados ni
    // retirados, tampoco al consultar el propio centro.
    async listarDeCentro(centroId, { pagina, porPagina }) {
      const visibles = `a.centro_id = $1 AND a.estado IN ('activo', 'reservado')`;
      const { rows: [{ total }] } = await consultar(
        `SELECT count(*)::integer AS total FROM public.anuncios a WHERE ${visibles}`,
        [centroId],
      );
      const { rows } = await consultar(
        `SELECT a.id, a.titulo, a.categoria, a.deporte, a.unidades_disponibles,
                a.modalidad, a.precio_unitario_centimos, a.estado, a.publicado_en, a.actualizado_en
         FROM public.anuncios a
         WHERE ${visibles}
         ORDER BY a.publicado_en DESC NULLS LAST, a.id DESC
         LIMIT $2 OFFSET $3`,
        [centroId, porPagina, (pagina - 1) * porPagina],
      );
      const fotos = await fotosDe(rows.map((fila) => fila.id));
      const principal = (id) => fotos.get(id).find((foto) => foto.es_principal)?.url ?? null;
      return {
        anuncios: rows.map((fila) => aResumen({ ...fila, foto_principal_url: principal(fila.id) })),
        pagina,
        total,
      };
    },

    // US-25 CA13, CA14 y CA11: guarda el anuncio en los favoritos del centro de
    // la sesión. Solo anuncios visibles en el catálogo (404 si no) y de otro
    // centro (400). Guardar uno que ya está no cambia nada ni cuenta para el
    // máximo. El centro se bloquea (FOR UPDATE) para que dos peticiones a la
    // vez no pasen del máximo de 500.
    async guardarFavorito(usuarioId, anuncioId) {
      if (!esIdDeAnuncio(anuncioId)) throw anuncioNoEncontrado();
      try {
        await database.transaction(async (client) => {
          const { rows: [yo] } = await client.query(
            'SELECT id FROM public.centros WHERE usuario_id = $1 FOR UPDATE',
            [usuarioId],
          );
          if (!yo) throw new Error('La cuenta de la sesión no tiene centro.');
          const { rows: [anuncio] } = await client.query(
            `SELECT a.centro_id,
                    EXISTS (SELECT 1 FROM public.favoritos f
                            WHERE f.centro_id = $1 AND f.anuncio_id = a.id) AS es_favorito,
                    (SELECT count(*)::integer FROM public.favoritos f WHERE f.centro_id = $1) AS total
             FROM public.anuncios a
             WHERE a.id = $2 AND a.estado IN ('activo', 'reservado') AND a.unidades_disponibles > 0`,
            [yo.id, anuncioId],
          );
          if (!anuncio) throw anuncioNoEncontrado();
          if (anuncio.centro_id === yo.id) throw anuncioPropio();
          if (anuncio.es_favorito) return;
          if (anuncio.total >= MAXIMO_FAVORITOS) throw limiteFavoritos();
          await client.query(
            `INSERT INTO public.favoritos (centro_id, anuncio_id) VALUES ($1, $2)
             ON CONFLICT (centro_id, anuncio_id) DO NOTHING`,
            [yo.id, anuncioId],
          );
        });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        console.error(`No se pudo guardar el favorito: ${error?.code ?? 'error desconocido'}`);
        if (esViolacionDeRestriccion(error)) throw errorInterno();
        throw databaseUnavailable();
      }
    },

    // US-25 CA13 y CA18: quita el anuncio de los favoritos del centro de la
    // sesión; también responde bien si no estaba (o el id no es de un anuncio).
    async quitarFavorito(usuarioId, anuncioId) {
      if (!esIdDeAnuncio(anuncioId)) return;
      await consultar(
        `DELETE FROM public.favoritos
         WHERE anuncio_id = $2
           AND centro_id = (SELECT c.id FROM public.centros c WHERE c.usuario_id = $1)`,
        [usuarioId, anuncioId],
      );
    },

    // US-25 CA6, CA7, CA15 y CA18: favoritos del centro de la sesión, del
    // guardado más reciente al más antiguo, 20 por página, con la tarjeta del
    // catálogo y `disponible`. Nunca los retirados. Una página mayor que la
    // última responde vacía con el total real, como el catálogo.
    async listarFavoritos(usuarioId, { pagina }) {
      const visibles = `f.centro_id = (SELECT c.id FROM public.centros c WHERE c.usuario_id = $1)
           AND a.estado <> 'retirado'`;
      const { rows: [{ total }] } = await consultar(
        `SELECT count(*)::integer AS total
         FROM public.favoritos f
         JOIN public.anuncios a ON a.id = f.anuncio_id
         WHERE ${visibles}`,
        [usuarioId],
      );
      const { rows } = await consultar(
        `SELECT a.id, a.titulo, a.modalidad, a.precio_unitario_centimos, a.estado,
                a.estado_material, a.unidades_disponibles, a.publicado_en,
                a.centro_id, cv.nombre AS centro_nombre, cv.localidad AS centro_localidad
         FROM public.favoritos f
         JOIN public.anuncios a ON a.id = f.anuncio_id
         JOIN public.centros cv ON cv.id = a.centro_id
         WHERE ${visibles}
         ORDER BY f.creado_en DESC, a.id ASC
         LIMIT $2 OFFSET $3`,
        [usuarioId, POR_PAGINA_CATALOGO, (pagina - 1) * POR_PAGINA_CATALOGO],
      );
      const fotos = await fotosDe(rows.map((fila) => fila.id));
      const principal = (id) => fotos.get(id).find((foto) => foto.es_principal)?.url ?? null;
      return {
        anuncios: rows.map((fila) => ({
          ...aTarjetaCatalogo({ ...fila, foto_principal_url: principal(fila.id), es_favorito: true }),
          disponible: esDisponible(fila),
        })),
        pagina,
        por_pagina: POR_PAGINA_CATALOGO,
        total,
        total_paginas: Math.ceil(total / POR_PAGINA_CATALOGO),
      };
    },
  };
}
