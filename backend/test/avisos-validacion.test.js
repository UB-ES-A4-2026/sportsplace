import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMITE_MAXIMO, LIMITE_POR_DEFECTO, validarListaAvisos } from '../src/validation/avisos.js';

// US-116 CA14 (T116-1): parámetros de GET /api/avisos.
test('CA14: por defecto, página 1 de 20 y todos los avisos', () => {
  assert.deepEqual(validarListaAvisos({}), { pagina: 1, limite: 20, soloNoLeidos: false });
  assert.equal(LIMITE_POR_DEFECTO, 20);
  assert.equal(LIMITE_MAXIMO, 50);
});

test('CA14: limite de 1 a 50, pagina desde 1 y solo_no_leidos true o false', () => {
  assert.deepEqual(validarListaAvisos({ pagina: '3', limite: '1', solo_no_leidos: 'true' }), { pagina: 3, limite: 1, soloNoLeidos: true });
  assert.deepEqual(validarListaAvisos({ limite: '50', solo_no_leidos: 'false' }), { pagina: 1, limite: 50, soloNoLeidos: false });
});

test('CA14: limite 51 → 400 DATOS_INVALIDOS', () => {
  assert.throws(() => validarListaAvisos({ limite: '51' }), {
    status: 400, code: 'DATOS_INVALIDOS', message: 'Revisa los campos marcados.',
    details: { limite: 'Debe ser un número entre 1 y 50.' },
  });
});

test('CA14: valores que no son enteros válidos, repetidos o fuera de rango → 400 con cada campo', () => {
  for (const limite of ['0', '-1', '2.5', 'diez', '', ['10', '20']]) {
    assert.throws(() => validarListaAvisos({ limite }), { details: { limite: 'Debe ser un número entre 1 y 50.' } });
  }
  for (const pagina of ['0', '-2', '1.5', 'uno', ['1', '2']]) {
    assert.throws(() => validarListaAvisos({ pagina }), { details: { pagina: 'Debe ser un número entero mayor que 0.' } });
  }
  for (const valor of ['1', 'TRUE', 'si', '', ['true', 'false']]) {
    assert.throws(() => validarListaAvisos({ solo_no_leidos: valor }), { details: { solo_no_leidos: 'Debe ser true o false.' } });
  }
  assert.throws(() => validarListaAvisos({ pagina: '0', limite: '99', solo_no_leidos: 'x' }), (error) => {
    assert.deepEqual(Object.keys(error.details).sort(), ['limite', 'pagina', 'solo_no_leidos']);
    return true;
  });
});

test('CA14: páginas y límites desbordados (no representables como entero exacto) → 400, no Infinity', () => {
  const desbordado = '9'.repeat(400);
  for (const pagina of [desbordado, '9007199254740992', '1e3']) {
    assert.throws(() => validarListaAvisos({ pagina }), {
      status: 400, code: 'DATOS_INVALIDOS', details: { pagina: 'Debe ser un número entero mayor que 0.' },
    });
  }
  assert.throws(() => validarListaAvisos({ limite: desbordado }), {
    status: 400, code: 'DATOS_INVALIDOS', details: { limite: 'Debe ser un número entre 1 y 50.' },
  });
});

test('CA14: el desplazamiento (pagina - 1) × limite tiene que ser un entero exacto', () => {
  const maxima = String(Number.MAX_SAFE_INTEGER);
  // Con limite 1 el desplazamiento cabe: se acepta.
  assert.deepEqual(validarListaAvisos({ pagina: maxima, limite: '1' }), { pagina: Number.MAX_SAFE_INTEGER, limite: 1, soloNoLeidos: false });
  // Con limite 20 (por defecto) se desbordaría: 400 en pagina.
  assert.throws(() => validarListaAvisos({ pagina: maxima }), {
    status: 400, code: 'DATOS_INVALIDOS', details: { pagina: 'Debe ser un número entero mayor que 0.' },
  });
});
