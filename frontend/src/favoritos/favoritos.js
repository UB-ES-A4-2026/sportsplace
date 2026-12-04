// US-25 (T25-2): textos y reglas de los favoritos, tal como los dan los CA de E04.

export const TEXTOS = {
  guardar: 'Guardar en favoritos',
  quitar: 'Quitar de favoritos',
  guardado: 'Guardado en favoritos.',
  quitado: 'Quitado de favoritos.',
  errorAccion: 'No se ha podido completar la acción. Inténtalo de nuevo.',
  limite: 'Has llegado al máximo de 500 favoritos. Quita alguno para guardar otro.',
  menu: 'Favoritos',
  titulo: 'Mis favoritos',
  noDisponible: 'Ya no está disponible',
  vacio: 'Todavía no has guardado ningún anuncio. Pulsa el corazón de un anuncio del catálogo para guardarlo aquí.',
  irAlCatalogo: 'Ir al catálogo',
  cargando: 'Cargando…',
  errorCarga: 'No se ha podido cargar. ',
  reintentar: 'Reintentar',
};

// Etiqueta del corazón (aria-label y tooltip): vacío «Guardar en favoritos»; lleno, «Quitar de favoritos».
export function etiquetaCorazon(esFavorito) {
  return esFavorito ? TEXTOS.quitar : TEXTOS.guardar;
}

// CA1: aviso verde tras guardar o quitar.
export function avisoTrasCambio(esFavorito) {
  return { tipo: 'exito', texto: esFavorito ? TEXTOS.guardado : TEXTOS.quitado };
}

// CA2 y CA11: aviso rojo si la API falla. Con 500 favoritos, su propio texto; cualquier otro fallo, el genérico.
export function avisoDeFallo(fallo) {
  return { tipo: 'error', texto: fallo?.code === 'LIMITE_FAVORITOS' ? TEXTOS.limite : TEXTOS.errorAccion };
}

// CA5: los anuncios propios no llevan corazón. `es_propio` solo lo trae el detalle; el catálogo y /favoritos nunca
// incluyen anuncios propios.
export function llevaCorazon(anuncio) {
  return !anuncio?.es_propio;
}

// «Mis favoritos»: «N anuncios guardados» y, con uno solo, «1 anuncio guardado».
export function textoGuardados(total) {
  return total === 1 ? '1 anuncio guardado' : `${total} anuncios guardados`;
}

// CA7: cómo se pinta cada favorito. `disponible` lo da la API: falso si está pausado, entregado o sin unidades.
// - 'noDisponible': foto en gris, «Ya no está disponible» y sin enlace.
// - 'reservado': tarjeta normal con «Reservado».
// - 'normal': tarjeta normal.
export function estadoDelFavorito(anuncio) {
  if (!anuncio.disponible) return 'noDisponible';
  return anuncio.estado === 'reservado' ? 'reservado' : 'normal';
}
