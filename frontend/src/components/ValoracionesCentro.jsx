import { ChevronLeft, ChevronRight, CloudOff, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { listarValoracionesDelCentro } from '../api/centros.js';
import {
  ID_SECCION, TEXTOS, filaDeValoracion, filasDelReparto, formatearMedia, textoTotal, totalDePaginas,
} from '../perfil/valoraciones.js';
import Estrellas from './Estrellas.jsx';
import '../perfil/valoraciones.css';

// US-45 (T45-2): sección «Valoraciones» de /centros/:id (#valoraciones). Hace su propia carga
// (GET /api/centros/:id/valoraciones?pagina=n): si falla, el resto del perfil se sigue viendo (CA10).
// La página de las valoraciones va en el estado y no en la URL, donde `pagina` ya es la de los anuncios (US-10).
export default function ValoracionesCentro({ centroId }) {
  const { hash } = useLocation();
  const seccion = useRef(null);
  const [pagina, setPagina] = useState(1);
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState(null);
  const clave = `${centroId}#${pagina}#${intento}`;

  useEffect(() => {
    const control = new AbortController();
    listarValoracionesDelCentro(centroId, { pagina, signal: control.signal })
      .then((datos) => setResultado({ clave, datos }))
      .catch((fallo) => {
        if (fallo?.name !== 'AbortError') setResultado({ clave, error: true });
      });
    return () => control.abort();
  }, [centroId, pagina, clave]);

  const actual = resultado?.clave === clave ? resultado : null;
  const cargada = actual !== null;

  // Desde el resumen del anuncio se llega con #valoraciones: la vista baja a la sección cuando ya está cargada (antes,
  // la página aún no mide lo suficiente y se quedaría a medias). Solo la primera vez.
  const yaBajo = useRef(false);
  useEffect(() => {
    if (!cargada || yaBajo.current || hash !== `#${ID_SECCION}`) return;
    yaBajo.current = true;
    seccion.current?.scrollIntoView?.({ block: 'start' });
  }, [cargada, hash]);

  function cambiarPagina(nueva) {
    setPagina(nueva);
    seccion.current?.scrollIntoView?.({ block: 'start' });
  }

  return (
    <section id={ID_SECCION} ref={seccion} className="perfil-bloque valoraciones" aria-labelledby="titulo-valoraciones"
      aria-busy={!actual || undefined}>
      <h2 id="titulo-valoraciones">
        <span className="perfil-bloque-icono valoraciones-icono" aria-hidden="true"><Star size={20} strokeWidth={2.6} /></span>
        {TEXTOS.titulo}
      </h2>

      {/* CA10: «Cargando…» y, si falla, «No se ha podido cargar. » con «Reintentar», que pide la misma página. */}
      {!actual && <p className="perfil-vacio" role="status">{TEXTOS.cargando}</p>}
      {actual?.error && (
        <div className="valoraciones-error">
          <p role="alert"><CloudOff size={20} strokeWidth={2.4} aria-hidden="true" />{TEXTOS.error}</p>
          <button type="button" className="s2-boton s2-boton-secundario" onClick={() => setIntento((n) => n + 1)}>
            {TEXTOS.reintentar}
          </button>
        </div>
      )}
      {actual?.datos && (
        <Contenido datos={actual.datos} pagina={pagina} alCambiarPagina={cambiarPagina} />
      )}
    </section>
  );
}

function Contenido({ datos, pagina, alCambiarPagina }) {
  const resumen = datos.resumen ?? {};
  const media = formatearMedia(resumen.media);
  const total = Number(resumen.total) || 0;

  // CA3 y pantalla, punto 6: sin valoraciones, solo «Sin valoraciones» (sin reparto ni lista).
  if (media === null || total === 0) return <p className="perfil-vacio valoraciones-sin">{TEXTOS.sinValoraciones}</p>;

  const paginas = totalDePaginas(Number(datos.total) || total, datos.por_pagina || undefined);
  const valoraciones = (datos.valoraciones ?? []).map(filaDeValoracion);

  return (
    <>
      {/* Pantalla, punto 2: «4,3», las cinco estrellas y «12 valoraciones». */}
      <div className="valoraciones-resumen">
        <p className="valoraciones-media">{media}</p>
        <div className="valoraciones-resumen-texto">
          <Estrellas valor={resumen.media} tamano={24} />
          <p className="valoraciones-total">{textoTotal(total)}</p>
        </div>
      </div>

      {/* Pantalla, punto 3: el reparto no cambia al pasar de página (CA8). */}
      <ul className="valoraciones-reparto" aria-label={TEXTOS.reparto}>
        {filasDelReparto(resumen.reparto, total).map((fila) => (
          <li key={fila.estrellas}>
            <span className="valoraciones-reparto-texto">{fila.texto}</span>
            <span className="valoraciones-barra" aria-hidden="true">
              <span style={{ width: `${fila.porcentaje}%` }} />
            </span>
          </li>
        ))}
      </ul>

      {/* Pantalla, punto 4, CA7 y CA9: en el orden de la API (la más reciente primero), comentarios como texto. */}
      <ul className="valoraciones-lista">
        {valoraciones.map((valoracion) => <Valoracion key={valoracion.id} valoracion={valoracion} />)}
      </ul>

      {/* CA8: de 10 en 10, con «Anterior» y «Siguiente»; con una sola página no se ve. */}
      {paginas > 1 && (
        <nav className="centro-paginacion valoraciones-paginacion" aria-label={TEXTOS.paginacion}>
          <button type="button" className="s2-boton s2-boton-secundario" disabled={pagina <= 1}
            onClick={() => alCambiarPagina(pagina - 1)}>
            <ChevronLeft size={18} aria-hidden="true" />{TEXTOS.anterior}
          </button>
          <span>Página {pagina} de {paginas}</span>
          <button type="button" className="s2-boton s2-boton-secundario" disabled={pagina >= paginas}
            onClick={() => alCambiarPagina(pagina + 1)}>
            {TEXTOS.siguiente}<ChevronRight size={18} aria-hidden="true" />
          </button>
        </nav>
      )}
    </>
  );
}

function Valoracion({ valoracion }) {
  const { autor } = valoracion;
  return (
    <li className="valoracion">
      {/* El centro autor en su línea y, debajo, «como comprador · 06/12/2026». */}
      <div className="valoracion-cabecera">
        <p className="valoracion-autor">
          {autor.enlace
            ? <Link to={autor.enlace}>{autor.nombre}</Link>
            : <span className={autor.eliminado ? 'valoracion-autor-eliminado' : undefined}>{autor.nombre}</span>}
        </p>
        <p className="valoracion-meta">
          <span className="valoracion-rol">{valoracion.rol}</span>
          {valoracion.fecha && <> · <span className="valoracion-fecha">{valoracion.fecha}</span></>}
        </p>
      </div>
      <Estrellas valor={valoracion.puntuacion} tamano={18} />
      {valoracion.comentario
        ? <p className="valoracion-comentario">{valoracion.comentario}</p>
        : <p className="valoracion-sin-comentario">{TEXTOS.sinComentario}</p>}
      {valoracion.respuesta && (
        <div className="valoracion-respuesta">
          <p className="valoracion-respuesta-titulo">{TEXTOS.respuesta}</p>
          <p className="valoracion-comentario">{valoracion.respuesta}</p>
        </div>
      )}
    </li>
  );
}
