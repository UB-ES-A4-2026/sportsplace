# Contrato de la API: TR-06

Responsables: Anass y Alex (backend), revisado con Lucía y Marta (frontend). Sprint 0.

Este documento es el acuerdo entre backend y frontend para las historias del Sprint 0: US-01, US-02, US-03 y US-67. Si un endpoint cambia, se actualiza aquí en la misma pull request.

T04-1 añade la configuración del correo de recuperación de US-04. T04-2 añade sus endpoints (`POST /api/auth/recuperar-contrasena` y `/restablecer-contrasena`) y T04-3 sus pantallas; la plantilla por sí sola no completa el flujo.

## Decisiones

| Decisión | Elegido | Motivo |
|---|---|---|
| Framework del servidor | Express 5 | Ligero, conocido por el equipo y compatible con la base de TR-02 sin reescribirla. |
| Autenticación | Supabase Auth | Guarda las contraseñas con hash y sal (NFR-03), envía el email de confirmación (US-02) y emite los tokens. No hace falta un servicio de email propio en el Sprint 0. |
| Sesión | Token `Bearer` de Supabase | El servidor no guarda estado de sesión; cada petición privada se comprueba contra Supabase. |

El frontend **solo habla con nuestra API** (`/api/...`). No llama a Supabase Auth directamente, para que las reglas y los mensajes de error estén en un único sitio.

## Convenciones

T45-1 (US-45) añade `GET /api/centros/:id/valoraciones?pagina=n` y el resumen en el detalle del catálogo; el contrato se detalla en la sección US-45 al final.

- Todas las rutas empiezan por `/api`. En desarrollo, Vite redirige `/api` al servidor.
- Peticiones y respuestas en JSON (`Content-Type: application/json`). Excepción: `POST /api/anuncios` recibe `multipart/form-data` (US-13); su respuesta sigue siendo JSON.
- Las rutas privadas necesitan la cabecera `Authorization: Bearer <access_token>`.
- Los campos se escriben en `snake_case` y en castellano, igual que en la base de datos.
- Todas las respuestas llevan `Cache-Control: no-store`.

### Formato común de errores

Cualquier error de la API tiene esta forma:

```json
{
  "error": {
    "code": "CREDENCIALES_INCORRECTAS",
    "message": "Email o contraseña incorrectos.",
    "details": { "email": "El email es obligatorio." }
  }
}
```

- `code`: identificador estable en mayúsculas. El frontend decide qué hacer según el `code`, nunca según el texto.
- `message`: texto en castellano que se puede mostrar al usuario.
- `details`: opcional. En errores de validación, un objeto `campo → mensaje`.

| Estado | `code` | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Faltan campos o tienen un formato incorrecto. |
| 400 | `JSON_INVALIDO` | El cuerpo no es JSON válido. |
| 400 | `ENLACE_INVALIDO` | El enlace de confirmación o de recuperación de la contraseña (US-04) no existe, ya se ha usado o ha caducado. |
| 400 | `CODIGO_POSTAL_DESCONOCIDO` | El código postal tiene un formato válido pero no está en `codigos_postales` (US-68). |
| 401 | `NO_AUTENTICADO` | Falta el token, ha caducado o la sesión se ha cerrado. |
| 401 | `CREDENCIALES_INCORRECTAS` | Email o contraseña incorrectos (no se dice cuál). |
| 403 | `EMAIL_NO_CONFIRMADO` | La cuenta todavía no ha confirmado su email. |
| 404 | `NO_ENCONTRADO` | La ruta o el recurso no existe. |
| 405 | `METODO_NO_PERMITIDO` | Método HTTP no admitido en esa ruta. |
| 409 | `EMAIL_YA_REGISTRADO` | Ya existe una cuenta con ese email. |
| 409 | `ANUNCIO_NO_EDITABLE` | El anuncio está entregado y ya no se puede modificar (US-15). |
| 409 | `TRANSICION_NO_PERMITIDA` | El estado actual del anuncio no permite esa acción; `details.estado_actual` dice cuál es (E03, US-16). |
| 409 | `ANUNCIO_PROPIO` | Un centro intenta abrir una conversación sobre su propio anuncio (US-28). |
| 409 | `ANUNCIO_NO_DISPONIBLE` | El anuncio está `pausado` o `entregado` y no admite conversaciones nuevas (US-28). |
| 409 | `CONVERSACION_YA_EXISTE` | El centro ya tiene una conversación sobre ese anuncio; `details.conversacion_id` dice cuál (US-28). |
| 413 | `PETICION_DEMASIADO_GRANDE` | El cuerpo JSON supera 100 kB, o la petición multipart de `POST /api/anuncios` o `PATCH /api/anuncios/:id` supera 40 MB (41.943.040 bytes). |
| 429 | `DEMASIADOS_INTENTOS` | Supabase limita los intentos, o el centro ha enviado 30 mensajes en el último minuto (US-28). |
| 500 | `ERROR_INTERNO` | Error inesperado del servidor. |
| 503 | `BASE_DATOS_NO_DISPONIBLE` | PostgreSQL no responde o no está configurado. |
| 503 | `AUTH_NO_DISPONIBLE` | Supabase Auth no responde o no está configurado. |
| 503 | `ALMACENAMIENTO_NO_DISPONIBLE` | Supabase Storage no responde o falta `SUPABASE_SERVICE_ROLE_KEY` (fotos de los anuncios, US-13). |

### Objetos comunes

`usuario`:

```json
{ "id": "uuid", "email": "centro@example.com", "email_confirmado": true }
```

`sesion`:

```json
{ "access_token": "jwt", "refresh_token": "token", "expires_at": 1760000000 }
```

`expires_at` está en segundos Unix. El `access_token` dura una hora; antes de que caduque, el frontend usa `POST /api/auth/refresh`.

`anuncio` (E03, «Objeto `anuncio`» de `docs/especificacion/E03-publicacion-de-material.md`):

```json
{
  "id": "uuid",
  "centro_id": "uuid",
  "titulo": "Balones de fútbol talla 5",
  "descripcion": "Doce balones Mikasa usados una temporada, sin pinchazos.",
  "categoria": "balones",
  "deporte": "futbol",
  "unidades_disponibles": 12,
  "estado_material": "buen_estado",
  "modalidad": "venta",
  "precio_unitario_centimos": 850,
  "estado": "activo",
  "fotos": [
    { "id": "uuid", "url": "https://<proyecto>.supabase.co/storage/v1/object/public/anuncios/<centro_id>/<anuncio_id>/<foto_id>.jpg", "orden": 1, "es_principal": true }
  ],
  "publicado_en": "2026-11-03T10:15:00.000Z",
  "creado_en": "2026-11-03T10:15:00.000Z",
  "actualizado_en": "2026-11-03T10:15:00.000Z"
}
```

Fechas ISO 8601 en UTC. `fotos` va ordenado por `orden` (1..n) y exactamente una tiene `es_principal: true`; `url` es la URL pública del bucket `anuncios`, que responde sin sesión (US-13). `modalidad` es `venta` o `donacion` (US-14); `precio_unitario_centimos` es el precio por unidad en céntimos enteros (850 = 8,50 €) y es `null` en una donación.

## Endpoints

### Persistencia de conversaciones y mensajes (T28-1)

La migración `20261111090000_crear_conversaciones_mensajes.sql` incorpora la base
de US-28 y las marcas de lectura de US-77. La API de conversaciones (T28-2) está en
«Conversaciones y mensajes (US-28, T28-2)», más abajo.

- `conversaciones` guarda el anuncio, el centro comprador, el centro vendedor,
  `creada_en`, `ultimo_mensaje_en`, `leida_hasta_comprador` y
  `leida_hasta_vendedor`. Las marcas de lectura empiezan en `null`.
- El par `(anuncio_id, centro_comprador_id)` es único. Los dos centros de una
  conversación deben ser distintos. T28-2 copia el vendedor desde el anuncio
  y comprueba que quien crea la conversación es el centro interesado.
- `mensajes` conserva la conversación, el centro autor y el usuario de Auth que
  envió el mensaje. El usuario sirve de trazabilidad. La pertenencia del centro
  autor a la conversación se comprueba en la API.
- Un mensaje de tipo `texto` exige contenido entre 1 y 2000 caracteres y
  `oferta_id = null`. La API recorta los extremos antes de guardar el texto.
  Un mensaje de tipo `oferta` exige `texto = null`
  y un UUID en `oferta_id`. US-30 añadirá la FK cuando cree la tabla de ofertas.
- Cada inserción de mensaje actualiza `ultimo_mensaje_en` en la base de datos.
  Insertar después un mensaje de fecha anterior conserva la fecha más reciente.
- Los índices permiten ordenar los mensajes por conversación, fecha e ID,
  consultar la actividad por centro y listar las conversaciones de un anuncio.
- Las FKs conservan sus referencias y usan `NO ACTION`. Las tablas tienen RLS
  activado y se revocan los permisos de `PUBLIC`, `anon` y `authenticated`.
  El acceso de la aplicación se realiza a través del servidor.

La prueba `supabase/tests/conversaciones.sql` se ejecuta en una base aislada
después de aplicar las migraciones. La aplicación al Supabase compartido requiere
la revisión del esquema y la coordinación establecidas en el README.

| Método y ruta | Historia | Privada | Responsable backend |
|---|---|---|---|
| `GET /api/health` | TR-02 | No | Carlos |
| `POST /api/auth/registro` | US-01 | No | Anass |
| `POST /api/auth/confirmar` | US-02 | No | Anass y Alex |
| `POST /api/auth/reenviar-confirmacion` | US-66 | No | Anass |
| `POST /api/auth/recuperar-contrasena` | US-04 | No | Anass |
| `POST /api/auth/restablecer-contrasena` | US-04 | No | Anass |
| `POST /api/auth/login` | US-03 | No | Alex |
| `POST /api/auth/refresh` | US-03 | No | Alex |
| `GET /api/auth/me` | US-03, US-67 | Sí | Alex |
| `POST /api/auth/logout` | US-67 | Sí | Alex |
| `POST /api/anuncios` | US-12, US-13, US-14 | Sí (email confirmado) | Anass |
| `GET /api/anuncios/mios` | US-18 | Sí (email confirmado) | Alex |
| `GET /api/mis-anuncios` | US-18, US-77 | Sí (email confirmado) | Carlos |
| `GET /api/anuncios/:id/conversaciones` | US-77 | Sí (email confirmado) | Carlos |
| `GET /api/catalogo` | US-96, US-21, US-22, US-73 y US-74 | Sí (email confirmado) | Marta y Carlos |
| `GET /api/anuncios/:id` | US-12 | Sí (email confirmado) | Anass |
| `PATCH /api/anuncios/:id` | US-15, US-14 | Sí (email confirmado) | Alex |
| `GET /api/centros/mio` | US-07 | Sí | Alex |
| `PATCH /api/centros/mio` | US-07 | Sí, con email confirmado | Alex |
| `PUT /api/centros/mio/ubicacion` | US-68 | Sí, con email confirmado | Alex |
| `GET /api/centros/:id` | US-10 | Sí (email confirmado) | Alex |
| `GET /api/centros/:id/anuncios` | US-10 | Sí (email confirmado) | Alex |
| `POST /api/anuncios/:id/pausar` | US-16 | Sí (email confirmado) | Anass |
| `POST /api/anuncios/:id/reactivar` | US-16 | Sí (email confirmado) | Anass |
| `DELETE /api/anuncios/:id` | US-70 | Sí (email confirmado) | Anass |
| `POST /api/anuncios/:id/reservar` | US-17 | Sí (email confirmado) | Anass |
| `POST /api/anuncios/:id/quitar-reserva` | US-17 | Sí (email confirmado) | Anass |
| `POST /api/anuncios/:id/entregar` | US-17 | Sí (email confirmado) | Anass |
| `POST /api/pedidos` | US-32, US-35 y US-40 | Sí (email confirmado) | Carlos |
| `GET /api/pedidos/:id` | US-108 y US-40 (US-32) | Sí (email confirmado) | Alex y Carlos |
| `POST /api/pedidos/:id/marcar-pagado` | US-80 (US-42) | Sí (email confirmado) | Alex |
| `POST /api/pedidos/:id/recibir` | US-42 | Sí (email confirmado) | Alex |
| `POST /api/pedidos/:id/cancelar` | US-39 | Sí (email confirmado) | Marta |
| `POST /api/pedidos/:id/aceptar` | US-33, US-34 | Sí (email confirmado) | Carlos |
| `POST /api/pedidos/:id/rechazar` | US-79 | Sí (email confirmado) | Carlos |
| `POST /api/pedidos/:id/valoracion` | US-44 | Sí (email confirmado) | Carlos |
| `GET /api/anuncios/:id/conversacion` | US-28 | Sí (email confirmado) | Alex |
| `POST /api/conversaciones` | US-28 | Sí (email confirmado) | Alex |
| `GET /api/conversaciones` | US-65 | Sí (email confirmado) | Carlos |
| `GET /api/conversaciones/no-leidas` | US-65 | Sí (email confirmado) | Carlos |
| `POST /api/conversaciones/:id/leida` | US-65 y US-77 | Sí (email confirmado) | Carlos |
| `GET /api/conversaciones/:id` | US-28 | Sí (email confirmado) | Alex |
| `POST /api/conversaciones/:id/mensajes` | US-28, US-77 | Sí (email confirmado) | Alex |

### Lectura y listado de conversaciones (T77-1)

Las tres rutas usan la sesión y el email confirmado del centro.

- `GET /api/anuncios/:id/conversaciones` devuelve `{ "conversaciones": [...] }`
  para el propietario del anuncio. Incluye anuncios pausados, entregados y
  retirados. Un ID inválido, inexistente o ajeno responde `404 NO_ENCONTRADO`.
- Cada conversación incluye `id`, `otro_centro` (`id`, `nombre`, `eliminado`),
  `ultimo_mensaje` (`texto_resumen`, `es_mio`, `creado_en`) y `sin_leer`.
  Se sirven hasta 200 conversaciones por fecha del último mensaje descendente,
  con el ID como desempate. El resumen usa 80 caracteres Unicode y añade `…`
  cuando se supera ese límite.
- `sin_leer` depende de los mensajes del otro centro posteriores a la última
  lectura. Un mensaje propio posterior no oculta los mensajes ajenos sin leer.
- `POST /api/conversaciones/:id/leida` responde `204` y actualiza únicamente la
  marca del centro que consulta. La marca es monotónica. Un centro ajeno recibe
  `404 NO_ENCONTRADO`.
- `GET /api/mis-anuncios` es un alias del listado existente
  `GET /api/anuncios/mios`. Ambos conservan paginación y añaden
  `num_conversaciones` y `conversaciones_sin_leer` a cada anuncio.
- Los errores de sesión, método y conexión usan el formato común.

US-11 aportará el estado de eliminación del centro. US-30 aportará la tabla de
ofertas y el importe para su resumen. La base actual devuelve centros activos
y el resumen genérico `Oferta` cuando el mensaje todavía carece de esos datos.

### `GET /api/health`

`200 { "status": "ok", "service": "sportsplace-api" }`

En Render añade el campo opcional `commit` con el SHA completo de 40 caracteres
hexadecimales de `RENDER_GIT_COMMIT`, normalizado a minúsculas. Sin esa variable o
con un valor inválido se omite el campo. `/health` es un alias de la misma sonda;
ambas respuestas conservan `Cache-Control: no-store`. El smoke de T12-6 compara
`commit` con el SHA de `dev` esperado antes de comprobar la web publicada. Esta
sonda no acredita Auth ni la conexión PostgreSQL.

### `POST /api/auth/registro` (US-01)

```json
{
  "nombre": "Club Natació Exemple",
  "email": "centro@example.com",
  "password": "********",
  "localidad": "Barcelona",
  "direccion": "Opcional",
  "codigo_postal": "Opcional",
  "telefono": "Opcional",
  "acepta_politica_privacidad": true
}
```

- `201 { "usuario": usuario }`. No devuelve sesión: el centro tiene que confirmar el email. El frontend muestra "Revisa tu email".
- `400 DATOS_INVALIDOS` con `details` por campo. Si `acepta_politica_privacidad` no es `true`, también.
- `409 EMAIL_YA_REGISTRADO`. Para cumplir US-01 el servidor comprueba `centros` antes de llamar a Supabase, porque Supabase no avisa de los emails repetidos.
- Contraseña: entre 8 caracteres y 72 bytes (límite de bcrypt). En Supabase se configura el mismo mínimo.
- El servidor crea el centro y la cuenta en la misma transacción: si Supabase falla, el centro no se guarda.
- `429 DEMASIADOS_INTENTOS` si Supabase limita el envío de emails; `503 AUTH_NO_DISPONIBLE` o `503 BASE_DATOS_NO_DISPONIBLE`.

### `POST /api/auth/confirmar` (US-02)

El email de confirmación de Supabase enlaza a la web: `/confirmar-email?token_hash=...&type=email`. La página de confirmación envía esos valores a la API:

```json
{ "token_hash": "...", "type": "email" }
```

- `200 { "usuario": usuario, "sesion": sesion }`. La cuenta queda activa y el servidor rellena `centros.email_confirmado_en`.
- `400 ENLACE_INVALIDO`: el enlace no existe, ya se ha usado o ha caducado. Para pedir un enlace nuevo, `POST /api/auth/reenviar-confirmacion` (US-66).

- `200` aunque no se pueda copiar la fecha en `centros`: Supabase Auth ya ha activado la cuenta y el enlace no se puede reutilizar. El servidor registra el error.

Configuración necesaria en Supabase (Carlos):

1. **Authentication → Sign In / Providers → Email**: *Confirm email* activado y contraseña mínima de 8 caracteres.
2. **Authentication → URL Configuration → Site URL**: la URL de la web (`http://localhost:5173` en desarrollo).
3. **Authentication → Emails → Confirm signup**: copiar [supabase/templates/confirmar-email.html](../supabase/templates/confirmar-email.html).
4. El servidor de email que trae Supabase solo envía a los miembros del proyecto y muy pocos mensajes por hora. Sirve para la demo con nuestros emails; para usuarios reales hay que configurar un SMTP propio (**Authentication → Emails → SMTP Settings**).

### `POST /api/auth/reenviar-confirmacion` (US-66)

Para cuando el enlace de confirmación ha caducado o se ha perdido el email. La web puede ofrecerlo en la pantalla "Enlace no válido" y en la de "Revisa tu email".

```json
{ "email": "centro@example.com" }
```

- `204` sin contenido. Supabase envía un email nuevo con la misma plantilla *Confirm signup*, así que el enlace abre `/confirmar-email` igual que el primero. El enlace anterior deja de funcionar.
- La respuesta es la misma si el email no tiene cuenta o ya está confirmado, para no revelar qué emails están registrados. El frontend muestra siempre un mensaje del tipo "Si hay una cuenta pendiente con ese email, te hemos enviado un enlace nuevo".
- `400 DATOS_INVALIDOS` con `details.email` si falta el email o su formato no es válido (misma regla que en el registro).
- `429 DEMASIADOS_INTENTOS` si se piden enlaces demasiado seguidos (Supabase limita los reenvíos); `503 AUTH_NO_DISPONIBLE`.

### `POST /api/auth/recuperar-contrasena` (US-04)

Pública. Pide el email «Cambia tu contraseña de Sportsplace» (plantilla *Reset password* de T04-1), que enlaza a `/restablecer-contrasena?token_hash=…&type=recovery`.

```json
{ "email": "piscina@clubnatacio.cat" }
```

- `204` sin cuerpo, **exista o no la cuenta**: la respuesta (código, cuerpo y cabeceras) es idéntica para un email registrado, uno no registrado y uno sin confirmar (CA23). El email se recorta y se pasa a minúsculas antes de enviarlo (CA25).
- El email solo se envía si la cuenta existe y tiene el email confirmado (se comprueba en `auth.users`). A una cuenta sin confirmar no se le envía, porque Supabase da el email por confirmado al verificar un enlace de recuperación y eso rompería CA15 (#152); la respuesta sigue siendo el mismo `204`.
- `400 DATOS_INVALIDOS` con `details.email`: misma regla y mensajes que en el registro («El email es obligatorio.», «El email no es válido.», máximo 254 caracteres).
- `400 JSON_INVALIDO`, `429 DEMASIADOS_INTENTOS`, `503 AUTH_NO_DISPONIBLE`, `503 BASE_DATOS_NO_DISPONIBLE` (no se ha podido comprobar la cuenta).

### `POST /api/auth/restablecer-contrasena` (US-04)

Pública. La página `/restablecer-contrasena` envía el `token_hash` del enlace y la contraseña nueva (la web ya ha comprobado que las dos contraseñas coinciden):

```json
{ "token_hash": "...", "password": "Natacio2026!" }
```

- `204` sin cuerpo y **sin sesión**: después se entra con `POST /api/auth/login` (US-04 CA5).
- El servidor hace `verifyOtp({ type: 'recovery', token_hash })`, cambia la contraseña con la sesión de recuperación de ese usuario y cierra **todas** sus sesiones (`signOut` con `scope: 'global'`): sus `refresh_token` dan `401 NO_AUTENTICADO` y la contraseña anterior da `401 CREDENCIALES_INCORRECTAS` (CA14). Elegir la misma contraseña que la anterior se acepta (CA26).
- `400 DATOS_INVALIDOS`: `details.token_hash` «Falta el token del enlace.» y/o `details.password` con los mensajes del registro («La contraseña es obligatoria.», «La contraseña debe tener al menos 8 caracteres.», «La contraseña es demasiado larga.»; 8 caracteres a 72 bytes, sin recortar espacios). Si Supabase rechaza la contraseña por débil, `details.password` «La contraseña es demasiado débil.».
- `400 ENLACE_INVALIDO` «El enlace para cambiar la contraseña no es válido o ha caducado.»: enlace usado (solo sirve una vez), caducado (3600 s), sustituido por uno pedido después o inventado (CA11-CA13).
- `400 JSON_INVALIDO`, `429 DEMASIADOS_INTENTOS`, `503 AUTH_NO_DISPONIBLE`.
- El `token_hash` no se escribe en los logs del servidor (CA24).

### `POST /api/auth/login` (US-03)

```json
{ "email": "centro@example.com", "password": "********" }
```

- `200 { "usuario": usuario, "sesion": sesion }`.
- `400 DATOS_INVALIDOS` si falta el email o la contraseña.
- `401 CREDENCIALES_INCORRECTAS` con el mensaje genérico "Email o contraseña incorrectos." tanto si el email no existe como si la contraseña es incorrecta.
- `403 EMAIL_NO_CONFIRMADO` si la contraseña es correcta pero el email está sin confirmar. Supabase comprueba la contraseña antes, así que no revela qué emails existen.
- `429 DEMASIADOS_INTENTOS`, `503 AUTH_NO_DISPONIBLE`.

El email se normaliza (espacios y mayúsculas) antes de enviarlo a Supabase.

### `POST /api/auth/refresh` (US-03)

```json
{ "refresh_token": "token" }
```

- `200 { "usuario": usuario, "sesion": sesion }` con tokens nuevos.
- `401 NO_AUTENTICADO` si el `refresh_token` no es válido o la sesión se ha cerrado. El frontend vuelve a la pantalla de entrada.

### `GET /api/auth/me` (US-03, US-67)

Privada. Devuelve el usuario de la sesión actual.

- `200 { "usuario": usuario }`.
- `401 NO_AUTENTICADO`.

El frontend lo usa al cargar la web y para proteger las rutas privadas.

### `POST /api/auth/logout` (US-67)

Privada. Sin cuerpo.

- `204` sin contenido. La sesión se cierra en Supabase y su `refresh_token` deja de funcionar.
- `401 NO_AUTENTICADO` si la sesión ya no era válida. El frontend lo trata igual que un cierre correcto.

En ambos casos el frontend borra los tokens que guarda y redirige a la pantalla de entrada. Después, cualquier ruta privada devuelve `401`.

### `POST /api/anuncios` (US-12, US-13, US-14)

Privada: `requireAuth` + `requireEmailConfirmado`. Cuerpo `multipart/form-data` (US-13 CA12) con estas partes:

| Parte | Contenido |
|---|---|
| `datos` | Texto JSON con los campos del anuncio (abajo). Como máximo 100 kB. |
| `fotos` | De 1 a 8 archivos JPG, PNG o WebP de 5 MB (5.242.880 bytes) como máximo cada uno, en el orden en que se añadieron. Una parte `fotos` por archivo. |
| `foto_principal` | Opcional. Índice 1..n de la foto principal, como texto. Si falta, la principal es la 1. |

`datos`:

```json
{
  "titulo": "Balones de fútbol talla 5",
  "descripcion": "Doce balones Mikasa usados una temporada, sin pinchazos.",
  "categoria": "balones",
  "deporte": "futbol",
  "unidades_disponibles": 12,
  "estado_material": "buen_estado",
  "modalidad": "venta",
  "precio_unitario_centimos": 850
}
```

En una donación, `"modalidad": "donacion"` y `precio_unitario_centimos` no se envía o vale `null`.

Desde el navegador se construye con `FormData` (sin fijar a mano el `Content-Type`, que lleva el `boundary`):

```js
const formulario = new FormData();
formulario.append('datos', JSON.stringify(datos));
for (const archivo of fotos) formulario.append('fotos', archivo);
formulario.append('foto_principal', String(indicePrincipal));
fetch('/api/anuncios', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: formulario });
```

- `201 { "anuncio": anuncio }` con la cabecera `Location: /api/anuncios/<id>`. El anuncio se crea `activo`, del centro de la sesión, con `publicado_en` = `creado_en` = `actualizado_en`, y `fotos` con n elementos (`orden` 1..n, una con `es_principal: true`).
- Reglas y mensajes: «Tabla de campos» de E03. Los textos se recortan de espacios y las longitudes se cuentan en caracteres Unicode. `unidades_disponibles` solo acepta un entero JSON entre 1 y 9999: `"3"`, `3.0` o `2.5` se rechazan.
- Modalidad y precio (US-14, CA9), en `details`:

| Caso | Clave | Mensaje |
|---|---|---|
| Falta `modalidad` | `modalidad` | «Elige si es venta o donación.» |
| `modalidad` distinta de `venta`/`donacion` (p. ej. `"regalo"`, `"Venta"`) | `modalidad` | «La modalidad no es válida.» |
| Venta sin precio o con `null` | `precio_unitario_centimos` | «Indica el precio por unidad.» |
| Venta con un precio que no es un entero JSON entre 1 y 9.999.999 (`0`, `10000000`, `8.5`, `850.0`, `"850"`) | `precio_unitario_centimos` | «El precio debe estar entre 0,01 € y 99.999,99 €.» |
| Donación con cualquier precio distinto de `null` | `precio_unitario_centimos` | «Una donación no puede tener precio.» |

  Si la modalidad falta o no es válida, el precio no se valida (su regla depende de la modalidad).
- `400 DATOS_INVALIDOS`, `message` «Revisa los campos marcados.», con una entrada en `details` por **cada** campo incorrecto, incluidas las fotos (US-13 CA14). No se crea nada ni se sube ninguna foto.
  - `details.datos` «Faltan los datos del anuncio.»: falta la parte `datos`, no es JSON o supera 100 kB. También si el cuerpo no es multipart (por ejemplo, JSON). Un `datos` JSON que no es un objeto (p. ej. `[]`) devuelve los siete campos obligatorios.
  - `details.fotos`: 0 fotos → «Añade al menos una foto.»; más de 8 → «Puedes añadir 8 fotos como máximo.»; algún archivo que no es JPG, PNG o WebP → «Solo se admiten fotos JPG, PNG o WebP.»; alguno de más de 5.242.880 bytes → «Cada foto debe pesar 5 MB como máximo.» (si hay varios problemas, el primero de esta lista).
  - El tipo se decide por el contenido (cabecera binaria: JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`), nunca por la extensión ni por el `Content-Type` de la parte (US-13 CA13).
  - `details.foto_principal` «La foto principal no es válida.»: `foto_principal` no es un entero o está fuera de 1..n.
- `413 PETICION_DEMASIADO_GRANDE`: la petición entera supera 41.943.040 bytes (40 MB). Se responde con `Connection: close`.
- Las claves de `datos` `estado`, `centro_id`, `id`, `publicado_en` (y cualquier otra no prevista) se ignoran. Las partes desconocidas también.
- Fotos en Supabase Storage, bucket `anuncios`, ruta `<centro_id>/<anuncio_id>/<foto_id>.<jpg|png|webp>`, sin modificar. El nombre original del archivo no se guarda. Solo el servidor escribe en el bucket, con `SUPABASE_SERVICE_ROLE_KEY`.
- Creación atómica (US-13 CA20): si falla la subida de cualquier foto o la base de datos, no queda ni el anuncio ni ninguna foto (el servidor borra las ya subidas). `503 ALMACENAMIENTO_NO_DISPONIBLE` si falla Storage, `503 BASE_DATOS_NO_DISPONIBLE` si falla PostgreSQL y `500 ERROR_INTERNO` si la base de datos rechaza datos ya validados.
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`: se comprueban antes de leer el cuerpo.

### `GET /api/anuncios/:id` (US-12)

Privada: `requireAuth` + `requireEmailConfirmado`.

- `200 { "anuncio": anuncio }` si el anuncio es del centro de la sesión y no está retirado, con sus `fotos` en orden (US-13).
- `404 NO_ENCONTRADO`, `message` «Anuncio no encontrado.», si no existe, es de otro centro, está retirado o `:id` no es un UUID. Las cuatro respuestas son idénticas, para no revelar qué anuncios existen.
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `503 BASE_DATOS_NO_DISPONIBLE`.

### `PATCH /api/anuncios/:id` (US-15)

Privada: `requireAuth` + `requireEmailConfirmado`. Modifica un anuncio del centro de la sesión. Cuerpo `multipart/form-data` (US-15 CA11), como `POST /api/anuncios`:

| Parte | Contenido |
|---|---|
| `datos` | Texto JSON con el anuncio **completo** (los mismos campos que al publicar, no es un parche parcial) más `fotos_conservar`. Como máximo 100 kB. |
| `fotos` | De 0 a 8 fotos **nuevas**, JPG, PNG o WebP de 5 MB como máximo cada una, en orden. Una parte `fotos` por archivo. |
| `foto_principal` | Obligatoria. `existente:<id>` (una foto de `fotos_conservar`) o `nueva:<índice 1..n>` (una de las nuevas). |

`datos`:

```json
{
  "titulo": "Balones de fútbol talla 5",
  "descripcion": "Doce balones Mikasa usados una temporada, sin pinchazos.",
  "categoria": "balones",
  "deporte": "futbol",
  "unidades_disponibles": 10,
  "estado_material": "buen_estado",
  "modalidad": "venta",
  "precio_unitario_centimos": 700,
  "fotos_conservar": ["<id de F2>"]
}
```

`fotos_conservar` es el array ordenado de ids de las fotos actuales que se quedan (vacío si se cambian todas).

```js
const formulario = new FormData();
formulario.append('datos', JSON.stringify({ ...datos, fotos_conservar: idsConservados }));
for (const archivo of fotosNuevas) formulario.append('fotos', archivo);
formulario.append('foto_principal', principal); // 'existente:<id>' o 'nueva:<n>'
fetch(`/api/anuncios/${id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: formulario });
```

- `200 { "anuncio": anuncio }`. No cambia `estado` ni `publicado_en`; `actualizado_en` se renueva siempre, aunque no cambie ningún dato.
- Fotos (CA8, CA12): el orden final es primero las de `fotos_conservar` en su orden y después las nuevas, con `orden` 1..n. Las conservadas mantienen su `id` y su URL; las que no están en `fotos_conservar` se borran de `anuncio_fotos` y de Storage; las nuevas se suben a `<centro_id>/<anuncio_id>/<foto_id>.<ext>`.
- Se pueden editar los anuncios `activo`, `pausado` y `reservado`.
- Modalidad y precio (US-14): mismas reglas que al publicar. Al pasar de venta a donación, `precio_unitario_centimos` se guarda como `null` (CA19); se puede enviar `null` o no enviarlo.
- Reglas y mensajes: los mismos que `POST /api/anuncios` («Tabla de campos» de E03 y tabla de modalidad y precio). `400 DATOS_INVALIDOS`, `message` «Revisa los campos marcados.», con una entrada en `details` por cada campo incorrecto; no se modifica nada ni se sube ninguna foto.
  - `details.datos` «Faltan los datos del anuncio.»: falta la parte `datos`, no es JSON o el cuerpo no es multipart.
  - `details.fotos`: total final (conservadas + nuevas) 0 → «Añade al menos una foto.»; más de 8 → «Puedes añadir 8 fotos como máximo.»; tipo o tamaño de una nueva, como al publicar.
  - `details.fotos_conservar` «Alguna foto no pertenece a este anuncio.»: falta, no es un array de ids distintos o algún id no es una foto de este anuncio (CA13). La pertenencia se comprueba contra la base de datos después del resto de validaciones.
  - `details.foto_principal` «La foto principal no es válida.»: falta, no tiene el formato `existente:<id>` / `nueva:<n>` o no apunta a una foto final.
- Las claves de `datos` `estado`, `centro_id`, `id`, `publicado_en` (y cualquier otra no prevista) se ignoran.
- `404 NO_ENCONTRADO`, `message` «Anuncio no encontrado.», si no existe, es de otro centro, está retirado o `:id` no es un UUID (con un `:id` que no es UUID, antes de leer el cuerpo).
- `409 ANUNCIO_NO_EDITABLE`, `message` «Este anuncio ya no se puede editar.», si está `entregado`. Se comprueba antes de subir las fotos y otra vez dentro de la transacción, con el anuncio bloqueado: si otra persona del centro lo marca como entregado mientras se edita, también 409.
- `413 PETICION_DEMASIADO_GRANDE`: la petición entera supera 40 MB.
- Atomicidad (CA16): datos y fotos se guardan en una transacción. Si algo falla, el anuncio y sus fotos quedan como estaban y se borran las nuevas ya subidas (`503 ALMACENAMIENTO_NO_DISPONIBLE`, `503 BASE_DATOS_NO_DISPONIBLE` o `500 ERROR_INTERNO`, como al publicar). Las fotos quitadas se borran de Storage solo después de confirmar la transacción.
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`.

### `GET /api/centros/mio` (US-07)

Privada (`requireAuth`). Devuelve el centro al que pertenece el usuario (en este sprint, el de `centros.usuario_id`; US-84 lo amplía a miembros).

- `200 { "centro": centro }`:

```json
{
  "id": "uuid", "nombre": "Club Natació Exemple", "email": "centro@example.com",
  "localidad": "Barcelona", "direccion": null, "codigo_postal": "08001", "telefono": "+34 931 234 567",
  "descripcion": "Club de natación…", "email_contacto": "material@clubnatacio.cat",
  "web": "https://clubnatacio.cat", "creado_en": "2026-10-09T10:00:00.000Z",
  "provincia": "Barcelona", "latitud": 41.3888, "longitud": 2.159
}
```

`provincia`, `latitud` y `longitud` (números) las pone el servidor a partir del código postal (US-68). Son `null` en los centros que todavía no han indicado su ubicación.

- `401 NO_AUTENTICADO`.
- `404 NO_ENCONTRADO` si la cuenta no tiene ningún centro (no debería pasar: el alta crea los dos en la misma transacción).
- `503 BASE_DATOS_NO_DISPONIBLE`.

### `PATCH /api/centros/mio` (US-07)

Privada (`requireAuth` + `requireEmailConfirmado`). Cuerpo con cualquiera de estos campos; los que no se envían no cambian y `null` o `""` borra un opcional:

```json
{ "nombre": "Club Natació Exemple", "descripcion": "…", "telefono": "+34 931 234 567", "email_contacto": "material@clubnatacio.cat", "web": "https://clubnatacio.cat" }
```

Se recortan los espacios antes de validar. Los límites se cuentan por caracteres (un emoji es 1).

| Campo | Regla | Mensaje en `details` |
|---|---|---|
| `nombre` | Obligatorio, 1-160 | «El nombre del centro es obligatorio.», «Como máximo 160 caracteres.» |
| `descripcion` | Opcional, 0-1000, admite saltos de línea | «Como máximo 1000 caracteres.» |
| `telefono` | Opcional, dígitos, espacios y un `+` inicial, 9-30 | «El teléfono no es válido.», «Como máximo 30 caracteres.» |
| `email_contacto` | Opcional, misma regla que el email del alta, se guarda en minúsculas | «El email no es válido.» |
| `web` | Opcional, máx. 255, `http://` o `https://` y dominio con punto | «La web debe empezar por http:// o https://.», «La web no es válida.», «Como máximo 255 caracteres.» |

- `200 { "centro": centro }` con los datos actualizados. Cada `PATCH` correcto actualiza `centros.actualizado_en`.
- `400 DATOS_INVALIDOS` con `details` por campo. Un campo desconocido o no editable (`email`, `usuario_id`, `localidad`…) da `details.<campo>` «Este campo no se puede modificar.».
- `400 JSON_INVALIDO`, `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `404 NO_ENCONTRADO` (como en `GET`), `503 BASE_DATOS_NO_DISPONIBLE`.

No existe ninguna ruta para editar otro centro por id.

### `PUT /api/centros/mio/ubicacion` (US-68)

Privada (`requireAuth` + `requireEmailConfirmado`). Fija la ubicación del centro propio; se envían siempre los tres campos:

```json
{ "direccion": "Carrer de la Piscina 12", "codigo_postal": "08025", "localidad": "Barcelona" }
```

Se recortan los espacios antes de validar. Las claves que no son estas tres (p. ej. `provincia`, `latitud`) se ignoran.

| Campo | Regla | Mensaje en `details` |
|---|---|---|
| `direccion` | Opcional, 0-255; vacía se guarda como `null` | «Como máximo 255 caracteres.» |
| `codigo_postal` | Obligatorio, 5 cifras entre `01000` y `52999` | «El código postal es obligatorio.», «El código postal debe tener 5 cifras.», «El código postal no es de España.» |
| `localidad` | Obligatoria, 1-120; la escribe el usuario | «La localidad es obligatoria.», «Como máximo 120 caracteres.» |

- `200 { "centro": centro }` (como en `GET /api/centros/mio`). El servidor busca el código postal en `codigos_postales` y copia `provincia`, `latitud` y `longitud` en el centro en la misma sentencia; también actualiza `actualizado_en`.
- `400 DATOS_INVALIDOS` con `details` por campo.
- `400 CODIGO_POSTAL_DESCONOCIDO`, `message` y `details.codigo_postal` «No conocemos este código postal. Revísalo.», si el formato es válido pero el código no está en la tabla. No se cambia nada.
- `400 JSON_INVALIDO`, `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `404 NO_ENCONTRADO` (como en `GET`), `405` con otros métodos, `503 BASE_DATOS_NO_DISPONIBLE`.

### `GET /api/centros/:id` (US-10)

Privada: `requireAuth` + `requireEmailConfirmado`. Perfil que ven los demás centros (también el propio, para «Ver cómo ven mi perfil»).

- `200 { "centro": centro }`, con una proyección cerrada:

```json
{
  "centro": {
    "id": "uuid", "nombre": "Club Natació Exemple", "localidad": "Barcelona", "provincia": "Barcelona",
    "descripcion": "Club de natación…", "telefono": "+34 931 234 567",
    "email_contacto": "material@clubnatacio.cat", "web": "https://clubnatacio.cat",
    "creado_en": "2026-10-09T10:00:00.000Z", "es_mio": false
  }
}
```

- `es_mio` es `true` si el centro es el de la sesión.
- Nunca incluye `email` (de acceso), `usuario_id`, `direccion`, `codigo_postal`, `latitud`, `longitud`, `politica_privacidad_aceptada`, `email_confirmado_en` ni los miembros (CA14).
- `404 NO_ENCONTRADO` («Centro no encontrado.») si no existe, si el id no es un UUID o si el centro está eliminado (US-11). Los demás métodos sobre esta ruta también responden 404: no hay ruta para editar otro centro (US-07, CA22).
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `503 BASE_DATOS_NO_DISPONIBLE`.

### `GET /api/centros/:id/anuncios` (US-10)

Privada: `requireAuth` + `requireEmailConfirmado`. Anuncios del perfil del centro: `GET /api/centros/:id/anuncios?pagina=1`.

- `pagina`: entero mayor que 0, por defecto 1. El tamaño de página es fijo, 20; `por_pagina` se ignora.
- `200 { "anuncios": [resumen], "pagina": 1, "total": 21 }`. Cada elemento tiene el mismo formato que en `GET /api/anuncios/mios` (con `foto_principal_url`).
- Solo los anuncios `activo` y `reservado` (la web muestra los `reservado` como «Reservado»); nunca `pausado`, `entregado`, `retirado` ni `borrador`, aunque sea el propio centro (CA6, CA15). `total` cuenta los mismos.
- Orden: `publicado_en` descendente y, a igualdad, `id` descendente.
- Una página sin resultados devuelve `anuncios: []` con la `pagina` pedida (no se ajusta a la última).
- `400 DATOS_INVALIDOS` con `details.pagina` «Debe ser un número entero mayor que 0.» (`0`, `abc`, `2.5`, `-1` o el parámetro repetido).
- `404 NO_ENCONTRADO` como en `GET /api/centros/:id`; `405` con otros métodos; `401`, `403` y `503` como arriba.

### `GET /api/anuncios/mios` (US-18)

Privada: `requireAuth` + `requireEmailConfirmado`. Lista «Mis anuncios» del centro de la sesión, paginada: `GET /api/anuncios/mios?pagina=1&por_pagina=20`.

- `pagina`: entero mayor que 0, por defecto 1. `por_pagina`: entero de 1 a 50, por defecto 20.
- `200`:

```json
{
  "anuncios": [
    {
      "id": "uuid",
      "titulo": "Balones de fútbol talla 5",
      "categoria": "balones",
      "deporte": "futbol",
      "unidades_disponibles": 12,
      "modalidad": "donacion",
      "precio_unitario_centimos": null,
      "estado": "activo",
      "foto_principal_url": null,
      "publicado_en": "2026-11-03T10:15:00.000Z",
      "actualizado_en": "2026-11-03T10:15:00.000Z"
    }
  ],
  "total": 21,
  "pagina": 1,
  "por_pagina": 20
}
```

- Incluye los anuncios en `borrador`, `activo`, `pausado`, `reservado` y `entregado`; nunca los `retirado` ni los de otros centros. `total` cuenta los mismos.
- Orden: `actualizado_en` descendente y, a igualdad, `id` descendente.
- Si `pagina` es mayor que la última, se devuelve la última y `pagina` trae su número (con 0 anuncios, la 1). La web debe usar ese valor (CA10).
- `400 DATOS_INVALIDOS`, `message` «Revisa los campos marcados.»: `details.pagina` «Debe ser un número entero mayor que 0.» y/o `details.por_pagina` «Debe ser un número entre 1 y 50.». Solo se aceptan dígitos: `2.5`, `-1`, `abc`, un valor vacío o el parámetro repetido se rechazan.
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `503 BASE_DATOS_NO_DISPONIBLE`.
- `foto_principal_url` es la URL pública de la foto con `es_principal` (US-13) o `null` si el anuncio no tiene fotos.
- `modalidad` y `precio_unitario_centimos` son los del anuncio (US-14, CA7): `"donacion"` con `null`, o `"venta"` con el precio en céntimos.

### `GET /api/catalogo` (US-96, US-21, US-22, US-73 y US-74)

Privada: `requireAuth` + `requireEmailConfirmado`. Catálogo de anuncios de **otros** centros (E04 «Base común» y US-96), 20 por página: `GET /api/catalogo?pagina=2`.

- `pagina`: entero de 1 a 10000, por defecto 1. Un parámetro vacío (`pagina=`) equivale a no enviarlo y los parámetros desconocidos se ignoran.
- `q` es opcional. Se recortan y compactan los espacios. Si queda vacío se usa el catálogo sin búsqueda. Admite de 2 a 100 caracteres Unicode y hasta 5 palabras. Los valores inválidos devuelven `400 DATOS_INVALIDOS` con `details.q`.
- Cada palabra debe aparecer como fragmento en el título o la descripción. Se ignoran mayúsculas y acentos, y se tratan literalmente `%`, `_` y `\`. Por ejemplo, `?q=balon+futbol` encuentra «Balón talla 5» si la descripción contiene «fútbol». El total y las páginas se calculan sobre las mismas coincidencias y se mantiene el orden por publicación.
- La migración de T21-2 mantiene una columna derivada de título y descripción, normalizada con `unaccent`, y la indexa con GIN y `pg_trgm`.
- Filtros (T21-3), con los slugs de E03 (E04 «Base común»). Todos son opcionales; vacíos equivalen a no enviarlos. Filtros distintos se combinan con Y entre sí y con `q`:
  - `categoria` y `deporte`: un slug exacto (distingue mayúsculas; «Varios» y «Otros» son valores normales) (US-22 CA4 y CA11).
  - `estado_material`: uno o varios slugs separados por comas, sin repetir, combinados con O. Los 5 a la vez equivalen a no filtrar (US-73 CA1, CA2 y CA11).
  - `precio_min` y `precio_max`: euros enteros de 0 a 99999 por unidad, extremos incluidos (`precio_max=20` incluye 20,00 € y excluye 20,01 €). Las donaciones cuentan como 0 €: aparecen sin `precio_min` o con `precio_min=0` (US-73 CA3, CA6 y CA7).
  - `modalidad`: `venta` o `donacion` (US-74 CA2). `modalidad=donacion&precio_min=1` responde `200` sin anuncios (CA3).
- `200`:

```json
{
  "anuncios": [
    {
      "id": "uuid",
      "titulo": "Balones de fútbol talla 5",
      "modalidad": "venta",
      "precio_unitario_centimos": 1250,
      "estado": "activo",
      "estado_material": "buen_estado",
      "unidades_disponibles": 12,
      "foto_principal_url": "https://… o null",
      "publicado_en": "2026-10-20T09:15:00.000Z",
      "centro": { "id": "uuid", "nombre": "CE Montjuïc", "localidad": "Barcelona" },
      "distancia_km": null,
      "es_favorito": false
    }
  ],
  "pagina": 1,
  "por_pagina": 20,
  "total": 41,
  "total_paginas": 3
}
```

- Solo anuncios `activo` o `reservado` con `unidades_disponibles` > 0 y de centros distintos al de la sesión (CA4, CA24). Los `reservado` van en su sitio del orden; la web les pone «Reservado» (CA6).
- Orden: `publicado_en` descendente y, a igual fecha, `id` ascendente, estable entre páginas (CA5). Lo sirve el índice `anuncios_catalogo_estado_publicado` sobre `anuncios(estado, publicado_en DESC, id)` (CA22).
- `total` cuenta todos los anuncios que cumplen la consulta y `total_paginas` = ⌈`total` / 20⌉ (CA11). Con 0 anuncios, `total: 0` y `total_paginas: 0` (CA19). Una `pagina` mayor que `total_paginas` responde `200` con `anuncios: []` y el `total` real (CA18); la web corrige la URL a la última página (CA10).
- `foto_principal_url` es la URL pública de la foto con `es_principal` o `null` si no hay fotos (CA20). `distancia_km` lo rellenará US-23: hasta entonces va a `null`. `es_favorito` es `true` si el anuncio está en los favoritos del centro de la sesión (US-25 CA16).
- Nunca incluye la descripción completa ni el email, el teléfono o la dirección del centro (CA21).
- `400 DATOS_INVALIDOS`, `message` «Revisa los campos marcados.»: `details.pagina` «La página debe ser un número entero entre 1 y 10000.» (`0`, `10001`, `abc`, `2.5`, `-1` o el parámetro repetido) (CA17).
- Con los filtros, el mismo `400` con un campo por parámetro inválido (el parámetro repetido también lo es): `details.categoria` «Categoría no válida.», `details.deporte` «Deporte no válido.» (US-22 CA12 y CA13), `details.estado_material` «Estado del material no válido.», `details.precio_min` o `details.precio_max` «Indica un precio entero entre 0 y 99.999 €.», `details.precio_min` «El precio mínimo no puede ser mayor que el máximo.» (US-73 CA11 y CA12) y `details.modalidad` «Modalidad no válida.» (US-74 CA6).
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO` (CA23), `503 BASE_DATOS_NO_DISPONIBLE`. Con otro método, `405` con `Allow: GET`.

### Cambios de estado de un anuncio (E03)

Siguen la tabla «Estados del anuncio y transiciones» de E03. Cada cambio es un único `UPDATE ... WHERE id = … AND centro_id = <centro de la sesión> AND estado IN (<estados de origen>)`: si el estado actual no está en la lista no se cambia nada, así que dos peticiones simultáneas no pueden saltarse la regla (una recibe `200` y la otra `409`). El servicio común está en `backend/src/services/transiciones-anuncio.js` (tabla de acciones) y en `transicionar` del repositorio de anuncios. Acciones: `pausar`, `reactivar` (US-16), `reservar`, `quitar-reserva`, `entregar` (US-17) y `retirar` (US-70, con `DELETE`).

Un cambio de estado renueva `actualizado_en` y no modifica ningún otro campo ni `publicado_en`.

Errores comunes a todas las transiciones:

- `409 TRANSICION_NO_PERMITIDA`, `message` «Esta acción no está disponible en el estado actual del anuncio.», con `details: { "estado_actual": "<estado>" }`, si el estado actual no permite la acción. Repetir una acción no es idempotente (pausar un anuncio ya pausado → `409`).
- `404 NO_ENCONTRADO` «Anuncio no encontrado.», igual que en `GET /api/anuncios/:id` (otro centro, inexistente, retirado o id que no es UUID).
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `503 BASE_DATOS_NO_DISPONIBLE`.
- `405 METODO_NO_PERMITIDO` (cabecera `Allow: POST`) con cualquier otro método, por ejemplo `GET`, en las rutas `/:id/<acción>`.

### `POST /api/anuncios/:id/pausar` (US-16)

Privada: `requireAuth` + `requireEmailConfirmado`. Sin cuerpo (si llega uno, se ignora). `activo` → `pausado`; `200 { "anuncio": anuncio }` con el anuncio ya pausado.

### `POST /api/anuncios/:id/reactivar` (US-16)

Privada: `requireAuth` + `requireEmailConfirmado`. Sin cuerpo. `pausado` → `activo`; `200 { "anuncio": anuncio }`.

### `POST /api/anuncios/:id/reservar`, `/quitar-reserva` y `/entregar` (US-17)

Privadas: `requireAuth` + `requireEmailConfirmado`. Sin cuerpo; `200 { "anuncio": anuncio }`.

| Ruta | Desde | Hacia |
|---|---|---|
| `POST /api/anuncios/:id/reservar` | `activo` | `reservado` |
| `POST /api/anuncios/:id/quitar-reserva` | `reservado` | `activo` |
| `POST /api/anuncios/:id/entregar` | `activo` o `reservado` | `entregado`, con `entregado_en = now()` |

- `entregado` es final: después, cualquier transición (y `DELETE`) responde `409 TRANSICION_NO_PERMITIDA`. Entregar dos veces → la segunda `409`.
- Desde `pausado` no se puede reservar ni entregar (`409` con `estado_actual: "pausado"`): hay que reactivar antes.
- Ningún cambio de estado modifica `unidades_disponibles`, el precio ni las fotos.
- Errores comunes de «Cambios de estado de un anuncio».

### `DELETE /api/anuncios/:id` (US-70)

Privada: `requireAuth` + `requireEmailConfirmado`. Sin cuerpo. Retirada lógica con el mismo servicio de transiciones: `borrador`, `activo`, `pausado` o `reservado` → `retirado`, con `retirado_en = now()`.

- `204` sin cuerpo.
- La fila no se borra (ni las fotos ni sus archivos de Storage). Desde ese momento, cualquier ruta sobre el anuncio responde `404 NO_ENCONTRADO`, también para su propietario: `GET /api/anuncios/:id`, las transiciones y un segundo `DELETE` (US-70 CA11, CA12).
- `entregado` → `409 TRANSICION_NO_PERMITIDA` con `details.estado_actual`.
- Ya retirado, inexistente, de otro centro o id que no es UUID → `404 NO_ENCONTRADO`.
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `503 BASE_DATOS_NO_DISPONIBLE`.
- `/api/anuncios/:id` admite `GET`, `PATCH` y `DELETE`; con otro método, `405` con `Allow: GET, PATCH, DELETE`.
- US-32 añadirá `409 ANUNCIO_CON_PEDIDOS_EN_CURSO` (US-70 CA13); no se implementa aquí.

## Pedidos (US-32)

### `POST /api/pedidos` (T32-2)

Privada con sesión y email confirmado. Ejemplo de venta con recogida:

```json
{
  "anuncio_id": "uuid",
  "unidades": 4,
  "mensaje": "Lo necesitamos para el torneo",
  "metodo_pago": "transferencia",
  "metodo_entrega": "recogida"
}
```

- `201 { "pedido": pedido }` con estado `pendiente` y `Location: /api/pedidos/:id`. Usa el mismo objeto que el detalle. El comprador sale de la sesión. Título, modalidad y precio se copian del anuncio bajo bloqueo y el total se calcula en el servidor como número de céntimos. Crear un pedido deja intactos el stock y el estado del anuncio.
- `unidades` es un entero JSON positivo. `mensaje` es opcional, se recorta y se guarda como `null` si queda vacío. Se ignoran los campos de comprador, estado, precio y total enviados por el cliente.
- En venta, `metodo_pago` es obligatorio y acepta `transferencia` o `efectivo_recogida`. En donación se omite. El pago en efectivo es compatible con recogida y envío.
- `metodo_entrega` acepta `recogida` o `envio`. Para recogida se ignora `direccion_envio`. Para envío se exige un objeto con `destinatario`, `calle_numero`, `codigo_postal`, `localidad`, `provincia` y `telefono_contacto`, además de `piso_puerta` e `indicaciones` opcionales. El validador compartido verifica longitud, teléfono y coherencia del código postal con la provincia. La dirección queda guardada como copia en el pedido.
- `400 DATOS_INVALIDOS` devuelve errores por campo en `details`, con claves como `metodo_pago`, `metodo_entrega` o `direccion_envio.codigo_postal`.
- `404 NO_ENCONTRADO` para anuncio inexistente o retirado. `403 PEDIDO_PROPIO` para anuncio propio. `409 ANUNCIO_NO_DISPONIBLE` para pausado, reservado o entregado.
- `409 UNIDADES_INSUFICIENTES` incluye `details.unidades_disponibles`. `409 PEDIDO_YA_PENDIENTE` incluye `details.pedido_id` si ese comprador ya tiene un pedido pendiente del mismo anuncio. El índice parcial garantiza esta regla ante solicitudes simultáneas. Otro comprador puede solicitar el mismo material.
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO` y `503 BASE_DATOS_NO_DISPONIBLE` mantienen el formato común. `/api/pedidos` admite `GET` (bandeja, US-109) y `POST`; con otro método, `405` con `Allow: GET, POST`.

### `GET /api/pedidos` y `GET /api/pedidos/contador` (US-109, T33-1)

Privadas: `requireAuth` + `requireEmailConfirmado`. Bandeja de pedidos del centro de la sesión (`docs/especificacion/E06-pedidos-y-pago.md`, US-109).

`GET /api/pedidos?rol=recibidos|realizados&pagina=1` → `200`:

```json
{
  "pedidos": [{
    "id": "uuid",
    "anuncio": { "id": "uuid", "titulo": "Balones de baloncesto talla 7", "foto_principal_url": "https://..." },
    "otro_centro": { "id": "uuid", "nombre": "Escola de Bàsquet Gràcia" },
    "unidades": 4, "modalidad": "venta", "total_centimos": 3400,
    "estado": "pendiente", "metodo_entrega": "recogida", "pagado_en": null, "creado_en": "2026-10-21T08:30:00.000Z"
  }],
  "pagina": 1, "total": 1, "por_pagina": 20
}
```

- `recibidos`: pedidos con `vendedor_centro_id` = mi centro y `otro_centro` el comprador; `realizados`: `comprador_centro_id` = mi centro y `otro_centro` el vendedor (CA3). Nunca salen pedidos de terceros (CA13).
- Orden: primero los `pendiente` y después el resto; dentro de cada grupo, `creado_en` descendente (CA4). Siempre 20 por página; `total` cuenta todos los del papel.
- `metodo_entrega` es `recogida` o `envio` (US-40 CA18: la fila muestra «Recogida» o «Envío»).
- `anuncio.titulo` es la copia guardada al pedir; `foto_principal_url` la foto principal actual o `null`. `pagado_en` es la fecha del cobro (US-80) o `null`.
- `rol` ausente, vacío, repetido o distinto de `recibidos`/`realizados` → `400 DATOS_INVALIDOS`, `details.rol` «Indica recibidos o realizados.». `pagina` menor que 1 o no entera → `400 DATOS_INVALIDOS` con `details.pagina`. Una página mayor que la última → `200` con `pedidos: []` (CA11).

`GET /api/pedidos/contador` → `200 { "recibidos_pendientes": n }`: pedidos recibidos en `pendiente` (CA9, CA12). `/api/pedidos/contador` admite `GET`; con otro método, `405` con `Allow: GET`.

- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `503 BASE_DATOS_NO_DISPONIBLE` (CA14).
- Índices de la migración `20261112100000_pedidos_indices_bandeja.sql`: `(vendedor_centro_id, estado, creado_en DESC)` y `(comprador_centro_id, estado, creado_en DESC)`.

### `GET /api/pedidos/:id` (US-108, dentro de US-32)

Privada: `requireAuth` + `requireEmailConfirmado`. Detalle de un pedido del que el centro de la sesión es comprador o vendedor.

- `200 { "pedido": pedido }` con el objeto `pedido` de la base común de E06 (`docs/especificacion/E06-pedidos-y-pago.md`). Además: `anuncio.unidades_disponibles` (US-34 CA9) y `metodo_entrega` (US-40). `anuncio.titulo` es la copia guardada al pedir (`titulo_anuncio`) y `anuncio.foto_principal_url` la foto principal actual (o `null`).
- `mi_papel`: `comprador` o `vendedor` según el centro de la sesión.
- `entrega` contiene `{ metodo, direccion_envio, direccion_recogida }`. La copia de envío está disponible para los participantes. Para recogida, la dirección actual del vendedor se devuelve solo al comprador en `aceptado` o `recibido` y si está informada; en los demás casos es `null`.
- `comprador.email`/`telefono` y `vendedor.email`/`telefono` solo vienen en `aceptado` y `recibido`; en otro estado esas claves no aparecen (CA7, CA12). El email es el `email_contacto` del centro y, si no tiene, `null`: el email de acceso de la cuenta no sale nunca (privacidad).
- `pagado_en` (US-80), `recibido_en` (US-42) y `cancelado_en` (US-39) son fechas ISO o `null`.
- `acciones` se calcula en el servidor con la tabla de `backend/src/services/transiciones-pedido.js`, la misma que valida las transiciones (`comprobarTransicion`, CA13). Ahora: `aceptar` y `rechazar` para el vendedor en `pendiente`; `aceptar` no aparece si `unidades` > `anuncio.unidades_disponibles`; `marcar_pagado` para el vendedor de una venta `aceptado` o `recibido` con `pagado_en` nulo (US-80 CA1); `recibir` para el comprador en `aceptado` sin incidencia abierta (US-42 CA1); `cancelar` para el comprador y el vendedor en `pendiente` o `aceptado` con `pagado_en` nulo y sin incidencia abierta (US-39 CA1), siempre la última de la lista.
- `404 NO_ENCONTRADO` «Pedido no encontrado.» si el id no es UUID, el pedido no existe o el centro no es parte (CA11, CA14).
- US-83 CA6 (T83-2): con el `200`, se marcan como leídos (`leido_en = now()`) los avisos no leídos del centro de la sesión con `referencia_id` = ese pedido, también los de US-118. La respuesta no cambia. Con un `404` no se marca nada. Lectura y marcado van en una transacción que primero bloquea la fila del pedido (`FOR SHARE`); como las transiciones la bloquean `FOR UPDATE` y crean su aviso en su transacción, el GET nunca marca leído el aviso de un cambio que su respuesta no muestra: o lo ve, o el aviso queda sin leer.
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `503 BASE_DATOS_NO_DISPONIBLE`.
- `/api/pedidos/:id` admite `GET`; con otro método, `405` con `Allow: GET`.

### Valoraciones de un pedido recibido (US-44, T44-1)

`POST /api/pedidos/:id/valoracion`, con sesión y email confirmado:

```json
{ "puntuacion": 4, "comentario": "Material en buen estado." }
```

Devuelve `201 { "valoracion": { "id", "pedido_id", "puntuacion", "comentario", "rol_autor", "centro_autor": { "id", "nombre" }, "centro_valorado": { "id", "nombre" }, "creada_en" } }`. Los identificadores y el papel se obtienen del pedido y de la sesión, nunca del cuerpo. `creada_en` es ISO 8601; no se devuelve `autor_usuario_id`.

- Solo comprador y vendedor pueden valorar a la otra parte, una vez cada uno por pedido, y solo en estado `recibido`.
- `puntuacion` es un entero JSON de 1 a 5. Ausente, `0`, `6`, `4.5` o un texto → `400 DATOS_INVALIDOS`, `details.puntuacion`: «Elige de 1 a 5 estrellas.».
- `comentario` es opcional; se recortan sus extremos y el vacío se guarda como `null`. Máximo 500 caracteres Unicode (500 se acepta); 501 → `400 DATOS_INVALIDOS`, `details.comentario`: «El comentario no puede superar los 500 caracteres.». Se conserva como texto plano, incluidos saltos y signos HTML; un valor no textual o U+0000 se rechaza con `400 DATOS_INVALIDOS`.
- Plazo: fecha de Madrid de `recibido_en` + 30 días naturales, incluido todo ese último día. No se calcula sumando 720 horas: se conserva el calendario al cruzar el horario de verano/invierno.
- Éxito visible inmediatamente. No existen edición ni borrado; otros métodos en esta ruta → `405 METODO_NO_PERMITIDO`, `Allow: POST`.

Orden de errores (CA13): autenticación → pedido visible → datos → estado → plazo → duplicado:

| Situación | HTTP / code | Mensaje |
|---|---|---|
| Sin sesión válida | `401 NO_AUTENTICADO` | Contrato de autenticación |
| Email sin confirmar | `403 EMAIL_NO_CONFIRMADO` | Contrato de confirmación |
| UUID incorrecto, pedido inexistente o de terceros | `404 NO_ENCONTRADO` | «Pedido no encontrado.» |
| Datos incorrectos | `400 DATOS_INVALIDOS` | `details` del campo |
| Estado distinto de recibido | `409 PEDIDO_NO_VALORABLE` | «Solo puedes valorar pedidos recibidos.» |
| Fecha de Madrid posterior al último día | `409 PLAZO_VALORACION_TERMINADO` | «El plazo para valorar este pedido ha terminado.» |
| El centro ya valoró, incluido un choque concurrente del UNIQUE | `409 VALORACION_YA_EXISTE` | «Ya has valorado este pedido.» |

Los fallos de conexión/consulta mantienen `503 BASE_DATOS_NO_DISPONIBLE`; una integridad inesperada da `500 ERROR_INTERNO`, sin detalles privados. `CENTRO_ELIMINADO` depende de US-11 y no se implementa en este corte.

`GET /api/pedidos/:id` añade `mi_valoracion` y `valoracion_recibida` (cada una objeto `valoracion` o `null`), `puedo_valorar` y `valorable_hasta` (`aaaa-mm-dd` de Madrid, `null` con otro estado). Cada fila de `GET /api/pedidos` añade `puedo_valorar`: estado recibido, dentro de plazo y sin valoración propia.

Migración `20261204150000_crear_valoraciones.sql`: FKs a pedido/centros/usuario, `UNIQUE (pedido_id, centro_autor_id)`, checks de papel, puntuación, longitud y centros distintos, índice `(centro_valorado_id, creada_en DESC)` y RLS denegada a clientes directos. El backend usa su conexión privada con TLS.

Verificación: unitarios de validación y calendario (`valoraciones-validacion`, `valoraciones-plazo`), API y repositorio en `backend/test`; esquema en `supabase/tests/valoraciones.sql`. `npm --prefix backend run test:valoraciones:sql` comprueba HTTP y PostgreSQL real en el entorno local aislado y fuerza CA14 con un INSERT sin confirmar y `pg_blocking_pids`, antes del COMMIT. Se ejecuta también en el job E2E tras preparar la base local. Nunca usa el `.env` compartido.

### `POST /api/pedidos/:id/aceptar`: reserva de unidades (US-33, US-34)

Privada con sesión y email confirmado. Sin cuerpo. El vendedor recibe `200 { "pedido": pedido }` con `estado: "aceptado"` y `respondido_en`. La ruta usa `aceptarPedido` (`backend/src/repositories/aceptar-pedido.js`, T33-3). La transacción bloquea primero el anuncio (`SELECT ... FOR UPDATE`) y después el pedido, y vuelve a leer el pedido con los dos bloqueados:

- Resta `pedido.unidades` de `anuncios.unidades_disponibles` (US-34 CA1). Si quedan 0 y el anuncio estaba `activo`, pasa a `reservado`; si estaba `pausado`, sigue `pausado` (CA3).
- El pedido pasa a `aceptado` con `respondido_en = now()` (US-33 CA6).
- Los demás pedidos `pendiente` del anuncio que piden más unidades de las que quedan pasan a `rechazado` con `motivo_codigo = 'anuncio_sin_stock'`, `cerrado_por = 'sistema'` y `respondido_en = now()`; los que caben siguen pendientes (US-34 CA4).
- `409 UNIDADES_INSUFICIENTES` «Solo quedan N unidades disponibles.», `details: { "unidades_disponibles": N }`, si el pedido pide más de las que quedan; no cambia nada (US-34 CA2).
- `409 ANUNCIO_NO_DISPONIBLE` «Este anuncio ya no está disponible.» si el anuncio está `retirado` o `entregado`; `pausado` se puede aceptar (US-33 CA8).
- `403 SIN_PERMISO` y `409 TRANSICION_NO_PERMITIDA` salen de `comprobarTransicion` (tabla de acciones del pedido, US-108 CA13); `404 NO_ENCONTRADO` si el id no es UUID, el pedido no existe o el centro no es parte.
- Dos aceptaciones a la vez sobre el mismo anuncio se esperan una a otra: una responde `200` y la otra `409` (`UNIDADES_INSUFICIENTES`, o `TRANSICION_NO_PERMITIDA` si la primera ya la rechazó por falta de unidades). `unidades_disponibles` nunca baja de 0: lo impide además el check `anuncios_unidades_rango` (0-9999) de la tabla (US-34 CA7).

### `POST /api/pedidos/:id/rechazar` (US-79)

Privada con sesión y email confirmado. Recibe `{ "motivo_codigo": "entrega_inviable", "motivo_texto": "Solo entregamos en Barcelona." }`.

- `200 { "pedido": pedido }` con `estado: "rechazado"`, `cerrado_por: "vendedor"` y `respondido_en`. Solo el vendedor puede rechazar un pedido pendiente. El stock y el estado del anuncio se conservan.
- `motivo_codigo` admite `sin_unidades`, `comprometido_otro_centro`, `entrega_inviable`, `condiciones_pago` u `otro`. El sistema reserva `anuncio_sin_stock` para el rechazo automático de US-34.
- `motivo_texto` se recorta y admite hasta 300 caracteres. Con `otro` exige al menos 10. Los demás motivos aceptan un texto vacío y lo guardan como `null`.
- `400 DATOS_INVALIDOS` incluye `details.motivo_codigo` o `details.motivo_texto` según el campo. Para `otro` con menos de 10 caracteres: «Explica el motivo (entre 10 y 300 caracteres).». Si supera 300: «El texto no puede superar 300 caracteres.». Los errores de sesión, acceso, estado y disponibilidad de BD mantienen el formato común.

### `POST /api/pedidos/:id/marcar-pagado` (US-80, dentro de US-42 · T42-1)

Privada: `requireAuth` + `requireEmailConfirmado`. Sin cuerpo. El vendedor marca como cobrada una venta `aceptado` o `recibido`. La marca es irreversible: no hay endpoint para quitarla (CA6).

- `200 { "pedido": pedido }` con `pagado_en` (CA4) y sin `marcar_pagado` en `acciones`.
- Errores, en este orden: `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `404 NO_ENCONTRADO` (id no UUID, inexistente o ajeno), `403 SIN_PERMISO` (lo llama el comprador), `409 TRANSICION_NO_PERMITIDA` con `details.estado_actual` (`pendiente`, `rechazado` o `cancelado`), `409 PEDIDO_DONACION` «Las donaciones no se cobran.» y `409 YA_PAGADO` «Este pedido ya consta como cobrado.» (CA5), `503 BASE_DATOS_NO_DISPONIBLE`.
- Otro método: `405` con `Allow: POST`.

### `POST /api/pedidos/:id/recibir` (US-42 · T42-1)

Privada: `requireAuth` + `requireEmailConfirmado`. Sin cuerpo. El comprador confirma que ha recibido el material de un pedido `aceptado`, esté o no cobrado (CA3).

- `200 { "pedido": pedido }` con `estado: 'recibido'` y `recibido_en` (CA4, CA11). No cambia `anuncio.unidades_disponibles` (CA7) y en `recibido` no hay ninguna acción para volver a `aceptado` (CA6).
- Errores, en este orden: `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `404 NO_ENCONTRADO`, `403 SIN_PERMISO` (lo llama el vendedor), `409 TRANSICION_NO_PERMITIDA` con `details.estado_actual` (cualquier estado distinto de `aceptado`, incluido ya `recibido`), `409 INCIDENCIA_ABIERTA` «Cierra la incidencia antes de confirmar la recepción.» (CA12), `503 BASE_DATOS_NO_DISPONIBLE`.
- `INCIDENCIA_ABIERTA` se aplica cuando exista `pedidos.incidencia_abierta` (US-43); hasta entonces ningún pedido tiene incidencia. La anulación de la cita pendiente (CA5) llega con US-41; el aviso `pedido_recibido` (CA8) lo crea US-83 (ver «Avisos de pedido»).
- Otro método: `405` con `Allow: POST`.

Las dos transiciones bloquean el pedido (`SELECT … FOR UPDATE OF p`), comprueban papel, estado y bloqueo con la tabla de `transiciones-pedido.js` y hacen `UPDATE … WHERE id = $1 AND estado …`. De dos confirmaciones simultáneas, la primera da `200` y la segunda `409 TRANSICION_NO_PERMITIDA` sin cambiar `recibido_en` (CA14); con dos marcas de cobro, la segunda da `409 YA_PAGADO`.

### `POST /api/pedidos/:id/cancelar` (US-39 · T39-1)

Privada: `requireAuth` + `requireEmailConfirmado`. El comprador o el vendedor cancelan un pedido `pendiente` o `aceptado` que no está cobrado. Cuerpo:

```json
{ "motivo_codigo": "sin_acuerdo_entrega", "motivo_texto": "No coincidimos en horarios." }
```

- `200 { "pedido": pedido }` con `estado: "cancelado"`, `cancelado_en`, `cerrado_por` (`comprador` o `vendedor`, el papel de quien cancela), `motivo_codigo` y `motivo_texto`, y sin `cancelar` en `acciones` (CA5).
- `motivo_codigo` (E06 «Listas fijas de motivos», cancelación). Comprador: `ya_no_necesario`, `otra_opcion`, `sin_acuerdo_entrega`, `sin_respuesta`, `error_pedido` u `otro`. Vendedor: `material_no_disponible`, `sin_acuerdo_entrega`, `sin_respuesta`, `error_pedido` u `otro`.
- `motivo_texto` se recorta y admite hasta 300 caracteres; con `otro` exige al menos 10. Vacío se guarda como `null` (CA2).
- Si el pedido estaba `aceptado`, sus unidades vuelven a `anuncio.unidades_disponibles` en la misma transacción y, si el anuncio estaba `reservado`, pasa a `activo` (CA9, US-34 CA6). Si estaba `pendiente`, el anuncio no cambia.
- Errores, en este orden: `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`; `400 DATOS_INVALIDOS` con `details.motivo_codigo` «Elige un motivo.» si el motivo no es de cancelación, o `details.motivo_texto` («Explica el motivo (entre 10 y 300 caracteres).» o «El texto no puede superar 300 caracteres.»); `404 NO_ENCONTRADO` (id no UUID, inexistente o ajeno, CA7); `400 DATOS_INVALIDOS` con `details.motivo_codigo` «Elige un motivo.» si el motivo es del otro papel (CA6); `409 TRANSICION_NO_PERMITIDA` con `details.estado_actual` (`rechazado`, `cancelado` o `recibido`); `409 PEDIDO_PAGADO` «No se puede cancelar un pedido ya cobrado. Si hay un problema, abre una incidencia.»; `409 INCIDENCIA_ABIERTA` «Cierra la incidencia antes de cancelar el pedido.» (cuando exista `pedidos.incidencia_abierta`, US-43) (CA8); `503 BASE_DATOS_NO_DISPONIBLE`.
- La transacción bloquea primero el anuncio y después el pedido, en el mismo orden que aceptar (T33-3), y hace `UPDATE … WHERE id = $1 AND estado IN ('pendiente', 'aceptado') AND pagado_en IS NULL`. Si se cancela y se acepta a la vez, gana el primero y el otro recibe `409 TRANSICION_NO_PERMITIDA` con el estado real (CA10).
- Migración `20261127110000_pedidos_cancelado_en.sql`: columna `cancelado_en` y check `pedidos_cancelado_con_fecha` (un pedido `cancelado` tiene `cancelado_en`). Los motivos ya estaban en el enum `pedido_motivo_codigo` (CA11).
- Otro método: `405` con `Allow: POST`.

### Conversaciones y mensajes (US-28, T28-2)

Privadas: `requireAuth` + `requireEmailConfirmado` (`401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, que se comprueban antes de leer el cuerpo). Actúa el centro de la sesión, no la persona. Los mensajes no se editan ni se borran: no hay `PATCH` ni `DELETE` (CA30; `405 METODO_NO_PERMITIDO`). Fallos de PostgreSQL: `503 BASE_DATOS_NO_DISPONIBLE`.

Objeto `conversacion` (CA23):

```json
{
  "id": "uuid",
  "anuncio": {
    "id": "uuid", "titulo": "Balones de baloncesto Molten talla 7",
    "foto_principal_url": "https://... o null", "modalidad": "venta",
    "precio_unitario_centimos": 1200, "estado": "activo"
  },
  "otro_centro": { "id": "uuid", "nombre": "Club Natació Sabadell", "eliminado": false },
  "soy": "comprador",
  "puede_escribir": true,
  "creada_en": "2026-11-13T11:00:00.000Z"
}
```

- `anuncio` se devuelve en cualquier estado, también `retirado` (CA34); la web decide la banda con `anuncio.estado`.
- `otro_centro.eliminado` y `puede_escribir = false` llegan con US-11 (CA35); hasta entonces son `false` y `true`.

Objeto `mensaje` (CA24): `{ "id": "uuid", "texto": "...", "es_mio": true, "tipo": "texto", "creado_en": "ISO 8601" }`. `es_mio` es `true` si lo escribió el centro de la sesión. El texto se guarda recortado y tal cual (sin interpretar HTML, CA15).

Texto de un mensaje (CA7-CA9): obligatorio, de 1 a 2000 caracteres tras quitar los espacios de los extremos; se aceptan saltos de línea. Errores en `400 DATOS_INVALIDOS`: `details.texto` «Escribe un mensaje.», «El mensaje no puede superar los 2000 caracteres.» o «El mensaje contiene caracteres no válidos.» (el carácter U+0000, que PostgreSQL no guarda).

Límite (CA26): como mucho 30 mensajes por minuto por centro, sumando todas sus conversaciones (crear y responder cuentan igual). El 31.º responde `429 DEMASIADOS_INTENTOS` «Has enviado demasiados mensajes seguidos. Espera un minuto.».

#### `GET /api/anuncios/:id/conversacion` (CA19)

- `200 { "conversacion": { "id": "uuid" } }` si el centro de la sesión ya habló de ese anuncio como interesado; si no, `200 { "conversacion": null }` (también en un anuncio propio).
- `404 NO_ENCONTRADO` «Anuncio no encontrado.» si no existe, está `retirado` o `:id` no es un UUID.

#### `POST /api/conversaciones` (CA20, CA21, CA32, CA33, CA36)

Cuerpo: `{ "anuncio_id": "uuid", "texto": "..." }`.

- `201 { "conversacion": conversacion, "mensaje": mensaje }` con `Location: /api/conversaciones/<id>`. La conversación (con el vendedor copiado del anuncio) y su primer mensaje se crean en una única transacción.
- `400 DATOS_INVALIDOS`: `details.texto` y/o `details.anuncio_id` «El anuncio no es válido.».
- `404 NO_ENCONTRADO`: anuncio inexistente o `retirado`.
- `409 ANUNCIO_PROPIO` «No puedes escribirte sobre tu propio anuncio.» (el vendedor no inicia conversaciones, CA32).
- `409 ANUNCIO_NO_DISPONIBLE` «Este anuncio ya no está disponible.» si está `pausado` o `entregado`. `reservado` se admite.
- `409 CONVERSACION_YA_EXISTE` con `details.conversacion_id`. Dos envíos simultáneos del mismo centro crean una sola conversación y el segundo recibe este error (CA36), también si el primero completa el límite de CA26: el duplicado se comprueba antes que el límite.
- `429 DEMASIADOS_INTENTOS` (límite de CA26).

#### `GET /api/conversaciones/:id` (CA22, CA31)

- `200 { "conversacion": conversacion, "mensajes": [mensaje], "hay_anteriores": bool }`, mensajes en orden ascendente (`creado_en`, `id`).
- Sin parámetros: los 50 más recientes. `?antes=<mensaje_id>`: los 50 anteriores a ese mensaje. `?despues=<mensaje_id>`: todos los posteriores (sondeo de CA14; `hay_anteriores` es `true`).
- `400 DATOS_INVALIDOS` si `antes` o `despues` no es un UUID, si llegan los dos o si el mensaje no es de esta conversación (`details.antes` / `details.despues`).
- `404 NO_ENCONTRADO` «Conversación no encontrada.» si no existe, el centro no participa en ella o `:id` no es un UUID.

#### `POST /api/conversaciones/:id/mensajes` (CA25, CA31, CA33, CA34)

Cuerpo: `{ "texto": "..." }`. Lo usan el comprador (US-28) y el vendedor (US-77).

- `201 { "mensaje": mensaje }`. Se puede escribir con el anuncio en cualquier estado, también `pausado`, `entregado` o `retirado`.
- `400 DATOS_INVALIDOS` (`details.texto`), `404 NO_ENCONTRADO` (como en el `GET`), `429 DEMASIADOS_INTENTOS`.
- `409 CENTRO_ELIMINADO` si el otro centro está eliminado [Depende de US-11].

### Bandeja de conversaciones (US-65, T65-1 y T65-2)

Privadas, con `requireAuth` y `requireEmailConfirmado`. Actúa el centro obtenido
de la sesión; no se acepta `centro_id` desde la query o el cuerpo.

#### `GET /api/conversaciones` (CA3-CA5, CA8 y CA11-CA12, CA16)

Query: `rol=todas|comprador|vendedor` y `pagina=n`. Ausentes: `todas` y `1`.
Un rol desconocido equivale a `todas`. Se devuelven 20 conversaciones por página.

```json
{
  "conversaciones": [{
    "id": "uuid",
    "soy": "comprador",
    "anuncio": {
      "id": "uuid", "titulo": "Balones de baloncesto Molten talla 7",
      "foto_principal_url": "https://... o null", "estado": "activo"
    },
    "otro_centro": { "id": "uuid", "nombre": "Club Natació Sabadell", "eliminado": false },
    "ultimo_mensaje": {
      "texto_resumen": "Hola, ¿siguen disponibles?", "es_mio": false,
      "creado_en": "2026-11-29T10:00:00.000Z"
    },
    "sin_leer": true
  }],
  "pagina": 1,
  "total": 25,
  "por_pagina": 20
}
```

- `200`: solo conversaciones donde mi centro es comprador o vendedor. El rol
  filtra esa participación; `total` usa exactamente el mismo filtro.
- Orden por `ultimo_mensaje_en DESC NULLS LAST`, empate por `id DESC`.
  Una página mayor que la última devuelve lista vacía conservando página y total.
- `pagina` solo admite dígitos y un entero seguro positivo. `0`, `-1`, `abc`,
  decimales, parámetros repetidos o valores fuera del rango de enteros seguros
  responden `400 DATOS_INVALIDOS`, con `details.pagina` igual a
  «La página debe ser un número mayor que 0.».
- `sin_leer` exige un mensaje **del otro centro** posterior a mi marca de lectura,
  o cualquier mensaje del otro centro si mi marca es nula. Un mensaje propio
  posterior no oculta uno ajeno pendiente de leer. Sin mensajes: `false`.
- `ultimo_mensaje`: primeros 80 caracteres Unicode, con «…» si se supera el
  límite; `es_mio` permite a la web añadir «Tú: ». Sin mensajes: `null`.
  Para `tipo=oferta` se usa «Oferta» hasta que US-30 incorpore su importe.
- Los anuncios retirados se conservan. Si US-11 aporta `centros.eliminado_en`,
  la fila se conserva, con nombre «Centro eliminado» y `eliminado=true`.
  Mientras esa columna no existe, se devuelve `eliminado=false`.
- La respuesta es explícita y no incluye contactos, direcciones, coordenadas,
  `autor_usuario_id` ni rutas internas de Storage. Las fotos son URLs públicas.

#### `GET /api/conversaciones/no-leidas` (CA5, CA7 y CA13, CA16)

`200 { "total": n }`, contando **conversaciones**, no mensajes. Se usa la misma
regla de lectura y pertenencia que en la bandeja, sin filtrar por pestaña, página
ni estado del anuncio. Devuelve `0` si no hay ninguna y el entero completo aunque
sea mayor que 99; la web decide mostrar «99+».

Esta ruta está registrada antes de `/:id`, para no interpretar `no-leidas` como
un identificador de conversación.

#### `POST /api/conversaciones/:id/leida` (CA6 y CA14)

Sin cuerpo necesario: `204` sin contenido. Se actualiza atómicamente solo la marca
del centro autenticado (`leida_hasta_comprador` o `leida_hasta_vendedor`) a `now()`,
con `GREATEST` para no hacerla retroceder. Los campos de centro o fecha del cuerpo
se ignoran. Otro centro, UUID inválido o conversación inexistente:
`404 NO_ENCONTRADO` «Conversación no encontrada.».

Es la operación de T77-1 (`routes/conversaciones-anuncio.js` y su repositorio).
US-65 no la implementa otra vez: la usa al abrir la conversación y comprueba CA14
en su E2E.

#### Errores comunes y persistencia

- `401 NO_AUTENTICADO`: falta token o no es válido.
- `403 EMAIL_NO_CONFIRMADO`: cuenta sin confirmar.
- `503 AUTH_NO_DISPONIBLE`: falta configuración de Auth o no está disponible.
- `503 BASE_DATOS_NO_DISPONIBLE`: falta repositorio o falla PostgreSQL.
- `500 ERROR_INTERNO`: una restricción rechaza datos ya validados.
- `405 METODO_NO_PERMITIDO`: método ajeno al contrato, con `Allow`.
  La colección admite `GET, POST`; `no-leidas`, `GET`; `:id/leida`, `POST`.
- Todas las respuestas conservan `Cache-Control: no-store`.

CA15: `20261129090000_conversaciones_indices_bandeja.sql` añade los índices por
`(centro_comprador_id, ultimo_mensaje_en DESC NULLS LAST)` y
`(centro_vendedor_id, ultimo_mensaje_en DESC NULLS LAST)`. Las marcas nullable
`timestamptz` ya existen desde T28-1 y no se vuelven a crear. Su aplicación al
Supabase compartido exige revisión y ejecución coordinada, con evidencia en la PR.
`supabase/tests/conversaciones_bandeja.sql` comprueba índices y marcas en la base
aislada; `backend/test/conversaciones-bandeja-*.test.js` cubre reglas, rutas y errores.

## Avisos de mensajes (US-47, T47-1)

`POST /api/conversaciones` y `POST /api/conversaciones/:id/mensajes` generan un aviso `mensaje_nuevo` al **otro centro** de la conversación, en la misma transacción del mensaje. La respuesta 201 y su DTO no cambian. Nunca se genera un aviso al autor. Si falla la validación, pertenencia, cuota o la escritura, no se guarda un mensaje ni un aviso parcial.

- Primer mensaje pendiente: «{centro remitente} te ha escrito sobre «{título del anuncio}».».
- Si ya hay un aviso no leído de esa conversación y destinatario, se incrementa su `contador`, se actualiza `creado_en = now()` y el texto pasa a «{centro} te ha enviado {n} mensajes sobre «{título}».». Se conserva el id: el contador de la campana cuenta avisos, no mensajes, y sigue en 1 para ese grupo.
- Más de 60 caracteres Unicode en el título: primeros 57 y «…». Los nombres y el título se obtienen del servidor; los textos siguen siendo texto plano.
- `enlace` es `/mensajes/{conversacion_id}` y `referencia_id` es el id de la conversación.
- Un `GET /api/conversaciones/:id` correcto, también desde «Mensajes» o mediante sondeo/paginación, marca como leídos todos los avisos `mensaje_nuevo` de esa conversación **del centro de la sesión**. Un 400, 401, 403, 404 o 5xx no los marca. Tras leer, el siguiente mensaje abre un aviso nuevo con contador 1; se conserva el historial.

Se mantienen autenticación y email confirmado de las rutas de conversaciones, sus 400 `DATOS_INVALIDOS`, 401 `NO_AUTENTICADO`, 403 `EMAIL_NO_CONFIRMADO`, 404 `NO_ENCONTRADO`, 409 de apertura y 429 `DEMASIADOS_INTENTOS`; los fallos de PostgreSQL son 503 `BASE_DATOS_NO_DISPONIBLE` (500 `ERROR_INTERNO` si viola una restricción con datos ya validados). Las respuestas de `/api/avisos` conservan sus seis campos públicos: el contador de mensajes se refleja en `texto`, no añade campos al DTO de US-116.

Persistencia: `20261208090000_avisos_mensajes_contador.sql` añade `avisos.contador integer NOT NULL DEFAULT 1` con CHECK positivo e índice único parcial por centro/conversación para mensajes no leídos. Los avisos de pedidos no se agrupan. Envíos y aperturas usan la misma clave de bloqueo transaccional de PostgreSQL para evitar perder incrementos o marcar mensajes posteriores como leídos.

Pruebas: `backend/test/avisos-mensajes.test.js`, casos de US-47 en `backend/test/conversaciones-repositorio.test.js` y `supabase/tests/avisos_mensajes.sql`. `npm --prefix backend run test:avisos-mensajes:sql` comprueba HTTP y PostgreSQL real en el entorno local aislado; fuerza con `pg_blocking_pids` dos envíos y una apertura simultánea con otro envío. También comprueba los 400/401/403/404/409/429/500/503 y el rollback tras escrituras reales. Está incluido en el job E2E del CI.

## Avisos (US-116, T116-1)

Avisos de la campana del centro de la sesión (`docs/especificacion/E07-E09-entrega-y-avisos.md`, US-116). Todas las rutas usan `requireAuth` (`401 NO_AUTENTICADO`). Leer los avisos no exige el email confirmado; marcarlos sí (`403 EMAIL_NO_CONFIRMADO`, CA17). Fallos de PostgreSQL: `503 BASE_DATOS_NO_DISPONIBLE`. Con otro método, `405 METODO_NO_PERMITIDO` con `Allow`.

Objeto `aviso` (CA10):

```json
{
  "id": "uuid",
  "tipo": "pedido_nuevo",
  "texto": "Club Bàsquet Gràcia te ha pedido 4 unidades de «Balones de baloncesto talla 7».",
  "enlace": "/pedidos/uuid",
  "leido": false,
  "creado_en": "2026-10-21T08:00:00.000Z"
}
```

- `tipo`, lista cerrada del Sprint 3: `mensaje_nuevo` (US-47) y `pedido_nuevo`, `pedido_aceptado`, `pedido_rechazado`, `pedido_rechazado_sin_unidades`, `pedido_cancelado`, `pedido_recibido` (US-83). Los de US-118 se añadirán con su historia.
- `texto` llega ya redactado (1-300 caracteres) y no se recalcula; `enlace` es una ruta interna que empieza por `/`. `leido` es `true` cuando el aviso tiene `leido_en`.

### `GET /api/avisos/contador` (CA13)

`200 { "no_leidos": n }`: avisos sin leer del centro (la insignia de la campana).

### `GET /api/avisos?pagina=1&limite=20&solo_no_leidos=false` (CA14)

`200 { "avisos": [aviso], "pagina": 1, "total": 45, "no_leidos": 30 }`, de más nuevo a más antiguo (el `id` desempata los del mismo instante).

- `pagina` entero ≥ 1 (por defecto 1); `limite` de 1 a 50 (por defecto 20; la campana pide `limite=10`, CA4); `solo_no_leidos` `true` o `false` (por defecto `false`, pestaña «Todos»).
- `total` cuenta los avisos de la pestaña pedida; `no_leidos`, siempre todos los sin leer. Una página después de la última → `200` con `avisos: []`.
- Un valor fuera de rango o no válido (p. ej. `limite=51`) → `400 DATOS_INVALIDOS` con `details.pagina` «Debe ser un número entero mayor que 0.», `details.limite` «Debe ser un número entre 1 y 50.» o `details.solo_no_leidos` «Debe ser true o false.».

### `POST /api/avisos/:id/leer` (CA15)

`200 { "aviso": aviso }` con `leido: true`. Es idempotente: si ya estaba leído, responde `200` y conserva su `leido_en`. Un aviso de otro centro, inexistente o un `:id` que no es un UUID → `404 NO_ENCONTRADO` «Aviso no encontrado.».

### `POST /api/avisos/leer-todos` (CA16, CA9)

`200 { "marcados": n }`: marca como leídos los avisos sin leer del centro creados hasta el momento de la petición (`creado_en ≤ now()`).

### Servicio interno `crearAviso` (CA19)

No es una ruta: lo usan las historias que generan avisos (US-47, US-83) desde `backend/src/services/avisos.js`, con el cliente de la transacción de la acción que lo provoca (`crearAviso(cliente, { centro_id, tipo, texto, enlace, referencia_id, autor_centro_id })`). Si la acción falla, el aviso no existe. Si `autor_centro_id` es el propio `centro_id`, no crea nada y devuelve `null` (CA11). Un aviso mal construido (tipo fuera de la lista, texto vacío o de más de 300 caracteres, enlace externo) lanza un error antes de tocar la base de datos.

Tabla `avisos` (migración `20261207090000_crear_avisos.sql`, CA18): `id`, `centro_id` (FK a `centros`), `tipo`, `texto`, `enlace`, `referencia_id` (sin FK: conversación, pedido…), `leido_en`, `creado_en`; índice `(centro_id, leido_en, creado_en DESC)`; RLS activado y sin permisos para `anon` ni `authenticated`. La limpieza de los avisos de más de 90 días (CA12) no entra en el Sprint 3.

### Avisos de pedido (US-83, T83-1)

No hay rutas nuevas: las transiciones de pedido crean el aviso con `crearAviso` en su misma transacción (CA5). Si la transición responde un error (`409`, `403`, `404`…), no hay aviso; si el aviso no se puede guardar, la transición tampoco se aplica (`503`). Los textos están en `backend/src/avisos/plantillas.js` (CA1); `{título}` es el título copiado en el pedido, cortado a 57 caracteres + «…» si pasa de 60.

| Ruta | `tipo` | Destinatario | Texto |
|---|---|---|---|
| `POST /api/pedidos` | `pedido_nuevo` | vendedor | «{comprador} te ha pedido {n} unidades de «{título}».» («1 unidad» con n = 1) |
| `POST /api/pedidos/:id/aceptar` | `pedido_aceptado` | comprador | «{vendedor} ha aceptado tu pedido de «{título}».» |
| `POST /api/pedidos/:id/aceptar` (rechazo automático, US-34) | `pedido_rechazado_sin_unidades` | comprador de cada pedido rechazado | «Tu pedido de «{título}» se ha rechazado porque ya no quedan unidades suficientes.» |
| `POST /api/pedidos/:id/rechazar` | `pedido_rechazado` | comprador | «{vendedor} ha rechazado tu pedido de «{título}».» |
| `POST /api/pedidos/:id/cancelar` | `pedido_cancelado` | el otro centro | «{centro que cancela} ha cancelado el pedido de «{título}».» |
| `POST /api/pedidos/:id/recibir` | `pedido_recibido` | vendedor | «{comprador} ha confirmado que ha recibido «{título}».» |

- CA2: `enlace` = `/pedidos/{pedido_id}` y `referencia_id` = `pedido_id` (en el rechazo automático, el del pedido rechazado).
- CA3 y CA4: un aviso por evento, sin agrupar, y nunca al centro que actúa (`autor_centro_id`). El vendedor que acepta no recibe avisos de los rechazos automáticos.
- CA7: los nombres de los centros y el título se copian en `texto` al crearlo; si cambian después, el aviso no cambia.
- `POST /api/pedidos/:id/marcar-pagado` no crea aviso: `pedido_cobrado` es una decisión pendiente de US-83.
- Leídos al abrir el pedido (CA6): ver `GET /api/pedidos/:id`.

## Detalle del catálogo (US-24 / T24-1)

### `GET /api/catalogo/:id`

Privada: `requireAuth` + `requireEmailConfirmado`. Devuelve el detalle de un
anuncio visible en el marketplace, incluso si es del propio centro. La ficha de
propietario conserva `GET /api/anuncios/:id` y su respuesta `{ "anuncio": … }`.

`200`, sin envoltorio:

```json
{
  "id": "uuid",
  "titulo": "Balones de fútbol talla 5",
  "descripcion": "Doce balones usados una temporada.\nSin pinchazos.",
  "categoria": "balones",
  "deporte": "futbol",
  "estado_material": "buen_estado",
  "unidades_disponibles": 12,
  "modalidad": "venta",
  "precio_unitario_centimos": 1250,
  "estado": "activo",
  "publicado_en": "2026-11-08T10:00:00.000Z",
  "fotos": [{ "url": "https://storage.example/foto.jpg", "orden": 2, "es_principal": true }],
  "centro": { "id": "uuid", "nombre": "CE Montjuïc", "localidad": "Barcelona" },
  "distancia_km": 12.4,
  "es_favorito": false,
  "es_propio": false,
  "mi_pedido_pendiente_id": null
}
```

- Visibles: `activo` y `reservado`, siempre con `unidades_disponibles > 0`.
  El reservado conserva su estado para que la web indique que no está disponible
  para pedir. Los anuncios propios visibles responden con `es_propio: true`.
- `fotos` contiene solo `url`, `orden` y `es_principal`: principal primero,
  después las restantes por `orden` ascendente; sin fotos, `[]`. Las URLs se
  construyen con el mismo servicio de Storage que los anuncios propios.
- `centro` contiene exclusivamente `id`, `nombre` y `localidad`. No se devuelven
  email, teléfono, dirección ni coordenadas, tampoco IDs o rutas internas de fotos.
- `distancia_km` es un número en kilómetros, calculado en PostgreSQL con Haversine
  (radio de 6371 km) y redondeado a un decimal. Es `null` si cualquiera de los dos
  centros carece de latitud o longitud. Las coordenadas nunca se envían a la web.
- `es_favorito` es `true` si el anuncio está en los favoritos del centro de la sesión
  (US-25 CA4 y CA16). `descripcion` conserva el texto
  y los saltos de línea; la web debe mostrarla como texto plano, sin interpretar HTML.
- `mi_pedido_pendiente_id` es el UUID del pedido pendiente de ese anuncio para el centro de la sesión, o `null`. La ficha propia de `GET /api/anuncios/:id` incluye el mismo campo dentro de `anuncio` con valor `null`.
- `404 NO_ENCONTRADO`, `message` «Anuncio no encontrado.», idéntico para UUID
  inválido, inexistente, `borrador`, `pausado`, `entregado`, `retirado` o sin stock.
  Un UUID inválido se rechaza antes de consultar la base de datos.
- `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, `503 BASE_DATOS_NO_DISPONIBLE`.
- `405 METODO_NO_PERMITIDO`, cabecera `Allow: GET`, para otros métodos.

## Favoritos (US-25 / T25-1)

Los favoritos son del centro de la sesión: cualquier usuario del centro ve los mismos (CA10) y no hay forma de consultar ni cambiar los de otro (CA18). Las tres rutas exigen sesión y email confirmado: `401 NO_AUTENTICADO`, `403 EMAIL_NO_CONFIRMADO`, y `503 BASE_DATOS_NO_DISPONIBLE` si falla PostgreSQL.

### `PUT /api/favoritos/:anuncio_id`

Sin cuerpo. Guarda el anuncio en los favoritos → `204` sin cuerpo. Es idempotente: guardar uno que ya está responde `204` y no cambia nada (CA13).

- `404 NO_ENCONTRADO`, «Anuncio no encontrado.»: UUID inválido, inexistente o no visible en el catálogo (`pausado`, `entregado`, `retirado` o sin unidades) (CA14).
- `400 ANUNCIO_PROPIO`, «No puedes guardar tus propios anuncios.» (CA5, CA14).
- `409 LIMITE_FAVORITOS`, «Has llegado al máximo de 500 favoritos. Quita alguno para guardar otro.»: el centro ya tiene 500 (CA11, CA14).

### `DELETE /api/favoritos/:anuncio_id`

Quita el anuncio de los favoritos → `204` sin cuerpo, también si no estaba (CA13).

Con otro método en `/api/favoritos/:anuncio_id`, `405` con `Allow: PUT, DELETE`.

### `GET /api/favoritos?pagina=N`

`200` con la misma forma que `GET /api/catalogo` y, en cada tarjeta, `disponible` (CA15):

```json
{
  "anuncios": [
    {
      "id": "uuid",
      "titulo": "Balones de fútbol talla 5",
      "modalidad": "venta",
      "precio_unitario_centimos": 1250,
      "estado": "pausado",
      "estado_material": "buen_estado",
      "unidades_disponibles": 12,
      "foto_principal_url": "https://.../anuncio-fotos/...",
      "publicado_en": "2026-11-08T10:00:00.000Z",
      "centro": { "id": "uuid", "nombre": "CE Montjuïc", "localidad": "Barcelona" },
      "distancia_km": null,
      "es_favorito": true,
      "disponible": false
    }
  ],
  "pagina": 1,
  "por_pagina": 20,
  "total": 1,
  "total_paginas": 1
}
```

- Del guardado más reciente al más antiguo, 20 por página (CA6). `pagina` sigue la regla del catálogo: `400 DATOS_INVALIDOS` con `details.pagina` «La página debe ser un número entero entre 1 y 10000.»; una página mayor que la última responde `anuncios: []` con el `total` real.
- `disponible` es `true` si el anuncio está `activo` o `reservado` con unidades (la web pone «Reservado» a los reservados) y `false` si está `pausado`, `entregado` o con 0 unidades: foto en gris, «Ya no está disponible» y sin enlace (CA7). `es_favorito` siempre es `true` para poder quitarlo (CA8).
- Los `retirado` no se devuelven: al retirar un anuncio se borran sus favoritos (CA7).
- Con otro método en `/api/favoritos`, `405` con `Allow: GET`.

### Datos

Tabla `public.favoritos` (migración `20261130190000_crear_favoritos.sql`, CA17): `centro_id` (FK `centros`, `ON DELETE CASCADE`), `anuncio_id` (FK `anuncios`, `ON DELETE CASCADE`) y `creado_en`; clave primaria (`centro_id`, `anuncio_id`) e índice `favoritos_centro_creado` (`centro_id`, `creado_en DESC`, `anuncio_id`). El disparador `anuncios_borrar_favoritos_al_retirar` borra los favoritos de un anuncio al pasar a `retirado`. RLS activada y sin permisos para `anon` ni `authenticated`: solo la API accede.

## Configuración del correo de recuperación (T04-1 / US-04)

Responsable: Carlos. Referencias: [tarea #90](https://github.com/UB-ES-A4-2026/sportsplace/issues/90), [historia #89](https://github.com/UB-ES-A4-2026/sportsplace/issues/89) y [US-04, CA10 y CA11](especificacion/E01-E02-registro-y-perfil.md). No necesita cambios en la tabla `centros` ni variables nuevas en la web.

### Aplicar en Supabase

1. Abrir el proyecto del entorno que se va a probar. En **Authentication → URL Configuration**, comprobar **Site URL**: `http://localhost:5173` para el entorno local. El enlace usa ese valor; debe corresponder a la web de ese entorno. No cambiarlo por la URL de la API.
2. En **Authentication → Emails → Reset password**, fijar el asunto exacto **Cambia tu contraseña de Sportsplace** y copiar el contenido de [recuperar-contrasena.html](../supabase/templates/recuperar-contrasena.html). Guardar y volver a abrir para comprobar la persistencia.
3. En la configuración del proveedor **Email**, fijar **Email OTP Expiration** a **3600 segundos**. Guardar y recargar para verificarlo. Es una configuración del proveedor de email, compartida con otros enlaces de Auth; registrar su valor junto con la plantilla.
4. En **Authentication → Emails → SMTP Settings**, conservar el SMTP personalizado existente. La [validación del Sprint 0](sprint-0-validacion-devops.md#resultado-de-la-revisión-manual-comunicada-por-carlos) registra Gmail con puerto 465 y recepción real. Comprobar que sigue habilitado sin mostrar ni reemplazar su contraseña de aplicación. No sustituirlo por el servicio de correo de prueba de Supabase.

El botón debe decir **Cambiar contraseña** y tener exactamente este destino en la plantilla:

```html
{{ .SiteURL }}/restablecer-contrasena?token_hash={{ .TokenHash }}&type=recovery
```

No sustituir `.TokenHash` por `.Token` ni por `.ConfirmationURL`: el navegador abre la página de Sportsplace y el backend de T04-2 verifica el token de tipo `recovery`. No se muestra ni se guarda el enlace real en logs o evidencias públicas.

### Probar el correo real

1. Usar una cuenta de pruebas existente cuyo buzón controle la persona que realiza la comprobación. No repetir su registro ni eliminarla para forzar el envío. Tener disponible la web correspondiente a **Site URL**.
2. Desde **Authentication → Users**, abrir esa cuenta y usar la acción de enviar recuperación de contraseña una sola vez. Cuando T04-2 y T04-3 estén integradas en la historia, repetir la validación mediante el formulario `/recuperar-contrasena` para probar el flujo de la aplicación. Una prueba directa desde el panel solo acredita la configuración y la entrega del correo.
3. Comprobar en el buzón la recepción del asunto **Cambia tu contraseña de Sportsplace**, el botón **Cambiar contraseña**, la indicación de caducidad de una hora y el destino de la web con ruta `/restablecer-contrasena`, `token_hash` no vacío y `type=recovery`. Registrar hora de petición y recepción, sin dirección del buzón, token, contraseña ni URL completa.
4. Con T04-2 y T04-3 disponibles, QA valida el cambio de contraseña y los restantes CA de US-04. Para CA11, probar enlaces distintos a los 59 y 61 minutos: el primero funciona y el segundo devuelve `ENLACE_INVALIDO`. No solicitar un nuevo enlace para una cuenta mientras se mide el anterior: solo sirve el último (CA13). No atribuir estas comprobaciones a una inspección estática de la plantilla.
5. Adjuntar a la issue o PR la fecha, entorno, commit, valor de caducidad comprobado y resultado de recepción. La tarea requiere configuración aplicada, correo real probado, revisión ajena y fusión de su PR en `story/US-04-recuperar-contrasena-olvido`.

### Estado de la configuración

Verificado el **23/10/2026** en `sportsplace-dev`, con la sesión de Carlos:

- Plantilla **Reset password** guardada; asunto y HTML coinciden con el archivo versionado después de recargar el panel.
- **Email OTP expiration = 3600 s**, ya configurado al abrir el proveedor Email.
- **Site URL = http://localhost:5173** y SMTP personalizado habilitado con puerto **465**, conservados.

La incidencia SMTP quedó resuelta al guardar una **contraseña de aplicación de
Google** en el panel. Los intentos previos devolvían 535 (credenciales rechazadas)
y 534 (contraseña de aplicación requerida); no se publicó esa credencial.

La última solicitud, realizada el **23/10/2026 a las 22:14 (Europe/Madrid)**,
produjo un correo recibido a las **22:14** en el buzón de pruebas. La inspección
del mensaje el **24/10/2026** verificó:

- Asunto **Cambia tu contraseña de Sportsplace** y botón **Cambiar contraseña**.
- Texto **El enlace caduca en 1 hora.**
- Destino en `http://localhost:5173`, ruta `/restablecer-contrasena`, parámetro
  `token_hash` no vacío y `type=recovery`, sin registrar el token ni la URL completa.

Esta evidencia acredita la entrega real y el contenido de la plantilla de T04-1.
No se utilizó el enlace ni se cambió la contraseña de una cuenta. Los endpoints,
pantallas y casos de caducidad de 59/61 minutos requieren T04-2 y T04-3.
**Pendiente:** aprobación del último commit e integración mediante merge commit.

## Rutas privadas y confirmación del email (US-02)

El servidor tiene dos middlewares para las rutas privadas:

- `requireAuth`: exige un token válido; si no, `401 NO_AUTENTICADO`. Deja el usuario en `request.usuario`.
- `requireEmailConfirmado`: exige además `email_confirmado`; si no, `403 EMAIL_NO_CONFIRMADO`.

Cualquier ruta para publicar anuncios o hacer pedidos (sprints siguientes) tiene que usar los dos. Con **Confirm email** activado, Supabase ya impide entrar sin confirmar; el segundo middleware evita depender solo de esa opción.

## Enlace de `centros` con las cuentas

Con Supabase Auth, la cuenta vive en `auth.users` y el centro en `public.centros`. La migración `20261009120000_enlazar_centros_usuarios.sql` (US-01) añade:

```sql
ALTER TABLE public.centros
    ADD COLUMN usuario_id UUID UNIQUE REFERENCES auth.users (id) ON DELETE CASCADE;
```

- `usuario_id` enlaza cada centro con su cuenta. Admite nulos solo porque el servidor inserta el centro antes de crear la cuenta, dentro de la misma transacción. `ON DELETE CASCADE` ayuda con la supresión de datos (US-11, NFR-01).
- Las contraseñas no se guardan en `centros`: las guarda Supabase Auth.
- `email_confirmado_en` se rellena en `POST /api/auth/confirmar` con la fecha de `auth.users.email_confirmed_at`. La fuente de verdad del estado de confirmación es Supabase Auth.
- El servidor accede a `centros` con su conexión privada (`DATABASE_URL`). Las políticas RLS para el cliente no hacen falta mientras el frontend solo use nuestra API.

## Persistencia de pedidos (T32-1)

La migración [20261108090000_crear_pedidos.sql](../supabase/migrations/20261108090000_crear_pedidos.sql)
prepara `public.pedidos` según US-32, US-35 y US-40 de [#219](https://github.com/UB-ES-A4-2026/sportsplace/issues/219).

| Datos | Regla de persistencia |
|---|---|
| `id` | UUID generado, clave primaria. |
| `anuncio_id`, `comprador_centro_id`, `vendedor_centro_id` | FKs obligatorias; comprador y vendedor distintos. Las FKs conservan el comportamiento de borrado por defecto de PostgreSQL (`NO ACTION`). |
| `titulo_anuncio`, `modalidad`, `precio_unitario_centimos` | Copia al crear el pedido. Título de 5 a 80 caracteres; modalidad `venta` o `donacion`; precio de 1 a 9999999 céntimos en venta y nulo en donación. |
| `unidades`, `total_centimos` | Unidades enteras positivas. Total BIGINT igual a unidades por precio, o cero en donación. |
| `mensaje` | Opcional, hasta 500 caracteres. La API normaliza el vacío a null. |
| `estado` | `pendiente` por defecto; valores `pendiente`, `aceptado`, `rechazado`, `cancelado`, `recibido`. |
| `creado_en`, `actualizado_en` | Timestamptz obligatorios, con `now()` por defecto. La API actualiza `actualizado_en` cuando modifica el pedido. |
| `metodo_pago` | `transferencia` o `efectivo_recogida` en venta; nulo en donación. |
| `metodo_entrega`, `direccion_envio` | Método obligatorio `recogida` o `envio`. Dirección JSONB presente exactamente cuando el método es `envio`. |

El índice único parcial `pedidos_anuncio_comprador_pendiente_unico` impide dos
pendientes del mismo comprador en el mismo anuncio. T32-2 debe traducir esa
violación a `409 PEDIDO_YA_PENDIENTE`, obtener el vendedor y las copias del anuncio
desde la base de datos y validar las unidades disponibles al crear el pedido.
La inserción conserva el stock del anuncio hasta la aceptación de US-34.

La tabla tiene RLS y los permisos de `PUBLIC`, `anon` y `authenticated` revocados.
La aplicación de esta migración al Supabase compartido requiere la revisión y
coordinación del esquema. La evidencia de este primer commit corresponde a las
pruebas SQL de la migración; las rutas se incorporan en T32-2 y T32-3.

La migración [20261112130000_pedidos_pagado_recibido.sql](../supabase/migrations/20261112130000_pedidos_pagado_recibido.sql)
(T42-1) añade `pagado_en` y `recibido_en` (timestamptz nulos) con dos checks:
`pedidos_pagado_solo_venta` (`pagado_en` solo en ventas, US-80 CA8) y
`pedidos_recibido_con_fecha` (`estado <> 'recibido' OR recibido_en IS NOT NULL`,
US-42 CA13). Pruebas: [supabase/tests/pedidos_pagado_recibido.sql](../supabase/tests/pedidos_pagado_recibido.sql).

## US-45 · Valoraciones públicas de un centro (T45-1)

`GET /api/centros/:id/valoraciones?pagina=n` exige sesión y email confirmado. Cualquier centro confirmado puede consultar cualquier centro, incluido el propio.

```json
{
  "resumen": { "media": 4.3, "total": 12, "reparto": { "1": 0, "2": 0, "3": 0, "4": 8, "5": 4 } },
  "valoraciones": [{ "id": "uuid", "puntuacion": 4, "comentario": "Material en buen estado.", "rol_autor": "comprador", "centro_autor": { "id": "uuid", "nombre": "Club", "eliminado": false }, "creada_en": "2026-12-01T10:00:00+00:00", "respuesta": null }],
  "pagina": 1, "por_pagina": 10, "total": 12
}
```

La media cuenta todas las valoraciones recibidas por ese centro, en ambos papeles. Se calcula en PostgreSQL con `ROUND(AVG(puntuacion)::numeric, 1)`: 4,25 → 4,3; 4,24 → 4,2; 13/3 → 4,3; 5 → número 5 (la web muestra «5,0»). Sin valoraciones: `media: null`, total 0, las cinco cuentas a 0 y lista vacía. El resumen y la página se leen en una sentencia y conservan el mismo snapshot.

Orden: `creada_en DESC, id ASC`. Página de 10; por defecto 1. Una página fuera de rango devuelve lista vacía y el mismo resumen. Solo se aceptan dígitos, entero positivo y OFFSET representable. `eliminado` es false y `respuesta` null hasta US-11/US-46. Los comentarios se devuelven como texto plano con sus saltos de línea. Nunca se devuelven `autor_usuario_id` ni `pedido_id`.

| HTTP | code | Situación |
|---|---|---|
| 400 | DATOS_INVALIDOS | Página inválida; `details.pagina`: «La página debe ser un número mayor que 0.» |
| 401 | NO_AUTENTICADO | Sin sesión o token inválido. |
| 403 | EMAIL_NO_CONFIRMADO | Email pendiente de confirmar. |
| 404 | NO_ENCONTRADO | Centro inexistente o id no UUID. |
| 503 | BASE_DATOS_NO_DISPONIBLE | Fallo al consultar PostgreSQL. |

`GET /api/catalogo/:id` añade dentro de `centro` los campos `valoracion_media` (número o null) y `total_valoraciones` (entero). Conserva `es_favorito` de US-25. Las tarjetas de `GET /api/catalogo` no cambian.

Pruebas: `backend/test/valoraciones-centro.test.js` cubre rutas, errores, DTO y paginación. `npm --prefix backend run test:valoraciones-centro:sql` ejecuta la consulta real contra el Supabase local aislado y comprueba todos los redondeos de CA2, ambos papeles, páginas 10/2/vacía, reparto, privacidad y detalle con favoritos; está incluido en el job E2E del CI. Depende de la tabla y la migración canónica de T44-1; no añade otra versión del mismo esquema.
