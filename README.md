<p align="center">
  <img src="apps/extension/public/icon/128.png" width="88" alt="Icono de Estante">
</p>

<h1 align="center">Estante</h1>

<p align="center">
  Gestor de marcadores autoalojado: guarda páginas desde el navegador y ordénalas por carpetas y etiquetas.<br>
  Extensión para Chrome, Edge y Firefox, panel web y app para Android, en tu propio servidor.
</p>

<p align="center">
  <a href="https://github.com/IamYisuSB/estante/actions/workflows/release.yml"><img alt="Publicar" src="https://github.com/IamYisuSB/estante/actions/workflows/release.yml/badge.svg"></a>
  <a href="LICENSE.md"><img alt="Licencia: PolyForm Noncommercial 1.0.0" src="https://img.shields.io/badge/licencia-PolyForm%20Noncommercial-555"></a>
  <a href="https://github.com/IamYisuSB/estante/pkgs/container/estante"><img alt="Imagen Docker" src="https://img.shields.io/badge/ghcr.io-iamyisusb%2Festante-2496ED?logo=docker&logoColor=white"></a>
</p>

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white"> <img alt="React 19" src="https://img.shields.io/badge/React%2019-149ECA?logo=react&logoColor=white"> <img alt="Hono" src="https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white"> <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white"> <img alt="Drizzle ORM" src="https://img.shields.io/badge/Drizzle%20ORM-C5F74F?logo=drizzle&logoColor=black"> <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind%20CSS-06B6D4?logo=tailwindcss&logoColor=white"> <img alt="WXT" src="https://img.shields.io/badge/WXT-67A72F?logo=wxt&logoColor=white"> <img alt="Docker" src="https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white">
</p>

<p align="center">
  <img alt="Chrome" src="https://img.shields.io/badge/Chrome-4285F4?logo=googlechrome&logoColor=white"> <img alt="Edge" src="https://img.shields.io/badge/Edge-0078D7?logo=microsoftedge&logoColor=white"> <img alt="Firefox" src="https://img.shields.io/badge/Firefox-FF7139?logo=firefoxbrowser&logoColor=white"> <img alt="Android (PWA)" src="https://img.shields.io/badge/Android%20(PWA)-3DDC84?logo=android&logoColor=white">
</p>

<p align="center">
  <img src="docs/screenshots/biblioteca.png" alt="Biblioteca de Estante con carpetas, etiquetas y vista en cuadrícula">
</p>

## Qué hace

- **Guarda en un clic** desde la extensión (popup, panel lateral, clic derecho o `Alt+Shift+E`), con carpeta, etiquetas, nota y texto resaltado. Título, descripción, icono e imagen se rellenan solos.
- **Desde el móvil**: instala Estante como app en Android y guarda enlaces desde el menú *Compartir* de cualquier app (Chrome, YouTube, X, Reddit…).
- **Ordena** en colecciones y subcarpetas, con arrastrar y soltar, etiquetas sugeridas según la carpeta y archivo.
- **Encuentra** con búsqueda de texto completo y autocompletado de carpetas, etiquetas y marcadores.
- **Borra sin miedo**: papelera de 30 días, selección múltiple y deshacer.
- **Modo claro y oscuro**, en la web y en la extensión.
- **Para equipos**: cuentas con roles, invitaciones por correo, verificación en dos pasos, avisos por correo y bibliotecas privadas para cada persona.
- **Tuyo**: una imagen Docker y Postgres en tu servidor. Instalación con un comando o con Coolify.

## Capturas

| Detalle de un marcador | Modo oscuro |
|---|---|
| <img src="docs/screenshots/detalle.png" alt="Cajón de detalle con nota, etiquetas y resaltados"> | <img src="docs/screenshots/oscuro.png" alt="Vista en lista con el tema oscuro"> |

| Ajustes | Extensión: guardar | Extensión: panel lateral |
|---|---|---|
| <img src="docs/screenshots/ajustes.png" alt="Ajustes de seguridad con verificación en dos pasos"> | <img src="docs/screenshots/extension-popup.png" width="240" alt="Popup de la extensión para guardar la página"> | <img src="docs/screenshots/extension-panel.png" width="240" alt="Panel lateral de la extensión con la biblioteca"> |

## Estructura

```
apps/
  api/        Hono + Drizzle + PostgreSQL (en producción sirve también la web)
  web/        React + Vite + Tailwind + TanStack Query. También es la app de Android (PWA)
  extension/  WXT + React: popup, panel lateral y menú del clic derecho (Chrome, Edge, Firefox)
  cloud/      La misma API y web alojadas en Netlify + Supabase, para ofrecerlo a más gente (ver su README)
packages/
  shared/     Tipos y cliente de la API, comunes a la web y la extensión
```

## Instalación en tu servidor

Necesitas un servidor con Docker (y el plugin `docker compose`).

### Con el instalador (recomendado)

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/IamYisuSB/estante/main/install.sh)
```

Te pregunta el puerto y los datos de tu cuenta de administrador, genera la contraseña de la base de datos,
arranca los contenedores en `~/estante` y crea tu cuenta. Volver a ejecutarlo **actualiza** a la última versión
sin tocar tus datos.

### A mano

```bash
mkdir estante && cd estante
curl -fsSLO https://raw.githubusercontent.com/IamYisuSB/estante/main/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/IamYisuSB/estante/main/.env.example -o .env   # y edita POSTGRES_PASSWORD
docker compose up -d
docker compose exec app node dist/cli.js create-admin --email tu@correo.com --name "Tu nombre"
```

Actualizar: `docker compose pull && docker compose up -d` (las migraciones se aplican solas).

### Con Coolify

- **Docker Compose**: nuevo recurso → *Docker Compose* → pega `docker-compose.yml`, define `POSTGRES_PASSWORD`
  y quita la sección `ports` (Coolify pone el dominio y el HTTPS). Después, en la terminal del contenedor `app`:
  `node dist/cli.js create-admin --email tu@correo.com`.
- **Desde el código**: recurso *PostgreSQL* + aplicación con el **Dockerfile** de la raíz (puerto `3000`) y las
  variables `DATABASE_URL` y `NODE_ENV=production`.

### Ajustes, equipo y seguridad

Todo está en el menú de tu cuenta → **Ajustes**:

- **Perfil**: nombre y email, **descargar tus marcadores** (HTML para cualquier navegador o JSON completo) y borrar tu cuenta.
- **Seguridad**: contraseña y **verificación en dos pasos** (TOTP: Google
  Authenticator, Aegis, 1Password, Bitwarden…) con 10 códigos de recuperación. La pide también la extensión.
- **Notificaciones**: avisos por correo que cada cual enciende o apaga: inicio de sesión desde un dispositivo
  nuevo y cambios de seguridad (contraseña, correo, doble factor). Los administradores tienen además: cuentas
  nuevas, inicios de sesión del equipo y bloqueos por demasiados intentos fallidos.
- **Apariencia**: claro, oscuro o como el sistema.
- *(admin)* **General**: nombre de la instancia, dirección pública (para los enlaces de los correos) y si el
  registro está abierto. `ALLOW_REGISTRATION` solo da el valor inicial; después manda lo que pongas aquí. También
  si las cuentas nuevas tienen que **confirmar su correo** antes de entrar (los administradores nunca se quedan fuera)
  y los topes de cuentas y de marcadores por cuenta.
- *(admin)* **Correo**: servidor SMTP, con botón para mandar un correo de prueba. Activa «¿Olvidaste tu
  contraseña?» y las invitaciones por correo.
- *(admin)* **Equipo**: añadir gente (con un enlace para que elija su contraseña, por correo o con contraseña), cambiar su email o su rol,
  restablecer su contraseña, quitarle el doble factor si pierde el móvil y borrar cuentas.

La primera cuenta (o la que crea el instalador) es administradora. Cada persona tiene su biblioteca privada.

¿Sin acceso de administrador?

```bash
docker compose exec app node dist/cli.js reset-password --email tu@correo.com
docker compose exec app node dist/cli.js disable-2fa --email tu@correo.com
```

### Copias de seguridad

```bash
docker compose exec -T db pg_dump -U estante estante > estante-$(date +%F).sql     # copia
docker compose exec -T db psql -U estante estante < estante-2026-01-01.sql         # restaurar (en una instalación vacía)
```

### Versiones

Cada push a `main` publica `ghcr.io/iamyisusb/estante:latest`. Al crear una etiqueta `vX.Y.Z` se publica además
`:X.Y.Z` y se adjuntan los zip de la extensión a la versión de GitHub
([.github/workflows/release.yml](.github/workflows/release.yml)).

## App para Android

La web de Estante se instala como app en Android (es una PWA: no se descarga de ninguna tienda) y aparece en el
menú **Compartir** del sistema, así guardas enlaces desde cualquier app.

**Requisito:** tu Estante tiene que ir por **HTTPS** (p. ej. `https://estante.tudominio.com`). Coolify, Caddy o
Nginx Proxy Manager te lo ponen. Con una IP o `http://` el navegador no deja instalarla.

Instalar:

1. Abre la dirección de tu Estante en **Chrome** para Android y entra con tu cuenta.
2. Menú **⋮** → **Instalar app** (o *Añadir a pantalla de inicio* → *Instalar*).
3. Ya tienes el icono de Estante en el móvil. Se actualiza sola cuando actualizas el servidor.

Guardar un enlace:

1. En cualquier app, **Compartir** → **Estante**.
2. Elige carpeta, etiquetas y nota (recuerda la última carpeta usada) → **Guardar**.
3. Pulsa atrás para volver a la app de la que venías. Si el enlace ya estaba guardado, te lo dice y te deja abrirlo.

Si mantienes pulsado el icono aparece el atajo **Guardar enlace**, para pegar una dirección a mano. Dentro de la
app tienes la biblioteca completa: carpetas (botón ☰), búsqueda, etiquetas, detalle, ajustes y equipo.

> **¿iPhone?** La web funciona en Safari y se puede añadir a la pantalla de inicio, pero iOS no deja que una web
> reciba enlaces desde *Compartir*, así que ahí Estante no aparece en ese menú.

## Desarrollo

Requisitos: Node 22+ y Docker.

```bash
npm install
npm run db:up                         # Postgres en localhost:5432 (docker-compose.dev.yml)
cp apps/api/.env.example apps/api/.env
npm run dev:api                       # http://localhost:3000 (aplica migraciones al arrancar)
npm run dev:web                       # http://localhost:5173 (redirige /api a la 3000)
```

La parte instalable (service worker) solo se activa en la build de producción: `npm run build` y
`npm start -w @estante/api`, y abre la web por HTTPS o en `http://localhost:3000`. La pantalla de compartir se
prueba sin instalar nada en `/compartir?url=https://ejemplo.com`.

Atajos de la web: `Ctrl K` / `⌘K` buscar · `N` guardar enlace · arrastra tarjetas a una carpeta
de la barra lateral para moverlas (o a «Archivo» para archivarlas).

La primera cuenta se crea con `POST /api/auth/register` (o con `node dist/cli.js create-admin`) y es
administradora. Después el registro se cierra, salvo que pongas `ALLOW_REGISTRATION=true`.

### Extensión

```bash
npm run dev:ext                       # abre un Chrome de pruebas con la extensión cargada y recarga al guardar
npm run dev:ext -- -b firefox         # lo mismo en Firefox
npm run build:ext                     # genera apps/extension/.output/estante-<versión>-{chrome,firefox}.zip
```

Al abrirla por primera vez pide el **servidor** (p. ej. `https://estante.tudominio.com`), email y contraseña.
El servidor por defecto sale de `apps/extension/.env` (`WXT_SERVER_URL`).

- **Popup** (icono o `Alt+Shift+S`): guarda la pestaña actual con carpeta, etiquetas, nota y el texto
  seleccionado como resaltado. Si ya estaba guardada, permite editarla.
- **Panel lateral** (botón del popup o `Alt+Shift+E`): la biblioteca por carpeta, con búsqueda y etiquetas.
- **Clic derecho**: «Guardar página», «Guardar enlace» y «Guardar resaltado en Estante».
- El icono muestra **✓** cuando la página actual ya está en tu estante. Lo comprueba en tu navegador, con una lista de
  huellas de lo guardado: las direcciones de las demás páginas que visitas no se mandan al servidor.

Instalar para uso diario (descargas en [Releases](https://github.com/IamYisuSB/estante/releases/latest)):

- **Firefox**: descarga `estante-<versión>-firefox.xpi` (firmado por Mozilla) y arrástralo a Firefox.
- **Chrome / Edge**: descarga y descomprime `estante-<versión>-chrome.zip` → `chrome://extensions`
  (o `edge://extensions`) → activar *Modo desarrollador* → *Cargar descomprimida* → la carpeta descomprimida.
  Si la compilas tú: carpeta `apps/extension/.output/chrome-mv3`.
- **Firefox compilada por ti**: las extensiones sin firmar se borran al cerrar el navegador. Sube el zip de Firefox a
  [addons.mozilla.org](https://addons.mozilla.org/developers/) como **«On your own» (unlisted)**: Mozilla
  la firma gratis, no aparece en la tienda y te da un `.xpi` instalable.

### Cambiar el esquema de la base de datos

1. Editar [apps/api/src/db/schema.ts](apps/api/src/db/schema.ts)
2. `npm run db:generate -w @estante/api` → crea un SQL nuevo en `apps/api/drizzle/`
3. Se aplica solo al arrancar la API.

## API

Autenticación: cookie `estante_session` (web) o `Authorization: Bearer <token>` (extensión).
Los errores siempre son `{ "error": "mensaje" }`.

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/api/auth/status` | `{ registrationOpen }` |
| POST | `/api/auth/register` | `{ email, name, password }` → `{ user, token }` |
| POST | `/api/auth/login` | `{ email, password, code? }` → `{ user, token }`. Con doble factor y sin `code`: 401 `{ twoFactor: true }` (máx. 10 fallos / 15 min) |
| POST | `/api/auth/logout` | Cierra la sesión actual |
| GET | `/api/auth/me` | Usuario actual (`role`: `admin` o `member`) |
| GET | `/api/auth/me/usage` | `{ used, limits }`: marcadores, carpetas y resaltados. `limits` es null si no hay topes |
| PATCH | `/api/auth/me` | `{ name?, email?, currentPassword?, newPassword? }`. Email y contraseña piden la actual |
| POST | `/api/auth/me/delete` | `{ password, code? }` borra la propia cuenta y su biblioteca (el único admin no puede) |
| GET | `/api/auth/2fa` | `{ enabled, recoveryCodesLeft }` |
| POST | `/api/auth/2fa/setup` | `{ password }` → `{ secret, uri, qr }` (QR en SVG) |
| POST | `/api/auth/2fa/enable` | `{ code }` → `{ recoveryCodes }` |
| POST | `/api/auth/2fa/disable` | `{ password, code }` |
| POST | `/api/auth/2fa/recovery-codes` | `{ password }` → códigos nuevos |
| POST | `/api/auth/forgot` | `{ email }` → manda un enlace (requiere correo configurado) |
| GET/POST | `/api/auth/reset/:token`, `/api/auth/reset` | Comprobar el enlace / `{ token, password }` |
| POST | `/api/auth/verify` | `{ token }` confirma el correo. Sin confirmar, el login responde 403 `{ emailUnverified: true }` |
| POST | `/api/auth/verify/resend` | `{ email, password }` vuelve a mandar el enlace |
| GET/PATCH | `/api/auth/notifications` | Avisos por correo: `{ newLogin, security, adminLogin?, adminNewMember?, adminLoginBlocked? }` |
| GET | `/api/admin/users` | *(admin)* Cuentas con su número de marcadores |
| POST | `/api/admin/users` | *(admin)* `{ email, name, role }` más `password`, `invite: true` (correo) o `link: true` (devuelve `linkToken`; el enlace es `/?reset=<linkToken>`) |
| POST | `/api/admin/users/:id/password-link` | *(admin)* `{ linkToken }` para elegir contraseña nueva (24 h) |
| PATCH | `/api/admin/users/:id` | *(admin)* `{ name?, email?, role?, password? }`. Siempre queda al menos un admin |
| DELETE | `/api/admin/users/:id/2fa` | *(admin)* Quita el doble factor de esa cuenta |
| POST | `/api/admin/users/:id/verify`, `/api/admin/users/:id/verification-email` | *(admin)* Dar el correo por confirmado / reenviar el enlace |
| GET/PATCH | `/api/admin/settings` | *(admin)* `{ instanceName, publicUrl, registrationOpen, requireEmailVerification, maxUsers, maxBookmarksPerUser, smtp }` |
| POST | `/api/admin/settings/test-email` | *(admin)* `{ to?, smtp? }` manda un correo de prueba |
| DELETE | `/api/admin/users/:id` | *(admin)* Borra la cuenta y toda su biblioteca (no la tuya) |
| GET | `/api/folders` | Carpetas (lista plana con `parentId` y `count`) + `totals { all, unfiled, archived }` |
| POST | `/api/folders` | `{ name, parentId?, icon? }`. Sin `parentId` = colección |
| PATCH | `/api/folders/:id` | `{ name?, parentId?, icon?, position? }` (impide ciclos) |
| DELETE | `/api/folders/:id` | Borra con subcarpetas; los marcadores pasan a "Sin carpeta" |
| GET | `/api/bookmarks` | Listado con filtros (ver abajo) → `{ items, total, nextOffset }` |
| GET | `/api/bookmarks/export?format=` | Descarga toda la biblioteca: `json` o `html` |
| GET | `/api/bookmarks/saved-keys` | Huellas de las páginas guardadas (para la extensión) |
| GET | `/api/bookmarks/lookup?url=` | ¿Esta página ya está guardada? |
| POST | `/api/bookmarks` | `{ url, title?, folderId?, note?, tags?, highlights?, faviconUrl? }`. 409 si la URL ya existe |
| GET | `/api/bookmarks/:id` | Detalle con etiquetas y resaltados |
| PATCH | `/api/bookmarks/:id` | `{ url?, title?, folderId?, note?, tags?, archived? }` |
| DELETE | `/api/bookmarks/:id` | |
| POST | `/api/bookmarks/bulk` | `{ ids, action: move\|archive\|unarchive\|delete, folderId? }` |
| POST | `/api/bookmarks/:id/refresh` | Vuelve a descargar título, descripción, imagen y favicon |
| POST | `/api/bookmarks/:id/highlights` | `{ text }` |
| DELETE | `/api/highlights/:id` | |
| GET | `/api/tags?folderId=` | Etiquetas con contador (opcionalmente dentro de una carpeta) |
| PATCH | `/api/tags/:id` | `{ name }`, fusiona si ya existe otra con ese nombre |
| DELETE | `/api/tags/:id` | |

Filtros de `GET /api/bookmarks`:
`folderId` (uuid o `none`), `recursive` (por defecto `true`), `tags` (separadas por comas, deben estar todas),
`q` (busca en título, descripción, nota, URL, etiquetas y resaltados), `archived` (`false`|`true`|`all`),
`hasNote`, `hasHighlights`, `days`, `sort` (`recent`|`oldest`|`title`|`relevance`), `limit`, `offset`.

Al guardar un marcador, la API descarga en segundo plano el título, la descripción, la imagen og y el favicon.
No pide páginas de IPs privadas ni locales.

## Licencia

[PolyForm Noncommercial 1.0.0](LICENSE.md). Puedes usar, estudiar, modificar y compartir Estante gratis para
uso personal (para ti, tu familia o tus amigos) y en centros educativos, organizaciones sin ánimo de lucro y
administraciones públicas. **No está permitido el uso comercial**: venderlo, ofrecerlo como servicio de pago,
integrarlo en un producto comercial ni usarlo dentro de una empresa. Para un uso comercial, abre un *issue* y lo
hablamos.
