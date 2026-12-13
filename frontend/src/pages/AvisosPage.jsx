import { Bell, BellDot, CheckCheck, Inbox } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { listarAvisos } from '../api/campana.js';
import {
  PESTANAS_AVISOS, POR_PAGINA_AVISOS, TEXTOS, paginaDeUrl, parametrosDeAvisos, pestanaDeUrl, totalDePaginas, vacioDeAvisos,
} from '../avisos/avisos.js';
import { useAvisos } from '../avisos/contexto.js';
import Aviso from '../components/Aviso.jsx';
import FilaAviso from '../components/FilaAviso.jsx';
import '../avisos/avisos.css';
import '../mensajes/bandeja.css';

const ICONOS = { todos: Inbox, 'sin-leer': BellDot };
const ERROR_ACCION = 'No se ha podido completar la acción. Inténtalo de nuevo.';

// US-116 (T116-3): /avisos · «Avisos». Pestañas «Todos» y «Sin leer», «Marcar todos como leídos» y la lista de 20 en
// 20 con «Anterior» y «Siguiente». Ver la lista no marca nada como leído (CA6): solo pulsar un aviso o el botón.
export default function AvisosPage() {
  const [parametros, setParametros] = useSearchParams();
  const pestana = pestanaDeUrl(parametros.get('pestana'));
  const pagina = paginaDeUrl(parametros.get('pagina'));
  const { noLeidos, leer, leerTodos } = useAvisos();
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState(null);
  const [aviso, setAviso] = useState(null);
  const cerrarAviso = useCallback(() => setAviso(null), []);
  const clave = `${pestana}#${pagina}#${intento}`;

  useEffect(() => {
    const control = new AbortController();
    listarAvisos({ pagina, limite: POR_PAGINA_AVISOS, soloNoLeidos: pestana === 'sin-leer' }, { signal: control.signal })
      .then((lista) => setResultado({ clave, lista, leidos: [], todos: false }))
      .catch((fallo) => {
        if (fallo?.name !== 'AbortError') setResultado({ clave, error: true });
      });
    return () => control.abort();
  }, [pestana, pagina, clave]);

  const actual = resultado?.clave === clave ? resultado : null;

  // Una página mayor que la última va a la última, sin otra entrada en el historial (como /mensajes).
  const ultima = actual?.lista ? totalDePaginas(actual.lista.total, POR_PAGINA_AVISOS) : null;
  useEffect(() => {
    if (ultima && pagina > ultima && actual.lista.total > 0) {
      setParametros(parametrosDeAvisos(pestana, ultima), { replace: true });
    }
  }, [ultima, pagina, pestana, actual, setParametros]);

  function cambiarPestana(nueva) {
    if (nueva !== pestana) setParametros(parametrosDeAvisos(nueva));
  }

  // Flechas izquierda/derecha entre pestañas (patrón de pestañas accesibles, como en /mensajes).
  function teclaEnPestanas(evento) {
    if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;
    evento.preventDefault();
    const otra = PESTANAS_AVISOS[(PESTANAS_AVISOS.indexOf(pestana) + 1) % PESTANAS_AVISOS.length];
    cambiarPestana(otra);
    document.getElementById(`pestana-avisos-${otra}`)?.focus();
  }

  // CA7: el aviso pulsado deja de ir en negrita.
  function pulsarAviso(pulsado) {
    leer(pulsado);
    setResultado((anterior) => (anterior?.lista ? { ...anterior, leidos: [...anterior.leidos, pulsado.id] } : anterior));
  }

  // CA9: «Marcar todos como leídos»: la insignia pasa a 0 y ningún aviso va en negrita.
  async function marcarTodos() {
    try {
      await leerTodos();
      setResultado((anterior) => (anterior?.lista ? { ...anterior, todos: true } : anterior));
    } catch {
      setAviso({ tipo: 'error', texto: ERROR_ACCION });
    }
  }

  const hayNoLeidos = !actual?.todos && (noLeidos > 0 || (actual?.lista?.no_leidos ?? 0) > 0);

  return (
    <section className="bandeja-pagina avisos-pagina">
      <Aviso aviso={aviso} onCerrar={cerrarAviso} />
      <div className="bandeja-cabecera">
        <div className="avisos-titulo">
          <h1>{TEXTOS.titulo}</h1>
          {hayNoLeidos && (
            <button type="button" className="s2-boton s2-boton-secundario avisos-marcar" onClick={marcarTodos}>
              <CheckCheck size={20} strokeWidth={2.6} aria-hidden="true" />
              {TEXTOS.marcarTodos}
            </button>
          )}
        </div>

        <div className="bandeja-pestanas" role="tablist" aria-label={TEXTOS.titulo} onKeyDown={teclaEnPestanas}>
          {PESTANAS_AVISOS.map((valor) => {
            const Icono = ICONOS[valor];
            return (
              <button key={valor} id={`pestana-avisos-${valor}`} type="button" role="tab" aria-selected={valor === pestana}
                aria-controls="panel-avisos" tabIndex={valor === pestana ? 0 : -1} className="bandeja-pestana"
                onClick={() => cambiarPestana(valor)}>
                <Icono size={22} strokeWidth={2.4} aria-hidden="true" />
                {TEXTOS.pestanas[valor]}
              </button>
            );
          })}
        </div>
      </div>

      <div id="panel-avisos" className="bandeja-panel" role="tabpanel" aria-labelledby={`pestana-avisos-${pestana}`}>
        {!actual && <p className="intro-text" role="status">{TEXTOS.cargando}</p>}
        {actual?.error && (
          <p className="intro-text" role="alert">
            {TEXTOS.error}
            <button type="button" className="boton-enlace" onClick={() => setIntento((n) => n + 1)}>{TEXTOS.reintentar}</button>
          </p>
        )}
        {actual?.lista && (
          <ListaAvisos actual={actual} pestana={pestana} pagina={pagina} onPulsar={pulsarAviso}
            irAPagina={(n) => setParametros(parametrosDeAvisos(pestana, n))} />
        )}
      </div>
    </section>
  );
}

function ListaAvisos({ actual, pestana, pagina, onPulsar, irAPagina }) {
  const { lista, leidos, todos } = actual;
  const avisos = (lista.avisos ?? []).map((aviso) => (todos || leidos.includes(aviso.id) ? { ...aviso, leido: true } : aviso));

  if (avisos.length === 0 && pagina === 1) {
    return (
      <div className="bandeja-vacia">
        <span className="bandeja-vacia-icono" aria-hidden="true"><Bell size={44} strokeWidth={2} /></span>
        <p className="intro-text">{vacioDeAvisos(pestana)}</p>
      </div>
    );
  }

  const paginas = totalDePaginas(lista.total, POR_PAGINA_AVISOS);
  const ahora = new Date();
  return (
    <>
      <ul className="avisos-lista">
        {avisos.map((aviso) => <FilaAviso key={aviso.id} aviso={aviso} ahora={ahora} onPulsar={onPulsar} />)}
      </ul>
      {paginas > 1 && (
        <nav className="paginacion" aria-label={TEXTOS.paginacion}>
          <button type="button" className="boton-secundario" disabled={pagina <= 1} onClick={() => irAPagina(pagina - 1)}>
            {TEXTOS.anterior}
          </button>
          <span>Página {Math.min(pagina, paginas)} de {paginas}</span>
          <button type="button" className="boton-secundario" disabled={pagina >= paginas} onClick={() => irAPagina(pagina + 1)}>
            {TEXTOS.siguiente}
          </button>
        </nav>
      )}
    </>
  );
}
