import { ApiError } from '../errors.js';
import { createValoracionesCentroRepository } from './valoraciones-centro.js';

const UNIQUE_VIOLATION = '23505';

// US-07: columnas que devuelven GET y PATCH /api/centros/mio (CA17). US-68 añade
// provincia y coordenadas (CA13); NUMERIC se devuelve como número, no como texto.
const PERFIL = `id, nombre, email, localidad, direccion, codigo_postal, telefono,
  descripcion, email_contacto, web, creado_en,
  provincia, latitud::float8 AS latitud, longitud::float8 AS longitud`;
const EDITABLES = ['nombre', 'descripcion', 'telefono', 'email_contacto', 'web'];
// US-10 (CA11, CA14): proyección cerrada del perfil que ven los demás centros.
// Nunca el email de acceso, usuario_id, la dirección, el código postal, las
// coordenadas ni los datos de privacidad o confirmación.
const PUBLICO = `c.id, c.nombre, c.localidad, c.provincia, c.descripcion, c.telefono,
  c.email_contacto, c.web, c.creado_en`;

export function emailAlreadyRegistered() {
  return new ApiError(409, 'EMAIL_YA_REGISTRADO', 'Ya existe una cuenta con este email.');
}

export function databaseUnavailable() {
  return new ApiError(503, 'BASE_DATOS_NO_DISPONIBLE', 'No se ha podido guardar la información. Inténtalo más tarde.');
}

export function codigoPostalDesconocido() {
  return new ApiError(400, 'CODIGO_POSTAL_DESCONOCIDO', 'No conocemos este código postal. Revísalo.', {
    codigo_postal: 'No conocemos este código postal. Revísalo.',
  });
}

export function createCentrosRepository(database) {
  return {
    valoraciones: createValoracionesCentroRepository(database).listar,
    // US-01: crea el centro y su cuenta en la misma transacción. Si la cuenta
    // no se puede crear, el centro no se guarda; el índice único del email
    // impide dos altas simultáneas con el mismo email. Si el código postal está
    // en codigos_postales, copia también provincia y coordenadas (US-68, CA7).
    async registrar(centro, crearCuenta) {
      try {
        return await database.transaction(async (client) => {
          const { rows } = await client.query(
            `INSERT INTO public.centros (
               nombre, email, localidad, direccion, codigo_postal, telefono,
               provincia, latitud, longitud,
               politica_privacidad_aceptada, politica_privacidad_aceptada_en
             )
             SELECT $1, $2, $3, $4, $5, $6, cp.provincia, cp.latitud, cp.longitud, TRUE, now()
             FROM (SELECT 1) AS fila
             LEFT JOIN public.codigos_postales cp ON cp.codigo_postal = $5
             RETURNING id`,
            [centro.nombre, centro.email, centro.localidad, centro.direccion, centro.codigo_postal, centro.telefono],
          );
          const usuario = await crearCuenta();
          await client.query('UPDATE public.centros SET usuario_id = $1 WHERE id = $2', [usuario.id, rows[0].id]);
          return usuario;
        });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (error?.code === UNIQUE_VIOLATION) throw emailAlreadyRegistered();
        console.error(`No se pudo registrar el centro: ${error?.code ?? 'error desconocido'}`);
        throw databaseUnavailable();
      }
    },

    // US-04 CA15 (#152): ¿la cuenta de este email existe y tiene el email
    // confirmado? Se consulta auth.users, la fuente de verdad de Supabase Auth,
    // y no la copia de centros: así también sirve para los miembros de US-84,
    // que no tienen fila en centros. `email` llega normalizado (minúsculas).
    async cuentaConfirmada(email) {
      try {
        const { rows } = await database.query(
          `SELECT email_confirmed_at IS NOT NULL AS confirmada
           FROM auth.users
           WHERE lower(email) = $1
           LIMIT 1`,
          [email],
        );
        return rows[0]?.confirmada === true;
      } catch (error) {
        console.error(`No se pudo comprobar la cuenta: ${error?.code ?? 'error desconocido'}`);
        throw databaseUnavailable();
      }
    },

    // US-02: copia en centros la fecha de confirmación de la cuenta.
    async marcarEmailConfirmado(usuarioId, confirmadoEn) {
      await database.query(
        `UPDATE public.centros SET email_confirmado_en = $2
         WHERE usuario_id = $1 AND email_confirmado_en IS NULL`,
        [usuarioId, confirmadoEn],
      );
    },

    // US-07: centro al que pertenece el usuario, o null si no tiene ninguno.
    // En este sprint es el de centros.usuario_id; US-84 lo amplía a miembros.
    async centroDelUsuario(usuarioId) {
      try {
        const { rows } = await database.query(
          `SELECT ${PERFIL} FROM public.centros WHERE usuario_id = $1`,
          [usuarioId],
        );
        return rows[0] ?? null;
      } catch (error) {
        console.error(`No se pudo leer el centro: ${error?.code ?? 'error desconocido'}`);
        throw databaseUnavailable();
      }
    },

    // US-10 (CA11, CA13): perfil público del centro `id` con `es_mio` (si es el
    // de la sesión), o null si no existe. El id ya llega validado como UUID.
    async perfilPublico(id, usuarioId) {
      try {
        const { rows } = await database.query(
          `SELECT ${PUBLICO}, (c.usuario_id IS NOT DISTINCT FROM $2::uuid) AS es_mio
           FROM public.centros c
           WHERE c.id = $1`,
          [id, usuarioId],
        );
        return rows[0] ?? null;
      } catch (error) {
        console.error(`No se pudo leer el perfil del centro: ${error?.code ?? 'error desconocido'}`);
        throw databaseUnavailable();
      }
    },

    // US-07: guarda los campos recibidos (ya validados) y siempre actualiza
    // actualizado_en (CA21). Los que no llegan no cambian.
    async actualizarPerfil(usuarioId, cambios) {
      const campos = EDITABLES.filter((campo) => campo in cambios);
      const asignaciones = campos.map((campo, indice) => `${campo} = $${indice + 2}`);
      try {
        const { rows } = await database.query(
          `UPDATE public.centros SET ${[...asignaciones, 'actualizado_en = now()'].join(', ')}
           WHERE usuario_id = $1
           RETURNING ${PERFIL}`,
          [usuarioId, ...campos.map((campo) => cambios[campo])],
        );
        return rows[0] ?? null;
      } catch (error) {
        console.error(`No se pudo actualizar el perfil del centro: ${error?.code ?? 'error desconocido'}`);
        throw databaseUnavailable();
      }
    },

    // US-68 (CA7, CA8, CA18, CA19): guarda la ubicación ya validada y copia
    // provincia, latitud y longitud del código postal en la misma sentencia.
    // Si el código no está en codigos_postales no se cambia nada (CA5).
    async actualizarUbicacion(usuarioId, { direccion, codigo_postal: codigoPostal, localidad }) {
      let rows;
      try {
        ({ rows } = await database.query(
          `WITH cp AS (
             SELECT provincia AS cp_provincia, latitud AS cp_latitud, longitud AS cp_longitud
             FROM public.codigos_postales WHERE codigo_postal = $3
           ), actualizado AS (
             UPDATE public.centros
             SET direccion = $2, codigo_postal = $3, localidad = $4,
                 provincia = cp_provincia, latitud = cp_latitud, longitud = cp_longitud,
                 actualizado_en = now()
             FROM cp
             WHERE usuario_id = $1
             RETURNING ${PERFIL}
           )
           SELECT EXISTS (SELECT 1 FROM cp) AS codigo_conocido, actualizado.*
           FROM (SELECT 1) AS fila LEFT JOIN actualizado ON TRUE`,
          [usuarioId, direccion, codigoPostal, localidad],
        ));
      } catch (error) {
        console.error(`No se pudo guardar la ubicación del centro: ${error?.code ?? 'error desconocido'}`);
        throw databaseUnavailable();
      }
      const { codigo_conocido: codigoConocido, ...centro } = rows[0] ?? {};
      if (!codigoConocido) throw codigoPostalDesconocido();
      return centro.id ? centro : null;
    },
  };
}
