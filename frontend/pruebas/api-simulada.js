// API simulada con `fetch` para los tests de componentes que llaman a api/cliente.js sin poder inyectar la petición
// (AccionesPedidoVendedor, AccionesCierrePedido…). Cada test fija qué responde cada «MÉTODO /api/ruta» y después lee
// las peticiones que se han hecho. Una ruta sin respuesta devuelve un 500 con un código que lo deja claro.
export function simularApi() {
  const respuestas = new Map();
  const peticiones = [];

  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const ruta = new URL(url, 'http://localhost').pathname;
    peticiones.push({ metodo: method, ruta, cuerpo: body === undefined ? undefined : JSON.parse(body) });
    const responder = respuestas.get(`${method} ${ruta}`);
    if (!responder) {
      return Response.json({ error: { code: 'SIN_RESPUESTA_EN_EL_TEST', message: `${method} ${ruta}` } }, { status: 500 });
    }
    return responder();
  };

  return {
    peticiones,
    responder(clave, responder) {
      respuestas.set(clave, responder);
    },
    reiniciar() {
      respuestas.clear();
      peticiones.length = 0;
    },
  };
}

// Respuestas habituales: correcta con su cuerpo, error con el formato común del contrato o sin conexión.
export const correcta = (cuerpo, status = 200) => () => Response.json(cuerpo, { status });
export const conError = (status, code, message, details) => () => Response.json({ error: { code, message, details } }, { status });
export const sinConexion = () => () => {
  throw new TypeError('Failed to fetch');
};

// Respuesta que no llega hasta que el test la suelta: para ver «Aceptando…», «Guardando…» y los botones deshabilitados.
export function enEspera() {
  let soltar;
  const respuesta = new Promise((resolver) => {
    soltar = resolver;
  });
  return { responder: () => respuesta, soltar: (cuerpo, status = 200) => soltar(Response.json(cuerpo, { status })) };
}
