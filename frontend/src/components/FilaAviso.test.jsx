// T47-2 (US-47): la fila de un aviso lleva el icono de su tipo. Testing Library sobre jsdom.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FilaAviso from './FilaAviso.jsx';

afterEach(cleanup);

const AHORA = new Date('2026-12-11T10:00:00Z');
const MENSAJE = {
  id: 'a1',
  tipo: 'mensaje_nuevo',
  texto: 'Club Bàsquet Gràcia te ha escrito sobre «Balones de baloncesto talla 7».',
  enlace: '/mensajes/k1',
  leido: false,
  creado_en: '2026-12-11T09:55:00Z',
};

function pintar(aviso, onPulsar = () => {}) {
  return render(
    <MemoryRouter>
      <ul><FilaAviso aviso={aviso} ahora={AHORA} onPulsar={onPulsar} /></ul>
    </MemoryRouter>,
  );
}

const icono = (container) => container.querySelector('.aviso-icono');

describe('FilaAviso · icono del tipo (US-47)', () => {
  test('un aviso de mensaje lleva el bocadillo, oculto al lector de pantalla', () => {
    const { container } = pintar(MENSAJE);
    assert.ok(icono(container).classList.contains('aviso-icono--mensaje'));
    assert.equal(icono(container).getAttribute('aria-hidden'), 'true');
    assert.ok(icono(container).querySelector('svg.lucide-message-circle'));
  });

  test('uno de pedido (US-83) lleva la caja', () => {
    const { container } = pintar({ ...MENSAJE, tipo: 'pedido_aceptado', enlace: '/pedidos/p1' });
    assert.ok(icono(container).classList.contains('aviso-icono--pedido'));
    assert.ok(icono(container).querySelector('svg.lucide-box'));
  });

  test('cualquier otro, la campana', () => {
    const { container } = pintar({ ...MENSAJE, tipo: 'otro' });
    assert.ok(icono(container).classList.contains('aviso-icono--aviso'));
    assert.ok(icono(container).querySelector('svg.lucide-bell'));
  });
});

describe('FilaAviso · la fila (US-116)', () => {
  test('el nombre del enlace es el texto del aviso, con «Sin leer» y la fecha; el icono no se lee', () => {
    pintar(MENSAJE);
    const enlace = screen.getByRole('link');
    assert.equal(enlace.getAttribute('href'), '/mensajes/k1');
    assert.match(enlace.textContent, /^Sin leerClub Bàsquet Gràcia te ha escrito sobre «Balones de baloncesto talla 7»\.hace 5 min$/);
  });

  test('leído: sin «Sin leer» ni negrita; al pulsarlo avisa con el aviso', () => {
    const pulsados = [];
    const { container } = pintar({ ...MENSAJE, leido: true }, (aviso) => pulsados.push(aviso.id));
    assert.equal(screen.queryByText('Sin leer'), null);
    assert.equal(container.querySelector('.aviso-fila-sin-leer'), null);
    fireEvent.click(screen.getByRole('link'));
    assert.deepEqual(pulsados, ['a1']);
  });
});
