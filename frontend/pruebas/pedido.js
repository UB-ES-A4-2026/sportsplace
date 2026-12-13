// Pedido de partida de los tests de componentes de /pedidos/:id (#487), con los centros de los E2E de E06:
// Escola de Bàsquet Gràcia pide 4 balones a Club Esportiu Les Corts, que lo ve pendiente y puede aceptar,
// rechazar o cancelar. Cada test cambia solo lo que prueba con `pedido({ … })`.
export const GRACIA = 'Escola de Bàsquet Gràcia';
export const LES_CORTS = 'Club Esportiu Les Corts';
export const TITULO = 'Balones de baloncesto talla 7';

export const PEDIDO = {
  id: 'p1',
  anuncio: { id: 'a1', titulo: TITULO, foto_principal_url: null, estado: 'activo', unidades_disponibles: 10 },
  comprador: { id: 'c1', nombre: GRACIA, localidad: 'Barcelona', email: 'gracia@example.com', telefono: '+34 600 11 22 33' },
  vendedor: { id: 'c2', nombre: LES_CORTS, localidad: 'Barcelona', email: 'lescorts@example.com', telefono: '933 44 55 66' },
  mi_papel: 'vendedor',
  unidades: 4,
  modalidad: 'venta',
  precio_unitario_centimos: 850,
  total_centimos: 3400,
  metodo_pago: 'transferencia',
  mensaje: null,
  estado: 'pendiente',
  cerrado_por: null,
  motivo_codigo: null,
  motivo_texto: null,
  creado_en: '2026-12-01T08:30:00Z',
  respondido_en: null,
  recibido_en: null,
  cancelado_en: null,
  pagado_en: null,
  entrega: { metodo: 'recogida', direccion_envio: null, direccion_recogida: null },
  acciones: ['aceptar', 'rechazar', 'cancelar'],
  puedo_valorar: false,
  valorable_hasta: null,
  mi_valoracion: null,
  valoracion_recibida: null,
};

export const pedido = (cambios = {}) => ({ ...PEDIDO, ...cambios });

// Callbacks de las acciones (onActualizado, onAviso, onFallo) que guardan con qué se han llamado.
export function callbacks() {
  const llamadas = { actualizado: [], aviso: [], fallo: [] };
  return {
    llamadas,
    acciones: {
      onActualizado: (valor) => llamadas.actualizado.push(valor),
      onAviso: (valor) => llamadas.aviso.push(valor),
      onFallo: (valor) => llamadas.fallo.push(valor),
    },
  };
}
