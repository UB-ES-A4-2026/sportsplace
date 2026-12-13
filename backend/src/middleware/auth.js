import { ApiError } from '../errors.js';
import { databaseUnavailable } from '../repositories/centros.js';
import { storageUnavailable } from '../services/storage-fotos.js';
import { authUnavailable, emailNotConfirmed } from '../services/supabase-auth.js';

export function bearerToken(request) {
  const header = request.get('Authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? match[1] : null;
}

export function getAuth(request) {
  const auth = request.app.get('auth');
  if (!auth) throw authUnavailable();
  return auth;
}

export function getCentros(request) {
  const centros = request.app.get('centros');
  if (!centros) throw databaseUnavailable();
  return centros;
}

export function getAnuncios(request) {
  const anuncios = request.app.get('anuncios');
  if (!anuncios) throw databaseUnavailable();
  return anuncios;
}

export function getPedidos(request) {
  const pedidos = request.app.get('pedidos');
  if (!pedidos) throw databaseUnavailable();
  return pedidos;
}

export function getConversaciones(request) {
  const conversaciones = request.app.get('conversaciones');
  if (!conversaciones) throw databaseUnavailable();
  return conversaciones;
}

export function getAvisos(request) {
  const avisos = request.app.get('avisos');
  if (!avisos) throw databaseUnavailable();
  return avisos;
}

export function getFotosStorage(request) {
  const fotos = request.app.get('fotos');
  if (!fotos) throw storageUnavailable();
  return fotos;
}

// Exige una sesión válida y deja el usuario en request.usuario.
export async function requireAuth(request, response, next) {
  const token = bearerToken(request);
  if (!token) {
    throw new ApiError(401, 'NO_AUTENTICADO', 'Necesitas entrar en tu cuenta.');
  }
  const usuario = await getAuth(request).getUser(token);
  if (!usuario) {
    throw new ApiError(401, 'NO_AUTENTICADO', 'Tu sesión no es válida. Vuelve a entrar.');
  }
  request.accessToken = token;
  request.usuario = usuario;
  next();
}

// US-02: hasta confirmar el email no se puede publicar anuncios ni hacer pedidos.
// Se usa siempre después de requireAuth en esas rutas.
export function requireEmailConfirmado(request, response, next) {
  if (!request.usuario?.email_confirmado) throw emailNotConfirmed();
  next();
}
