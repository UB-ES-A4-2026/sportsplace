// US-77 T77-2: conversaciones sobre un anuncio propio. Textos de la columna de /mis-anuncios y de la pantalla
// /mis-anuncios/:id/conversaciones, y datos de cada fila. Especificación: E05, US-77 («Pantallas» y CA1-CA13).
import { formatearFechaHora } from '../anuncios/ficha.js';
import { otroCentro } from './conversacion.js';

export const TEXTOS = {
  sinConversaciones: 'Sin conversaciones',
  sinLeer: 'Hay mensajes sin leer.',
  volver: '← Mis anuncios',
  vacia: 'Todavía nadie te ha escrito sobre este anuncio.',
  noExiste: 'Este anuncio no existe.',
  tu: 'Tú: ',
  cargando: 'Cargando…',
  error: 'No se ha podido cargar. ',
  reintentar: 'Reintentar',
};

// Pantalla /mis-anuncios/:id/conversaciones: «Conversaciones sobre <título del anuncio>».
export function tituloDeLaPantalla(titulo) {
  return `Conversaciones sobre ${titulo}`;
}

// CA1: «1 conversación» o «n conversaciones»; sin ninguna, «Sin conversaciones» (sin enlace).
export function textoConversaciones(numero) {
  if (!numero) return TEXTOS.sinConversaciones;
  return numero === 1 ? '1 conversación' : `${numero} conversaciones`;
}

// Columna de /mis-anuncios: texto, enlace (o null) y si va el punto azul (alguna conversación sin leer).
export function columnaConversaciones({ id, num_conversaciones: numero, conversaciones_sin_leer: sinLeer }) {
  const hay = Number(numero) > 0;
  return {
    texto: textoConversaciones(Number(numero) || 0),
    enlace: hay ? `/mis-anuncios/${encodeURIComponent(id)}/conversaciones` : null,
    sinLeer: hay && Number(sinLeer) > 0,
  };
}

// Cada fila (CA2, CA11, CA13): nombre del centro interesado («Centro eliminado» si lo está), resumen del último
// mensaje con «Tú: » delante si es mío, fecha «dd/mm/aaaa hh:mm», punto azul si no está leída y enlace a la
// conversación. El resumen ya llega cortado a 80 caracteres con «…» desde la API.
export function filaDeConversacion({ id, otro_centro: centro, ultimo_mensaje: ultimo, sin_leer: sinLeer }) {
  return {
    id,
    enlace: `/mensajes/${encodeURIComponent(id)}`,
    centro: otroCentro(centro).nombre,
    resumen: `${ultimo.es_mio ? TEXTOS.tu : ''}${ultimo.texto_resumen}`,
    fecha: formatearFechaHora(ultimo.creado_en),
    sinLeer: Boolean(sinLeer),
  };
}

// Resultado de un fallo al cargar la pantalla: un 404 (anuncio de otro centro o inexistente, CA3) es «no existe»;
// el resto, el error genérico con «Reintentar».
export function resultadoDeLaCarga(fallo) {
  return fallo?.status === 404 ? { noExiste: true } : { error: true };
}
