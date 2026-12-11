// US-45 (T45-2): resumen de valoraciones en «Ofrecido por» y estrellas. Testing Library sobre jsdom.
import '../../pruebas/dom.js';
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

const { cleanup, render, screen } = await import('@testing-library/react');
const { MemoryRouter } = await import('react-router');
const { default: ResumenValoraciones } = await import('./ResumenValoraciones.jsx');
const { default: Estrellas } = await import('./Estrellas.jsx');

afterEach(cleanup);

function pintar(centro) {
  return render(<MemoryRouter><ResumenValoraciones centro={centro} /></MemoryRouter>);
}

describe('ResumenValoraciones (US-45, detalle del anuncio)', () => {
  test('«★ 4,3 (12 valoraciones)» enlaza a /centros/:id#valoraciones; la estrella es decorativa', () => {
    pintar({ id: 'c-1', nombre: 'Club Deportivo Norte', valoracion_media: 4.3, total_valoraciones: 12 });

    const enlace = screen.getByRole('link', { name: '4,3 (12 valoraciones)' });
    assert.equal(enlace.getAttribute('href'), '/centros/c-1#valoraciones');
    assert.equal(enlace.textContent, '★ 4,3 (12 valoraciones)');
    assert.equal(enlace.querySelector('[aria-hidden="true"]').textContent, '★');
  });

  test('una valoración: «★ 5,0 (1 valoración)»', () => {
    pintar({ id: 'c-1', valoracion_media: 5, total_valoraciones: 1 });
    assert.equal(screen.getByRole('link').textContent, '★ 5,0 (1 valoración)');
  });

  test('sin id del centro, el resumen sin enlace', () => {
    const { container } = pintar({ valoracion_media: 4, total_valoraciones: 2 });
    assert.ok(screen.queryByRole('link') === null);
    assert.equal(container.textContent, '★ 4,0 (2 valoraciones)');
  });

  test('CA3: sin valoraciones, «Sin valoraciones» en gris y sin enlace', () => {
    const { container } = pintar({ id: 'c-1', valoracion_media: null, total_valoraciones: 0 });
    assert.ok(screen.queryByRole('link') === null);
    assert.equal(container.textContent, 'Sin valoraciones');
    assert.ok(container.querySelector('.detalle-centro-sin-valoraciones'));
  });
});

describe('Estrellas (US-45 CA6)', () => {
  test('el lector lee «4,3 de 5 estrellas» y la quinta estrella va al 30 %', () => {
    const { container } = render(<Estrellas valor={4.3} />);
    assert.ok(screen.getByRole('img', { name: '4,3 de 5 estrellas' }));
    const rellenos = [...container.querySelectorAll('.estrella-relleno')].map((s) => s.style.width);
    assert.deepEqual(rellenos, ['100%', '100%', '100%', '100%', '30%']);
  });

  test('una puntuación entera: «4 de 5 estrellas», con el tamaño pedido', () => {
    const { container } = render(<Estrellas valor={4} tamano={18} />);
    assert.ok(screen.getByRole('img', { name: '4 de 5 estrellas' }));
    assert.equal(container.querySelector('.estrella').style.width, '18px');
  });
});
