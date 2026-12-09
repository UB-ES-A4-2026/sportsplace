import { useEffect } from 'react';
import { marcarLeida } from '../api/mensajes.js';

// US-77 CA7: al abrir /mensajes/:id, cuando la conversación ya ha cargado, se marca como leída para mi centro
// (POST /api/conversaciones/:id/leida). Si falla, se queda sin leer y no se enseña ningún error: la conversación
// se puede leer igual y la próxima vez que se abra se vuelve a intentar.
export default function useMarcarLeida(id, cargada, marcar = marcarLeida) {
  useEffect(() => {
    if (!cargada) return;
    marcar(id).catch(() => {});
  }, [id, cargada, marcar]);
}
