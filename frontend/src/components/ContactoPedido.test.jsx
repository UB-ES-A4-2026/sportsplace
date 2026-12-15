// #487 · ContactoPedido (US-108 CA7): el email y el teléfono del otro centro, como enlaces `mailto:` y `tel:`.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { cleanup, render, screen } from '@testing-library/react';
import ContactoPedido from './ContactoPedido.jsx';

afterEach(cleanup);

// Como lo prepara datosDelOtroCentro: el enlace del teléfono solo con las cifras; el texto, tal cual llega de la API.
const CONTACTO = {
  email: 'lescorts@example.com',
  telefono: '933 44 55 66',
  enlaceEmail: 'mailto:lescorts@example.com',
  enlaceTelefono: 'tel:933445566',
};

describe('ContactoPedido (US-108 CA7)', () => {
  test('dos botones: el email con mailto: y el teléfono con tel:, con el texto tal cual; «Email:» y «Teléfono:» solo para el lector', () => {
    render(<ContactoPedido contacto={CONTACTO} />);

    // jsdom junta «Email:» con el texto en el nombre accesible (quita el espacio del final del span): se mira el texto.
    const email = screen.getByRole('link', { name: /lescorts@example\.com$/ });
    assert.equal(email.textContent, 'Email: lescorts@example.com');
    assert.equal(email.getAttribute('href'), 'mailto:lescorts@example.com');
    assert.equal(email.querySelector('.s2-solo-lectores').textContent, 'Email: ');

    const telefono = screen.getByRole('link', { name: /933 44 55 66$/ });
    assert.equal(telefono.textContent, 'Teléfono: 933 44 55 66');
    assert.equal(telefono.getAttribute('href'), 'tel:933445566');
    assert.equal(telefono.querySelector('.s2-solo-lectores').textContent, 'Teléfono: ');

    // En ese orden: primero el email y después el teléfono.
    assert.deepEqual(screen.getAllByRole('link'), [email, telefono]);
  });

  test('solo con email no sale el teléfono, y solo con teléfono no sale el email', () => {
    render(<ContactoPedido contacto={{ ...CONTACTO, telefono: null, enlaceTelefono: null }} />);
    assert.deepEqual(screen.getAllByRole('link').map((enlace) => enlace.getAttribute('href')), ['mailto:lescorts@example.com']);
    cleanup();

    render(<ContactoPedido contacto={{ ...CONTACTO, email: null, enlaceEmail: null }} />);
    assert.deepEqual(screen.getAllByRole('link').map((enlace) => enlace.getAttribute('href')), ['tel:933445566']);
  });
});
