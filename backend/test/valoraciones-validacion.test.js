import assert from 'node:assert/strict';
import test from 'node:test';
import { validarValoracion } from '../src/validation/valoraciones.js';

test('US-44 CA6: acepta las cinco puntuaciones enteras y solo devuelve campos editables', () => {
  for (const puntuacion of [1, 2, 3, 4, 5]) {
    assert.deepEqual(validarValoracion({ puntuacion, centro_autor_id: 'ajeno', rol_autor: 'vendedor' }), { puntuacion, comentario: null });
  }
});

test('US-44 CA6: cada puntuación no válida produce 400 con el texto del contrato', () => {
  for (const puntuacion of [undefined, null, 0, 6, 4.5, '4', '', true, [], {}, Infinity, NaN]) {
    assert.throws(() => validarValoracion({ puntuacion }), (error) => {
      assert.equal(error.status, 400);
      assert.equal(error.code, 'DATOS_INVALIDOS');
      assert.equal(error.details.puntuacion, 'Elige de 1 a 5 estrellas.');
      return true;
    });
  }
});

test('US-44 CA7: comentario opcional, vacío o solo espacios se guarda como null', () => {
  for (const comentario of [undefined, null, '', ' \n\t ']) {
    assert.deepEqual(validarValoracion({ puntuacion: 4, comentario }), { puntuacion: 4, comentario: null });
  }
});

test('US-44 CA7 y CA17: recorta extremos, conserva saltos y HTML como texto, acepta 500 Unicode', () => {
  const comentario = '  <script>alert(1)</script>\nMaterial correcto.  ';
  assert.equal(validarValoracion({ puntuacion: 5, comentario }).comentario, comentario.trim());
  assert.equal(validarValoracion({ puntuacion: 1, comentario: ` ${'🏀'.repeat(500)} ` }).comentario, '🏀'.repeat(500));
});

test('US-44 CA7: 501 caracteres y tipos no textuales dan 400 con details.comentario', () => {
  for (const comentario of ['x'.repeat(501), '🏀'.repeat(501)]) {
    assert.throws(() => validarValoracion({ puntuacion: 4, comentario }), {
      status: 400, code: 'DATOS_INVALIDOS', details: { comentario: 'El comentario no puede superar los 500 caracteres.' },
    });
  }
  for (const comentario of [0, true, [], {}]) {
    assert.throws(() => validarValoracion({ puntuacion: 4, comentario }), { status: 400, code: 'DATOS_INVALIDOS' });
  }
});

test('US-44 CA7: U+0000 se rechaza como dato inválido antes de PostgreSQL', () => {
  assert.throws(() => validarValoracion({ puntuacion: 4, comentario: 'Hola\u0000' }), {
    status: 400, code: 'DATOS_INVALIDOS', details: { comentario: 'El comentario contiene caracteres no válidos.' },
  });
});
