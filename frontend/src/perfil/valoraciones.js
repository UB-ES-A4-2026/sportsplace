// US-45 (T45-2): valoraciones de un centro en /centros/:id#valoraciones y su resumen en /anuncios/:id.
// Especificación: docs/especificacion/E08-valoraciones.md, US-45 («Pantallas para el boceto» y CA1-CA10).
import { formatearFecha } from '../anuncios/ficha.js';

export const POR_PAGINA_VALORACIONES = 10;
export const ID_SECCION = 'valoraciones';

export const TEXTOS = {
  titulo: 'Valoraciones',
  sinValoraciones: 'Sin valoraciones',
  sinComentario: 'Sin comentario',
  comoComprador: 'como comprador',
  comoVendedor: 'como vendedor',
  centroEliminado: 'Centro eliminado',
  respuesta: 'Respuesta del centro',
  reparto: 'Reparto por estrellas',
  cargando: 'Cargando…',
  error: 'No se ha podido cargar. ',
  reintentar: 'Reintentar',
  anterior: 'Anterior',
  siguiente: 'Siguiente',
  paginacion: 'Páginas de valoraciones',
};

const MEDIA = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// CA2: la media ya llega redondeada a un decimal; se muestra con coma: 4.3 → «4,3», 5 → «5,0». Sin media, null (CA3).
export function formatearMedia(media) {
  return typeof media === 'number' && Number.isFinite(media) ? MEDIA.format(media) : null;
}

// CA4: «1 valoración», «2 valoraciones».
export function textoTotal(total) {
  return total === 1 ? '1 valoración' : `${total} valoraciones`;
}

// Pantalla, /anuncios/:id: «★ 4,3 (12 valoraciones)», o «Sin valoraciones» si el centro no tiene ninguna (CA3).
// `estrella` y `texto` van por separado para que la estrella sea decorativa y el lector lea «4,3 (12 valoraciones)».
export function resumenDelAnuncio(centro) {
  const media = formatearMedia(centro?.valoracion_media);
  const total = Number(centro?.total_valoraciones) || 0;
  if (media === null || total === 0) return { conMedia: false, texto: TEXTOS.sinValoraciones, enlace: null };
  const enlace = centro?.id ? `/centros/${encodeURIComponent(centro.id)}#${ID_SECCION}` : null;
  return { conMedia: true, estrella: '★', texto: `${media} (${textoTotal(total)})`, enlace };
}

// CA6: relleno de cada una de las 5 estrellas, min(1, max(0, media − (i − 1))): 4,3 → [1, 1, 1, 1, 0,3].
export function rellenoEstrellas(media) {
  const valor = typeof media === 'number' && Number.isFinite(media) ? media : 0;
  return [1, 2, 3, 4, 5].map((i) => Math.round(Math.min(1, Math.max(0, valor - (i - 1))) * 100) / 100);
}

// Texto para el lector de pantalla de unas estrellas: «4,3 de 5 estrellas», «1 de 5 estrellas».
export function textoEstrellas(valor) {
  const numero = Number.isInteger(valor) ? String(valor) : formatearMedia(valor);
  return `${numero} de 5 estrellas`;
}

// Pantalla, punto 3: 5 barras de 5 a 1 estrellas, «5 ★ · 7», con el ancho proporcional al total.
export function filasDelReparto(reparto = {}, total = 0) {
  return [5, 4, 3, 2, 1].map((estrellas) => {
    const cantidad = Number(reparto?.[String(estrellas)]) || 0;
    return {
      estrellas,
      cantidad,
      texto: `${estrellas} ★ · ${cantidad}`,
      porcentaje: total > 0 ? Math.round((cantidad / total) * 100) : 0,
    };
  });
}

// CA11: `rol_autor` es el papel del centro que escribió la valoración en ese pedido.
export function textoRol(rol) {
  return rol === 'vendedor' ? TEXTOS.comoVendedor : TEXTOS.comoComprador;
}

// Pantalla, punto 4: el centro autor con enlace a su perfil; CA5: «Centro eliminado», sin enlace.
export function autorDe(valoracion) {
  const autor = valoracion?.centro_autor;
  if (!autor || autor.eliminado) return { nombre: TEXTOS.centroEliminado, enlace: null, eliminado: true };
  return { nombre: autor.nombre, enlace: autor.id ? `/centros/${encodeURIComponent(autor.id)}` : null, eliminado: false };
}

// Una fila de la lista a partir de un elemento de CA11.
export function filaDeValoracion(valoracion) {
  const comentario = typeof valoracion?.comentario === 'string' ? valoracion.comentario.trim() : '';
  const respuesta = textoDeRespuesta(valoracion?.respuesta);
  return {
    id: valoracion.id,
    puntuacion: valoracion.puntuacion,
    autor: autorDe(valoracion),
    rol: textoRol(valoracion.rol_autor),
    fecha: valoracion.creada_en ? formatearFecha(valoracion.creada_en) : '',
    comentario: comentario || null,
    respuesta,
  };
}

// [Depende de US-46] La respuesta llega siempre a null hasta entonces; si llega, como texto o como { texto }.
function textoDeRespuesta(respuesta) {
  if (typeof respuesta === 'string') return respuesta.trim() || null;
  if (respuesta && typeof respuesta.texto === 'string') return respuesta.texto.trim() || null;
  return null;
}

// CA8: páginas de 10. Con 0 valoraciones, ninguna.
export function totalDePaginas(total, porPagina = POR_PAGINA_VALORACIONES) {
  return total > 0 ? Math.ceil(total / porPagina) : 0;
}
