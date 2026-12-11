import { Link } from 'react-router';
import { resumenDelAnuncio } from '../perfil/valoraciones.js';
import '../perfil/valoraciones.css';

// US-45: en «Ofrecido por» de /anuncios/:id, «★ 4,3 (12 valoraciones)» enlazado a /centros/:id#valoraciones, o
// «Sin valoraciones» en gris (CA3). La estrella es decorativa: el enlace se lee «4,3 (12 valoraciones)».
export default function ResumenValoraciones({ centro }) {
  const resumen = resumenDelAnuncio(centro);
  if (!resumen.conMedia) {
    return <p className="detalle-centro-valoraciones detalle-centro-sin-valoraciones">{resumen.texto}</p>;
  }
  const contenido = (
    <>
      <span className="detalle-centro-valoraciones-estrella" aria-hidden="true">{resumen.estrella}</span> {resumen.texto}
    </>
  );
  return (
    <p className="detalle-centro-valoraciones">
      {resumen.enlace ? <Link to={resumen.enlace}>{contenido}</Link> : contenido}
    </p>
  );
}
