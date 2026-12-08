import { useEffect, useState } from 'react';
import { contarNoLeidas } from '../api/mensajes.js';
import { EVENTO_LEIDA, REFRESCO_NO_LEIDAS_MS } from './bandeja.js';

// US-65 CA7: conversaciones sin leer para la burbuja de «Mensajes». Se vuelve a pedir cada vez que cambia `clave` (la
// ruta, desde la cabecera: «al cargar cada página»), cada 60 s y cuando /mensajes/:id marca una como leída. Sin sesión
// no se pide. Si falla, se queda en 0: la burbuja es una ayuda y no debe romper la cabecera.
export default function useNoLeidas(activo, clave) {
  const [noLeidas, setNoLeidas] = useState(0);
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    if (!activo) return undefined;
    const temporizador = setInterval(() => setVuelta((n) => n + 1), REFRESCO_NO_LEIDAS_MS);
    const alLeer = () => setVuelta((n) => n + 1);
    window.addEventListener(EVENTO_LEIDA, alLeer);
    return () => {
      clearInterval(temporizador);
      window.removeEventListener(EVENTO_LEIDA, alLeer);
    };
  }, [activo]);

  useEffect(() => {
    if (!activo) return undefined;
    const control = new AbortController();
    contarNoLeidas({ signal: control.signal })
      .then((n) => setNoLeidas(Number.isInteger(n) ? n : 0))
      .catch((fallo) => {
        if (fallo?.name !== 'AbortError') setNoLeidas(0);
      });
    return () => control.abort();
  }, [activo, clave, vuelta]);

  return activo ? noLeidas : 0;
}
