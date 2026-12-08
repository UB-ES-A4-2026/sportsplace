import { crearAviso } from './avisos.js';

// US-47 CA2-CA4: caracteres Unicode; los datos se copian al crear/actualizar el aviso.
export function textoAvisoMensaje(remitente, titulo, contador) {
  const caracteres = [...titulo];
  const corto = caracteres.length > 60 ? `${caracteres.slice(0, 57).join('')}…` : titulo;
  return contador === 1 ? `${remitente} te ha escrito sobre «${corto}».`
    : `${remitente} te ha enviado ${contador} mensajes sobre «${corto}».`;
}

// La misma clave ordena envios y aperturas de una conversacion. Es un bloqueo
// de PostgreSQL, compartido por todas las instancias y liberado con la transaccion.
export async function bloquearAvisosConversacion(cliente, conversacionId, centroId) {
  await cliente.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('avisos:mensaje:' || $1::text || ':' || $2::text, 0))",
    [conversacionId, centroId],
  );
}

// CA1, CA3, CA5 y CA7: usar siempre el cliente de la transaccion del mensaje.
export async function avisarMensaje(cliente, { conversacionId, centroAutorId, centroDestinatarioId, titulo }) {
  if (centroAutorId === centroDestinatarioId) return;
  await bloquearAvisosConversacion(cliente, conversacionId, centroDestinatarioId);
  const { rows: [centro] } = await cliente.query('SELECT nombre FROM public.centros WHERE id = $1', [centroAutorId]);
  if (!centro) throw new Error('El centro remitente no existe.');
  const { rows: [previo] } = await cliente.query(
    `SELECT id, contador FROM public.avisos
     WHERE centro_id = $1 AND referencia_id = $2 AND tipo = 'mensaje_nuevo' AND leido_en IS NULL
     FOR UPDATE`, [centroDestinatarioId, conversacionId],
  );
  const contador = previo ? previo.contador + 1 : 1;
  const texto = textoAvisoMensaje(centro.nombre, titulo, contador);
  if (previo) {
    await cliente.query('UPDATE public.avisos SET contador = $2, texto = $3, creado_en = now() WHERE id = $1',
      [previo.id, contador, texto]);
  } else {
    await crearAviso(cliente, { centro_id: centroDestinatarioId, autor_centro_id: centroAutorId,
      tipo: 'mensaje_nuevo', texto, enlace: `/mensajes/${conversacionId}`, referencia_id: conversacionId });
  }
}

// CA6: se llama tras leer correctamente mensajes y cursor, con el bloqueo tomado.
export async function leerAvisosConversacion(cliente, conversacionId, centroId) {
  await cliente.query(`UPDATE public.avisos SET leido_en = now()
    WHERE centro_id = $1 AND referencia_id = $2 AND tipo = 'mensaje_nuevo' AND leido_en IS NULL`,
  [centroId, conversacionId]);
}
