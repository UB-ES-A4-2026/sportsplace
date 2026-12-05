import { ApiError } from '../errors.js';
import { MENSAJE_DATOS_INVALIDOS } from './anuncios.js';

// E09 · US-116 CA14: parámetros de GET /api/avisos. `pagina` ≥ 1 (por defecto
// 1), `limite` de 1 a 50 (por defecto 20; la campana pide 10, CA4) y
// `solo_no_leidos` true o false (por defecto false, pestaña «Todos»).
export const LIMITE_POR_DEFECTO = 20;
export const LIMITE_MAXIMO = 50;

// Solo enteros representables: '9' × 400 sería Infinity y llegaría a OFFSET
// (PostgreSQL 22P02 → 503). Revisión de #461.
function entero(valor) {
  if (typeof valor !== 'string' || !/^\d+$/.test(valor)) return null;
  const numero = Number(valor);
  return Number.isSafeInteger(numero) ? numero : null;
}

export function validarListaAvisos(query) {
  const details = {};
  let pagina = 1;
  let limite = LIMITE_POR_DEFECTO;
  let soloNoLeidos = false;

  if (query.pagina !== undefined) {
    pagina = entero(query.pagina);
    if (pagina === null || pagina < 1) details.pagina = 'Debe ser un número entero mayor que 0.';
  }
  if (query.limite !== undefined) {
    limite = entero(query.limite);
    if (limite === null || limite < 1 || limite > LIMITE_MAXIMO) {
      details.limite = `Debe ser un número entre 1 y ${LIMITE_MAXIMO}.`;
    }
  }
  // El desplazamiento (pagina - 1) × limite también tiene que ser un entero exacto.
  if (!details.pagina && !details.limite && !Number.isSafeInteger((pagina - 1) * limite)) {
    details.pagina = 'Debe ser un número entero mayor que 0.';
  }
  if (query.solo_no_leidos !== undefined) {
    if (query.solo_no_leidos === 'true') soloNoLeidos = true;
    else if (query.solo_no_leidos !== 'false') details.solo_no_leidos = 'Debe ser true o false.';
  }

  if (Object.keys(details).length > 0) {
    throw new ApiError(400, 'DATOS_INVALIDOS', MENSAJE_DATOS_INVALIDOS, details);
  }
  return { pagina, limite, soloNoLeidos };
}
