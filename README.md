# Estante

Gestor de marcadores personal: extensión (Chrome, Edge, Firefox) + panel web, con una API común.

```
apps/
  api/        Hono + Drizzle + PostgreSQL (en producción sirve también la web)
  web/        React + Vite + Tailwind + TanStack Query
  extension/  (próximamente) WXT + React
packages/
  shared/     Tipos y cliente de la API, comunes a la web y la extensión
```

## Desarrollo

Requisitos: Node 22+ y Docker.

```bash
npm install
npm run db:up                         # Postgres en localhost:5432
cp apps/api/.env.example apps/api/.env
npm run dev:api                       # http://localhost:3000 (aplica migraciones al arrancar)
npm run dev:web                       # http://localhost:5173 (redirige /api a la 3000)
```

Atajos de la web: `Ctrl K` / `⌘K` buscar · `N` guardar enlace · arrastra tarjetas a una carpeta
de la barra lateral para moverlas (o a «Archivo» para archivarlas).

La primera cuenta se crea con `POST /api/auth/register`. Después el registro se cierra,
salvo que pongas `ALLOW_REGISTRATION=true`.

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
| POST | `/api/auth/login` | `{ email, password }` → `{ user, token }` (máx. 10 fallos / 15 min) |
| POST | `/api/auth/logout` | Cierra la sesión actual |
| GET | `/api/auth/me` | Usuario actual |
| GET | `/api/folders` | Carpetas (lista plana con `parentId` y `count`) + `totals { all, unfiled, archived }` |
| POST | `/api/folders` | `{ name, parentId?, icon? }`. Sin `parentId` = colección |
| PATCH | `/api/folders/:id` | `{ name?, parentId?, icon?, position? }` (impide ciclos) |
| DELETE | `/api/folders/:id` | Borra con subcarpetas; los marcadores pasan a "Sin carpeta" |
| GET | `/api/bookmarks` | Listado con filtros (ver abajo) → `{ items, total, nextOffset }` |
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

## Despliegue (Coolify)

- Recurso **PostgreSQL** en Coolify → copiar su URL interna.
- Aplicación desde este repo con **Dockerfile** (raíz), puerto `3000`. Sirve la web y la API en el mismo dominio.
- Variables: `DATABASE_URL`, `NODE_ENV=production`.
