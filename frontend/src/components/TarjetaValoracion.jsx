import { Star } from 'lucide-react';
import { useState } from 'react';
import { ErrorApi } from '../api/cliente.js';
import { valorarPedido } from '../api/accionesPedido.js';
import {
  PUNTUACIONES, TEXTOS, cuerpoDeLaValoracion, datosDeLaValoracion, estadoDeLaValoracion, pedidoConMiValoracion,
  resultadoDelFalloAlValorar, textoPregunta, textoPuntuacion, textoValoracionDe, textoValorarA,
} from '../pedidos/valoracion.js';
import DialogoValoracion from './DialogoValoracion.jsx';
import '../pedidos/valoracion.css';

// US-44 (T44-2): tarjeta «Valoración» de /pedidos/:id, solo en pedidos recibidos (CA2). Va en la columna izquierda,
// debajo de «Datos del pedido» y con su mismo estilo; el panel de la situación no cambia. Según el pedido enseña:
// 1. la pregunta con el plazo y «Valorar a <otro centro>», que abre el diálogo;
// 2. «Ya has valorado este pedido.» y «Tu valoración»;
// 3. «El plazo para valorar este pedido ha terminado.»;
// 4. «Valoración de <otro centro>», si el otro centro me ha valorado.
// Props, como AccionesCancelacion:
// - `onActualizado(pedido)`: el pedido con mi valoración, para enseñarla sin recargar (CA8).
// - `onAviso({ tipo: 'exito', texto })`: «Valoración publicada.».
// - `onFallo(resultado)`: { mensaje, recargar } con un 409 (aviso rojo y recargar el pedido) o { noEncontrado } (404).
//   Los 400 de campo se quedan bajo su campo y la red caída, 500 o 503 dejan el diálogo abierto con lo escrito.
// - `valorar`: la petición; solo se cambia en los tests.
export default function TarjetaValoracion({ pedido, onActualizado, onAviso, onFallo, valorar = valorarPedido }) {
  const [abierto, setAbierto] = useState(false);
  const [aperturas, setAperturas] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [errores, setErrores] = useState({});
  const [fallo, setFallo] = useState(null);

  const estado = estadoDeLaValoracion(pedido);
  if (!estado) return null;
  const { otroCentro } = estado;

  function abrir() {
    setAperturas((n) => n + 1);
    setErrores({});
    setFallo(null);
    setAbierto(true);
  }

  function cerrar() {
    setAbierto(false);
    setErrores({});
    setFallo(null);
  }

  async function publicar(valores) {
    if (enviando) return;
    setEnviando(true);
    setFallo(null);
    let valoracion;
    try {
      valoracion = await valorar(pedido.id, cuerpoDeLaValoracion(valores));
    } catch (error) {
      if (!(error instanceof ErrorApi)) throw error;
      setEnviando(false);
      const resultado = resultadoDelFalloAlValorar(error);
      if (resultado.errores) {
        setErrores(resultado.errores);
        return;
      }
      if (resultado.conservar) {
        setFallo(resultado.mensaje);
        return;
      }
      cerrar();
      onFallo?.({ mensaje: resultado.mensaje, recargar: resultado.recargar, noEncontrado: resultado.noEncontrado });
      return;
    }
    setEnviando(false);
    cerrar();
    onActualizado?.(pedidoConMiValoracion(pedido, valoracion));
    onAviso?.({ tipo: 'exito', texto: TEXTOS.publicada });
  }

  return (
    <section className="pedido-tarjeta pedido-valoracion" aria-labelledby="titulo-valoracion">
      <h2 id="titulo-valoracion" className="pedido-tarjeta-titulo">{TEXTOS.titulo}</h2>

      {estado.puedoValorar && (
        <>
          <p className="pedido-valoracion-texto">{textoPregunta(otroCentro, estado.valorableHasta)}</p>
          <button type="button" className="s2-boton" disabled={enviando} onClick={abrir}>
            <Star size={20} strokeWidth={2.6} aria-hidden="true" />
            {textoValorarA(otroCentro)}
          </button>
          <DialogoValoracion
            key={aperturas}
            abierto={abierto}
            otroCentro={otroCentro}
            enviando={enviando}
            errores={errores}
            fallo={fallo}
            onPublicar={publicar}
            onCancelar={cerrar}
          />
        </>
      )}

      {estado.mia && (
        <>
          <p className="pedido-valoracion-texto">{TEXTOS.yaValorado}</p>
          <ValoracionPublicada titulo={TEXTOS.tuValoracion} valoracion={estado.mia} />
        </>
      )}

      {estado.plazoTerminado && <p className="pedido-valoracion-texto">{TEXTOS.plazoTerminado}</p>}

      {estado.recibida && <ValoracionPublicada titulo={textoValoracionDe(otroCentro)} valoracion={estado.recibida} />}
    </section>
  );
}

// Una valoración publicada: título, estrellas (con «4 de 5 estrellas» para el lector), comentario y fecha. El comentario
// es texto plano: React no interpreta el HTML (CA17).
function ValoracionPublicada({ titulo, valoracion }) {
  const { puntuacion, comentario, fecha } = datosDeLaValoracion(valoracion);
  return (
    <div className="valoracion-publicada">
      <h3>{titulo}</h3>
      <p className="valoracion-fijas">
        {PUNTUACIONES.map((n) => (
          <Star key={n} size={20} strokeWidth={2.4} fill={n <= puntuacion ? 'currentColor' : 'none'} aria-hidden="true" />
        ))}
        <span className="sr-only">{textoPuntuacion(puntuacion)}</span>
      </p>
      {comentario && <p className="valoracion-comentario">{comentario}</p>}
      {fecha && <p className="valoracion-fecha">{fecha}</p>}
    </div>
  );
}
