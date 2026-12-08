// Bandeja de conversaciones /mensajes y burbuja de «Mensajes» en la cabecera (US-65, T65-3 de la especificación;
// T65-2 en GitHub). Especificación: docs/especificacion/E05-comunicacion.md, US-65.
import { formatearFecha } from '../anuncios/ficha.js';
import { paginaDeUrl, textoContador, totalDePaginas } from '../pedidos/bandeja.js';

export { paginaDeUrl, textoContador, totalDePaginas };

export const RUTA_BANDEJA = '/mensajes';
export const POR_PAGINA_CONVERSACIONES = 20;
// CA7: la burbuja se actualiza al cargar cada página y cada 60 s.
export const REFRESCO_NO_LEIDAS_MS = 60000;
// Evento que lanza /mensajes/:id al marcar una conversación como leída, para que la burbuja baje sin esperar.
export const EVENTO_LEIDA = 'sportsplace:conversacion-leida';
export const ROLES = ['todas', 'comprador', 'vendedor'];

export const TEXTOS = {
  titulo: 'Mensajes',
  enlaceCabecera: 'Mensajes',
  sinLeerCabecera: ' sin leer',
  pestanas: { todas: 'Todas', comprador: 'Como comprador', vendedor: 'Como vendedor' },
  vacio: 'Todavía no tienes conversaciones. Cuando escribas a un centro desde un anuncio, aparecerá aquí.',
  vacioVendedor: 'Nadie te ha escrito todavía sobre tus anuncios.',
  vacioComprador: 'Todavía no has escrito a ningún centro.',
  irAlCatalogo: 'Ir al catálogo',
  cargando: 'Cargando…',
  error: 'No se ha podido cargar. ',
  reintentar: 'Reintentar',
  anterior: 'Anterior',
  siguiente: 'Siguiente',
  volver: '← Mensajes',
  tu: 'Tú: ',
  retirado: '(retirado)',
  centroEliminado: 'Centro eliminado',
  sinLeer: 'Sin leer',
  ayer: 'Ayer',
};

const ZONA = 'Europe/Madrid';
const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' });
const HORA = new Intl.DateTimeFormat('es-ES', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// CA3: `rol` de la URL; sin él o con otro valor, «Todas».
export function rolDeUrl(valor) {
  return ROLES.includes(valor) ? valor : 'todas';
}

// CA3 y paginación: «Todas» y la página 1 no se escriben (`/mensajes`, `?rol=comprador`, `?rol=vendedor&pagina=2`).
export function parametrosDeBandeja(rol, pagina = 1) {
  const parametros = new URLSearchParams();
  const valido = rolDeUrl(rol);
  if (valido !== 'todas') parametros.set('rol', valido);
  if (pagina > 1) parametros.set('pagina', String(pagina));
  return parametros;
}

// CA2: ruta de la bandeja con su pestaña y su página, para volver desde la conversación.
export function rutaDeBandeja(rol, pagina) {
  const consulta = parametrosDeBandeja(rol, pagina).toString();
  return consulta ? `${RUTA_BANDEJA}?${consulta}` : RUTA_BANDEJA;
}

// CA2: destino de «← Mensajes» a partir de la búsqueda de la bandeja que trae la conversación (`location.state`).
// Solo se acepta una búsqueda de la propia bandeja; sin ella, `/mensajes`.
export function rutaDeVuelta(busqueda) {
  if (typeof busqueda !== 'string' || !busqueda.startsWith('?')) return RUTA_BANDEJA;
  const parametros = new URLSearchParams(busqueda);
  return rutaDeBandeja(parametros.get('rol'), paginaDeUrl(parametros.get('pagina')));
}

export function rutaDeConversacion(id) {
  return `${RUTA_BANDEJA}/${encodeURIComponent(id)}`;
}

function diaEnMadrid(fecha) {
  return DIA.format(fecha);
}

// Pantalla, punto 2: «hh:mm» si es de hoy, «Ayer» o «dd/mm/aaaa» (hora de Madrid).
export function fechaRelativa(iso, ahora = new Date()) {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '';
  const dia = diaEnMadrid(fecha);
  if (dia === diaEnMadrid(ahora)) return HORA.format(fecha);
  // El día anterior en Madrid: se resta un día al mediodía de hoy para no fallar en los cambios de hora.
  const [y, m, d] = diaEnMadrid(ahora).split('-').map(Number);
  const ayer = new Date(Date.UTC(y, m - 1, d - 1, 12));
  if (dia === diaEnMadrid(ayer)) return TEXTOS.ayer;
  return formatearFecha(iso);
}

// Pantalla, punto 2: resumen de 80 caracteres (la API ya lo corta) con «Tú: » delante si el mensaje es mío.
export function resumenDe(ultimo) {
  if (!ultimo) return '';
  const caracteres = Array.from(ultimo.texto_resumen ?? '');
  const texto = caracteres.length > 80 ? `${caracteres.slice(0, 80).join('')}…` : caracteres.join('');
  return ultimo.es_mio ? `${TEXTOS.tu}${texto}` : texto;
}

// Una fila de la bandeja a partir de un elemento de CA11. CA8: «Centro eliminado» y anuncio retirado tachado.
export function filaDeConversacion(conversacion, ahora = new Date()) {
  const eliminado = Boolean(conversacion.otro_centro?.eliminado);
  return {
    id: conversacion.id,
    ruta: rutaDeConversacion(conversacion.id),
    foto: conversacion.anuncio?.foto_principal_url ?? null,
    centro: eliminado ? TEXTOS.centroEliminado : (conversacion.otro_centro?.nombre ?? ''),
    centroEliminado: eliminado,
    titulo: conversacion.anuncio?.titulo ?? '',
    retirado: conversacion.anuncio?.estado === 'retirado',
    resumen: resumenDe(conversacion.ultimo_mensaje),
    fecha: conversacion.ultimo_mensaje ? fechaRelativa(conversacion.ultimo_mensaje.creado_en, ahora) : '',
    fechaIso: conversacion.ultimo_mensaje?.creado_en ?? null,
    sinLeer: Boolean(conversacion.sin_leer),
  };
}

// Pantalla, punto 4, y CA10: texto de la bandeja vacía en cada pestaña; «Todas» lleva además «Ir al catálogo».
export function vacioDe(rol) {
  if (rol === 'vendedor') return { texto: TEXTOS.vacioVendedor, enlace: null };
  if (rol === 'comprador') return { texto: TEXTOS.vacioComprador, enlace: null };
  return { texto: TEXTOS.vacio, enlace: { texto: TEXTOS.irAlCatalogo, ruta: '/catalogo' } };
}
