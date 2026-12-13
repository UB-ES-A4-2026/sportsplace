import { Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import AvisosPage from './pages/AvisosPage.jsx';
import CatalogoPage from './pages/CatalogoPage.jsx';
import RutaPrivada from './components/RutaPrivada.jsx';
import CentroPage from './pages/CentroPage.jsx';
import ConfirmarEmailPage from './pages/ConfirmarEmailPage.jsx';
import ConversacionPage from './pages/ConversacionPage.jsx';
import ConversacionesAnuncioPage from './pages/ConversacionesAnuncioPage.jsx';
import DetalleAnuncioPage from './pages/DetalleAnuncioPage.jsx';
import EditarAnuncioPage from './pages/EditarAnuncioPage.jsx';
import EditarPerfilPage from './pages/EditarPerfilPage.jsx';
import EntrarPage from './pages/EntrarPage.jsx';
import FavoritosPage from './pages/FavoritosPage.jsx';
import MisAnunciosPage from './pages/MisAnunciosPage.jsx';
import InicioPage from './pages/InicioPage.jsx';
import MensajeNuevoPage from './pages/MensajeNuevoPage.jsx';
import MensajesPage from './pages/MensajesPage.jsx';
import NoEncontradaPage from './pages/NoEncontradaPage.jsx';
import PedidoPage from './pages/PedidoPage.jsx';
import PedirPage from './pages/PedirPage.jsx';
import PanelPage from './pages/PanelPage.jsx';
import PedidosPage from './pages/PedidosPage.jsx';
import PerfilPage from './pages/PerfilPage.jsx';
import PublicarAnuncioPage from './pages/PublicarAnuncioPage.jsx';
import RecuperarContrasenaPage from './pages/RecuperarContrasenaPage.jsx';
import RegistroPage from './pages/RegistroPage.jsx';
import RestablecerContrasenaPage from './pages/RestablecerContrasenaPage.jsx';
import UbicacionPage from './pages/UbicacionPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<InicioPage />} />
        <Route path="registro" element={<RegistroPage />} />
        <Route path="confirmar-email" element={<ConfirmarEmailPage />} />
        <Route path="entrar" element={<EntrarPage />} />
        <Route path="recuperar-contrasena" element={<RecuperarContrasenaPage />} />
        <Route path="restablecer-contrasena" element={<RestablecerContrasenaPage />} />
        <Route element={<RutaPrivada />}>
          <Route path="panel" element={<PanelPage />} />
          {/* US-96 CA2: el catálogo es privado; sin sesión lleva a /entrar. */}
          <Route path="catalogo" element={<CatalogoPage />} />
          <Route path="favoritos" element={<FavoritosPage />} />
          <Route path="mis-anuncios" element={<MisAnunciosPage />} />
          <Route path="mis-anuncios/:id/conversaciones" element={<ConversacionesAnuncioPage />} />
          <Route path="perfil" element={<PerfilPage />} />
          <Route path="perfil/editar" element={<EditarPerfilPage />} />
          <Route path="perfil/ubicacion" element={<UbicacionPage />} />
          <Route path="anuncios/nuevo" element={<PublicarAnuncioPage />} />
          <Route path="anuncios/:id" element={<DetalleAnuncioPage />} />
          <Route path="anuncios/:id/editar" element={<EditarAnuncioPage />} />
          <Route path="pedidos" element={<PedidosPage />} />
          {/* US-32 CA4: privada; sin sesión lleva a /entrar y, al entrar, vuelve aquí. */}
          <Route path="anuncios/:id/pedir" element={<PedirPage />} />
          <Route path="pedidos/:id" element={<PedidoPage />} />
          <Route path="mensajes" element={<MensajesPage />} />
          {/* US-116: todos los avisos del centro, con «Todos» y «Sin leer». */}
          <Route path="avisos" element={<AvisosPage />} />
          <Route path="mensajes/nueva" element={<MensajeNuevoPage />} />
          <Route path="mensajes/:id" element={<ConversacionPage />} />
          <Route path="centros/:id" element={<CentroPage />} />
        </Route>
        <Route path="*" element={<NoEncontradaPage />} />
      </Route>
    </Routes>
  );
}
