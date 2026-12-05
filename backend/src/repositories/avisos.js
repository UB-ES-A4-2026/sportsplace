import { ApiError } from '../errors.js';
import { aAviso, COLUMNAS_AVISO } from '../services/avisos.js';
import { databaseUnavailable } from './centros.js';

// E09 · US-116 (T116-1): avisos del centro de la sesión (tabla de
// 20261203120000_crear_avisos.sql). Solo accede la API; los avisos los crean
// las otras historias con crearAviso (services/avisos.js).

// CA15: un aviso de otro centro responde igual que uno inexistente.
export function avisoNoEncontrado() {
  return new ApiError(404, 'NO_ENCONTRADO', 'Aviso no encontrado.');
}

// Centro de la sesión. Una cuenta sin centro no debería existir (US-01 crea los
// dos juntos); se trata como fallo interno.
const CENTRO = '(SELECT id FROM public.centros WHERE usuario_id = $1)';

export function createAvisosRepository(database) {
  // Los ApiError pasan tal cual; cualquier fallo de PostgreSQL es un 503.
  async function ejecutar(descripcion, operacion) {
    try {
      return await operacion();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      console.error(`No se pudo ${descripcion}: ${error?.code ?? 'error desconocido'}`);
      throw databaseUnavailable();
    }
  }

  return {
    // CA13: avisos sin leer del centro (la insignia de la campana).
    contador(usuarioId) {
      return ejecutar('contar los avisos', async () => {
        const { rows: [{ no_leidos: noLeidos }] } = await database.query(
          `SELECT count(*)::integer AS no_leidos FROM public.avisos
           WHERE centro_id = ${CENTRO} AND leido_en IS NULL`,
          [usuarioId],
        );
        return { no_leidos: noLeidos };
      });
    },

    // CA14: una página de avisos, de más nuevo a más antiguo (el id desempata los
    // del mismo instante). `total` cuenta los de la pestaña pedida y `no_leidos`,
    // siempre todos los sin leer. Una página después de la última sale vacía.
    listar(usuarioId, { pagina, limite, soloNoLeidos }) {
      return ejecutar('listar los avisos', async () => {
        const filtro = soloNoLeidos ? 'AND leido_en IS NULL' : '';
        const { rows } = await database.query(
          `SELECT ${COLUMNAS_AVISO} FROM public.avisos
           WHERE centro_id = ${CENTRO} ${filtro}
           ORDER BY creado_en DESC, id DESC
           LIMIT $2 OFFSET $3`,
          [usuarioId, limite, (pagina - 1) * limite],
        );
        const { rows: [cuentas] } = await database.query(
          `SELECT count(*) FILTER (WHERE TRUE ${filtro})::integer AS total,
                  count(*) FILTER (WHERE leido_en IS NULL)::integer AS no_leidos
           FROM public.avisos WHERE centro_id = ${CENTRO}`,
          [usuarioId],
        );
        return { avisos: rows.map(aAviso), pagina, total: cuentas.total, no_leidos: cuentas.no_leidos };
      });
    },

    // CA15: marca un aviso del centro como leído. Es idempotente: si ya estaba
    // leído, conserva su `leido_en`.
    leer(usuarioId, avisoId) {
      return ejecutar('marcar el aviso como leído', async () => {
        const { rows } = await database.query(
          `UPDATE public.avisos SET leido_en = COALESCE(leido_en, now())
           WHERE id = $2 AND centro_id = ${CENTRO}
           RETURNING ${COLUMNAS_AVISO}`,
          [usuarioId, avisoId],
        );
        if (rows.length === 0) throw avisoNoEncontrado();
        return { aviso: aAviso(rows[0]) };
      });
    },

    // CA16 y CA9: marca como leídos los avisos sin leer creados hasta este
    // momento; uno que se cree durante la petición no entra.
    leerTodos(usuarioId) {
      return ejecutar('marcar los avisos como leídos', async () => {
        const { rowCount } = await database.query(
          `UPDATE public.avisos SET leido_en = now()
           WHERE centro_id = ${CENTRO} AND leido_en IS NULL AND creado_en <= now()`,
          [usuarioId],
        );
        return { marcados: rowCount };
      });
    },
  };
}
