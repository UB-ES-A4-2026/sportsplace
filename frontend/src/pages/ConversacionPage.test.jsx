// US-65 (T65-2) en /mensajes/:id: «← Mensajes» (CA2) y marcar la conversación como leída al abrirla (CA6).
// Testing Library sobre jsdom, con la API de mensajes simulada.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

const api = { obtener: null, leidas: [], marcar: null };

mock.module(new URL('../api/mensajes.js', import.meta.url).href, {
  namedExports: {
    obtenerConversacion: (id, opciones) => api.obtener(id, opciones),
    enviarMensaje: async () => ({ id: 'm9', texto: 'Hola', es_mio: true, creado_en: '2026-12-01T10:00:00Z' }),
    marcarLeida: (id) => {
      api.leidas.push(id);
      return api.marcar();
    },
  },
});

const { cleanup, fireEvent, render, screen, waitFor } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes, useLocation } = await import('react-router');
const { EVENTO_LEIDA } = await import('../mensajes/bandeja.js');
const { default: ConversacionPage } = await import('./ConversacionPage.jsx');

function datos(mensajes = [{ id: 'm1', texto: '¿Siguen disponibles?', es_mio: false, creado_en: '2026-12-01T09:00:00Z' }]) {
  return {
    conversacion: {
      id: 'c1',
      soy: 'vendedor',
      puede_escribir: true,
      anuncio: { id: 'a1', titulo: 'Balones de fútbol talla 5', estado: 'activo', modalidad: 'venta', precio_unitario_centimos: 1250, foto_principal_url: null },
      otro_centro: { id: 'o1', nombre: 'Escuela Deportiva Sur', eliminado: false },
    },
    mensajes,
    hay_anteriores: false,
  };
}

function Bandeja() {
  const { pathname, search } = useLocation();
  return <p data-testid="bandeja">{pathname + search}</p>;
}

function pintar(estado) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/mensajes/c1', state: estado }]}>
      <Routes>
        <Route path="mensajes/:id" element={<ConversacionPage />} />
        <Route path="mensajes" element={<Bandeja />} />
      </Routes>
    </MemoryRouter>,
  );
}

const volver = () => screen.getByRole('link', { name: '← Mensajes' });

beforeEach(() => {
  api.obtener = async () => datos();
  api.leidas = [];
  api.marcar = async () => {};
});
afterEach(cleanup);

describe('ConversacionPage · «← Mensajes» (US-65 CA2)', () => {
  test('vuelve a la bandeja con la pestaña y la página de las que venía', async () => {
    pintar({ bandeja: '?rol=comprador&pagina=2' });
    await screen.findByText('¿Siguen disponibles?');
    assert.equal(volver().getAttribute('href'), '/mensajes?rol=comprador&pagina=2');

    fireEvent.click(volver());
    assert.equal(screen.getByTestId('bandeja').textContent, '/mensajes?rol=comprador&pagina=2');
  });

  test('si no viene de la bandeja, vuelve a /mensajes', async () => {
    pintar();
    await screen.findByText('¿Siguen disponibles?');
    assert.equal(volver().getAttribute('href'), '/mensajes');
  });

  test('también sale en «Esta conversación no existe.»', async () => {
    api.obtener = async () => { throw Object.assign(new Error('no'), { status: 404 }); };
    pintar({ bandeja: '?rol=vendedor' });
    await screen.findByRole('heading', { level: 1, name: 'Esta conversación no existe.' });
    assert.equal(volver().getAttribute('href'), '/mensajes?rol=vendedor');
  });
});

describe('ConversacionPage · marcar leída al abrir (US-65 CA6)', () => {
  test('al cargar la conversación la marca como leída y avisa a la cabecera', async () => {
    const avisos = [];
    const alLeer = () => avisos.push(EVENTO_LEIDA);
    window.addEventListener(EVENTO_LEIDA, alLeer);
    try {
      pintar();
      await waitFor(() => assert.deepEqual(api.leidas, ['c1']));
      await waitFor(() => assert.equal(avisos.length, 1));
    } finally {
      window.removeEventListener(EVENTO_LEIDA, alLeer);
    }
  });

  test('si marcarla falla, la conversación se ve igual y no avisa', async () => {
    api.marcar = async () => { throw new Error('caída'); };
    const avisos = [];
    const alLeer = () => avisos.push(EVENTO_LEIDA);
    window.addEventListener(EVENTO_LEIDA, alLeer);
    try {
      pintar();
      await screen.findByText('¿Siguen disponibles?');
      await waitFor(() => assert.equal(api.leidas.length, 1));
      assert.equal(avisos.length, 0);
    } finally {
      window.removeEventListener(EVENTO_LEIDA, alLeer);
    }
  });

  test('una conversación que no existe no se marca', async () => {
    api.obtener = async () => { throw Object.assign(new Error('no'), { status: 404 }); };
    pintar();
    await screen.findByRole('heading', { level: 1, name: 'Esta conversación no existe.' });
    assert.deepEqual(api.leidas, []);
  });

  test('el refresco que trae mensajes nuevos con la pestaña visible la vuelve a marcar; sin mensajes nuevos, no', async () => {
    const original = { setInterval: window.setInterval, clearInterval: window.clearInterval };
    let sondeo = null;
    window.setInterval = (funcion) => { sondeo = funcion; return 1; };
    window.clearInterval = () => {};
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    try {
      pintar();
      await screen.findByText('¿Siguen disponibles?');
      await waitFor(() => assert.equal(api.leidas.length, 1));
      assert.ok(sondeo);

      api.obtener = async () => datos([]);
      sondeo();
      await new Promise((resuelve) => setTimeout(resuelve, 20));
      assert.equal(api.leidas.length, 1);

      api.obtener = async () => datos([{ id: 'm2', texto: 'Sí, todos.', es_mio: false, creado_en: '2026-12-01T09:05:00Z' }]);
      sondeo();
      await screen.findByText('Sí, todos.');
      await waitFor(() => assert.equal(api.leidas.length, 2));
    } finally {
      window.setInterval = original.setInterval;
      window.clearInterval = original.clearInterval;
      delete document.visibilityState;
    }
  });
});
