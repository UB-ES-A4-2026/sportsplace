import { Star } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
  COMENTARIO_MAX, PUNTUACIONES, TEXTOS, etiquetaEstrellas, longitudComentario, textoAvisoPublica, textoValorarA,
  validarValoracion,
} from '../pedidos/valoracion.js';
import '../pedidos/valoracion.css';

// US-44 (T44-2): diálogo «Valorar a <otro centro>» (pantalla, «Diálogo»):
// 1. cinco estrellas seleccionables, con el teclado (son botones de opción: flechas para moverse) y con las etiquetas
//    «1 estrella» … «5 estrellas»;
// 2. «Comentario (opcional)» con el contador «0/500»;
// 3. «Tu valoración será pública en el perfil de <otro centro> y no se podrá modificar.»;
// 4. «Cancelar» y «Publicar valoración».
// Valida al pulsar «Publicar valoración» y no envía nada si hay errores (CA6, CA7). Mientras `enviando`, «Publicando…»
// y no se puede cerrar (CA8). `fallo` es el aviso de red o 5xx, que se enseña dentro sin perder lo escrito. Quien lo usa
// le cambia la `key` al abrirlo, para que empiece vacío cada vez.
export default function DialogoValoracion({
  abierto, otroCentro, enviando = false, errores: erroresServidor, fallo, onPublicar, onCancelar,
}) {
  const dialogo = useRef(null);
  const id = useId();
  const [puntuacion, setPuntuacion] = useState(null);
  const [comentario, setComentario] = useState('');
  const [erroresLocales, setErroresLocales] = useState({});
  const [intentado, setIntentado] = useState(false);
  const errores = { ...erroresLocales, ...erroresServidor };

  useEffect(() => {
    const elemento = dialogo.current;
    if (abierto && !elemento.open) elemento.showModal?.();
    if (!abierto && elemento.open) elemento.close?.();
  }, [abierto]);

  function cancelar() {
    if (!enviando) onCancelar();
  }

  // Tras un primer intento, los errores se actualizan al cambiar (como el resto de formularios).
  function cambiar(valores) {
    if (intentado) setErroresLocales(validarValoracion(valores));
  }

  function elegir(n) {
    setPuntuacion(n);
    cambiar({ puntuacion: n, comentario });
  }

  function escribir(texto) {
    setComentario(texto);
    cambiar({ puntuacion, comentario: texto });
  }

  function publicar(evento) {
    evento.preventDefault();
    if (enviando) return;
    setIntentado(true);
    const encontrados = validarValoracion({ puntuacion, comentario });
    setErroresLocales(encontrados);
    if (Object.keys(encontrados).length > 0) {
      const campo = encontrados.puntuacion
        ? dialogo.current?.querySelector(`input[name="${id}-puntuacion"]`)
        : document.getElementById(`${id}-comentario`);
      campo?.focus();
      return;
    }
    onPublicar({ puntuacion, comentario });
  }

  const caracteres = longitudComentario(comentario);

  return (
    <dialog
      ref={dialogo}
      className="dialogo dialogo-rechazo dialogo-valoracion"
      aria-labelledby={`${id}-titulo`}
      aria-describedby={`${id}-nota`}
      onCancel={(evento) => { evento.preventDefault(); cancelar(); }}
      onClick={(evento) => { if (evento.target === dialogo.current) cancelar(); }}
    >
      <form className="dialogo-contenido" onSubmit={publicar} noValidate>
        <h2 id={`${id}-titulo`}>{textoValorarA(otroCentro)}</h2>

        <fieldset className="valoracion-campo-estrellas"
          aria-describedby={errores.puntuacion ? `${id}-puntuacion-error` : undefined}>
          <legend>{TEXTOS.puntuacion}</legend>
          <div className="valoracion-estrellas">
            {PUNTUACIONES.map((n) => (
              <label key={n} className={puntuacion !== null && n <= puntuacion ? 'valoracion-estrella valoracion-estrella-llena' : 'valoracion-estrella'}>
                <input type="radio" name={`${id}-puntuacion`} value={n} checked={puntuacion === n} disabled={enviando}
                  aria-label={etiquetaEstrellas(n)} onChange={() => elegir(n)} />
                <Star size={34} strokeWidth={2.2} fill={puntuacion !== null && n <= puntuacion ? 'currentColor' : 'none'} aria-hidden="true" />
              </label>
            ))}
          </div>
          {errores.puntuacion && <p id={`${id}-puntuacion-error`} className="campo-error">{errores.puntuacion}</p>}
        </fieldset>

        <div className="campo">
          <label htmlFor={`${id}-comentario`}>{TEXTOS.comentario}</label>
          <textarea id={`${id}-comentario`} rows={4} value={comentario} disabled={enviando}
            aria-invalid={errores.comentario ? 'true' : undefined}
            aria-describedby={`${id}-contador${errores.comentario ? ` ${id}-comentario-error` : ''}`}
            onChange={(evento) => escribir(evento.target.value)} />
          <div className="campo-pie">
            {errores.comentario
              ? <p id={`${id}-comentario-error`} className="campo-error">{errores.comentario}</p>
              : <span />}
            <span id={`${id}-contador`} className={caracteres > COMENTARIO_MAX ? 'contador contador-excedido' : 'contador'}>
              {caracteres}/{COMENTARIO_MAX}
            </span>
          </div>
        </div>

        <p id={`${id}-nota`} className="valoracion-nota">{textoAvisoPublica(otroCentro)}</p>
        {fallo && <p className="valoracion-fallo" role="alert">{fallo}</p>}

        <div className="dialogo-botones">
          <button type="button" className="boton-secundario" onClick={cancelar} disabled={enviando}>{TEXTOS.cancelar}</button>
          <button type="submit" className="s2-boton" disabled={enviando}>
            {enviando ? TEXTOS.publicando : TEXTOS.publicar}
          </button>
        </div>
      </form>
    </dialog>
  );
}
