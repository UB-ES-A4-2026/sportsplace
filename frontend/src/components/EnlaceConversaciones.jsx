import { Link } from 'react-router';
import { columnaConversaciones, TEXTOS } from '../mensajes/conversacionesAnuncio.js';

// US-77 CA1 y CA10: columna de conversaciones de cada fila de /mis-anuncios. «n conversaciones» enlaza a
// /mis-anuncios/:id/conversaciones, con un punto azul delante si alguna tiene mensajes sin leer; sin ninguna,
// «Sin conversaciones» sin enlace.
export default function EnlaceConversaciones({ anuncio }) {
  const { texto, enlace, sinLeer } = columnaConversaciones(anuncio);
  return (
    <p className="fila-conversaciones">
      {enlace
        ? (
          // Con mensajes sin leer, el nombre accesible lo dice («1 conversación. Hay mensajes sin leer.»); el punto
          // es solo visual. El nombre empieza por el texto visible (WCAG 2.5.3).
          <Link to={enlace} aria-label={sinLeer ? `${texto}. ${TEXTOS.sinLeer}` : undefined}>
            {sinLeer && <span className="punto-sin-leer" aria-hidden="true">● </span>}
            {texto}
          </Link>
        )
        : <span className="fila-sin-conversaciones">{texto}</span>}
    </p>
  );
}
