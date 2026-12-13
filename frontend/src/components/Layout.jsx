import { Box, Menu, MessageCircle, Plus, Search, SquareMenu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/useAuth.js';
import AvisosProvider from '../avisos/AvisosProvider.jsx';
import { useAvisos } from '../avisos/contexto.js';
import { IconoDeporte } from '../diseno/IconoDeporte.jsx';
import { RUTA_BANDEJA, TEXTOS as TEXTOS_MENSAJES } from '../mensajes/bandeja.js';
import useNoLeidas from '../mensajes/useNoLeidas.js';
import { ENLACE_CABECERA, TEXTOS as TEXTOS_PEDIDOS, textoContador } from '../pedidos/bandeja.js';
import useContadorPedidos from '../pedidos/useContadorPedidos.js';
import CampanaAvisos from './CampanaAvisos.jsx';
import MenuCentro from './MenuCentro.jsx';
import '../diseno/cabecera.css';
import '../pedidos/pedidos.css';

// US-116: el contador de avisos (AvisosProvider) envuelve la cabecera y la página, para que la campana y /avisos
// compartan el número de no leídos.
export default function Layout() {
  const { usuario } = useAuth();
  return (
    <AvisosProvider activo={Boolean(usuario)}>
      <Estructura />
    </AvisosProvider>
  );
}

function Estructura() {
  const { usuario, cargando } = useAuth();
  const { noLeidos: avisosSinLeer } = useAvisos();
  const { pathname } = useLocation();
  // US-109 CA9: el contador se refresca al cargar cualquier pantalla privada (cada cambio de ruta).
  const contador = textoContador(useContadorPedidos(Boolean(usuario), pathname));
  // US-65 CA7: conversaciones sin leer, también al cargar cada pantalla privada (y cada 60 s).
  const noLeidas = textoContador(useNoLeidas(Boolean(usuario), pathname));
  // Diseño S2 (#304): en móvil los enlaces se recogen tras «Menú». Se cierra al navegar y con Esc.
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [ruta, setRuta] = useState(pathname);
  const botonMenu = useRef(null);

  if (ruta !== pathname) {
    setRuta(pathname);
    setMenuAbierto(false);
  }

  useEffect(() => {
    if (!menuAbierto) return undefined;
    function alPulsarTecla(evento) {
      if (evento.key !== 'Escape') return;
      setMenuAbierto(false);
      botonMenu.current?.focus();
    }
    document.addEventListener('keydown', alPulsarTecla);
    return () => document.removeEventListener('keydown', alPulsarTecla);
  }, [menuAbierto]);

  return (
    <>
      {/* Sin sesión (portada, registro, /entrar) la barra es más baja: solo lleva «Registro» y «Entrar». */}
      <header className={usuario ? 'cabecera' : 'cabecera cabecera-publica'}>
        <div className="cabecera-contenido">
          {/* US-96 CA1: con sesión, el logo lleva al catálogo. Mientras se comprueba la sesión guardada (al recargar o
              entrar por una URL) ya apunta a /catalogo; si la sesión no vale, la ruta privada lleva a /entrar. */}
          <Link to={usuario || cargando ? '/catalogo' : '/'} className="brand">
            <span className="brand-mark" aria-hidden="true"><IconoDeporte nombre="baloncesto" tamano={26} color="#fff" grosor={2.2} /></span>
            <span>Sportsplace</span>
          </Link>
          {usuario && (
            <button ref={botonMenu} type="button" className="cabecera-boton-menu" aria-label="Menú"
              aria-expanded={menuAbierto} aria-controls="menu-principal" onClick={() => setMenuAbierto((valor) => !valor)}>
              {menuAbierto ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
              {(contador || noLeidas || avisosSinLeer > 0) && !menuAbierto && <span className="cabecera-boton-menu-aviso" aria-hidden="true" />}
            </button>
          )}
          <nav id="menu-principal" className={claseDelMenu(Boolean(usuario), menuAbierto)} aria-label="Principal">
            {usuario ? (
              <>
                <div className="menu-enlaces">
                  {/* US-96 CA1: «Catálogo», marcado como activo (aria-current) en /catalogo. */}
                  <NavLink to="/catalogo"><Search size={22} strokeWidth={2.4} aria-hidden="true" />Catálogo</NavLink>
                  {/* US-18 CA1: «Mis anuncios», marcado en cualquier ruta que empiece por /mis-anuncios. */}
                  <NavLink to="/mis-anuncios"><SquareMenu size={22} strokeWidth={2.2} aria-hidden="true" />Mis anuncios</NavLink>
                  {/* US-109 CA1 y CA9: «Pedidos» → /pedidos?pestana=recibidos, con el número de recibidos pendientes. */}
                  <NavLink to={ENLACE_CABECERA}>
                    <Box size={22} strokeWidth={2.2} aria-hidden="true" />
                    {TEXTOS_PEDIDOS.enlaceCabecera}
                    {contador && (
                      <span className="contador-pedidos">
                        {contador}<span className="sr-only"> pendientes</span>
                      </span>
                    )}
                  </NavLink>
                  {/* US-65 CA1 y CA7: «Mensajes» → /mensajes, con la burbuja de conversaciones sin leer (sin ella con 0). */}
                  <NavLink to={RUTA_BANDEJA}>
                    <MessageCircle size={22} strokeWidth={2.2} aria-hidden="true" />
                    {TEXTOS_MENSAJES.enlaceCabecera}
                    {noLeidas && (
                      <span className="contador-pedidos contador-mensajes">
                        {noLeidas}<span className="sr-only">{TEXTOS_MENSAJES.sinLeerCabecera}</span>
                      </span>
                    )}
                  </NavLink>
                </div>
                <div className="menu-acciones">
                  {/* US-116: la campana de avisos, entre «Mensajes» y «Publicar anuncio». */}
                  <CampanaAvisos />
                  {/* US-12 CA1: botón primario «Publicar anuncio», a la derecha y antes del menú del centro. */}
                  <Link to="/anuncios/nuevo" className="boton-cabecera s2-boton"><Plus size={22} strokeWidth={3} aria-hidden="true" />Publicar anuncio</Link>
                  {/* US-07 CA1: menú del centro (nombre ▾) con «Mi perfil» y «Cerrar sesión». */}
                  <MenuCentro />
                </div>
              </>
            ) : (
              <div className="menu-enlaces">
                <NavLink to="/registro">Registro</NavLink>
                <NavLink to="/entrar">Entrar</NavLink>
              </div>
            )}
          </nav>
        </div>
      </header>

      <div className="page">
        <main>
          <Outlet />
        </main>
      </div>
    </>
  );
}

function claseDelMenu(privado, abierto) {
  return ['menu', privado && 'privado', abierto && 'abierto'].filter(Boolean).join(' ');
}
