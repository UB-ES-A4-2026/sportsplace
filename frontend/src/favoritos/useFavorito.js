import { useCallback, useRef, useState } from 'react';
import { guardarFavorito, quitarFavorito } from '../api/anuncios.js';
import { avisoDeFallo, avisoTrasCambio } from './favoritos.js';

// US-25 CA1 y CA2: estado del corazón de un anuncio. Al pulsarlo cambia al momento (actualización optimista) y llama
// a la API; si falla, vuelve al estado anterior. Cada resultado se avisa con `onAviso` (verde o rojo) y, si ha ido
// bien, `onCambiado(esFavorito)` deja que la pantalla reaccione (en /favoritos, quitar la tarjeta).
// `inicial` es `es_favorito` de la API (CA4): si cambia (otra carga de la pantalla), el corazón lo sigue.
export default function useFavorito(anuncioId, inicial, { onAviso, onCambiado } = {}) {
  const [esFavorito, setEsFavorito] = useState(Boolean(inicial));
  const [deLaApi, setDeLaApi] = useState(Boolean(inicial));
  const enCurso = useRef(false);

  if (deLaApi !== Boolean(inicial)) {
    setDeLaApi(Boolean(inicial));
    setEsFavorito(Boolean(inicial));
  }

  const alternar = useCallback(async () => {
    // Mientras va una petición, otro clic no lanza otra: así el corazón no se desordena con dos respuestas.
    if (enCurso.current) return;
    enCurso.current = true;
    const nuevo = !esFavorito;
    setEsFavorito(nuevo);
    try {
      await (nuevo ? guardarFavorito(anuncioId) : quitarFavorito(anuncioId));
      onAviso?.(avisoTrasCambio(nuevo));
      onCambiado?.(nuevo);
    } catch (fallo) {
      setEsFavorito(!nuevo);
      onAviso?.(avisoDeFallo(fallo));
    } finally {
      enCurso.current = false;
    }
  }, [anuncioId, esFavorito, onAviso, onCambiado]);

  return { esFavorito, alternar };
}
