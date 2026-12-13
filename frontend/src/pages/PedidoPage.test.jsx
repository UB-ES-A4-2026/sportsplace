// /pedidos/:id con la API simulada con `fetch`:
// - T44-2 (US-44): la tarjeta «Valoración» dentro de la página (recuperado de f9d4435, #487).
// - #487: la carga (US-108 CA3 y CA4), las dos vistas (vendedor y comprador) y cómo la página recoge el resultado de
//   las acciones (pedido nuevo, aviso, 409 con recarga y 404). Lo de dentro de cada panel está en los tests de su
//   componente (PanelPedidoVendedor, SeguimientoPedido, AccionesPedidoVendedor, AccionesCierrePedido, ContactoPedido).
import '../../pruebas/dialogo.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

const LES_CORTS = 'Club Esportiu Les Corts';
const COMENTARIO = 'Material en buen estado y muy puntuales en la recogida.';

// E2E-1 de US-44: Gràcia ha recibido los 4 balones de Les Corts y aún puede valorar.
const RECIBIDO = {
  id: 'p1',
  anuncio: { id: 'a1', titulo: 'Balones de baloncesto talla 7', foto_principal_url: null, estado: 'activo' },
  comprador: { id: 'c1', nombre: 'Escola de Bàsquet Gràcia', localidad: 'Barcelona' },
  vendedor: { id: 'c2', nombre: LES_CORTS, localidad: 'Barcelona' },
  mi_papel: 'comprador',
  unidades: 4,
  modalidad: 'venta',
  precio_unitario_centimos: 850,
  total_centimos: 3400,
  metodo_pago: 'transferencia',
  mensaje: null,
  estado: 'recibido',
  cerrado_por: null,
  creado_en: '2026-12-01T08:30:00Z',
  respondido_en: '2026-12-01T10:00:00Z',
  recibido_en: '2026-12-03T18:00:00Z',
  cancelado_en: null,
  pagado_en: '2026-12-02T10:00:00Z',
  entrega: { metodo: 'recogida', direccion_envio: null, direccion_recogida: null },
  acciones: [],
  puedo_valorar: true,
  valorable_hasta: '2027-01-02',
  mi_valoracion: null,
  valoracion_recibida: null,
};

const api = { pedido: RECIBIDO, cargas: 0, publicar: null, carga: null, acciones: {} };

// GET /api/pedidos/p1 devuelve `api.pedido` (o lo que diga `api.carga`); POST .../valoracion responde lo que diga
// `api.publicar`, y el resto de POST, lo que diga `api.acciones[ruta]`.
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const ruta = new URL(url, 'http://localhost').pathname;
  if (method === 'POST' && ruta === '/api/pedidos/p1/valoracion') return api.publicar(JSON.parse(body));
  if (method === 'POST' && api.acciones[ruta]) return api.acciones[ruta]();
  if (ruta === '/api/pedidos/p1') {
    api.cargas += 1;
    return api.carga ? api.carga() : Response.json({ pedido: api.pedido });
  }
  return Response.json({ error: { code: 'NO_ENCONTRADO', message: 'No' } }, { status: 404 });
};

const { act, cleanup, fireEvent, render, screen, within } = await import('@testing-library/react');
const { MemoryRouter, Route, Routes } = await import('react-router');
const { default: PedidoPage } = await import('./PedidoPage.jsx');
const { GRACIA, PEDIDO, pedido, TITULO } = await import('../../pruebas/pedido.js');

// `state`: lo que trae la navegación (el aviso de «Pedir», US-32 CA14).
async function pintar(state) {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/pedidos/p1', state }]}>
        <Routes><Route path="pedidos/:id" element={<PedidoPage />} /></Routes>
      </MemoryRouter>,
    );
  });
}

const dialogo = () => within(document.querySelector('dialog.dialogo-valoracion'));

beforeEach(() => {
  api.pedido = RECIBIDO;
  api.cargas = 0;
  api.carga = null;
  api.acciones = {};
  api.publicar = async ({ puntuacion, comentario }) => Response.json({
    valoracion: {
      id: 'v1', pedido_id: 'p1', puntuacion, comentario: comentario ?? null, rol_autor: 'comprador',
      centro_autor: { id: 'c1', nombre: 'Escola de Bàsquet Gràcia' }, centro_valorado: { id: 'c2', nombre: LES_CORTS },
      creada_en: '2026-12-08T10:15:00.000Z',
    },
  }, { status: 201 });
});
afterEach(cleanup);

describe('/pedidos/:id · tarjeta «Valoración» (US-44)', () => {
  test('va en la columna izquierda, debajo de «Datos del pedido» y antes de la columna derecha en el DOM', async () => {
    await pintar();
    const valoracion = screen.getByRole('heading', { level: 2, name: 'Valoración' });
    const datos = screen.getByRole('heading', { level: 2, name: 'Datos del pedido' });
    assert.ok(valoracion.closest('.pedido-columna--principal'));
    assert.ok(datos.compareDocumentPosition(valoracion) & window.Node.DOCUMENT_POSITION_FOLLOWING);
    const lateral = document.querySelector('.pedido-columna--lateral');
    assert.ok(valoracion.compareDocumentPosition(lateral) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  });

  test('CA2: con el pedido aceptado no hay tarjeta', async () => {
    api.pedido = { ...RECIBIDO, estado: 'aceptado', recibido_en: null, puedo_valorar: false, valorable_hasta: null };
    await pintar();
    assert.ok(screen.getByRole('heading', { level: 1, name: /^Pedido de / }));
    assert.equal(screen.queryByRole('heading', { name: 'Valoración' }), null);
  });

  test('CA8: publica, aviso verde «Valoración publicada.» y la tarjeta enseña mi valoración sin recargar', async () => {
    await pintar();
    fireEvent.click(screen.getByRole('button', { name: `Valorar a ${LES_CORTS}` }));
    fireEvent.click(dialogo().getByLabelText('4 estrellas', { hidden: true }));
    fireEvent.change(dialogo().getByLabelText('Comentario (opcional)', { hidden: true }), { target: { value: COMENTARIO } });
    await act(async () => {
      fireEvent.click(dialogo().getByRole('button', { name: 'Publicar valoración', hidden: true }));
    });

    assert.equal(screen.getByRole('status').textContent, 'Valoración publicada.');
    assert.ok(screen.getByText('Ya has valorado este pedido.'));
    assert.ok(screen.getByText(COMENTARIO));
    assert.equal(screen.queryByRole('button', { name: `Valorar a ${LES_CORTS}` }), null);
    assert.equal(api.cargas, 1);
  });

  test('409: aviso rojo con el mensaje de la API y el pedido se vuelve a cargar', async () => {
    api.publicar = async () => Response.json(
      { error: { code: 'PLAZO_VALORACION_TERMINADO', message: 'El plazo para valorar este pedido ha terminado.' } },
      { status: 409 },
    );
    await pintar();
    api.pedido = { ...RECIBIDO, puedo_valorar: false };
    fireEvent.click(screen.getByRole('button', { name: `Valorar a ${LES_CORTS}` }));
    fireEvent.click(dialogo().getByLabelText('3 estrellas', { hidden: true }));
    await act(async () => {
      fireEvent.click(dialogo().getByRole('button', { name: 'Publicar valoración', hidden: true }));
    });

    assert.equal(screen.getByRole('alert').textContent, 'El plazo para valorar este pedido ha terminado.');
    assert.equal(api.cargas, 2);
    assert.ok(screen.getAllByText('El plazo para valorar este pedido ha terminado.').length >= 2);
  });
});

// ---------------------------------------------------------------- #487: carga, vistas y resultado de las acciones

const tarjeta = (nombre) => screen.getByRole('region', { name: nombre });
const textos = (region, selector) => [...region.querySelectorAll(selector)].map((elemento) => elemento.textContent);
const historial = () => textos(tarjeta('Historial'), 'li');
const pastilla = () => document.querySelector('.pedido-etiqueta-estado').textContent;
const confirmarEnDialogo = async (nombreDialogo, boton) => {
  await act(async () => {
    fireEvent.click(within(screen.getByRole('dialog', { name: nombreDialogo })).getByRole('button', { name: boton }));
  });
};

describe('/pedidos/:id · carga (US-108 CA3 y CA4)', () => {
  test('«Cargando…» mientras llega el pedido y, al llegar, la página', async () => {
    let soltar;
    api.carga = () => new Promise((resolver) => { soltar = resolver; });
    api.pedido = PEDIDO;
    await pintar();
    assert.equal(screen.getByRole('status').textContent, 'Cargando…');
    assert.equal(document.querySelector('section.pagina').getAttribute('aria-busy'), 'true');

    await act(async () => soltar(Response.json({ pedido: PEDIDO })));
    assert.ok(screen.getByRole('heading', { level: 1, name: `Pedido de ${TITULO}` }));
    assert.equal(screen.queryByText('Cargando…'), null);
  });

  test('CA3: un 404 enseña «Este pedido no existe o no tienes acceso.» con «Ir a pedidos»', async () => {
    api.carga = () => Response.json({ error: { code: 'NO_ENCONTRADO', message: 'No' } }, { status: 404 });
    await pintar();
    assert.ok(screen.getByRole('heading', { level: 1, name: 'Pedido' }));
    assert.equal(screen.getByRole('alert').textContent, 'Este pedido no existe o no tienes acceso.');
    assert.equal(screen.getByRole('link', { name: 'Ir a pedidos' }).getAttribute('href'), '/pedidos');
  });

  test('CA4: con un 500, «No se ha podido cargar.» y «Reintentar» vuelve a pedirlo', async () => {
    api.carga = () => Response.json({ error: { code: 'ERROR_INTERNO', message: 'Error' } }, { status: 500 });
    await pintar();
    assert.equal(screen.getByRole('alert').textContent.trim(), 'No se ha podido cargar.');
    assert.equal(screen.queryByRole('heading', { level: 1 }), null);

    api.carga = null;
    api.pedido = PEDIDO;
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })));
    assert.equal(api.cargas, 2);
    assert.ok(screen.getByRole('heading', { level: 1, name: `Pedido de ${TITULO}` }));
  });
});

describe('/pedidos/:id · vista del vendedor', () => {
  test('pendiente: cabecera, panel para decidir, «Datos del pedido», «Comprador», «Entrega» e historial', async () => {
    api.pedido = PEDIDO;
    await pintar();

    const volver = screen.getByRole('link', { name: /Volver a pedidos$/ });
    assert.equal(volver.textContent, '← Volver a pedidos');
    assert.equal(volver.getAttribute('href'), '/pedidos?pestana=recibidos');
    assert.equal(pastilla(), 'Pendiente');
    assert.equal(screen.queryByText('Pagado'), null);

    // Columna izquierda: el panel del vendedor y los datos (sin tarjeta de cobro ni «Valoración»).
    const principal = document.querySelector('.pedido-columna--principal');
    assert.ok(within(principal).getByRole('heading', { level: 2, name: `${GRACIA} te ha pedido este material. Acepta o rechaza el pedido.` }));
    assert.ok(within(principal).getByRole('group', { name: 'Responder al pedido' }));
    assert.equal(screen.queryByRole('heading', { name: '¿Ya te han pagado?' }), null);
    assert.equal(screen.queryByRole('heading', { name: 'Valoración' }), null);

    const datos = tarjeta('Datos del pedido');
    assert.equal(within(datos).getByRole('link', { name: TITULO }).getAttribute('href'), '/anuncios/a1');
    assert.equal(datos.querySelector('img'), null);
    assert.ok(within(datos).getByText('Venta'));
    assert.deepEqual(textos(datos, 'dt'), ['Unidades', 'Precio por unidad', 'Total', 'Forma de pago', 'Mensaje del comprador']);
    assert.deepEqual(textos(datos, 'dd'), ['4 unidades', '8,50 €', '34,00 €', 'Transferencia bancaria', 'Sin mensaje']);
    assert.ok(within(datos).getByText('Sin mensaje').classList.contains('pedido-baldosa-vacia'));

    // Columna derecha: el otro centro (sin contacto mientras está pendiente), la entrega y el historial.
    const comprador = tarjeta('Comprador');
    assert.deepEqual(textos(comprador, 'p'), [GRACIA, 'Barcelona', 'El email y el teléfono se ven cuando el pedido está aceptado.']);
    assert.equal(within(comprador).getByText('EB').getAttribute('aria-hidden'), 'true');
    assert.deepEqual(textos(tarjeta('Entrega'), 'p'), ['Método: Recogida en el centro vendedor']);
    assert.deepEqual(historial(), ['Pedido el 01/12/2026 09:30']);
  });

  test('al aceptar: aviso «Pedido aceptado.» y la página con el pedido que devuelve la API, sin recargar', async () => {
    api.pedido = PEDIDO;
    const aceptado = pedido({ estado: 'aceptado', respondido_en: '2026-12-01T10:00:00Z', acciones: ['marcar_pagado', 'cancelar'] });
    api.acciones['/api/pedidos/p1/aceptar'] = () => Response.json({ pedido: aceptado });
    await pintar();
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    await confirmarEnDialogo('¿Aceptar el pedido?', 'Aceptar pedido');

    assert.equal(screen.getByRole('status').textContent, 'Pedido aceptado.');
    assert.equal(pastilla(), 'Aceptado');
    assert.ok(screen.getByText(`Ya puedes contactar con ${GRACIA}:`));
    assert.deepEqual(historial(), ['Pedido el 01/12/2026 09:30', 'Aceptado el 01/12/2026 11:00']);
    assert.equal(api.cargas, 1);
  });

  test('US-33 CA9: con un 409 al aceptar, aviso rojo con el `message` y el pedido se vuelve a cargar', async () => {
    api.pedido = PEDIDO;
    api.acciones['/api/pedidos/p1/aceptar'] = () => Response.json(
      { error: { code: 'TRANSICION_NO_PERMITIDA', message: 'Este pedido ya no está pendiente.' } }, { status: 409 },
    );
    await pintar();
    api.pedido = pedido({ estado: 'cancelado', cancelado_en: '2026-12-01T09:50:00Z', cerrado_por: 'comprador', acciones: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    await confirmarEnDialogo('¿Aceptar el pedido?', 'Aceptar pedido');

    assert.equal(screen.getByRole('alert').textContent, 'Este pedido ya no está pendiente.');
    assert.equal(api.cargas, 2);
    assert.equal(pastilla(), 'Cancelado');
  });

  test('US-80: la tarjeta «¿Ya te han pagado?»; al marcarlo, «Pagado», la línea del historial y la tarjeta desaparece', async () => {
    const aceptado = pedido({ estado: 'aceptado', respondido_en: '2026-12-01T10:00:00Z', acciones: ['marcar_pagado'] });
    api.pedido = aceptado;
    api.acciones['/api/pedidos/p1/marcar-pagado'] = () => Response.json({
      pedido: { ...aceptado, pagado_en: '2026-12-02T10:00:00Z', acciones: [] },
    });
    await pintar();

    const cobro = tarjeta('¿Ya te han pagado?');
    assert.ok(cobro.closest('.pedido-columna--principal'));
    assert.ok(within(cobro).getByText('Cuando recibas el pago, márcalo aquí. No se puede deshacer.'));
    fireEvent.click(within(cobro).getByRole('button', { name: 'Marcar como cobrado' }));
    await confirmarEnDialogo('¿Has cobrado este pedido?', 'Sí, lo he cobrado');

    assert.equal(screen.getByRole('status').textContent, 'Pedido marcado como cobrado.');
    assert.equal(document.querySelector('.pedido-estado .etiqueta-pagado').textContent, 'Pagado');
    assert.equal(historial().at(-1), 'Marcado como pagado el 02/12/2026 11:00');
    assert.equal(screen.queryByRole('region', { name: '¿Ya te han pagado?' }), null);
  });

  test('si una acción responde 404, la página pasa a «Este pedido no existe o no tienes acceso.»', async () => {
    api.pedido = PEDIDO;
    api.acciones['/api/pedidos/p1/aceptar'] = () => Response.json({ error: { code: 'NO_ENCONTRADO', message: 'No' } }, { status: 404 });
    await pintar();
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    await confirmarEnDialogo('¿Aceptar el pedido?', 'Aceptar pedido');

    assert.equal(screen.getByRole('alert').textContent, 'Este pedido no existe o no tienes acceso.');
    assert.ok(screen.getByRole('heading', { level: 1, name: 'Pedido' }));
  });
});

describe('/pedidos/:id · vista del comprador', () => {
  const COMPRADOR = pedido({ mi_papel: 'comprador', acciones: ['cancelar'] });

  test('el aviso verde que trae la navegación desde «Pedir» (US-32 CA14), el seguimiento y «Vendedor»', async () => {
    api.pedido = COMPRADOR;
    await pintar({ aviso: { tipo: 'exito', texto: 'Pedido enviado. El vendedor lo revisará.' } });

    assert.equal(screen.getByRole('status').textContent, 'Pedido enviado. El vendedor lo revisará.');
    assert.equal(screen.getByRole('link', { name: /Volver a pedidos$/ }).getAttribute('href'), '/pedidos?pestana=realizados');
    assert.ok(screen.getByRole('region', { name: '¿En qué punto está tu pedido?' }).closest('.pedido-columna--principal'));
    assert.equal(screen.queryByRole('group', { name: 'Responder al pedido' }), null);
    assert.deepEqual(textos(tarjeta('Vendedor'), 'p'), [
      'Club Esportiu Les Corts', 'Barcelona', 'El email y el teléfono se ven cuando el pedido está aceptado.',
    ]);
    // US-40 CA15: con recogida y aún pendiente, el aviso de que verá la dirección al aceptarse.
    assert.deepEqual(textos(tarjeta('Entrega'), 'p'), [
      'Método: Recogida en el centro vendedor', 'Verás la dirección de recogida cuando el vendedor acepte el pedido.',
    ]);
  });

  test('una donación con envío, foto, mensaje y el anuncio retirado (CA8, US-35, US-40)', async () => {
    api.pedido = pedido({
      ...COMPRADOR,
      modalidad: 'donacion', precio_unitario_centimos: 0, total_centimos: 0, metodo_pago: null,
      mensaje: 'Los recogemos el sábado por la mañana.',
      anuncio: { ...PEDIDO.anuncio, estado: 'retirado', foto_principal_url: 'https://fotos.example.com/balones.jpg' },
      entrega: {
        metodo: 'envio',
        direccion_recogida: null,
        direccion_envio: {
          destinatario: 'Marta Puig', calle_numero: 'Carrer de Verdi, 12', piso_puerta: '2º 1ª', codigo_postal: '08012',
          localidad: 'Barcelona', provincia: 'Barcelona', telefono_contacto: '600 123 456', indicaciones: 'Timbre de la escuela.',
        },
      },
    });
    await pintar();

    const datos = tarjeta('Datos del pedido');
    assert.equal(within(datos).queryByRole('link'), null);
    assert.ok(within(datos).getByText(`${TITULO} (anuncio retirado)`));
    assert.equal(datos.querySelector('img').getAttribute('src'), 'https://fotos.example.com/balones.jpg');
    assert.ok(within(datos).getByText('Donación'));
    assert.deepEqual(textos(datos, 'dt'), ['Unidades', 'Mensaje del comprador']);
    assert.deepEqual(textos(datos, 'dd'), ['4 unidades', 'Donación: sin coste', 'Los recogemos el sábado por la mañana.']);
    assert.equal(datos.querySelector('q').textContent, 'Los recogemos el sábado por la mañana.');

    assert.deepEqual(textos(tarjeta('Entrega'), 'p'), [
      'Método: Envío a tu dirección', 'Marta Puig', 'Carrer de Verdi, 12, 2º 1ª', '08012 Barcelona (Barcelona)', '600 123 456',
      'Indicaciones: Timbre de la escuela.',
    ]);
  });

  test('US-40 CA14: aceptado con recogida y sin dirección del vendedor, el aviso y «Escribir al vendedor»', async () => {
    api.pedido = pedido({ ...COMPRADOR, estado: 'aceptado', respondido_en: '2026-12-01T10:00:00Z', acciones: ['recibir'] });
    await pintar();
    const entrega = tarjeta('Entrega');
    assert.ok(within(entrega).getByText('El vendedor aún no ha indicado su dirección. Escríbele para acordarla.'));
    assert.equal(within(entrega).getByRole('link', { name: 'Escribir al vendedor' }).getAttribute('href'), '/mensajes/nueva?anuncio=a1');
  });

  test('US-42: recibido, «Recibido el …» al final de «Entrega» y no en el historial', async () => {
    api.pedido = { ...RECIBIDO, entrega: { metodo: 'recogida', direccion_envio: null, direccion_recogida: { direccion: 'Carrer de Numància, 5', codigo_postal: '08029', localidad: 'Barcelona' } } };
    await pintar();
    assert.equal(pastilla(), 'Recibido');
    assert.deepEqual(textos(tarjeta('Entrega'), 'p'), [
      'Método: Recogida en el centro vendedor', 'Dirección de recogida: Carrer de Numància, 5, 08029 Barcelona', 'Recibido el 03/12/2026 19:00.',
    ]);
    assert.deepEqual(historial(), ['Pedido el 01/12/2026 09:30', 'Aceptado el 01/12/2026 11:00', 'Marcado como pagado el 02/12/2026 11:00']);
  });

  test('un estado que la web no conoce sale tal cual, en gris y sin entrega', async () => {
    api.pedido = pedido({ ...COMPRADOR, estado: 'en_disputa', acciones: [], entrega: { metodo: 'otro' } });
    await pintar();
    assert.equal(pastilla(), 'en_disputa');
    assert.ok(document.querySelector('.pagina-pedido').classList.contains('pedido--cancelado'));
    assert.equal(screen.queryByRole('region', { name: 'Entrega' }), null);
  });
});
