// E09 · US-83 (T83-1): textos de los avisos de pedido, en un único módulo
// (CA1). Cada función devuelve lo que crearAviso (US-116 CA19) necesita además
// del destinatario: { tipo, texto, enlace, referencia_id }. Los nombres y el
// título se copian en el texto al crear el aviso y ya no cambian (CA7).

// US-47 CA4, que US-83 CA1 reutiliza: un título de más de 60 caracteres se
// corta a 57 y se le añade «…». Se cuentan caracteres, no unidades UTF-16.
export const TITULO_MAXIMO = 60;
const TITULO_CORTADO = 57;

export function recortarTitulo(titulo) {
  const caracteres = [...String(titulo)];
  if (caracteres.length <= TITULO_MAXIMO) return caracteres.join('');
  return `${caracteres.slice(0, TITULO_CORTADO).join('')}…`;
}

// CA1: «1 unidad» y, desde 2, «{n} unidades».
export function unidadesEnTexto(unidades) {
  return unidades === 1 ? '1 unidad' : `${unidades} unidades`;
}

// CA2: todos los avisos de pedido llevan al pedido y lo guardan como referencia.
function dePedido(tipo, pedidoId, texto) {
  return { tipo, texto, enlace: `/pedidos/${pedidoId}`, referencia_id: pedidoId };
}

// CA1: un aviso por transición, con su destinatario indicado en cada caso.
export const PLANTILLAS_PEDIDO = Object.freeze({
  // Se crea un pedido (US-32) → al vendedor.
  pedidoNuevo: ({ pedidoId, comprador, unidades, titulo }) => dePedido(
    'pedido_nuevo',
    pedidoId,
    `${comprador} te ha pedido ${unidadesEnTexto(unidades)} de «${recortarTitulo(titulo)}».`,
  ),
  // El vendedor acepta (US-33) → al comprador.
  pedidoAceptado: ({ pedidoId, vendedor, titulo }) => dePedido(
    'pedido_aceptado',
    pedidoId,
    `${vendedor} ha aceptado tu pedido de «${recortarTitulo(titulo)}».`,
  ),
  // El vendedor rechaza (US-79) → al comprador.
  pedidoRechazado: ({ pedidoId, vendedor, titulo }) => dePedido(
    'pedido_rechazado',
    pedidoId,
    `${vendedor} ha rechazado tu pedido de «${recortarTitulo(titulo)}».`,
  ),
  // El sistema rechaza un pendiente que ya no cabe al aceptar otro (US-34,
  // motivo anuncio_sin_stock) → al comprador de cada pedido rechazado.
  pedidoRechazadoSinUnidades: ({ pedidoId, titulo }) => dePedido(
    'pedido_rechazado_sin_unidades',
    pedidoId,
    `Tu pedido de «${recortarTitulo(titulo)}» se ha rechazado porque ya no quedan unidades suficientes.`,
  ),
  // Un centro cancela (US-39) → al otro centro; `centro` es el que cancela.
  pedidoCancelado: ({ pedidoId, centro, titulo }) => dePedido(
    'pedido_cancelado',
    pedidoId,
    `${centro} ha cancelado el pedido de «${recortarTitulo(titulo)}».`,
  ),
  // El comprador confirma la recepción (US-42) → al vendedor.
  pedidoRecibido: ({ pedidoId, comprador, titulo }) => dePedido(
    'pedido_recibido',
    pedidoId,
    `${comprador} ha confirmado que ha recibido «${recortarTitulo(titulo)}».`,
  ),
});
