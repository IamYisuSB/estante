# Estante alojado (Netlify + Supabase)

La misma API ([apps/api](../api)) y la misma web ([apps/web](../web)), publicadas para que cualquiera se cree una
cuenta sin montar un servidor. Aquí solo está lo propio de Netlify. La versión Docker no usa nada de esta carpeta.

```
functions/api.ts          toda la API en una función (/api/*)
functions/maintenance.ts  limpieza diaria (y evita que Supabase pause el proyecto por falta de uso)
scripts/build.ts          lo que ejecuta cada despliegue: migraciones, web y páginas legales
legal/                    aviso legal, privacidad, cookies y términos (BORRADORES: revísalos antes de abrir)
src/env.ts                valores por defecto de esta versión
netlify.toml              configuración del sitio
```

## 1. Supabase

1. Crea un proyecto nuevo. **Región: East US (Ohio)**: las funciones gratuitas de Netlify se ejecutan en Ohio y cada
   petición hace varias consultas; con la base de datos en Europa todo iría bastante más lento. Guarda la contraseña de
   la base de datos en tu gestor de contraseñas.
2. **Project Settings → Data API**: desactívala. Estante no la usa. (Además, cada despliegue activa RLS en todas las
   tablas, así que por ahí no se podría leer nada.)
3. **Connect → Transaction pooler** (puerto **6543**): copia esa dirección y pon tu contraseña donde dice
   `[YOUR-PASSWORD]`. Es la `DATABASE_URL`. Si la contraseña lleva símbolos (`@`, `#`, `/`…) hay que codificarlos; lo
   más fácil es generar una solo con letras y números.

## 2. Netlify

1. **Add new project → Import an existing project** → este repositorio.
2. **Base directory**: vacío. **Package directory**: `apps/cloud`. Lo demás lo pone `netlify.toml`.
3. Variables de entorno (en la web de Netlify; las de `netlify.toml` no llegan a las funciones):

   | Variable | Qué es |
   |---|---|
   | `DATABASE_URL` | La del paso anterior. Márcala como **secreta** |
   | `ADMIN_EMAIL` | Tu correo. Solo con él se puede crear la primera cuenta, que es la de administrador |
   | `LEGAL_OWNER` | Quién responde del servicio (nombre y apellidos o empresa). Sale publicado |
   | `LEGAL_EMAIL` | Correo de contacto. Sale publicado |
   | `LEGAL_NIF` | NIF del titular. La LSSI obliga a publicarlo en el aviso legal |
   | `LEGAL_ADDRESS` | Domicilio. También lo pide la LSSI |
   | `LEGAL_PHONE` | Opcional. Teléfono de contacto. Sale publicado |
   | `LEGAL_DB_REGION` | Opcional. País de la base de datos (por defecto «Estados Unidos») |
   | `LEGAL_MAIL_PROVIDER` | Nombre del servicio de correo que uses |
   | `MAX_USERS`, `MAX_BOOKMARKS_PER_USER` | Opcionales: topes iniciales (150 y 1000). Después se cambian en Ajustes → General |

   Los `LEGAL_*` van solo aquí, nunca en el código: el repositorio es público. No los marques como secretos, porque
   Netlify para el despliegue si encuentra un secreto en las páginas publicadas. Sin nombre, correo y NIF no se generan
   las páginas legales.

   No pongas `NODE_ENV`: haría que no se instalaran las herramientas para construir la web.
4. **Deploy Previews: desactívalas.** El repositorio es público y una vista previa ejecuta código de quien la propone.
5. Pon tu dominio en **Domain management** y vuelve a desplegar, para que los correos usen esa dirección.

Las variables se leen al desplegar: si cambias una, lanza otro despliegue.

## 3. Antes de abrir el registro

Nace **cerrado**. En este orden:

1. Entra en la web y crea tu cuenta con el correo de `ADMIN_EMAIL`. Activa la verificación en dos pasos.
2. **Ajustes → Correo**: el SMTP de un proveedor (Brevo, Resend…) con tu dominio verificado. Manda el correo de prueba.
3. **Ajustes → General**: activa «confirmar su correo» y comprueba los límites.
4. Lee `/aviso-legal.html`, `/privacidad.html`, `/cookies.html` y `/terminos.html`, y que los revise alguien que sepa.
   Son borradores.
5. Deja funcionando las copias de seguridad (abajo).
6. Ahora sí: **Ajustes → General → Cualquiera puede crearse una cuenta**.
7. Pon la dirección en [apps/extension/lib/public-server.ts](../extension/lib/public-server.ts) y publica una versión
   nueva de la extensión. Sale el selector «Estante / Mi servidor» con el enlace «Crear cuenta».

## Cookies

Solo hay cookies y almacenamiento técnicos, que no necesitan permiso: por eso el aviso informa y no pregunta. **Si añades
analítica, publicidad o un vídeo incrustado, hay que cambiarlo** (`apps/web/src/components/CookieNotice.tsx`) para que
deje aceptar o rechazar, igual de fácil, antes de cargar nada.

## Copias de seguridad

El plan gratuito de Supabase no las hace. Desde tu servidor, una cada noche y 30 días guardadas. Usa la dirección del
**Session pooler** (puerto 5432):

```bash
# /opt/estante-copias/copia.sh   (chmod 700)
set -euo pipefail
cd /opt/estante-copias
. ./conexion.env      # export DB_URL='postgres://…:5432/postgres'   (chmod 600)
f="estante-$(date +%F).dump"
docker run --rm -e DB_URL postgres:17-alpine sh -c 'pg_dump -Fc -n public -n drizzle "$DB_URL"' > "$f.tmp"
mv "$f.tmp" "$f"
find . -name 'estante-*.dump' -mtime +30 -delete
```

`crontab -e` → `30 3 * * * bash /opt/estante-copias/copia.sh`. La versión de `postgres:` tiene que ser igual o mayor que
la de tu proyecto. Prueba a restaurar una antes de fiarte. Si cambias los 30 días, cámbialo también en la política.

## Límites del plan gratuito

- **Supabase**: 500 MB de base de datos y 5 GB de tráfico al mes. Cada marcador ocupa unos 2,6 KB: con los topes de
  serie (150 cuentas × 1000 marcadores) son unos 400 MB. Mira el uso en el panel antes de subirlos. Al llenarse deja de
  admitir cambios.
- **Netlify** (cuentas antiguas): 100 GB de tráfico y 300 minutos de build al mes. Mira en *Usage & billing* cuántas
  llamadas a funciones te quedan. **No aceptes pasar al plan de créditos**: no se puede volver.

## Probarlo en tu equipo

```bash
export DATABASE_URL=postgres://estante:estante@localhost:5432/otra_base   # una base vacía, no la de desarrollo
CONTEXT=production npm run build -w @estante/cloud
npx netlify-cli dev --offline --filter @estante/cloud
```
