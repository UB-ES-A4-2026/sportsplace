import { Bell } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { listarAvisos } from '../api/campana.js';
import { LIMITE_PANEL, RUTA_AVISOS, TEXTOS, etiquetaCampana, textoInsignia } from '../avisos/avisos.js';
import { useAvisos } from '../avisos/contexto.js';
import FilaAviso from './FilaAviso.jsx';
import '../avisos/avisos.css';

// Texto del aviso rojo si falla «Marcar todos como leídos» (guía común: el de cualquier acción que falla).
const ERROR_ACCION = 'No se ha podido completar la acción. Inténtalo de nuevo.';

// US-116 (T116-3): campana de la cabecera, entre «Mensajes» y «Publicar anuncio». Insignia roja con los no leídos
// (CA1) y `aria-label` «Avisos (n sin leer)». Al pulsarla se abre el panel con los 10 más recientes (CA4), que se
// cierra al pulsar fuera, con Esc, al volver a pulsar la campana o al navegar (CA5).
export default function CampanaAvisos() {
  const { noLeidos } = useAvisos();
  const { pathname } = useLocation();
  const [abierto, setAbierto] = useState(false);
  const [ruta, setRuta] = useState(pathname);
  const contenedor = useRef(null);
  const boton = useRef(null);
  const idPanel = useId();

  // CA5: al navegar se cierra.
  if (ruta !== pathname) {
    setRuta(pathname);
    setAbierto(false);
  }

  useEffect(() => {
    if (!abierto) return undefined;
    function alPulsarFuera(evento) {
      if (!contenedor.current?.contains(evento.target)) setAbierto(false);
    }
    function alPulsarTecla(evento) {
      if (evento.key !== 'Escape') return;
      setAbierto(false);
      boton.current?.focus();
    }
    document.addEventListener('pointerdown', alPulsarFuera);
    document.addEventListener('keydown', alPulsarTecla);
    return () => {
      document.removeEventListener('pointerdown', alPulsarFuera);
      document.removeEventListener('keydown', alPulsarTecla);
    };
  }, [abierto]);

  const insignia = textoInsignia(noLeidos);
  return (
    <div className="campana" ref={contenedor}>
      <button ref={boton} type="button" className="campana-boton" aria-label={etiquetaCampana(noLeidos)}
        aria-expanded={abierto} aria-controls={idPanel} onClick={() => setAbierto((valor) => !valor)}>
        <Bell size={24} strokeWidth={2.4} aria-hidden="true" />
        {/* En el menú de móvil la campana va en columna con los enlaces: allí se ve «Avisos» al lado (en escritorio, no). */}
        <span className="campana-texto" aria-hidden="true">{TEXTOS.titulo}</span>
        {insignia && <span className="campana-insignia" aria-hidden="true">{insignia}</span>}
      </button>
      {abierto && <PanelAvisos id={idPanel} onCerrar={() => setAbierto(false)} />}
    </div>
  );
}

// Panel de la campana: «Avisos», «Marcar todos como leídos» (solo con no leídos), los 10 más recientes y «Ver todos
// los avisos». Abrirlo no marca nada como leído (CA4).
function PanelAvisos({ id, onCerrar }) {
  const { noLeidos, leer, leerTodos } = useAvisos();
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState(null);
  const [todosLeidos, setTodosLeidos] = useState(false);
  const [leidos, setLeidos] = useState(() => new Set());
  const [errorAccion, setErrorAccion] = useState(false);

  useEffect(() => {
    const control = new AbortController();
    listarAvisos({ limite: LIMITE_PANEL }, { signal: control.signal })
      .then((lista) => setResultado({ intento, avisos: lista.avisos ?? [] }))
      .catch((fallo) => {
        if (fallo?.name !== 'AbortError') setResultado({ intento, error: true });
      });
    return () => control.abort();
  }, [intento]);

  const actual = resultado?.intento === intento ? resultado : null;
  const ahora = new Date();
  const avisos = (actual?.avisos ?? []).map((aviso) => (
    todosLeidos || leidos.has(aviso.id) ? { ...aviso, leido: true } : aviso
  ));

  function pulsarAviso(aviso) {
    leer(aviso);
    setLeidos((anteriores) => new Set(anteriores).add(aviso.id));
    onCerrar();
  }

  async function marcarTodos() {
    setErrorAccion(false);
    try {
      await leerTodos();
      setTodosLeidos(true);
    } catch {
      setErrorAccion(true);
    }
  }

  const idTitulo = `${id}-titulo`;
  return (
    <section id={id} className="campana-panel" aria-labelledby={idTitulo}>
      <div className="campana-panel-cabecera">
        <h2 id={idTitulo}>{TEXTOS.titulo}</h2>
        {noLeidos > 0 && !todosLeidos && (
          <button type="button" className="campana-marcar" onClick={marcarTodos}>{TEXTOS.marcarTodos}</button>
        )}
      </div>
      {errorAccion && <p className="campana-panel-estado campana-panel-error" role="alert">{ERROR_ACCION}</p>}

      {/* CA4: «Cargando…» y, si falla, «No se ha podido cargar. » con «Reintentar». */}
      {!actual && <p className="campana-panel-estado" role="status">{TEXTOS.cargando}</p>}
      {actual?.error && (
        <p className="campana-panel-estado" role="alert">
          {TEXTOS.error}
          <button type="button" className="campana-marcar" onClick={() => setIntento((n) => n + 1)}>{TEXTOS.reintentar}</button>
        </p>
      )}
      {actual?.avisos && avisos.length === 0 && <p className="campana-panel-estado">{TEXTOS.vacio}</p>}
      {avisos.length > 0 && (
        <ul className="avisos-lista campana-lista">
          {avisos.map((aviso) => <FilaAviso key={aviso.id} aviso={aviso} ahora={ahora} onPulsar={pulsarAviso} />)}
        </ul>
      )}

      <div className="campana-panel-pie">
        <Link to={RUTA_AVISOS} onClick={onCerrar}>{TEXTOS.verTodos}</Link>
      </div>
    </section>
  );
}
