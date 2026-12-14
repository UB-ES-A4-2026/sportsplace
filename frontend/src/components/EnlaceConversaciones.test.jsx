// US-77 T77-2: columna de conversaciones de /mis-anuncios y marca de leída al abrir una conversación, con
// Testing Library sobre jsdom.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import EnlaceConversaciones from './EnlaceConversaciones.jsx';
import useMarcarLeida from '../mensajes/useMarcarLeida.js';

afterEach(cleanup);

function pintar(anuncio) {
  return render(<MemoryRouter><EnlaceConversaciones anuncio={anuncio} /></MemoryRouter>);
}

describe('EnlaceConversaciones (US-77 CA1, CA10)', () => {
  test('con conversaciones sin leer: enlace «● 1 conversación» a /mis-anuncios/:id/conversaciones', () => {
    pintar({ id: 'a1', num_conversaciones: 1, conversaciones_sin_leer: 1 });
    const enlace = screen.getByRole('link', { name: '1 conversación. Hay mensajes sin leer.' });
    assert.equal(enlace.getAttribute('href'), '/mis-anuncios/a1/conversaciones');
    assert.equal(enlace.textContent, '● 1 conversación');
    assert.equal(enlace.querySelector('.punto-sin-leer').getAttribute('aria-hidden'), 'true');
  });

  test('todas leídas: «3 conversaciones» sin punto', () => {
    pintar({ id: 'a1', num_conversaciones: 3, conversaciones_sin_leer: 0 });
    const enlace = screen.getByRole('link', { name: '3 conversaciones' });
    assert.equal(enlace.querySelector('.punto-sin-leer'), null);
    assert.equal(enlace.getAttribute('aria-label'), null);
  });

  test('sin conversaciones: «Sin conversaciones» y ningún enlace', () => {
    pintar({ id: 'a1', num_conversaciones: 0, conversaciones_sin_leer: 0 });
    assert.ok(screen.getByText('Sin conversaciones'));
    assert.equal(screen.queryByRole('link'), null);
  });
});

function Conversacion({ id, cargada, marcar }) {
  useMarcarLeida(id, cargada, marcar);
  return <p>Conversación {id}</p>;
}

describe('useMarcarLeida (US-77 CA7)', () => {
  test('no marca nada hasta que la conversación ha cargado; después, una vez', async () => {
    const marcar = mock.fn(async () => {});
    const { rerender } = render(<Conversacion id="c1" cargada={false} marcar={marcar} />);
    assert.equal(marcar.mock.callCount(), 0);

    rerender(<Conversacion id="c1" cargada marcar={marcar} />);
    await waitFor(() => assert.equal(marcar.mock.callCount(), 1));
    assert.deepEqual(marcar.mock.calls[0].arguments, ['c1']);
  });

  test('si falla, no rompe la pantalla', async () => {
    const marcar = mock.fn(async () => { throw new Error('red'); });
    render(<Conversacion id="c2" cargada marcar={marcar} />);
    await waitFor(() => assert.equal(marcar.mock.callCount(), 1));
    assert.ok(screen.getByText('Conversación c2'));
  });
});
