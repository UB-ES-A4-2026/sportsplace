import { ChevronLeft, ChevronRight, CloudOff, Heart } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { listarFavoritos } from '../api/anuncios.js';
import Aviso from '../components/Aviso.jsx';
import TarjetaAnuncio from '../components/TarjetaAnuncio.jsx';
import { TEXTOS as TEXTOS_CATALOGO, hayPaginacion, paginaFueraDeRango, textoPagina } from '../catalogo/catalogo.js';
import usePaginaCatalogo from '../catalogo/usePaginaCatalogo.js';
import { TEXTOS, estadoDelFavorito, textoGuardados } from '../favoritos/favoritos.js';
import '../catalogo/catalogo.css';
import '../favoritos/favoritos.css';

// US-25 (T25-2): /favoritos · «Mis favoritos». Los favoritos del centro (GET /api/favoritos), del guardado más
// reciente al más antiguo y 20 por página (CA6), con la misma tarjeta y la misma paginación que /catalogo (`?pagina=N`).
// Los no disponibles van en gris y sin enlace, con el corazón lleno para poder quitarlos (CA7 y CA8). Al quitar uno,
// su tarjeta sale de la lista y la página se vuelve a pedir para que el total y la paginación cuadren.
export default function FavoritosPage() {
  const { pagina, corregidos, irAPagina, corregirPagina } = usePaginaCatalogo();
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState(null);
  const [aviso, setAviso] = useState(null);
  const cerrarAviso = useCallback(() => setAviso(null), []);
  const inicioLista = useRef(null);

  // Cada carga se identifica por página + intento: mientras no llega su resultado, se muestra «Cargando…».
  const clave = `${pagina}#${intento}`;

  useEffect(() => {
    if (corregidos) return undefined;
    const control = new AbortController();
    listarFavoritos(pagina, { signal: control.signal })
      .then((datos) => setResultado({ clave, datos }))
      .catch((fallo) => {
        if (fallo?.name !== 'AbortError') setResultado({ clave, error: true });
      });
    return () => control.abort();
  }, [corregidos, pagina, clave]);

  const actual = resultado?.clave === clave ? resultado : null;
  const datos = actual?.datos;

  // Como en el catálogo: una página mayor que la última (p. ej., tras quitar el último favorito de la página 2) carga
  // la última y corrige la URL.
  const ultima = datos ? paginaFueraDeRango(pagina, datos) : null;
  useEffect(() => {
    if (ultima) corregirPagina(ultima);
  }, [ultima, corregirPagina]);

  // Al quitar un favorito, su tarjeta sale al momento y la página se pide otra vez sin «Cargando…».
  const quitarDeLaLista = useCallback((id) => {
    setResultado((previo) => quitarAnuncio(previo, id));
    listarFavoritos(pagina)
      .then((nuevos) => setResultado((previo) => (previo?.datos ? { ...previo, datos: nuevos } : previo)))
      .catch(() => {});
  }, [pagina]);

  function cambiarPagina(numero) {
    irAPagina(numero);
    inicioLista.current?.scrollIntoView({ block: 'start' });
  }

  const cargando = !actual || Boolean(ultima);

  return (
    <section className="pagina pagina-favoritos" aria-labelledby="titulo-pagina" aria-busy={cargando || undefined}>
      <Aviso aviso={aviso} onCerrar={cerrarAviso} />
      <header className="favoritos-cabecera" ref={inicioLista}>
        <span className="favoritos-icono" aria-hidden="true"><Heart size={26} strokeWidth={2.6} fill="currentColor" /></span>
        <h1 id="titulo-pagina">{TEXTOS.titulo}</h1>
      </header>

      {cargando && <p className="catalogo-cargando" role="status">{TEXTOS.cargando}</p>}

      {actual?.error && (
        <div className="catalogo-estado">
          <span className="catalogo-estado-icono" aria-hidden="true"><CloudOff size={52} strokeWidth={2} /></span>
          <p role="alert">{TEXTOS.errorCarga}</p>
          <button type="button" className="s2-boton" onClick={() => setIntento((n) => n + 1)}>{TEXTOS.reintentar}</button>
        </div>
      )}

      {datos && !ultima && (
        datos.anuncios.length === 0 && datos.total === 0
          ? <SinFavoritos />
          : <Favoritos datos={datos} pagina={pagina} alCambiarPagina={cambiarPagina} onAviso={setAviso} alQuitar={quitarDeLaLista} />
      )}
    </section>
  );
}

// Quita un anuncio de los datos cargados y baja el total en uno.
function quitarAnuncio(previo, id) {
  if (!previo?.datos) return previo;
  const anuncios = previo.datos.anuncios.filter((anuncio) => anuncio.id !== id);
  const total = Math.max(0, previo.datos.total - (previo.datos.anuncios.length - anuncios.length));
  return { ...previo, datos: { ...previo.datos, anuncios, total } };
}

function Favoritos({ datos, pagina, alCambiarPagina, onAviso, alQuitar }) {
  return (
    <>
      <p className="catalogo-total favoritos-total">{textoGuardados(datos.total)}</p>
      <ul className="catalogo-rejilla">
        {datos.anuncios.map((anuncio) => (
          <li key={anuncio.id}>
            <TarjetaAnuncio anuncio={anuncio} noDisponible={estadoDelFavorito(anuncio) === 'noDisponible'}
              onAviso={onAviso} onCambiado={(esFavorito) => { if (!esFavorito) alQuitar(anuncio.id); }} />
          </li>
        ))}
      </ul>

      {hayPaginacion(datos) && (
        <nav className="catalogo-paginacion" aria-label={TEXTOS_CATALOGO.paginacion}>
          <button type="button" className="s2-boton s2-boton-secundario" disabled={pagina <= 1}
            onClick={() => alCambiarPagina(pagina - 1)}>
            <ChevronLeft size={18} aria-hidden="true" />
            {TEXTOS_CATALOGO.anterior}
          </button>
          <span className="catalogo-pagina-actual">{textoPagina(pagina, datos.total_paginas)}</span>
          <button type="button" className="s2-boton s2-boton-secundario" disabled={pagina >= datos.total_paginas}
            onClick={() => alCambiarPagina(pagina + 1)}>
            {TEXTOS_CATALOGO.siguiente}
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </nav>
      )}
    </>
  );
}

// CA12: sin favoritos, el texto y «Ir al catálogo».
function SinFavoritos() {
  return (
    <div className="catalogo-estado">
      <span className="catalogo-estado-icono" aria-hidden="true"><Heart size={52} strokeWidth={2} /></span>
      <p>{TEXTOS.vacio}</p>
      <Link to="/catalogo" className="s2-boton">{TEXTOS.irAlCatalogo}</Link>
    </div>
  );
}
