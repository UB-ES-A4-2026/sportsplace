import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { obtenerAnuncio } from '../api/anuncios.js';
import { conversacionesDelAnuncio } from '../api/mensajes.js';
import {
  filaDeConversacion, resultadoDeLaCarga, TEXTOS, tituloDeLaPantalla,
} from '../mensajes/conversacionesAnuncio.js';
import '../mensajes/mensajes.css';

// US-77 T77-2: /mis-anuncios/:id/conversaciones · «Conversaciones sobre <título>». Un centro interesado por fila,
// del último mensaje más reciente al más antiguo (el orden lo da la API, CA8), y cada fila lleva a /mensajes/:id
// (CA2). Si el anuncio es de otro centro o no existe, la API responde 404 y se ve «Este anuncio no existe.» (CA3).
export default function ConversacionesAnuncioPage() {
  const { id } = useParams();
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState(null);
  const clave = `${id}#${intento}`;

  useEffect(() => {
    const control = new AbortController();
    const opciones = { signal: control.signal };
    Promise.all([obtenerAnuncio(id, opciones), conversacionesDelAnuncio(id, opciones)])
      .then(([anuncio, conversaciones]) => {
        setResultado({ clave, titulo: anuncio.titulo, filas: conversaciones.map(filaDeConversacion) });
      })
      .catch((fallo) => {
        if (fallo?.name === 'AbortError') return;
        setResultado({ clave, ...resultadoDeLaCarga(fallo) });
      });
    return () => control.abort();
  }, [id, clave]);

  const actual = resultado?.clave === clave ? resultado : null;

  return (
    <section className="pagina pagina-mensajes pagina-conversaciones-anuncio" aria-labelledby="titulo-pagina"
      aria-busy={!actual || undefined}>
      <div className="mensajes-encabezado">
        <Link to="/mis-anuncios" className="enlace-volver">{TEXTOS.volver}</Link>
      </div>

      {!actual && <p className="intro-text" id="titulo-pagina" role="status">{TEXTOS.cargando}</p>}

      {actual?.noExiste && <h1 id="titulo-pagina" className="mensajes-titulo">{TEXTOS.noExiste}</h1>}

      {actual?.error && (
        <div className="ficha-error">
          <p className="intro-text" id="titulo-pagina" role="alert">{TEXTOS.error}</p>
          <button type="button" onClick={() => setIntento((n) => n + 1)}>{TEXTOS.reintentar}</button>
        </div>
      )}

      {actual?.filas && (
        <>
          <h1 id="titulo-pagina" className="mensajes-titulo">{tituloDeLaPantalla(actual.titulo)}</h1>
          {actual.filas.length === 0
            ? <p className="intro-text">{TEXTOS.vacia}</p>
            : (
              <ul className="lista-conversaciones">
                {actual.filas.map((fila) => (
                  <li key={fila.id}>
                    <Link to={fila.enlace} className={`fila-conversacion${fila.sinLeer ? ' sin-leer' : ''}`}>
                      <span className="fila-conversacion-centro">
                        {fila.sinLeer && <span className="punto-sin-leer" aria-hidden="true">● </span>}
                        {fila.centro}
                        {fila.sinLeer && <span className="solo-lectores"> · {TEXTOS.sinLeer}</span>}
                      </span>
                      <span className="fila-conversacion-resumen">{fila.resumen}</span>
                      <span className="fila-conversacion-fecha">{fila.fecha}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
        </>
      )}
    </section>
  );
}
