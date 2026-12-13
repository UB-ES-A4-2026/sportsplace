// Valorar al otro centro de un pedido recibido (E08 US-44, T44-2): textos y reglas de la tarjeta «Valoración» de
// /pedidos/:id, de su diálogo y de la etiqueta «Pendiente de valorar» de /pedidos. Funciones puras, con sus tests.
import { formatearFecha } from '../anuncios/ficha.js';

export const COMENTARIO_MAX = 500;
export const PUNTUACIONES = [1, 2, 3, 4, 5];

export const TEXTOS = {
  titulo: 'Valoración',
  yaValorado: 'Ya has valorado este pedido.',
  tuValoracion: 'Tu valoración',
  plazoTerminado: 'El plazo para valorar este pedido ha terminado.',
  puntuacion: 'Puntuación',
  comentario: 'Comentario (opcional)',
  publicar: 'Publicar valoración',
  publicando: 'Publicando…',
  cancelar: 'Cancelar',
  publicada: 'Valoración publicada.',
  sinEstrellas: 'Elige de 1 a 5 estrellas.',
  comentarioLargo: 'El comentario no puede superar los 500 caracteres.',
  fallo: 'No se ha podido publicar la valoración. Inténtalo de nuevo.',
  pendiente: 'Pendiente de valorar',
};

// «Valorar a Club Esportiu Les Corts»: el botón de la tarjeta y el título del diálogo.
export function textoValorarA(otroCentro) {
  return `Valorar a ${otroCentro}`;
}

// «Valoración de Club Esportiu Les Corts»: la que me ha dejado el otro centro.
export function textoValoracionDe(otroCentro) {
  return `Valoración de ${otroCentro}`;
}

// Pantalla, punto 1: «¿Qué tal ha ido con <otro centro>? Tienes hasta el dd/mm/aaaa para valorar.».
export function textoPregunta(otroCentro, valorableHasta) {
  return `¿Qué tal ha ido con ${otroCentro}? Tienes hasta el ${fechaDelPlazo(valorableHasta)} para valorar.`;
}

// Diálogo, punto 3.
export function textoAvisoPublica(otroCentro) {
  return `Tu valoración será pública en el perfil de ${otroCentro} y no se podrá modificar.`;
}

// `valorable_hasta` llega como fecha de Madrid «aaaa-mm-dd» (CA12): se muestra «dd/mm/aaaa» sin pasar por Date, para que
// la zona horaria del navegador no la mueva un día.
export function fechaDelPlazo(valorableHasta) {
  const [anio, mes, dia] = String(valorableHasta ?? '').split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : '';
}

// Etiquetas de las estrellas del diálogo: «1 estrella» … «5 estrellas».
export function etiquetaEstrellas(n) {
  return n === 1 ? '1 estrella' : `${n} estrellas`;
}

// Texto para el lector de pantalla de unas estrellas ya publicadas: «4 de 5 estrellas».
export function textoPuntuacion(n) {
  return `${n} de 5 estrellas`;
}

// Se cuentan caracteres, no unidades de UTF-16 (un emoji cuenta 1), como el servidor.
export function longitudComentario(texto) {
  return [...String(texto ?? '').trim()].length;
}

// CA6 y CA7: puntuación obligatoria de 1 a 5 y comentario de 500 caracteres como mucho (sin contar los espacios de los
// extremos). Devuelve campo → mensaje, vacío si todo es correcto.
export function validarValoracion({ puntuacion, comentario }) {
  const errores = {};
  if (!PUNTUACIONES.includes(puntuacion)) errores.puntuacion = TEXTOS.sinEstrellas;
  if (longitudComentario(comentario) > COMENTARIO_MAX) errores.comentario = TEXTOS.comentarioLargo;
  return errores;
}

// Cuerpo de POST /api/pedidos/:id/valoracion (CA11). Un comentario vacío o solo de espacios no se envía: el servidor lo
// guardaría como nulo igualmente (CA7).
export function cuerpoDeLaValoracion({ puntuacion, comentario }) {
  const texto = String(comentario ?? '').trim();
  return texto ? { puntuacion, comentario: texto } : { puntuacion };
}

// Qué enseña la tarjeta «Valoración» (pantalla, puntos 1-4), o null si el pedido no está recibido (CA2).
// - `puedoValorar`: la pregunta con el plazo y el botón «Valorar a <otro centro>».
// - `mia`: «Ya has valorado este pedido.» y «Tu valoración».
// - `plazoTerminado`: ni he valorado ni puedo hacerlo ya.
// - `recibida`: «Valoración de <otro centro>», si el otro centro me ha valorado.
export function estadoDeLaValoracion(pedido) {
  if (pedido?.estado !== 'recibido') return null;
  const mia = pedido.mi_valoracion ?? null;
  const puedoValorar = !mia && pedido.puedo_valorar === true;
  return {
    otroCentro: (pedido.mi_papel === 'vendedor' ? pedido.comprador : pedido.vendedor)?.nombre ?? '',
    puedoValorar,
    valorableHasta: pedido.valorable_hasta ?? null,
    mia,
    plazoTerminado: !mia && !puedoValorar,
    recibida: pedido.valoracion_recibida ?? null,
  };
}

// Tras publicar, la tarjeta enseña mi valoración sin recargar (CA8): el pedido con `mi_valoracion` y sin poder valorar.
export function pedidoConMiValoracion(pedido, valoracion) {
  return { ...pedido, mi_valoracion: valoracion, puedo_valorar: false };
}

// Una valoración publicada, lista para pintarla: puntuación, comentario (o null) y «dd/mm/aaaa».
export function datosDeLaValoracion(valoracion) {
  return {
    puntuacion: valoracion.puntuacion,
    comentario: valoracion.comentario ?? null,
    fecha: valoracion.creada_en ? formatearFecha(valoracion.creada_en) : '',
  };
}

// CA8 y CA13: qué hacer si la API falla al publicar.
// - 409 (estado, plazo o ya valorado): el `message` de la API y recargar el pedido para ver su estado real.
// - 400 con `details.puntuacion` o `details.comentario`: el error bajo su campo.
// - 404: el pedido ya no se puede ver.
// - Red caída, 500 o 503: «No se ha podido publicar la valoración. Inténtalo de nuevo.» con el diálogo abierto.
export function resultadoDelFalloAlValorar(fallo) {
  if (fallo?.status === 409) return { mensaje: fallo.message || TEXTOS.fallo, recargar: true };
  if (fallo?.status === 400 && fallo.details) {
    const errores = {};
    for (const campo of ['puntuacion', 'comentario']) if (fallo.details[campo]) errores[campo] = fallo.details[campo];
    if (Object.keys(errores).length > 0) return { errores };
  }
  if (fallo?.status === 404) return { noEncontrado: true };
  return { mensaje: TEXTOS.fallo, conservar: true };
}

// CA10: en /pedidos, «Pendiente de valorar» solo cuando la API dice `puedo_valorar`.
export function pendienteDeValorar(pedido) {
  return pedido?.puedo_valorar === true;
}
