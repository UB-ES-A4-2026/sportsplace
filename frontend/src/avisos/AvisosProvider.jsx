import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { contarAvisos, leerAviso, leerTodosLosAvisos } from '../api/campana.js';
import { EVENTO_LEIDA } from '../mensajes/bandeja.js';
import {
  CONTADOR_INICIAL, REFRESCO_AVISOS_MS, alContar, alFallarLectura, alLeerAviso, alLeerTodos, alPulsarAviso, lecturasHechas,
  noLeidosVisibles,
} from './avisos.js';
import { ContextoAvisos } from './contexto.js';

// US-116 (T116-3): avisos sin leer del centro, para la insignia de la campana y la página /avisos.
// CA2: se pide `GET /api/avisos/contador` al entrar en la zona privada, en cada cambio de ruta, cada 30 s si la
// pestaña está visible y al volver a hacerla visible; con la pestaña oculta no se pide.
// CA3: si falla, se queda el último valor, sin error, y se reintenta en el siguiente ciclo.
// CA7: pulsar un aviso no leído lo resta al momento, sin esperar a la API (ver «lecturas pendientes» en avisos.js).
export default function AvisosProvider({ activo, children }) {
  const { pathname } = useLocation();
  const [estado, setEstado] = useState(CONTADOR_INICIAL);
  const actual = useRef(CONTADOR_INICIAL);
  const ultimaPeticion = useRef(0);
  const [activoAntes, setActivoAntes] = useState(activo);

  // Al cerrar o abrir sesión se empieza de cero.
  if (activoAntes !== activo) {
    setActivoAntes(activo);
    setEstado(CONTADOR_INICIAL);
  }

  const actualizar = useCallback((cambio) => {
    actual.current = cambio(actual.current);
    setEstado(actual.current);
  }, []);

  const refrescar = useCallback(() => {
    if (!activo) return;
    ultimaPeticion.current += 1;
    const numero = ultimaPeticion.current;
    const hechas = lecturasHechas(actual.current);
    contarAvisos()
      .then((noLeidos) => {
        // Si mientras tanto se ha pedido otro, manda el último.
        if (numero === ultimaPeticion.current) actualizar((anterior) => alContar(anterior, noLeidos, hechas));
      })
      .catch(() => {});
  }, [activo, actualizar]);

  // Al entrar y en cada cambio de ruta.
  useEffect(() => {
    if (!activo) {
      actual.current = CONTADOR_INICIAL;
      return;
    }
    refrescar();
  }, [activo, pathname, refrescar]);

  // Cada 30 s con la pestaña visible, y al volver a hacerla visible.
  useEffect(() => {
    if (!activo) return undefined;
    const visible = () => document.visibilityState === 'visible';
    const temporizador = setInterval(() => {
      if (visible()) refrescar();
    }, REFRESCO_AVISOS_MS);
    const alCambiarVisibilidad = () => {
      if (visible()) refrescar();
    };
    document.addEventListener('visibilitychange', alCambiarVisibilidad);
    return () => {
      clearInterval(temporizador);
      document.removeEventListener('visibilitychange', alCambiarVisibilidad);
    };
  }, [activo, refrescar]);

  // US-47 CA6: al abrir una conversación, la API marca como leídos sus avisos de mensaje. /mensajes/:id lanza
  // EVENTO_LEIDA cuando la ha cargado y marcado: la campana vuelve a contar sin esperar al siguiente cambio de ruta.
  useEffect(() => {
    if (!activo) return undefined;
    window.addEventListener(EVENTO_LEIDA, refrescar);
    return () => window.removeEventListener(EVENTO_LEIDA, refrescar);
  }, [activo, refrescar]);

  // CA6 a CA8: pulsar un aviso no leído lo marca (sin esperar la respuesta) y lo resta de la insignia; uno leído, nada.
  const leer = useCallback((aviso) => {
    if (!activo || !aviso || aviso.leido) return;
    const { id } = aviso;
    actualizar((anterior) => alPulsarAviso(anterior, id));
    leerAviso(id)
      .then(() => {
        // Un contador pedido mientras tanto puede contar ya la lectura o no: se pide otro, que seguro la cuenta.
        actualizar((anterior) => alLeerAviso(anterior, id));
        refrescar();
      })
      .catch(() => actualizar((anterior) => alFallarLectura(anterior, id)));
  }, [activo, actualizar, refrescar]);

  // CA9: «Marcar todos como leídos». Si falla, el error llega a quien lo ha pulsado.
  const leerTodos = useCallback(async () => {
    const marcados = await leerTodosLosAvisos();
    actualizar(alLeerTodos);
    return marcados;
  }, [actualizar]);

  const valor = useMemo(() => ({
    noLeidos: activo ? noLeidosVisibles(estado) : 0,
    leer,
    leerTodos,
    refrescar,
  }), [activo, estado, leer, leerTodos, refrescar]);

  return <ContextoAvisos.Provider value={valor}>{children}</ContextoAvisos.Provider>;
}
