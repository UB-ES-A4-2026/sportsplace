import { ApiError } from '../errors.js';

export function validarPaginaValoraciones(valor) {
  if (valor === undefined) return 1;
  const pagina = typeof valor === 'string' && /^\d+$/.test(valor) ? Number(valor) : NaN;
  // También el OFFSET debe poder representarse exactamente; no llega Infinity a PostgreSQL.
  if (!Number.isSafeInteger(pagina) || pagina < 1 || !Number.isSafeInteger((pagina - 1) * 10)) {
    const mensaje = 'La página debe ser un número mayor que 0.';
    throw new ApiError(400, 'DATOS_INVALIDOS', mensaje, { pagina: mensaje });
  }
  return pagina;
}
