import assert from 'node:assert/strict';
import test from 'node:test';
import { validarBandejaConversaciones } from '../src/validation/mensajes.js';

test('US-65 CA3 y CA11: Todas/página 1 por defecto; comprador y vendedor conservan su rol', () => {
  assert.deepEqual(validarBandejaConversaciones({}), { rol: 'todas', pagina: 1 });
  for (const rol of ['todas', 'comprador', 'vendedor']) {
    assert.deepEqual(validarBandejaConversaciones({ rol, pagina: '2' }), { rol, pagina: 2 });
  }
});

test('US-65 CA3: cualquier rol desconocido se trata como Todas, sin incorporarlo al SQL', () => {
  for (const rol of ['', 'Comprador', 'ajeno', 'comprador OR true', ['comprador', 'vendedor'], {}, null]) {
    assert.deepEqual(validarBandejaConversaciones({ rol }), { rol: 'todas', pagina: 1 });
  }
});

test('US-65 CA12: página entera positiva, incluido un entero seguro grande', () => {
  for (const pagina of ['1', '0001', '2', String(Number.MAX_SAFE_INTEGER)]) {
    assert.equal(validarBandejaConversaciones({ pagina }).pagina, Number(pagina));
  }
});

test('US-65 CA12: cada página inválida produce 400 DATOS_INVALIDOS y el mensaje exacto', () => {
  for (const pagina of ['0', '-1', 'abc', '', '1.5', '1.0', '1e2', ' 1', '1 ', '+1',
    String(Number.MAX_SAFE_INTEGER + 1), 'Infinity', null, 1, [], ['1', '2'], {}]) {
    assert.throws(() => validarBandejaConversaciones({ pagina }), (error) => {
      assert.equal(error.status, 400);
      assert.equal(error.code, 'DATOS_INVALIDOS');
      assert.deepEqual(error.details, { pagina: 'La página debe ser un número mayor que 0.' });
      return true;
    });
  }
});
