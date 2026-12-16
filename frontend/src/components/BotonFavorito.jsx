import { Heart } from 'lucide-react';
import { etiquetaCorazon } from '../favoritos/favoritos.js';
import useFavorito from '../favoritos/useFavorito.js';
import '../favoritos/favoritos.css';

// US-25: corazón de favorito. Vacío, «Guardar en favoritos»; lleno y rojo, «Quitar de favoritos» (aria-label y
// tooltip). En la tarjeta es un botón redondo encima de la foto; en el detalle (`conTexto`), un botón con el texto
// al lado de «Pedir» y «Escribir al centro». No es un enlace ni va dentro del de la tarjeta: no abre el detalle (CA3).
export default function BotonFavorito({ anuncioId, esFavorito: inicial, onAviso, onCambiado, conTexto = false }) {
  const { esFavorito, alternar } = useFavorito(anuncioId, inicial, { onAviso, onCambiado });
  const etiqueta = etiquetaCorazon(esFavorito);
  const icono = (
    <Heart size={conTexto ? 20 : 24} strokeWidth={2.6} fill={esFavorito ? 'currentColor' : 'none'} aria-hidden="true" />
  );

  function pulsar(evento) {
    evento.preventDefault();
    evento.stopPropagation();
    alternar();
  }

  if (conTexto) {
    return (
      <div className="detalle-boton">
        <button type="button" className="s2-boton s2-boton-secundario boton-favorito-detalle"
          data-favorito={esFavorito} onClick={pulsar}>
          {icono}
          {etiqueta}
        </button>
      </div>
    );
  }
  return (
    <button type="button" className="boton-favorito" data-favorito={esFavorito} aria-label={etiqueta} title={etiqueta}
      onClick={pulsar}>
      {icono}
    </button>
  );
}
