import { ApiError } from '../errors.js';
import { MENSAJE_DATOS_INVALIDOS } from './anuncios.js';

// US-44 CA6-CA7: solo devuelve los campos editables; nunca acepta identidades.
export function validarValoracion(cuerpo) {
  const details = {};
  const puntuacion = cuerpo?.puntuacion;
  if (!Number.isInteger(puntuacion) || puntuacion < 1 || puntuacion > 5) {
    details.puntuacion = 'Elige de 1 a 5 estrellas.';
  }
  let comentario = null;
  if (cuerpo?.comentario !== undefined && cuerpo.comentario !== null) {
    if (typeof cuerpo.comentario !== 'string') {
      details.comentario = 'El comentario debe ser texto.';
    } else {
      comentario = cuerpo.comentario.trim() || null;
      if (comentario?.includes('\u0000')) {
        details.comentario = 'El comentario contiene caracteres no válidos.';
      } else if (comentario && [...comentario].length > 500) {
        details.comentario = 'El comentario no puede superar los 500 caracteres.';
      }
    }
  }
  if (Object.keys(details).length) {
    throw new ApiError(400, 'DATOS_INVALIDOS', MENSAJE_DATOS_INVALIDOS, details);
  }
  return { puntuacion, comentario };
}
