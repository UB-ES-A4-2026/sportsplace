import { Inbox, MessageCircle, ShoppingBasket, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listarConversaciones } from '../api/mensajes.js';
import {
  ROLES,
  TEXTOS,
  filaDeConversacion,
  paginaDeUrl,
  parametrosDeBandeja,
  rolDeUrl,
  totalDePaginas,
  vacioDe,
} from '../mensajes/bandeja.js';
import '../mensajes/bandeja.css';

const ICONOS = { todas: Inbox, comprador: ShoppingBasket, vendedor: Store };

// US-65 (T65-2): /mensajes · «Mensajes», con las pestañas «Todas», «Como comprador» y «Como vendedor», 20 por página.
export default function MensajesPage() {
  const [parametros, setParametros] = useSearchParams();
  const rol = rolDeUrl(parametros.get('rol'));
  const pagina = paginaDeUrl(parametros.get('pagina'));
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState(null);
  const clave = `${rol}#${pagina}#${intento}`;

  useEffect(() => {
    const control = new AbortController();
    listarConversaciones({ rol, pagina }, { signal: control.signal })
      .then((lista) => setResultado({ clave, lista }))
      .catch((fallo) => {
        if (fallo?.name === 'AbortError') return;
        setResultado({ clave, error: true });
      });
    return () => control.abort();
  }, [rol, pagina, clave]);

  const actual = resultado?.clave === clave ? resultado : null;

  // CA12: una página mayor que la última llega vacía; la web va a la última (sin otra entrada en el historial).
  const ultima = actual?.lista ? totalDePaginas(actual.lista.total, actual.lista.por_pagina) : null;
  useEffect(() => {
    if (ultima && pagina > ultima && actual.lista.total > 0) {
      setParametros(parametrosDeBandeja(rol, ultima), { replace: true });
    }
  }, [ultima, pagina, rol, actual, setParametros]);

  // CA3: cada pestaña cambia la URL sin recargar y vuelve a la página 1.
  function cambiarPestana(nueva) {
    if (nueva !== rol) setParametros(parametrosDeBandeja(nueva));
  }

  // Flechas izquierda/derecha entre pestañas (patrón de pestañas accesibles, como en /pedidos).
  function teclaEnPestanas(evento) {
    if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;
    evento.preventDefault();
    const paso = evento.key === 'ArrowRight' ? 1 : ROLES.length - 1;
    const otra = ROLES[(ROLES.indexOf(rol) + paso) % ROLES.length];
    cambiarPestana(otra);
    document.getElementById(`pestana-${otra}`)?.focus();
  }

  return (
    <section className="bandeja-pagina">
      <div className="bandeja-cabecera">
        <h1>{TEXTOS.titulo}</h1>

        <div className="bandeja-pestanas" role="tablist" aria-label={TEXTOS.titulo} onKeyDown={teclaEnPestanas}>
          {ROLES.map((valor) => {
            const Icono = ICONOS[valor];
            return (
              <button
                key={valor}
                id={`pestana-${valor}`}
                type="button"
                role="tab"
                aria-selected={valor === rol}
                aria-controls="panel-mensajes"
                tabIndex={valor === rol ? 0 : -1}
                className="bandeja-pestana"
                onClick={() => cambiarPestana(valor)}
              >
                <Icono size={22} strokeWidth={2.4} aria-hidden="true" />
                {TEXTOS.pestanas[valor]}
              </button>
            );
          })}
        </div>
      </div>

      <div id="panel-mensajes" className="bandeja-panel" role="tabpanel" aria-labelledby={`pestana-${rol}`}>
        {/* CA9: «Cargando…» y, si falla, «No se ha podido cargar. » con «Reintentar». */}
        {!actual && <p className="intro-text" role="status">{TEXTOS.cargando}</p>}
        {actual?.error && (
          <p className="intro-text" role="alert">
            {TEXTOS.error}
            <button type="button" className="boton-enlace" onClick={() => setIntento((n) => n + 1)}>
              {TEXTOS.reintentar}
            </button>
          </p>
        )}
        {actual?.lista && (
          <Bandeja
            lista={actual.lista}
            rol={rol}
            pagina={pagina}
            irAPagina={(n) => setParametros(parametrosDeBandeja(rol, n))}
          />
        )}
      </div>
    </section>
  );
}

function Bandeja({ lista, rol, pagina, irAPagina }) {
  const conversaciones = lista.conversaciones ?? [];

  if (conversaciones.length === 0 && pagina === 1) {
    const vacio = vacioDe(rol);
    return (
      <div className="bandeja-vacia">
        <span className="bandeja-vacia-icono" aria-hidden="true"><MessageCircle size={44} strokeWidth={2} /></span>
        <p className="intro-text">{vacio.texto}</p>
        {vacio.enlace && <Link to={vacio.enlace.ruta} className="boton-enlace">{vacio.enlace.texto}</Link>}
      </div>
    );
  }

  const paginas = totalDePaginas(lista.total, lista.por_pagina);
  // CA2: la conversación recibe la pestaña y la página de la bandeja para que «← Mensajes» vuelva a ellas.
  const busqueda = `?${parametrosDeBandeja(rol, pagina)}`;
  const ahora = new Date();

  return (
    <>
      <ul className="bandeja-lista">
        {conversaciones.map((conversacion) => filaDeConversacion(conversacion, ahora)).map((fila) => (
          <li key={fila.id} className={fila.sinLeer ? 'bandeja-fila bandeja-fila-sin-leer' : 'bandeja-fila'}>
            {/* CA2: toda la fila lleva a /mensajes/:id. */}
            <Link to={fila.ruta} state={{ bandeja: busqueda }} className="bandeja-enlace">
              {fila.foto
                ? <img className="bandeja-foto" src={fila.foto} alt="" width="48" height="48" loading="lazy" />
                : <span className="bandeja-foto bandeja-sin-foto" aria-hidden="true"><MessageCircle size={22} strokeWidth={1.8} /></span>}
              <span className="bandeja-texto">
                {/* CA5 y CA8: el otro centro, en negrita si está sin leer; «Centro eliminado» si ya no está. */}
                <span className={fila.centroEliminado ? 'bandeja-centro bandeja-centro-eliminado' : 'bandeja-centro'}>{fila.centro}</span>
                <span className="bandeja-anuncio">
                  {fila.retirado ? <><s>{fila.titulo}</s> {TEXTOS.retirado}</> : fila.titulo}
                </span>
                {fila.resumen && <span className="bandeja-resumen">{fila.resumen}</span>}
              </span>
              <span className="bandeja-lado">
                {fila.fechaIso && <time className="bandeja-fecha" dateTime={fila.fechaIso}>{fila.fecha}</time>}
                {fila.sinLeer && <span className="bandeja-punto"><span className="sr-only">{TEXTOS.sinLeer}</span></span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {paginas > 1 && (
        <nav className="paginacion" aria-label="Paginación">
          <button type="button" className="boton-secundario" disabled={pagina <= 1}
            onClick={() => irAPagina(pagina - 1)}>{TEXTOS.anterior}</button>
          <span>Página {Math.min(pagina, paginas)} de {paginas}</span>
          <button type="button" className="boton-secundario" disabled={pagina >= paginas}
            onClick={() => irAPagina(pagina + 1)}>{TEXTOS.siguiente}</button>
        </nav>
      )}
    </>
  );
}
