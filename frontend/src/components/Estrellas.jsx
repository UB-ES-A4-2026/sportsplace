import { Star } from 'lucide-react';
import { rellenoEstrellas, textoEstrellas } from '../perfil/valoraciones.js';
import '../perfil/valoraciones.css';

// US-45 CA6: cinco estrellas con el relleno proporcional a `valor` (4,3 → cuatro llenas y la quinta al 30 %).
// El dibujo es decorativo: el lector de pantalla lee «4,3 de 5 estrellas» (role="img" con su nombre).
export default function Estrellas({ valor, tamano = 20 }) {
  return (
    <span className="estrellas" role="img" aria-label={textoEstrellas(valor)}>
      {rellenoEstrellas(valor).map((relleno, i) => (
        // Cinco posiciones fijas: la posición es la clave.
        <span key={`estrella-${i + 1}`} className="estrella" style={{ width: tamano, height: tamano }}>
          <Star size={tamano} strokeWidth={2.2} aria-hidden="true" className="estrella-fondo" />
          <span className="estrella-relleno" style={{ width: `${relleno * 100}%` }}>
            <Star size={tamano} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
          </span>
        </span>
      ))}
    </span>
  );
}
