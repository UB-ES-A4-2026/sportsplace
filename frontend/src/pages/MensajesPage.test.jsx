// US-65 (T65-2): pantalla /mensajes. Testing Library sobre jsdom, con `listarConversaciones` simulada.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

const api = { llamadas: [], respuesta: null };

mock.module(new URL('../api/mensajes.js', import.meta.url).href, {
  namedExports: {
    listarConversaciones: (consulta) => {
      api.llamadas.push(consulta);
      return api.respuesta(consulta);
    },
  },
});

const { cleanup, fireEvent, render, screen, waitFor } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes, useLocation } = await import('react-router');
const { default: MensajesPage } = await import('./MensajesPage.jsx');

function conversacion(id, cambios = {}) {
  return {
    id,
    soy: 'vendedor',
    anuncio: { id: `a-${id}`, titulo: `Anuncio ${id}`, foto_principal_url: null, estado: 'activo' },
    otro_centro: { id: `o-${id}`, nombre: `Centro ${id}`, eliminado: false },
    ultimo_mensaje: { texto_resumen: `Mensaje ${id}`, es_mio: false, creado_en: '2026-11-20T10:00:00Z' },
    sin_leer: false,
    ...cambios,
  };
}

function lista(conversaciones, { pagina = 1, total = conversaciones.length } = {}) {
  return { conversaciones, pagina, total, por_pagina: 20 };
}

function Ubicacion() {
  const location = useLocation();
  return (
    <p data-testid="ubicacion">{location.pathname + location.search}|{location.state?.bandeja ?? ''}</p>
  );
}

function pintar(ruta = '/mensajes') {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path="mensajes" element={<><MensajesPage /><Ubicacion /></>} />
        <Route path="mensajes/:id" element={<Ubicacion />} />
        <Route path="catalogo" element={<Ubicacion />} />
      </Routes>
    </MemoryRouter>,
  );
}

const ubicacion = () => screen.getByTestId('ubicacion').textContent;
const pestana = (nombre) => screen.getByRole('tab', { name: nombre });
const filas = () => screen.getAllByRole('listitem');

beforeEach(() => {
  api.llamadas = [];
  api.respuesta = () => Promise.resolve(lista([]));
});
afterEach(cleanup);

describe('MensajesPage · lista (US-65 CA2, CA4, CA5, CA8)', () => {
  test('«Mensajes», «Cargando…» y después las filas en el orden de la API', async () => {
    api.respuesta = () => Promise.resolve(lista([
      conversacion('c1', { sin_leer: true }),
      conversacion('c2', { ultimo_mensaje: { texto_resumen: 'Hola', es_mio: true, creado_en: '2026-11-20T10:00:00Z' } }),
    ]));
    pintar();

    assert.ok(screen.getByRole('heading', { level: 1, name: 'Mensajes' }));
    assert.ok(screen.getByRole('status', { name: '' }).textContent.includes('Cargando…'));
    await waitFor(() => assert.equal(filas().length, 2));

    assert.match(filas()[0].textContent, /Centro c1.*Anuncio c1.*Mensaje c1/);
    assert.match(filas()[1].textContent, /Tú: Hola/);
    assert.deepEqual(api.llamadas[0], { rol: 'todas', pagina: 1 });
  });

  test('CA5: la no leída lleva la clase de negrita y el punto «Sin leer»; la leída, no', async () => {
    api.respuesta = () => Promise.resolve(lista([conversacion('c1', { sin_leer: true }), conversacion('c2')]));
    pintar();
    await waitFor(() => assert.equal(filas().length, 2));

    assert.ok(filas()[0].classList.contains('bandeja-fila-sin-leer'));
    assert.ok(filas()[0].textContent.includes('Sin leer'));
    assert.equal(filas()[1].classList.contains('bandeja-fila-sin-leer'), false);
    assert.equal(filas()[1].textContent.includes('Sin leer'), false);
  });

  test('CA2: la fila lleva a /mensajes/:id con la pestaña y la página de la bandeja', async () => {
    api.respuesta = () => Promise.resolve(lista(Array.from({ length: 20 }, (_, i) => conversacion(`c${i}`)), { pagina: 2, total: 25 }));
    pintar('/mensajes?rol=comprador&pagina=2');
    await waitFor(() => assert.equal(filas().length, 20));

    fireEvent.click(screen.getByRole('link', { name: /Centro c0/ }));
    assert.equal(ubicacion(), '/mensajes/c0|?rol=comprador&pagina=2');
  });

  test('CA8: «Centro eliminado» y el título del anuncio retirado tachado con «(retirado)»', async () => {
    api.respuesta = () => Promise.resolve(lista([conversacion('c1', {
      anuncio: { id: 'a1', titulo: 'Petos', foto_principal_url: 'https://x/foto.jpg', estado: 'retirado' },
      otro_centro: { id: null, nombre: 'Centro eliminado', eliminado: true },
    })]));
    const { container } = pintar();
    await waitFor(() => assert.equal(filas().length, 1));

    assert.ok(screen.getByText('Centro eliminado'));
    assert.equal(container.querySelector('s').textContent, 'Petos');
    assert.ok(filas()[0].textContent.includes('(retirado)'));
    assert.equal(container.querySelector('img.bandeja-foto').getAttribute('src'), 'https://x/foto.jpg');
  });
});

describe('MensajesPage · pestañas (US-65 CA3)', () => {
  test('cada pestaña cambia la URL y pide su lista', async () => {
    pintar();
    await waitFor(() => assert.equal(api.llamadas.length, 1));
    assert.equal(pestana('Todas').getAttribute('aria-selected'), 'true');

    fireEvent.click(pestana('Como comprador'));
    await waitFor(() => assert.deepEqual(api.llamadas.at(-1), { rol: 'comprador', pagina: 1 }));
    assert.equal(ubicacion(), '/mensajes?rol=comprador|');
    assert.equal(pestana('Como comprador').getAttribute('aria-selected'), 'true');

    fireEvent.click(pestana('Como vendedor'));
    await waitFor(() => assert.equal(ubicacion(), '/mensajes?rol=vendedor|'));

    fireEvent.click(pestana('Todas'));
    await waitFor(() => assert.equal(ubicacion(), '/mensajes|'));
  });

  test('pulsar la pestaña elegida no cambia nada', async () => {
    pintar('/mensajes?rol=vendedor');
    await waitFor(() => assert.equal(api.llamadas.length, 1));
    fireEvent.click(pestana('Como vendedor'));
    assert.equal(ubicacion(), '/mensajes?rol=vendedor|');
    assert.equal(api.llamadas.length, 1);
  });

  test('un rol desconocido se trata como «Todas»', async () => {
    pintar('/mensajes?rol=otro');
    await waitFor(() => assert.deepEqual(api.llamadas[0], { rol: 'todas', pagina: 1 }));
    assert.equal(pestana('Todas').getAttribute('aria-selected'), 'true');
  });

  test('las flechas del teclado pasan de una pestaña a otra', async () => {
    pintar();
    await waitFor(() => assert.equal(api.llamadas.length, 1));
    fireEvent.keyDown(pestana('Todas'), { key: 'ArrowRight' });
    await waitFor(() => assert.equal(ubicacion(), '/mensajes?rol=comprador|'));
    fireEvent.keyDown(pestana('Como comprador'), { key: 'ArrowLeft' });
    await waitFor(() => assert.equal(ubicacion(), '/mensajes|'));
    fireEvent.keyDown(pestana('Todas'), { key: 'ArrowLeft' });
    await waitFor(() => assert.equal(ubicacion(), '/mensajes?rol=vendedor|'));
    fireEvent.keyDown(pestana('Como vendedor'), { key: 'Enter' });
    assert.equal(ubicacion(), '/mensajes?rol=vendedor|');
  });
});

describe('MensajesPage · vacía y error (US-65 CA9, CA10)', () => {
  test('«Todas» vacía: su texto e «Ir al catálogo»', async () => {
    pintar();
    await screen.findByText('Todavía no tienes conversaciones. Cuando escribas a un centro desde un anuncio, aparecerá aquí.');
    fireEvent.click(screen.getByRole('link', { name: 'Ir al catálogo' }));
    assert.equal(ubicacion(), '/catalogo|');
  });

  test('«Como vendedor» y «Como comprador» vacías: sus textos, sin enlace', async () => {
    pintar('/mensajes?rol=vendedor');
    await screen.findByText('Nadie te ha escrito todavía sobre tus anuncios.');
    assert.equal(screen.queryByRole('link', { name: 'Ir al catálogo' }), null);

    fireEvent.click(pestana('Como comprador'));
    await screen.findByText('Todavía no has escrito a ningún centro.');
  });

  test('si la API falla: «No se ha podido cargar. » y «Reintentar» repite la petición', async () => {
    api.respuesta = () => Promise.reject(new Error('caída'));
    pintar();
    const alerta = await screen.findByRole('alert');
    assert.equal(alerta.textContent, 'No se ha podido cargar. Reintentar');

    api.respuesta = () => Promise.resolve(lista([conversacion('c1')]));
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => assert.equal(filas().length, 1));
    assert.equal(api.llamadas.length, 2);
  });
});

describe('MensajesPage · paginación de 20', () => {
  test('«Siguiente» pasa a ?pagina=2 y «Anterior» vuelve; sin paginación con una sola página', async () => {
    const veinte = Array.from({ length: 20 }, (_, i) => conversacion(`c${i}`));
    api.respuesta = ({ pagina }) => Promise.resolve(lista(pagina === 1 ? veinte : veinte.slice(0, 5), { pagina, total: 25 }));
    pintar();
    await waitFor(() => assert.equal(filas().length, 20));
    assert.ok(screen.getByText('Página 1 de 2'));
    assert.equal(screen.getByRole('button', { name: 'Anterior' }).disabled, true);

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => assert.equal(filas().length, 5));
    assert.equal(ubicacion(), '/mensajes?pagina=2|');
    assert.equal(screen.getByRole('button', { name: 'Siguiente' }).disabled, true);

    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    await waitFor(() => assert.equal(filas().length, 20));
    assert.equal(ubicacion(), '/mensajes|');
  });

  test('con una sola página no hay paginación', async () => {
    api.respuesta = () => Promise.resolve(lista([conversacion('c1')]));
    pintar();
    await waitFor(() => assert.equal(filas().length, 1));
    assert.equal(screen.queryByRole('navigation', { name: 'Paginación' }), null);
  });

  test('una página mayor que la última lleva a la última', async () => {
    api.respuesta = ({ pagina }) => Promise.resolve(lista(pagina === 2 ? [conversacion('c1')] : [], { pagina, total: 21 }));
    pintar('/mensajes?rol=vendedor&pagina=9');
    await waitFor(() => assert.equal(ubicacion(), '/mensajes?rol=vendedor&pagina=2|'));
    await waitFor(() => assert.equal(filas().length, 1));
  });
});
