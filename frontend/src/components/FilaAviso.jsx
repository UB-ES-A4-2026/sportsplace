import { Bell, Box, MessageCircle } from 'lucide-react';
import { Link } from 'react-router';
import { TEXTOS, fechaRelativa, iconoDelAviso } from '../avisos/avisos.js';

// US-47: el aviso de un mensaje lleva un bocadillo; los de pedido (US-83), la caja de «Pedidos»; el resto, la campana.
const ICONOS = { mensaje: MessageCircle, pedido: Box, aviso: Bell };

// US-116: un aviso del panel de la campana o de /avisos. Toda la fila lleva a `enlace` (CA7); al pulsarla, `onPulsar`
// lo marca como leído si no lo estaba. Sin leer: punto azul y texto en negrita. El icono de su tipo es decorativo.
export default function FilaAviso({ aviso, ahora, onPulsar }) {
  const sinLeer = !aviso.leido;
  const tipo = iconoDelAviso(aviso.tipo);
  const Icono = ICONOS[tipo];
  return (
    <li className={sinLeer ? 'aviso-fila aviso-fila-sin-leer' : 'aviso-fila'}>
      <Link to={aviso.enlace} className="aviso-enlace" onClick={() => onPulsar(aviso)}>
        <span className="aviso-punto" aria-hidden={!sinLeer}>
          {sinLeer && <span className="sr-only">{TEXTOS.sinLeer}</span>}
        </span>
        <span className={`aviso-icono aviso-icono--${tipo}`} aria-hidden="true">
          <Icono size={18} strokeWidth={2.4} />
        </span>
        <span className="aviso-texto">{aviso.texto}</span>
        <span className="aviso-fecha">{fechaRelativa(aviso.creado_en, ahora)}</span>
      </Link>
    </li>
  );
}
