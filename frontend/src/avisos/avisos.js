// Campana de avisos y página /avisos (US-116, T116-3). Especificación: docs/especificacion/E07-E09-entrega-y-avisos.md,
// US-116. Funciones puras: las usan AvisosProvider, CampanaAvisos y AvisosPage.
import { paginaDeUrl, textoContador, totalDePaginas } from '../pedidos/bandeja.js';

export { paginaDeUrl, totalDePaginas };

export const RUTA_AVISOS = '/avisos';
// CA2: el contador se vuelve a pedir cada 30 s mientras la pestaña está visible.
export const REFRESCO_AVISOS_MS = 30000;
// CA4: el panel enseña los 10 más recientes; /avisos, de 20 en 20.
export const LIMITE_PANEL = 10;
export const POR_PAGINA_AVISOS = 20;
export const PESTANAS_AVISOS = ['todos', 'sin-leer'];

export const TEXTOS = {
  titulo: 'Avisos',
  verTodos: 'Ver todos los avisos',
  marcarTodos: 'Marcar todos como leídos',
  vacio: 'No tienes avisos.',
  vacioSinLeer: 'No tienes avisos sin leer.',
  cargando: 'Cargando…',
  error: 'No se ha podido cargar. ',
  reintentar: 'Reintentar',
  anterior: 'Anterior',
  siguiente: 'Siguiente',
  paginacion: 'Paginación',
  pestanas: { todos: 'Todos', 'sin-leer': 'Sin leer' },
  // Texto oculto del punto azul, para quien usa lector de pantalla.
  sinLeer: 'Sin leer',
};

// «Pantallas para el boceto»: `aria-label` «Avisos ({n} sin leer)», con el número real aunque la insignia diga «99+».
export function etiquetaCampana(noLeidos) {
  const n = Number.isInteger(noLeidos) && noLeidos > 0 ? noLeidos : 0;
  return `${TEXTOS.titulo} (${n} sin leer)`;
}

// CA1: 0 → sin insignia (null); 1-99 → el número; 100 o más → «99+».
export function textoInsignia(noLeidos) {
  return textoContador(noLeidos);
}

const FECHA = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' });
const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

// Panel, punto 2: «hace 5 min», «hace 3 h», «ayer» o `dd/mm/aaaa` si tiene más de 7 días (hora de Madrid).
// Lo que la especificación no fija: con menos de 1 min, «hace 1 min»; de 2 a 7 días, «hace N días».
export function fechaRelativa(iso, ahora = new Date()) {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '';
  const pasado = Math.max(0, ahora.getTime() - fecha.getTime());
  if (pasado < HORA) return `hace ${Math.max(1, Math.floor(pasado / MINUTO))} min`;
  if (pasado < DIA) return `hace ${Math.floor(pasado / HORA)} h`;
  if (pasado < 2 * DIA) return 'ayer';
  if (pasado <= 7 * DIA) return `hace ${Math.floor(pasado / DIA)} días`;
  return FECHA.format(fecha);
}

// /avisos: la pestaña vive en la URL como `pestana=sin-leer` (como `pestana=` en /pedidos); sin ella, «Todos».
export function pestanaDeUrl(valor) {
  return PESTANAS_AVISOS.includes(valor) ? valor : 'todos';
}

// «Todos» y la página 1 no se escriben: `/avisos`, `/avisos?pestana=sin-leer`, `/avisos?pagina=2`.
export function parametrosDeAvisos(pestana, pagina = 1) {
  const parametros = new URLSearchParams();
  if (pestanaDeUrl(pestana) !== 'todos') parametros.set('pestana', pestana);
  if (pagina > 1) parametros.set('pagina', String(pagina));
  return parametros;
}

// Texto de la lista vacía de cada pestaña.
export function vacioDeAvisos(pestana) {
  return pestanaDeUrl(pestana) === 'sin-leer' ? TEXTOS.vacioSinLeer : TEXTOS.vacio;
}

// ---------------------------------------------------------------- contador con lecturas pendientes
// CA7: al pulsar un aviso no leído, la insignia baja al momento, sin esperar a la API. Para que el siguiente contador
// (que puede haberse pedido antes de que el servidor marque el aviso) no la vuelva a subir, cada aviso pulsado queda
// «pendiente» y se resta del contador del servidor:
// - 'enviando': la lectura aún no ha respondido;
// - 'hecho': ya ha respondido; se quita cuando llega un contador pedido después.
// Si la lectura falla, se quita: el aviso sigue sin leer.

export const CONTADOR_INICIAL = Object.freeze({ servidor: null, pendientes: Object.freeze({}) });

export function noLeidosVisibles({ servidor, pendientes }) {
  if (servidor === null) return 0;
  return Math.max(0, servidor - Object.keys(pendientes).length);
}

export function alPulsarAviso(estado, id) {
  if (estado.pendientes[id]) return estado;
  return { ...estado, pendientes: { ...estado.pendientes, [id]: 'enviando' } };
}

export function alLeerAviso(estado, id) {
  if (!estado.pendientes[id]) return estado;
  return { ...estado, pendientes: { ...estado.pendientes, [id]: 'hecho' } };
}

export function alFallarLectura(estado, id) {
  if (!estado.pendientes[id]) return estado;
  const pendientes = { ...estado.pendientes };
  delete pendientes[id];
  return { ...estado, pendientes };
}

// Lecturas ya hechas cuando se pide un contador: ese contador ya las cuenta.
export function lecturasHechas({ pendientes }) {
  return Object.keys(pendientes).filter((id) => pendientes[id] === 'hecho');
}

export function alContar(estado, noLeidos, hechasAlPedir = []) {
  const pendientes = { ...estado.pendientes };
  for (const id of hechasAlPedir) {
    if (pendientes[id] === 'hecho') delete pendientes[id];
  }
  return { servidor: Number.isInteger(noLeidos) && noLeidos > 0 ? noLeidos : 0, pendientes };
}

// CA9: tras «Marcar todos como leídos», 0 y nada pendiente.
export function alLeerTodos() {
  return { servidor: 0, pendientes: {} };
}

// US-47 («Pantallas para el boceto»): el aviso de un mensaje lleva un bocadillo. Los de pedido (US-83) llevan la caja de
// «Pedidos», y cualquier otro, la campana. El icono es decorativo: el texto del aviso ya dice de qué va.
export function iconoDelAviso(tipo) {
  if (tipo === 'mensaje_nuevo') return 'mensaje';
  if (String(tipo ?? '').startsWith('pedido_')) return 'pedido';
  return 'aviso';
}
