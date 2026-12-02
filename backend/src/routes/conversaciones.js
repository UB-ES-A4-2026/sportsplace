import { Router } from 'express';
import { methodNotAllowed } from '../errors.js';
import { getConversaciones, requireAuth, requireEmailConfirmado } from '../middleware/auth.js';
import { conversacionNoEncontrada } from '../repositories/conversaciones.js';
import {
  esUuid, validarBandejaConversaciones, validarCursor, validarMensaje, validarNuevaConversacion,
} from '../validation/mensajes.js';

// E05 · US-28: todas las rutas son privadas y exigen el email confirmado. Los
// mensajes no se editan ni se borran: no hay PATCH ni DELETE (CA30).
export function conversacionesRouter() {
  const router = Router();
  router.use(requireAuth, requireEmailConfirmado);

  // US-65 CA3, CA4, CA11, CA12 y CA16: bandeja del centro de la sesión.
  router.get('/', async (request, response) => {
    const consulta = validarBandejaConversaciones(request.query);
    response.json(await getConversaciones(request).listar(request.usuario.id, consulta));
  });

  // US-65 CA5, CA7 y CA13: antes de /:id para no tratarla como UUID.
  router.get('/no-leidas', async (request, response) => {
    response.json(await getConversaciones(request).contarNoLeidas(request.usuario.id));
  });
  router.all('/no-leidas', methodNotAllowed(['GET']));

  // CA20, CA21, CA32, CA33 y CA36: el centro interesado abre la conversación
  // con su primer mensaje.
  router.post('/', async (request, response) => {
    const datos = validarNuevaConversacion(request.body);
    const creada = await getConversaciones(request).crear(request.usuario.id, datos);
    response.status(201).location(`/api/conversaciones/${creada.conversacion.id}`).json(creada);
  });

  // CA22, CA23 y CA31. Un :id que no es un UUID responde como una conversación
  // inexistente, antes de mirar los parámetros.
  router.get('/:id', async (request, response) => {
    if (!esUuid(request.params.id)) throw conversacionNoEncontrada();
    const cursor = validarCursor(request.query);
    response.json(await getConversaciones(request).obtener(request.usuario.id, request.params.id.toLowerCase(), cursor));
  });

  // CA25, CA26 y CA31: escriben el comprador (US-28) y el vendedor (US-77).
  router.post('/:id/mensajes', async (request, response) => {
    if (!esUuid(request.params.id)) throw conversacionNoEncontrada();
    const datos = validarMensaje(request.body);
    const mensaje = await getConversaciones(request).enviar(request.usuario.id, request.params.id.toLowerCase(), datos);
    response.status(201).json({ mensaje });
  });

  // US-65 CA6 y CA14: solo la marca del participante autenticado. Se ignoran
  // cualquier centro o fecha recibidos en el cuerpo.
  router.post('/:id/leida', async (request, response) => {
    if (!esUuid(request.params.id)) throw conversacionNoEncontrada();
    await getConversaciones(request).marcarLeida(request.usuario.id, request.params.id.toLowerCase());
    response.status(204).end();
  });

  router.all('/', methodNotAllowed(['GET', 'POST']));
  router.all('/:id', methodNotAllowed(['GET']));
  router.all('/:id/mensajes', methodNotAllowed(['POST']));
  router.all('/:id/leida', methodNotAllowed(['POST']));

  return router;
}
