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
          <Link to={enlace}>
            {sinLeer && <span className="punto-sin-leer" aria-hidden="true">● </span>}
            {texto}
            {sinLeer && <span className="solo-lectores"> {TEXTOS.sinLeer}</span>}
          </Link>
        )
        : <span className="fila-sin-conversaciones">{texto}</span>}
    </p>
  );
}
