import { Router } from 'express';
import { methodNotAllowed } from '../errors.js';
import { getAvisos, requireAuth, requireEmailConfirmado } from '../middleware/auth.js';
import { avisoNoEncontrado } from '../repositories/avisos.js';
import { esUuid } from '../validation/mensajes.js';
import { validarListaAvisos } from '../validation/avisos.js';

// E09 · US-116 (T116-1). CA17: todas las rutas exigen sesión; leer los avisos
// no exige el email confirmado y marcarlos sí.
export function avisosRouter() {
  const router = Router();
  router.use(requireAuth);

  // CA13.
  router.get('/contador', async (request, response) => {
    response.json(await getAvisos(request).contador(request.usuario.id));
  });

  // CA14 (la campana pide limite=10, CA4).
  router.get('/', async (request, response) => {
    const parametros = validarListaAvisos(request.query);
    response.json(await getAvisos(request).listar(request.usuario.id, parametros));
  });

  // CA16 y CA9. Va antes de /:id para que «leer-todos» no se tome por un id.
  router.post('/leer-todos', requireEmailConfirmado, async (request, response) => {
    response.json(await getAvisos(request).leerTodos(request.usuario.id));
  });

  // CA15. Un :id que no es un UUID responde como un aviso inexistente.
  router.post('/:id/leer', requireEmailConfirmado, async (request, response) => {
    if (!esUuid(request.params.id)) throw avisoNoEncontrado();
    response.json(await getAvisos(request).leer(request.usuario.id, request.params.id.toLowerCase()));
  });

  router.all('/', methodNotAllowed(['GET']));
  router.all('/contador', methodNotAllowed(['GET']));
  router.all('/leer-todos', methodNotAllowed(['POST']));
  router.all('/:id/leer', methodNotAllowed(['POST']));

  return router;
}
