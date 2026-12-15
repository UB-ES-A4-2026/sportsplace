import { Router } from 'express';
import { methodNotAllowed } from '../errors.js';
import { getPedidos, requireAuth, requireEmailConfirmado } from '../middleware/auth.js';
import { validarEntregaPedido } from '../validation/entrega-pedido.js';
import { validarListaPedidos, validarPedido } from '../validation/pedidos.js';
import { validarCancelacionPedido } from '../validation/cancelar-pedido.js';
import { validarRechazoPedido } from '../validation/rechazar-pedido.js';
import { esIdDePedido, pedidoNoEncontrado } from '../repositories/pedidos.js';

// E06: todas las rutas de pedidos son privadas y exigen el email confirmado.
export function pedidosRouter() {
  const router = Router();
  router.use(requireAuth, requireEmailConfirmado);

  // US-109 (CA10-CA13): bandeja de pedidos recibidos o realizados por el centro.
  router.get('/', async (request, response) => {
    const consulta = validarListaPedidos(request.query);
    response.json(await getPedidos(request).listar(request.usuario.id, consulta));
  });

  // US-109 CA12: pedidos recibidos pendientes. Va antes que /:id.
  router.get('/contador', async (request, response) => {
    response.json(await getPedidos(request).contador(request.usuario.id));
  });

  router.post('/', async (request, response) => {
    const datos = { ...validarPedido(request.body), ...validarEntregaPedido(request.body) };
    const pedido = await getPedidos(request).crear(request.usuario.id, datos);
    response.status(201).location(`/api/pedidos/${pedido.id}`).json({ pedido });
  });

  // US-108 (CA10-CA14): detalle de un pedido del que el centro es parte.
  router.get('/:id', async (request, response) => {
    const pedido = await getPedidos(request).obtener(request.usuario.id, request.params.id);
    response.json({ pedido });
  });

  router.post('/:id/aceptar', async (request, response) => {
    const pedido = await getPedidos(request).aceptar(request.usuario.id, request.params.id);
    response.json({ pedido });
  });

  router.post('/:id/rechazar', async (request, response) => {
    const datos = validarRechazoPedido(request.body);
    const pedido = await getPedidos(request).rechazar(request.usuario.id, request.params.id, datos);
    response.json({ pedido });
  });

  // US-80 CA4: marca de cobro. US-42 CA11: recepción, sin cuerpo.
  router.post('/:id/marcar-pagado', async (request, response) => {
    const pedido = await getPedidos(request).marcarPagado(request.usuario.id, request.params.id);
    response.json({ pedido });
  });

  router.post('/:id/recibir', async (request, response) => {
    const pedido = await getPedidos(request).recibir(request.usuario.id, request.params.id);
    response.json({ pedido });
  });

  // US-44 CA11-CA13: autenticacion, pedido visible, datos, estado, plazo, duplicado.
  router.post('/:id/valoracion', async (request, response) => {
    if (!esIdDePedido(request.params.id)) throw pedidoNoEncontrado();
    const valoracion = await getPedidos(request).valorar(request.usuario.id, request.params.id.toLowerCase(), request.body);
    response.status(201).json({ valoracion });
  });

  // US-39 CA5: cancelar con motivo; el motivo del papel lo comprueba el repositorio (CA6).
  router.post('/:id/cancelar', async (request, response) => {
    const datos = validarCancelacionPedido(request.body);
    const pedido = await getPedidos(request).cancelar(request.usuario.id, request.params.id, datos);
    response.json({ pedido });
  });

  router.all('/', methodNotAllowed(['GET', 'POST']));
  router.all('/contador', methodNotAllowed(['GET']));
  router.all('/:id', methodNotAllowed(['GET']));
  router.all('/:id/aceptar', methodNotAllowed(['POST']));
  router.all('/:id/rechazar', methodNotAllowed(['POST']));
  router.all('/:id/marcar-pagado', methodNotAllowed(['POST']));
  router.all('/:id/recibir', methodNotAllowed(['POST']));
  router.all('/:id/valoracion', methodNotAllowed(['POST']));
  router.all('/:id/cancelar', methodNotAllowed(['POST']));

  return router;
}
