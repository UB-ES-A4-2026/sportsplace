// US-77 T77-2: /mis-anuncios/:id/conversaciones con Testing Library sobre jsdom. La API (ficha del anuncio y
// conversaciones) se simula.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

const respuestas = { anuncio: null, conversaciones: null };
const llamadas = [];

mock.module(new URL('../api/anuncios.js', import.meta.url).href, {
  namedExports: {
    obtenerAnuncio: async (id) => {
      llamadas.push(['anuncio', id]);
      return respuestas.anuncio();
    },
  },
});
mock.module(new URL('../api/mensajes.js', import.meta.url).href, {
  namedExports: {
    conversacionesDelAnuncio: async (id) => {
      llamadas.push(['conversaciones', id]);
      return respuestas.conversaciones();
    },
  },
});

const { cleanup, fireEvent, render, screen, within } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes } = await import('react-router');
const { default: ConversacionesAnuncioPage } = await import('./ConversacionesAnuncioPage.jsx');

const ANUNCIO = { id: 'a1', titulo: 'Balones de baloncesto Molten talla 7' };
const GRACIA = {
  id: 'c1',
  otro_centro: { id: 'b1', nombre: 'CE Gràcia Bàsquet', eliminado: false },
  ultimo_mensaje: { texto_resumen: 'Hola, ¿los balones tienen la presión correcta? ¿Podemos recog…', es_mio: false, creado_en: '2026-11-10T09:15:00.000Z' },
  sin_leer: true,
};
const TARRAGONA = {
  id: 'c2',
  otro_centro: { id: 'b2', nombre: 'Escola Esportiva Tarragona', eliminado: false },
  ultimo_mensaje: { texto_resumen: 'Gracias, lo pensamos.', es_mio: true, creado_en: '2026-11-09T17:05:00.000Z' },
  sin_leer: false,
};

function errorApi(status) {
  return Object.assign(new Error('fallo'), { status });
}

function pintar(ruta = '/mis-anuncios/a1/conversaciones') {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path="mis-anuncios" element={<p>Pantalla de mis anuncios</p>} />
        <Route path="mis-anuncios/:id/conversaciones" element={<ConversacionesAnuncioPage />} />
        <Route path="mensajes/:id" element={<p>Pantalla de la conversación</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  llamadas.length = 0;
  respuestas.anuncio = () => ANUNCIO;
  respuestas.conversaciones = () => [GRACIA, TARRAGONA];
});
afterEach(cleanup);

describe('ConversacionesAnuncioPage (US-77)', () => {
  test('mientras carga, «Cargando…»; después, el título con el del anuncio y una fila por centro en el orden de la API', async () => {
    pintar();
    assert.ok(screen.getByRole('status').textContent.includes('Cargando…'));

    assert.ok(await screen.findByRole('heading', { level: 1, name: 'Conversaciones sobre Balones de baloncesto Molten talla 7' }));
    assert.deepEqual(llamadas, [['anuncio', 'a1'], ['conversaciones', 'a1']]);
    const filas = screen.getAllByRole('listitem');
    assert.equal(filas.length, 2);
    assert.ok(filas[0].textContent.includes('CE Gràcia Bàsquet'));
    assert.ok(filas[1].textContent.includes('Escola Esportiva Tarragona'));
  });

  test('cada fila: centro, resumen (con «Tú: » si es mío), fecha dd/mm/aaaa hh:mm y punto azul si no está leída', async () => {
    pintar();
    const [gracia, tarragona] = await screen.findAllByRole('listitem');

    assert.ok(gracia.textContent.includes('Hola, ¿los balones tienen la presión correcta? ¿Podemos recog…'));
    assert.ok(gracia.textContent.includes('10/11/2026 10:15'));
    assert.ok(gracia.querySelector('.punto-sin-leer'));
    assert.ok(within(gracia).getByText('· Hay mensajes sin leer.', { exact: false }));

    assert.ok(tarragona.textContent.includes('Tú: Gracias, lo pensamos.'));
    assert.ok(tarragona.textContent.includes('09/11/2026 18:05'));
    assert.equal(tarragona.querySelector('.punto-sin-leer'), null);
  });

  test('CA2: cada fila lleva a /mensajes/<conversación>', async () => {
    pintar();
    const [gracia] = await screen.findAllByRole('listitem');
    const enlace = within(gracia).getByRole('link');
    assert.equal(enlace.getAttribute('href'), '/mensajes/c1');

    fireEvent.click(enlace);
    assert.ok(await screen.findByText('Pantalla de la conversación'));
  });

  test('«← Mis anuncios» vuelve a /mis-anuncios', async () => {
    pintar();
    await screen.findAllByRole('listitem');
    fireEvent.click(screen.getByRole('link', { name: '← Mis anuncios' }));
    assert.ok(await screen.findByText('Pantalla de mis anuncios'));
  });

  test('sin conversaciones: «Todavía nadie te ha escrito sobre este anuncio.»', async () => {
    respuestas.conversaciones = () => [];
    pintar();
    assert.ok(await screen.findByText('Todavía nadie te ha escrito sobre este anuncio.'));
    assert.equal(screen.queryAllByRole('listitem').length, 0);
  });

  test('CA3: con un 404 (anuncio de otro centro o inexistente) se ve «Este anuncio no existe.»', async () => {
    respuestas.conversaciones = () => { throw errorApi(404); };
    respuestas.anuncio = () => { throw errorApi(404); };
    pintar();
    assert.ok(await screen.findByRole('heading', { level: 1, name: 'Este anuncio no existe.' }));
    assert.equal(screen.queryByRole('list'), null);
  });

  test('con otro fallo, el error con «Reintentar», que vuelve a pedirlo todo', async () => {
    respuestas.conversaciones = () => { throw errorApi(503); };
    pintar();
    assert.ok((await screen.findByRole('alert')).textContent.includes('No se ha podido cargar.'));

    respuestas.conversaciones = () => [GRACIA];
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    assert.equal((await screen.findAllByRole('listitem')).length, 1);
    assert.equal(llamadas.filter(([tipo]) => tipo === 'conversaciones').length, 2);
  });

  test('si se cancela la carga (se sale de la pantalla), no se muestra ningún error', async () => {
    let soltar;
    respuestas.conversaciones = () => new Promise((_, rechazar) => { soltar = () => rechazar(Object.assign(new Error('x'), { name: 'AbortError' })); });
    const { unmount } = pintar();
    unmount();
    soltar();
    await new Promise((resolver) => setTimeout(resolver, 0));
    assert.equal(screen.queryByRole('alert'), null);
  });
});
