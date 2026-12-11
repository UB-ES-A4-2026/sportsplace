import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  CONTADOR_INICIAL, TEXTOS, alContar, alFallarLectura, alLeerAviso, alLeerTodos, alPulsarAviso, etiquetaCampana,
  fechaRelativa, lecturasHechas, noLeidosVisibles, parametrosDeAvisos, pestanaDeUrl, textoInsignia, vacioDeAvisos, iconoDelAviso,
} from './avisos.js';

describe('avisos · textos de US-116', () => {
  test('los textos son los de la especificación', () => {
    assert.equal(TEXTOS.titulo, 'Avisos');
    assert.equal(TEXTOS.verTodos, 'Ver todos los avisos');
    assert.equal(TEXTOS.marcarTodos, 'Marcar todos como leídos');
    assert.equal(TEXTOS.vacio, 'No tienes avisos.');
    assert.equal(TEXTOS.vacioSinLeer, 'No tienes avisos sin leer.');
    assert.equal(TEXTOS.error, 'No se ha podido cargar. ');
    assert.deepEqual(TEXTOS.pestanas, { todos: 'Todos', 'sin-leer': 'Sin leer' });
  });

  test('la campana se llama «Avisos (n sin leer)» con el número real', () => {
    assert.equal(etiquetaCampana(0), 'Avisos (0 sin leer)');
    assert.equal(etiquetaCampana(3), 'Avisos (3 sin leer)');
    assert.equal(etiquetaCampana(100), 'Avisos (100 sin leer)');
    assert.equal(etiquetaCampana(-2), 'Avisos (0 sin leer)');
    assert.equal(etiquetaCampana(undefined), 'Avisos (0 sin leer)');
  });

  test('CA1: sin insignia con 0, el número de 1 a 99 y «99+» desde 100', () => {
    assert.equal(textoInsignia(0), null);
    assert.equal(textoInsignia(1), '1');
    assert.equal(textoInsignia(99), '99');
    assert.equal(textoInsignia(100), '99+');
  });
});

describe('avisos · fecha relativa', () => {
  const ahora = new Date('2026-12-08T22:00:00Z');
  const antes = (ms) => new Date(ahora.getTime() - ms).toISOString();

  test('minutos y horas', () => {
    assert.equal(fechaRelativa(antes(5 * 60 * 1000), ahora), 'hace 5 min');
    assert.equal(fechaRelativa(antes(10 * 1000), ahora), 'hace 1 min');
    assert.equal(fechaRelativa(antes(59 * 60 * 1000), ahora), 'hace 59 min');
    assert.equal(fechaRelativa(antes(3 * 60 * 60 * 1000), ahora), 'hace 3 h');
    assert.equal(fechaRelativa(antes(23 * 60 * 60 * 1000), ahora), 'hace 23 h');
  });

  test('«ayer», días y, con más de 7 días, la fecha de Madrid', () => {
    const dia = 24 * 60 * 60 * 1000;
    assert.equal(fechaRelativa(antes(30 * 60 * 60 * 1000), ahora), 'ayer');
    assert.equal(fechaRelativa(antes(3 * dia), ahora), 'hace 3 días');
    assert.equal(fechaRelativa(antes(7 * dia), ahora), 'hace 7 días');
    assert.equal(fechaRelativa('2026-11-28T23:30:00Z', ahora), '29/11/2026');
  });

  test('una fecha futura cuenta como ahora y una fecha no válida no da texto', () => {
    assert.equal(fechaRelativa('2026-12-08T22:05:00Z', ahora), 'hace 1 min');
    assert.equal(fechaRelativa('no es una fecha', ahora), '');
  });

  test('sin `ahora`, usa la hora actual', () => {
    assert.equal(fechaRelativa(new Date().toISOString()), 'hace 1 min');
  });
});

describe('avisos · pestañas de /avisos', () => {
  test('`pestana=sin-leer` o, con cualquier otro valor, «Todos»', () => {
    assert.equal(pestanaDeUrl('sin-leer'), 'sin-leer');
    assert.equal(pestanaDeUrl('todos'), 'todos');
    assert.equal(pestanaDeUrl(null), 'todos');
    assert.equal(pestanaDeUrl('otra'), 'todos');
  });

  test('«Todos» y la página 1 no se escriben', () => {
    assert.equal(parametrosDeAvisos('todos').toString(), '');
    assert.equal(parametrosDeAvisos('sin-leer').toString(), 'pestana=sin-leer');
    assert.equal(parametrosDeAvisos('todos', 3).toString(), 'pagina=3');
    assert.equal(parametrosDeAvisos('sin-leer', 2).toString(), 'pestana=sin-leer&pagina=2');
    assert.equal(parametrosDeAvisos('rara', 1).toString(), '');
  });

  test('texto de la lista vacía de cada pestaña', () => {
    assert.equal(vacioDeAvisos('todos'), 'No tienes avisos.');
    assert.equal(vacioDeAvisos('sin-leer'), 'No tienes avisos sin leer.');
  });
});

describe('avisos · contador con lecturas pendientes (CA7 y CA9)', () => {
  test('antes del primer contador no hay insignia', () => {
    assert.equal(noLeidosVisibles(CONTADOR_INICIAL), 0);
  });

  test('al pulsar un aviso baja al momento y el contador viejo no la vuelve a subir', () => {
    let estado = alContar(CONTADOR_INICIAL, 3);
    estado = alPulsarAviso(estado, 'a1');
    assert.equal(noLeidosVisibles(estado), 2);
    // Pulsarlo otra vez no resta dos veces.
    assert.equal(alPulsarAviso(estado, 'a1'), estado);

    // Llega un contador pedido antes de la lectura: el servidor aún dice 3 y se sigue restando.
    estado = alContar(estado, 3, lecturasHechas(estado));
    assert.equal(noLeidosVisibles(estado), 2);

    // La lectura responde y el siguiente contador ya la cuenta.
    estado = alLeerAviso(estado, 'a1');
    const hechas = lecturasHechas(estado);
    assert.deepEqual(hechas, ['a1']);
    estado = alContar(estado, 2, hechas);
    assert.deepEqual(estado, { servidor: 2, pendientes: {} });
    assert.equal(noLeidosVisibles(estado), 2);
  });

  test('si la lectura falla, el aviso vuelve a contar', () => {
    let estado = alPulsarAviso(alContar(CONTADOR_INICIAL, 1), 'a1');
    assert.equal(noLeidosVisibles(estado), 0);
    estado = alFallarLectura(estado, 'a1');
    assert.equal(noLeidosVisibles(estado), 1);
    assert.equal(alFallarLectura(estado, 'otro'), estado);
    assert.equal(alLeerAviso(estado, 'otro'), estado);
  });

  test('nunca baja de 0 y un contador raro cuenta como 0', () => {
    let estado = alContar(CONTADOR_INICIAL, 1);
    estado = alPulsarAviso(alPulsarAviso(estado, 'a1'), 'a2');
    assert.equal(noLeidosVisibles(estado), 0);
    assert.equal(alContar(CONTADOR_INICIAL, undefined).servidor, 0);
    assert.equal(alContar(CONTADOR_INICIAL, -4).servidor, 0);
  });

  test('CA9: «Marcar todos como leídos» deja 0 y nada pendiente', () => {
    assert.deepEqual(alLeerTodos(), { servidor: 0, pendientes: {} });
  });
});

describe('US-47 · icono de cada aviso', () => {
  test('el de un mensaje lleva el bocadillo', () => {
    assert.equal(iconoDelAviso('mensaje_nuevo'), 'mensaje');
  });

  test('los de pedido (US-83) llevan la caja', () => {
    for (const tipo of ['pedido_nuevo', 'pedido_aceptado', 'pedido_rechazado', 'pedido_rechazado_sin_unidades', 'pedido_cancelado', 'pedido_recibido']) {
      assert.equal(iconoDelAviso(tipo), 'pedido');
    }
  });

  test('cualquier otro, o sin tipo, la campana', () => {
    assert.equal(iconoDelAviso('entrega_propuesta'), 'aviso');
    assert.equal(iconoDelAviso(undefined), 'aviso');
    assert.equal(iconoDelAviso(null), 'aviso');
  });
});
