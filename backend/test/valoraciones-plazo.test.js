import assert from 'node:assert/strict';
import test from 'node:test';
import { fechaMadrid, puedeValorar, valorableHasta } from '../src/services/plazo-valoracion.js';

test('US-44 CA3: recibido a las 00:05 o 23:55 de Madrid tiene el mismo último día', () => {
  for (const recibido of ['2026-11-30T23:05:00Z', '2026-12-01T22:55:00Z']) {
    assert.equal(valorableHasta(recibido), '2026-12-31');
  }
  assert.equal(fechaMadrid('2026-11-30T23:05:00Z'), '2026-12-01');
});

test('US-44 CA3: último segundo del día 30 incluido y primer segundo del 31 excluido', () => {
  const pedido = { estado: 'recibido', recibido_en: '2026-12-01T22:55:00Z' };
  assert.equal(puedeValorar(pedido, false, '2026-12-31T22:59:59.999Z'), true);
  assert.equal(puedeValorar(pedido, false, '2026-12-31T23:00:00Z'), false);
});

test('US-44 CA3: recepción el 25/10/2026, día del cambio al horario de invierno', () => {
  for (const recibido of ['2026-10-24T22:05:00Z', '2026-10-25T22:55:00Z']) {
    const pedido = { estado: 'recibido', recibido_en: recibido };
    assert.equal(valorableHasta(recibido), '2026-11-24');
    assert.equal(puedeValorar(pedido, false, '2026-11-24T22:59:59Z'), true);
    assert.equal(puedeValorar(pedido, false, '2026-11-24T23:00:00Z'), false);
  }
});

test('US-44 CA3: recepción el 28/03/2027, día del cambio al horario de verano', () => {
  for (const recibido of ['2027-03-27T23:05:00Z', '2027-03-28T21:55:00Z']) {
    const pedido = { estado: 'recibido', recibido_en: recibido };
    assert.equal(valorableHasta(recibido), '2027-04-27');
    assert.equal(puedeValorar(pedido, false, '2027-04-27T21:59:59Z'), true);
    assert.equal(puedeValorar(pedido, false, '2027-04-27T22:00:00Z'), false);
  }
});

test('US-44 CA3: plazos que cruzan cada cambio de hora conservan treinta fechas naturales', () => {
  assert.equal(valorableHasta('2026-09-30T22:05:00Z'), '2026-10-31');
  assert.equal(valorableHasta('2027-02-28T23:05:00Z'), '2027-03-31');
});

test('US-44 CA2, CA4 y CA12: no puede valorar con otro estado, una previa o sin recepción', () => {
  for (const estado of ['pendiente', 'aceptado', 'rechazado', 'cancelado']) {
    assert.equal(puedeValorar({ estado, recibido_en: '2026-12-01T00:00:00Z' }, false, '2026-12-02T00:00:00Z'), false);
  }
  assert.equal(puedeValorar({ estado: 'recibido', recibido_en: '2026-12-01T00:00:00Z' }, true, '2026-12-02T00:00:00Z'), false);
  assert.equal(puedeValorar({ estado: 'recibido', recibido_en: null }, false, '2026-12-02T00:00:00Z'), false);
  assert.equal(valorableHasta(null), null);
});
