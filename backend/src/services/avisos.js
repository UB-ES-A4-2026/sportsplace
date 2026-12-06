// E09 · US-116 (T116-1): servicio interno crearAviso (CA19), que usan las
// historias que generan avisos (US-47 y US-83 en el Sprint 3). Se llama con el
// cliente de la transacción de la acción que lo provoca: si la acción falla,
// el aviso no existe (US-47 CA7, US-83 CA5). El email (US-117) no entra.

// CA10: lista cerrada del Sprint 3, la misma que el CHECK avisos_tipo_valido
// de 20261207090000_crear_avisos.sql.
export const TIPOS_AVISO = Object.freeze([
  'mensaje_nuevo',
  'pedido_nuevo',
  'pedido_aceptado',
  'pedido_rechazado',
  'pedido_rechazado_sin_unidades',
  'pedido_cancelado',
  'pedido_recibido',
]);

export const TEXTO_AVISO_MAXIMO = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENLACE_INTERNO = /^\/([^/]|$)/;

// Un aviso mal construido es un fallo de programación de la historia que lo
// genera, no un error del usuario: se lanza un Error normal (500) antes de
// tocar la base de datos.
function comprobar({ centro_id: centroId, tipo, texto, enlace, referencia_id: referenciaId }) {
  if (typeof centroId !== 'string' || !UUID.test(centroId)) throw new Error('crearAviso: centro_id no es un UUID.');
  if (!TIPOS_AVISO.includes(tipo)) throw new Error(`crearAviso: tipo «${tipo}» fuera de la lista.`);
  if (typeof texto !== 'string' || texto.trim() === '' || [...texto].length > TEXTO_AVISO_MAXIMO) {
    throw new Error(`crearAviso: el texto tiene que tener de 1 a ${TEXTO_AVISO_MAXIMO} caracteres.`);
  }
  if (typeof enlace !== 'string' || !ENLACE_INTERNO.test(enlace)) {
    throw new Error('crearAviso: el enlace tiene que ser una ruta interna que empiece por «/».');
  }
  if (referenciaId !== null && referenciaId !== undefined && !(typeof referenciaId === 'string' && UUID.test(referenciaId))) {
    throw new Error('crearAviso: referencia_id no es un UUID.');
  }
}

// Fila → objeto `aviso` de la API (CA14 y CA15).
export function aAviso(fila) {
  return {
    id: fila.id,
    tipo: fila.tipo,
    texto: fila.texto,
    enlace: fila.enlace,
    leido: fila.leido_en !== null && fila.leido_en !== undefined,
    creado_en: new Date(fila.creado_en).toISOString(),
  };
}

export const COLUMNAS_AVISO = 'id, tipo, texto, enlace, leido_en, creado_en';

// `cliente` es el de la transacción (database.transaction). `autor_centro_id`,
// opcional, es el centro que hace la acción: CA11, un centro nunca recibe avisos
// de lo que hace él mismo, así que entonces no se crea nada y devuelve null.
export async function crearAviso(cliente, aviso) {
  comprobar(aviso);
  if (aviso.autor_centro_id && aviso.autor_centro_id === aviso.centro_id) return null;
  const { rows } = await cliente.query(
    `INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${COLUMNAS_AVISO}`,
    [aviso.centro_id, aviso.tipo, aviso.texto, aviso.enlace, aviso.referencia_id ?? null],
  );
  return aAviso(rows[0]);
}
