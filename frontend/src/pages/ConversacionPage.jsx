import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, History } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { enviarMensaje, marcarLeida, obtenerConversacion } from '../api/mensajes.js';
import useMarcarLeida from '../mensajes/useMarcarLeida.js';
import Aviso from '../components/Aviso.jsx';
import { EVENTO_LEIDA, rutaDeVuelta, TEXTOS as TEXTOS_BANDEJA } from '../mensajes/bandeja.js';
import CabeceraAnuncioMensajes from '../components/CabeceraAnuncioMensajes.jsx';
import CuadroMensaje from '../components/CuadroMensaje.jsx';
import {
  bandaDeEstado,
  conMensajesAnteriores,
  conMensajesNuevos,
  fechaDelMensaje,
  otroCentro,
  REFRESCO_MS,
  resultadoDelFallo,
  TEXTOS,
  tituloConEnlace,
  ultimoId,
} from '../mensajes/conversacion.js';
import { inicialesDe } from '../utilidades/iniciales.js';
import '../mensajes/mensajes.css';

// US-28 T28-3: /mensajes/:id · hilo de una conversación (también la usará US-77 para el vendedor).
export default function ConversacionPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [cargandoAnteriores, setCargandoAnteriores] = useState(false);
  // CA16: «Mensaje enviado.» llega en `state.aviso` desde /mensajes/nueva.
  const [aviso, setAviso] = useState(() => location.state?.aviso ?? null);
  const cerrarAviso = useCallback(() => setAviso(null), []);
  const ultimo = useRef(null);
  const final = useRef(null);
  const bajarAlFinal = useRef(true);
  const clave = `${id}#${intento}`;
  // US-65 CA2: «← Mensajes» vuelve a la bandeja con la pestaña y la página de las que venía (`state.bandeja`).
  const vuelta = rutaDeVuelta(location.state?.bandeja);

  // US-65 CA6 y US-77 CA7: al abrir la conversación (y al llegar mensajes nuevos) queda leída para mi centro; la cabecera vuelve
  // a contar las no leídas. Si falla, no se avisa: la conversación se puede leer igual.
  const marcarYAvisar = useCallback(
    (conversacion) => marcarLeida(conversacion).then(() => window.dispatchEvent(new window.Event(EVENTO_LEIDA))),
    [],
  );
  const marcarComoLeida = useCallback(() => {
    marcarYAvisar(id).catch(() => {});
  }, [id, marcarYAvisar]);

  useEffect(() => {
    const control = new AbortController();
    obtenerConversacion(id, { signal: control.signal })
      .then((datos) => {
        bajarAlFinal.current = true;
        setResultado({ clave, conversacion: datos.conversacion, hilo: datos.mensajes, hayAnteriores: datos.hay_anteriores });
      })
      .catch((fallo) => {
        if (fallo?.name === 'AbortError') return;
        setResultado({ clave, noExiste: fallo?.status === 404, error: fallo?.status !== 404 });
      });
    return () => control.abort();
  }, [id, clave]);

  const actual = resultado?.clave === clave ? resultado : null;
  const hilo = actual?.hilo;

  // El aviso se muestra una vez: se quita del historial para que no vuelva a salir al recargar.
  useEffect(() => {
    if (location.state?.aviso) {
      const bandeja = location.state.bandeja;
      navigate(location.pathname + location.search, { replace: true, state: bandeja ? { bandeja } : null });
    }
  }, [location.pathname, location.search, location.state, navigate]);

  // Último mensaje para el sondeo, y la vista baja al final tras cargar, enviar o recibir.
  useEffect(() => {
    ultimo.current = hilo ? ultimoId(hilo) : null;
    if (hilo && bajarAlFinal.current) {
      final.current?.scrollIntoView?.({ block: 'end' });
      bajarAlFinal.current = false;
    }
  }, [hilo]);

  // CA14: cada 15 s, con la pestaña visible, se piden los mensajes posteriores al último (sin tiempo real).
  const cargado = Boolean(hilo);
  // US-77 CA7 y US-65 CA6: al cargar, se marca como leída y la cabecera vuelve a contar las no leídas.
  useMarcarLeida(id, cargado, marcarYAvisar);
  useEffect(() => {
    if (!cargado) return undefined;
    const control = new AbortController();
    const temporizador = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      obtenerConversacion(id, { despues: ultimo.current ?? undefined, signal: control.signal })
        .then((datos) => {
          if (datos.mensajes.length > 0) {
            bajarAlFinal.current = true;
            marcarComoLeida();
          }
          setResultado((anterior) => (anterior?.clave === clave ? {
            ...anterior, conversacion: datos.conversacion, hilo: conMensajesNuevos(anterior.hilo, datos.mensajes),
          } : anterior));
        })
        .catch(() => {});
    }, REFRESCO_MS);
    return () => {
      window.clearInterval(temporizador);
      control.abort();
    };
  }, [cargado, id, clave, marcarComoLeida]);

  // CA22: «Ver mensajes anteriores» trae los 50 anteriores al primero del hilo.
  async function verAnteriores() {
    setCargandoAnteriores(true);
    try {
      const datos = await obtenerConversacion(id, { antes: hilo[0]?.id });
      setResultado((anterior) => ({
        ...anterior, hilo: conMensajesAnteriores(anterior.hilo, datos.mensajes), hayAnteriores: datos.hay_anteriores,
      }));
    } catch {
      setAviso({ tipo: 'error', texto: resultadoDelFallo(null).aviso });
    } finally {
      setCargandoAnteriores(false);
    }
  }

  // CA11, CA12 y CA17: se envía, se vacía el cuadro y el mensaje se añade al final sin recargar.
  async function enviar(valor) {
    setEnviando(true);
    try {
      const mensaje = await enviarMensaje(id, valor.trim());
      bajarAlFinal.current = true;
      setResultado((anterior) => ({ ...anterior, hilo: conMensajesNuevos(anterior.hilo, [mensaje]) }));
      setTexto('');
    } catch (fallo) {
      setAviso({ tipo: 'error', texto: resultadoDelFallo(fallo).aviso });
    } finally {
      setEnviando(false);
    }
  }

  // E2E-5: un tercer centro (o un id que no existe) ve «Esta conversación no existe.».
  if (actual?.noExiste) {
    return (
      <section className="pagina pagina-mensajes" aria-labelledby="titulo-pagina">
        <div className="mensajes-encabezado">
          <Link to={vuelta} className="enlace-volver">{TEXTOS_BANDEJA.volver}</Link>
          <h1 id="titulo-pagina" className="mensajes-titulo">{TEXTOS.noExiste}</h1>
        </div>
      </section>
    );
  }

  const conversacion = actual?.conversacion;
  const centro = conversacion ? otroCentro(conversacion.otro_centro) : null;
  const banda = conversacion ? bandaDeEstado(conversacion.anuncio.estado) : null;
  const vendedor = conversacion?.soy === 'comprador' ? centro?.nombre : null;

  return (
    <>
      <Aviso aviso={aviso} onCerrar={cerrarAviso} />
      <section className="pagina pagina-mensajes pagina-conversacion" aria-labelledby="titulo-pagina"
        aria-busy={!actual || undefined}>
        {/* Pantalla «Conversación»: el título se ve desde el primer momento, también mientras carga. US-65 CA2: a su
            izquierda, «← Mensajes» (como «← Volver al anuncio» en «Nueva conversación»). */}
        <div className="mensajes-encabezado">
          <Link to={vuelta} className="enlace-volver">{TEXTOS_BANDEJA.volver}</Link>
          <h1 id="titulo-pagina" className="mensajes-titulo">{TEXTOS.conversacion}</h1>
        </div>

        {!actual && <p className="intro-text" role="status">{TEXTOS.cargando}</p>}
        {actual?.error && (
          <div className="ficha-error">
            <p className="intro-text" role="alert">{TEXTOS.errorCarga}</p>
            <button type="button" className="s2-boton" onClick={() => setIntento((n) => n + 1)}>{TEXTOS.reintentar}</button>
          </div>
        )}

        {conversacion && (
          <>
            {/* Diseño con vida (#361): una tarjeta con el otro centro (iniciales decorativas) y el anuncio. */}
            <div className="mensajes-cabecera">
              <div className="mensajes-con-quien">
                <span className="mensajes-avatar" aria-hidden="true">{inicialesDe(centro.nombre)}</span>
                {/* Debajo del título, el otro centro: enlace a su perfil, o «Centro eliminado» sin enlace. */}
                <p className="mensajes-otro-centro">
                  {centro.enlace ? <Link to={centro.enlace}>{centro.nombre}</Link> : centro.nombre}
                </p>
              </div>
              <CabeceraAnuncioMensajes anuncio={conversacion.anuncio} vendedor={vendedor}
                conEnlace={tituloConEnlace(conversacion.anuncio.estado)} />
            </div>
            {banda && (
              <p className="mensajes-banda" role="status"><CircleAlert size={20} strokeWidth={2.6} aria-hidden="true" />{banda}</p>
            )}

            <div className="mensajes-hilo">
              {actual.hayAnteriores && (
                <button type="button" className="s2-boton s2-boton-secundario mensajes-anteriores" disabled={cargandoAnteriores}
                  onClick={verAnteriores}>
                  <History size={16} aria-hidden="true" />
                  {TEXTOS.verAnteriores}
                </button>
              )}
              <ol className="mensajes-lista" aria-label={TEXTOS.conversacion}>
                {hilo.map((mensaje) => (
                  <li key={mensaje.id} className={mensaje.es_mio ? 'mensaje mensaje-mio' : 'mensaje mensaje-otro'}>
                    {/* CA15: React escapa el texto (`<b>` se ve tal cual) y el CSS respeta los saltos de línea. */}
                    <p className="mensaje-texto">{mensaje.texto}</p>
                    <time className="mensaje-fecha" dateTime={mensaje.creado_en}>{fechaDelMensaje(mensaje)}</time>
                  </li>
                ))}
              </ol>
              <div ref={final} />
            </div>

            {/* CA35: si el otro centro ya no está, no se puede escribir. */}
            <div className="mensajes-pie">
              {conversacion.puede_escribir
                ? <CuadroMensaje valor={texto} onCambiar={setTexto} onEnviar={enviar} enviando={enviando} filas={3} />
                : <p className="franja-pausado">{TEXTOS.sinEscribir}</p>}
            </div>
          </>
        )}
      </section>
    </>
  );
}
