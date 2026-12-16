import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avisarMensaje, bloquearAvisosConversacion, leerAvisosConversacion, textoAvisoMensaje } from '../src/services/avisos-mensajes.js';

const autor = '9e8d7c6b-5a49-4382-9716-05f4e3d2c1b0';
const destinatario = '1b2c3d4e-5f60-4a71-8b92-a3b4c5d6e7f8';
const conversacion = '0f4e5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b';
const nombre = 'Club Bàsquet Gràcia';
const titulo = 'Balones de baloncesto talla 7';
const datos = { conversacionId: conversacion, centroAutorId: autor, centroDestinatarioId: destinatario, titulo };

function cliente({ previo, sinCentro = false, error } = {}) {
  const llamadas = [];
  return { llamadas, query: async (sql, values) => {
    llamadas.push({ sql, values });
    if (error) throw error;
    if (sql.startsWith('SELECT nombre')) return { rows: sinCentro ? [] : [{ nombre }] };
    if (sql.startsWith('SELECT id, contador')) return { rows: previo ? [previo] : [] };
    if (sql.startsWith('INSERT INTO public.avisos')) return { rows: [{ id: 'aviso', tipo: 'mensaje_nuevo',
      texto: values[2], enlace: values[3], leido_en: null, creado_en: '2026-12-08T09:00:00Z' }] };
    return { rows: [] };
  } };
}

test('US-47 CA2 y CA3: textos exactos para uno y varios mensajes', () => {
  assert.equal(textoAvisoMensaje(nombre, titulo, 1), `${nombre} te ha escrito sobre «${titulo}».`);
  assert.equal(textoAvisoMensaje(nombre, titulo, 3), `${nombre} te ha enviado 3 mensajes sobre «${titulo}».`);
});

test('US-47 CA4: 60 caracteres no se cortan; 61 son 57 más …, también Unicode', () => {
  for (const caracter of ['x', 'à', '🏀']) {
    assert.equal(textoAvisoMensaje(nombre, caracter.repeat(60), 1), `${nombre} te ha escrito sobre «${caracter.repeat(60)}».`);
    assert.equal(textoAvisoMensaje(nombre, caracter.repeat(61), 2), `${nombre} te ha enviado 2 mensajes sobre «${caracter.repeat(57)}…».`);
  }
});

test('US-47 CA1, CA2, CA5 y CA7: primer aviso mediante crearAviso y el mismo cliente transaccional', async () => {
  const db = cliente();
  await avisarMensaje(db, datos);
  const insert = db.llamadas.find((c) => c.sql.startsWith('INSERT INTO public.avisos'));
  assert.deepEqual(insert.values, [destinatario, 'mensaje_nuevo', `${nombre} te ha escrito sobre «${titulo}».`,
    `/mensajes/${conversacion}`, conversacion]);
  assert.equal(db.llamadas.filter((c) => c.sql.startsWith('INSERT')).length, 1);
});

test('US-47 CA3: conserva el id, incrementa contador y renueva texto y fecha sin crear otro aviso', async () => {
  const db = cliente({ previo: { id: 'aviso-existente', contador: 2 } });
  await avisarMensaje(db, datos);
  const update = db.llamadas.find((c) => c.sql.startsWith('UPDATE public.avisos'));
  assert.deepEqual(update.values, ['aviso-existente', 3, `${nombre} te ha enviado 3 mensajes sobre «${titulo}».`]);
  assert.match(update.sql, /creado_en = now\(\)/);
  assert.equal(db.llamadas.some((c) => c.sql.startsWith('INSERT')), false);
});

test('US-47 CA1: nunca notifica al autor', async () => {
  const db = cliente();
  await avisarMensaje(db, { ...datos, centroDestinatarioId: autor });
  assert.deepEqual(db.llamadas, []);
});

test('US-47 CA7: errores se propagan para que la transacción del mensaje se revierta', async () => {
  const error = Object.assign(new Error('fallo controlado'), { code: '08006' });
  await assert.rejects(avisarMensaje(cliente({ error }), datos), (e) => e === error);
  const sinCentro = cliente({ sinCentro: true });
  await assert.rejects(avisarMensaje(sinCentro, datos), /centro remitente no existe/);
  assert.equal(sinCentro.llamadas.some((c) => c.sql.startsWith('INSERT')), false);
});

test('US-47 CA3 y CA6: la clave de bloqueo distingue conversación y destinatario', async () => {
  const db = cliente();
  await bloquearAvisosConversacion(db, conversacion, destinatario);
  assert.deepEqual(db.llamadas[0].values, [conversacion, destinatario]);
  assert.match(db.llamadas[0].sql, /pg_advisory_xact_lock/);
});

test('US-47 CA6: marca solo mensajes no leídos del centro y conversación; conserva el historial', async () => {
  const db = cliente();
  await leerAvisosConversacion(db, conversacion, destinatario);
  assert.deepEqual(db.llamadas[0].values, [destinatario, conversacion]);
  assert.match(db.llamadas[0].sql, /tipo = 'mensaje_nuevo' AND leido_en IS NULL/);
  assert.equal(db.llamadas.some((c) => c.sql.startsWith('DELETE')), false);
});
