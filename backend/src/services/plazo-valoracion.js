// US-44 CA3: treinta dias de calendario de Madrid, no 30 * 24 horas.
const formatoMadrid = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function fechaMadrid(instante) {
  const partes = Object.fromEntries(formatoMadrid.formatToParts(new Date(instante))
    .map(({ type, value }) => [type, value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}

export function valorableHasta(recibidoEn) {
  if (!recibidoEn) return null;
  const [anio, mes, dia] = fechaMadrid(recibidoEn).split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + 30)).toISOString().slice(0, 10);
}

export function puedeValorar(pedido, yaValorado, instante) {
  if (pedido.estado !== 'recibido' || yaValorado) return false;
  const limite = valorableHasta(pedido.recibido_en);
  return limite !== null && fechaMadrid(instante) <= limite;
}
