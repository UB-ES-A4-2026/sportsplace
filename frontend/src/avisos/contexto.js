import { createContext, useContext } from 'react';

// US-116: el número de avisos sin leer y las acciones que lo cambian, compartidos por la campana de la cabecera y la
// página /avisos (los da AvisosProvider, en Layout).
export const ContextoAvisos = createContext(null);

const SIN_PROVEEDOR = Object.freeze({
  noLeidos: 0,
  leer: () => {},
  leerTodos: async () => 0,
  refrescar: () => {},
});

export function useAvisos() {
  return useContext(ContextoAvisos) ?? SIN_PROVEEDOR;
}
