import { Link } from 'react-router';
import { puedeEditar } from '../anuncios/editar.js';
import { formatearFecha } from '../anuncios/ficha.js';
import { textoCategoriaDeporte, textoUnidades } from '../anuncios/misAnuncios.js';
import EnlaceConversaciones from './EnlaceConversaciones.jsx';
import EtiquetaEstado from './EtiquetaEstado.jsx';
import MenuMas from './MenuMas.jsx';
import PrecioAnuncio from './PrecioAnuncio.jsx';

// Fila de «Mis anuncios» (US-18): miniatura, título (→ ficha), categoría y deporte, unidades, estado, fecha y
// conversaciones (US-77).
// `children`: las acciones del menú «Más ▾» (US-16, US-17, US-70, US-19, US-90), cada una con su botón.
export default function FilaAnuncio({ anuncio, children }) {
  return (
    <li className="fila-anuncio">
      <div className="fila-miniatura">
        {anuncio.foto_principal_url
          ? <img src={anuncio.foto_principal_url} alt="" width="64" height="64" />
          : <span className="sin-foto">Sin foto</span>}
      </div>

      <div className="fila-datos">
        {/* CA16: el título se corta con «…» en una línea; el completo queda en `title`. */}
        <Link to={`/anuncios/${anuncio.id}`} className="fila-titulo" title={anuncio.titulo}>{anuncio.titulo}</Link>
        <p className="fila-detalle">
          <span>{textoCategoriaDeporte(anuncio)}</span>
          {' · '}
          <span>{textoUnidades(anuncio.unidades_disponibles)}</span>
          {' · '}
          {/* US-14 CA6 y CA7: «8,50 € / unidad» o la etiqueta «Gratis · Donación». */}
          <PrecioAnuncio anuncio={anuncio} />
        </p>
        <p className="fila-estado">
          <EtiquetaEstado estado={anuncio.estado} />
          <span>Modificado el {formatearFecha(anuncio.actualizado_en)}</span>
        </p>
        {/* US-77 CA1: «n conversaciones» (→ /mis-anuncios/:id/conversaciones) o «Sin conversaciones». */}
        <EnlaceConversaciones anuncio={anuncio} />
      </div>

      <div className="fila-acciones">
        {/* Botón principal visible (US-18 CA6): US-15 «Editar» en activo, pausado y reservado. [Depende de US-20]
            «Completar y publicar» en borrador. */}
        {puedeEditar(anuncio.estado) && (
          <Link to={`/anuncios/${encodeURIComponent(anuncio.id)}/editar`} className="boton-enlace boton-enlace-secundario">
            Editar
          </Link>
        )}
        {/* Con `key` por estado, el menú se cierra cuando la acción cambia el estado (p. ej. tras «Pausar»). */}
        <MenuMas key={anuncio.estado}>{children}</MenuMas>
      </div>
    </li>
  );
}
