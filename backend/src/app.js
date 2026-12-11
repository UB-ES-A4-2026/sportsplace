import { createServer } from 'node:http';
import express from 'express';
import { errorHandler, notFoundHandler } from './errors.js';
import { anunciosRouter } from './routes/anuncios.js';
import { avisosRouter } from './routes/avisos.js';
import { authRouter } from './routes/auth.js';
import { catalogoRouter } from './routes/catalogo.js';
import { centrosRouter } from './routes/centros.js';
import { conversacionesRouter } from './routes/conversaciones.js';
import { conversacionesAnuncioRouter } from './routes/conversaciones-anuncio.js';
import { favoritosRouter } from './routes/favoritos.js';
import { healthRouter } from './routes/health.js';
import { pedidosRouter } from './routes/pedidos.js';
import { staticWeb } from './static-web.js';
import { marcarEnterosConDecimales } from './validation/anuncios.js';

// `auth` es el servicio de autenticación (Supabase Auth en producción y un
// doble en las pruebas); `centros`, `anuncios` y `pedidos`, los repositorios de sus tablas;
// `fotos`, el bucket de Storage de las fotos de los anuncios (US-13);
// `conversaciones`, el repositorio de conversaciones y mensajes (US-28);
// `avisos`, el de los avisos de la campana (US-116).
// Cualquiera puede ser null si falta su configuración.
export function createApp({
  auth = null, centros = null, anuncios = null, pedidos = null, fotos = null, conversaciones = null,
  conversacionesAnuncio = null, avisos = null, webRoot = null, renderGitCommit = null,
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('auth', auth);
  app.set('centros', centros);
  app.set('anuncios', anuncios);
  app.set('pedidos', pedidos);
  app.set('conversacionesAnuncio', conversacionesAnuncio);
  app.set('fotos', fotos);
  app.set('conversaciones', conversaciones);
  app.set('avisos', avisos);

  app.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '100kb', reviver: marcarEnterosConDecimales }));

  app.use(healthRouter({ commit: renderGitCommit }));
  app.use('/api/auth', authRouter());
  app.use(conversacionesAnuncioRouter());
  app.use('/api/anuncios', anunciosRouter());
  app.use('/api/catalogo', catalogoRouter());
  app.use('/api/centros', centrosRouter());
  app.use('/api/pedidos', pedidosRouter());
  app.use('/api/conversaciones', conversacionesRouter());
  app.use('/api/favoritos', favoritosRouter());
  app.use('/api/avisos', avisosRouter());

  if (webRoot !== null) app.use(staticWeb(webRoot));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export function createAppServer(options) {
  return createServer(createApp(options));
}
