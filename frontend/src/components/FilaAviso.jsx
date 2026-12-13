import { Link } from 'react-router';
import { TEXTOS, fechaRelativa } from '../avisos/avisos.js';

// US-116: un aviso del panel de la campana o de /avisos. Toda la fila lleva a `enlace` (CA7); al pulsarla, `onPulsar`
// lo marca como leído si no lo estaba. Sin leer: punto azul y texto en negrita.
export default function FilaAviso({ aviso, ahora, onPulsar }) {
  const sinLeer = !aviso.leido;
  return (
    <li className={sinLeer ? 'aviso-fila aviso-fila-sin-leer' : 'aviso-fila'}>
      <Link to={aviso.enlace} className="aviso-enlace" onClick={() => onPulsar(aviso)}>
        <span className="aviso-punto" aria-hidden={!sinLeer}>
          {sinLeer && <span className="sr-only">{TEXTOS.sinLeer}</span>}
        </span>
        <span className="aviso-texto">{aviso.texto}</span>
        <span className="aviso-fecha">{fechaRelativa(aviso.creado_en, ahora)}</span>
      </Link>
    </li>
  );
}
