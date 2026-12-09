import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as siguienteVuelta } from 'node:timers/promises';
import { createPedidosRepository } from '../src/repositories/pedidos.js';

// US-83 CA6 (revisión de #480): abrir el pedido mientras el vendedor lo acepta.
// El GET no puede marcar leído el aviso de una aceptación que su respuesta no
// muestra. Doble de PostgreSQL con lo que importa aquí: bloqueos de fila
// (FOR SHARE compatible entre sí, FOR UPDATE exclusivo) que duran hasta el fin
// de la transacción, escrituras visibles para otros solo al confirmar y
// lecturas de lo ya confirmado (READ COMMITTED). `pausarAntesDe` detiene la
// primera consulta que encaja para forzar el intercalado.
const PEDIDO = '9d3c2b1a-0000-4000-8000-000000000099';
const ANUNCIO = '6b1f0c1e-2a4d-4c7e-9f53-0d2b7c1a9e10';
const GRACIA = 'c0000000-0000-4000-8000-000000000001';
const MONTJUIC = 'c0000000-0000-4000-8000-000000000002';
const CENTRO_DE = { 'usuario-gracia': GRACIA, 'usuario-montjuic': MONTJUIC };

function postgresConBloqueos() {
  const confirmado = {
    pedido: { estado: 'pendiente', unidades: 4 },
    anuncio: { estado: 'activo', unidades_disponibles: 10 },
    avisos: [],
  };
  const bloqueos = new Map(); // clave → { modo, titulares: Set, cola: [] }
  const pausas = [];
  let siguienteId = 1;

  const compatible = (b, tx, modo) => b.titulares.size === 0
    || (b.titulares.size === 1 && b.titulares.has(tx))
    || (modo === 'S' && b.modo === 'S' && b.cola.length === 0);

  function bloquear(tx, clave, modo) {
    if (!bloqueos.has(clave)) bloqueos.set(clave, { modo, titulares: new Set(), cola: [] });
    const b = bloqueos.get(clave);
    tx.claves.add(clave);
    if (compatible(b, tx, modo)) {
      b.modo = b.titulares.has(tx) && b.modo === 'X' ? 'X' : modo;
      b.titulares.add(tx);
      return Promise.resolve();
    }
    return new Promise((resolve) => b.cola.push({ tx, modo, resolve }));
  }

  function soltar(tx) {
    for (const clave of tx.claves) {
      const b = bloqueos.get(clave);
      b.titulares.delete(tx);
      while (b.cola.length > 0 && compatible(b, b.cola[0].tx, b.cola[0].modo)) {
        const { tx: otra, modo, resolve } = b.cola.shift();
        b.modo = modo;
        b.titulares.add(otra);
        resolve();
      }
    }
  }

  const visto = (tx) => ({
    pedido: { ...confirmado.pedido, ...tx.pedido },
    anuncio: { ...confirmado.anuncio, ...tx.anuncio },
  });

  async function ejecutar(tx, sql, valores) {
    const pausa = pausas.find((p) => !p.usada && p.patron.test(sql));
    if (pausa) {
      pausa.usada = true;
      pausa.alcanzada();
      await pausa.seguir;
    }
    const { pedido, anuncio } = visto(tx);
    const centroSesion = CENTRO_DE[valores?.[0]];

    if (sql.includes('FROM public.centros WHERE usuario_id = $1')) return { rows: [{ id: centroSesion }] };
    if (sql.includes('FOR SHARE OF p')) {
      await bloquear(tx, 'pedido', 'S');
      return { rows: [{ id: PEDIDO }] };
    }
    if (sql.startsWith('SELECT anuncio_id FROM public.pedidos')) return { rows: [{ anuncio_id: ANUNCIO }] };
    if (sql.includes('FROM public.anuncios WHERE id = $1 FOR UPDATE')) {
      await bloquear(tx, 'anuncio', 'X');
      return { rows: [{ ...visto(tx).anuncio }] };
    }
    if (sql.includes('FROM public.pedidos WHERE id = $1 FOR UPDATE')) {
      await bloquear(tx, 'pedido', 'X');
      const actual = visto(tx).pedido;
      return { rows: [{ id: PEDIDO, ...actual, comprador_centro_id: GRACIA, vendedor_centro_id: MONTJUIC }] };
    }
    if (sql.startsWith('UPDATE public.anuncios SET unidades_disponibles = unidades_disponibles -')) {
      tx.anuncio = { unidades_disponibles: anuncio.unidades_disponibles - valores[1] };
      return { rows: [{ id: ANUNCIO, ...visto(tx).anuncio }], rowCount: 1 };
    }
    if (sql.startsWith("UPDATE public.pedidos SET estado = 'aceptado'")) {
      if (pedido.estado !== 'pendiente') return { rows: [], rowCount: 0 };
      tx.pedido = { estado: 'aceptado' };
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith("UPDATE public.pedidos SET estado = 'rechazado'")) return { rows: [], rowCount: 0 };
    if (sql.startsWith('SELECT to_jsonb(p) AS fila')) {
      return {
        rows: [{
          fila: {
            id: PEDIDO, anuncio_id: ANUNCIO, titulo_anuncio: 'Balones de baloncesto talla 7', unidades: pedido.unidades,
            modalidad: 'venta', precio_unitario_centimos: 1200, total_centimos: 4800, metodo_pago: 'transferencia',
            metodo_entrega: 'recogida', mensaje: null, estado: pedido.estado, creado_en: '2026-10-21T08:00:00Z',
          },
          anuncio: { id: ANUNCIO, ...anuncio },
          ruta_foto: null,
          comprador: { id: GRACIA, nombre: 'Club Bàsquet Gràcia', localidad: 'Barcelona' },
          vendedor: { id: MONTJUIC, nombre: 'Polideportivo Montjuïc Sport', localidad: 'Barcelona' },
          centro_id: centroSesion,
        }],
      };
    }
    if (sql.startsWith('INSERT INTO public.avisos')) {
      const [centroId, tipo, texto, enlace, referenciaId] = valores;
      const aviso = { id: `aviso-${siguienteId++}`, centro_id: centroId, tipo, texto, enlace, referencia_id: referenciaId,
        leido_en: null, creado_en: '2026-10-21T10:00:00.000Z' };
      tx.avisos.push(aviso);
      return { rows: [aviso], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE public.avisos SET leido_en = now()')) {
      const [centroId, referenciaId] = valores;
      const marcados = confirmado.avisos.filter((a) => a.centro_id === centroId && a.referencia_id === referenciaId && !a.leido_en);
      marcados.forEach((a) => { tx.marcar.push(a.id); });
      return { rows: [], rowCount: marcados.length };
    }
    throw new Error(`consulta no prevista: ${sql}`);
  }

  return {
    confirmado,
    enCola: (clave) => bloqueos.get(clave)?.cola.length ?? 0,
    pausarAntesDe(patron) {
      const pausa = { patron, usada: false };
      pausa.llegada = new Promise((resolve) => { pausa.alcanzada = resolve; });
      pausa.seguir = new Promise((resolve) => { pausa.soltar = resolve; });
      pausas.push(pausa);
      return pausa;
    },
    async query(sql, valores) {
      return ejecutar({ claves: new Set(), avisos: [], marcar: [] }, sql.replace(/\s+/g, ' ').trim(), valores);
    },
    async transaction(trabajo) {
      const tx = { claves: new Set(), avisos: [], marcar: [] };
      try {
        const resultado = await trabajo({ query: (sql, valores) => ejecutar(tx, sql.replace(/\s+/g, ' ').trim(), valores) });
        Object.assign(confirmado.pedido, tx.pedido);
        Object.assign(confirmado.anuncio, tx.anuncio);
        confirmado.avisos.push(...tx.avisos);
        for (const id of tx.marcar) confirmado.avisos.find((a) => a.id === id).leido_en = 'leído';
        return resultado;
      } finally {
        soltar(tx);
      }
    },
  };
}

async function esperarA(condicion) {
  for (let vuelta = 0; vuelta < 1000 && !condicion(); vuelta += 1) await siguienteVuelta();
  assert.ok(condicion(), 'el intercalado esperado no se ha producido');
}

const avisoAceptado = (db) => db.confirmado.avisos.find((a) => a.tipo === 'pedido_aceptado');

test('US-83 CA6 · revisión #480: si el GET lee primero, la aceptación espera y su aviso queda sin leer', async () => {
  const db = postgresConBloqueos();
  const repositorio = createPedidosRepository(db);
  // El hueco de la revisión: tras el SELECT del detalle y antes del UPDATE de avisos.
  const pausa = db.pausarAntesDe(/^UPDATE public\.avisos SET leido_en/);

  const apertura = repositorio.obtener('usuario-gracia', PEDIDO);
  await pausa.llegada;
  const aceptacion = repositorio.aceptar('usuario-montjuic', PEDIDO);
  // La aceptación no puede bloquear el pedido mientras el GET lo tiene.
  await esperarA(() => db.enCola('pedido') === 1);
  assert.equal(db.confirmado.pedido.estado, 'pendiente');

  pausa.soltar();
  const visto = await apertura;
  await aceptacion;

  assert.equal(visto.estado, 'pendiente');
  assert.equal(db.confirmado.pedido.estado, 'aceptado');
  assert.equal(avisoAceptado(db).centro_id, GRACIA);
  assert.equal(avisoAceptado(db).leido_en, null, 'el comprador conserva el aviso de un cambio que no ha visto');
});

test('US-83 CA6 · revisión #480: si la aceptación va primero, el GET espera y ve el estado nuevo al marcar su aviso', async () => {
  const db = postgresConBloqueos();
  const repositorio = createPedidosRepository(db);
  // La aceptación ya tiene el pedido bloqueado y aún no ha creado ni confirmado su aviso.
  const pausa = db.pausarAntesDe(/^INSERT INTO public\.avisos/);

  const aceptacion = repositorio.aceptar('usuario-montjuic', PEDIDO);
  await pausa.llegada;
  const apertura = repositorio.obtener('usuario-gracia', PEDIDO);
  await esperarA(() => db.enCola('pedido') === 1);

  pausa.soltar();
  await aceptacion;
  const visto = await apertura;

  assert.equal(visto.estado, 'aceptado');
  assert.notEqual(avisoAceptado(db).leido_en, null, 'el GET muestra la aceptación y por eso marca su aviso');
});
