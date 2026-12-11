#!/usr/bin/env bash
# Instalador de Estante: descarga docker-compose.yml, genera la configuración,
# arranca los contenedores y crea la cuenta de administrador.
#
#   bash <(curl -fsSL https://raw.githubusercontent.com/IamYisuSB/estante/main/install.sh)
#
# Variables opcionales: ESTANTE_DIR (carpeta, por defecto ~/estante), ESTANTE_REPO (IamYisuSB/estante),
# ESTANTE_BRANCH (main).
set -euo pipefail

REPO="${ESTANTE_REPO:-IamYisuSB/estante}"
BRANCH="${ESTANTE_BRANCH:-main}"
DIR="${ESTANTE_DIR:-$HOME/estante}"
RAW="https://raw.githubusercontent.com/$REPO/$BRANCH"

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
info() { printf '  %s\n' "$*"; }
die() { printf '\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }

# Las preguntas se leen del terminal aunque el script llegue por una tubería.
ask() { # ask VAR "Pregunta" [valor por defecto]
  local answer
  read -r -p "  $2${3:+ [$3]}: " answer </dev/tty || true
  printf -v "$1" '%s' "${answer:-${3:-}}"
}
ask_secret() {
  local answer
  read -r -s -p "  $2: " answer </dev/tty || true
  echo >/dev/tty
  printf -v "$1" '%s' "$answer"
}
random() { # cadena aleatoria de 32 caracteres
  if command -v openssl >/dev/null; then openssl rand -hex 16
  else LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32; fi
}

bold "Estante · instalador"

command -v docker >/dev/null || die "No encuentro Docker. Instálalo antes: https://docs.docker.com/engine/install/"
docker compose version >/dev/null 2>&1 || die "Falta el plugin «docker compose» (Docker Compose v2)."
docker info >/dev/null 2>&1 || die "No puedo hablar con Docker. ¿Está arrancado? ¿Necesitas sudo o estar en el grupo docker?"
command -v curl >/dev/null || die "Falta curl."

mkdir -p "$DIR"
cd "$DIR"

# ── ¿Ya instalado? Entonces actualizar ──────────────────────────────────────
if [[ -f .env && -f docker-compose.yml ]]; then
  bold "Ya hay una instalación en $DIR"
  ask UPDATE "¿Actualizar a la última versión? (s/n)" "s"
  [[ "$UPDATE" =~ ^[sSyY] ]] || exit 0
  curl -fsSL "$RAW/docker-compose.yml" -o docker-compose.yml
  docker compose pull
  docker compose up -d
  bold "Actualizado. Tus datos siguen intactos."
  exit 0
fi

# ── Preguntas ───────────────────────────────────────────────────────────────
echo
bold "Servidor"
ask PORT "Puerto donde publicar Estante" "3000"
[[ "$PORT" =~ ^[0-9]+$ ]] || die "El puerto tiene que ser un número."

echo
bold "Cuenta de administrador"
ask ADMIN_NAME "Tu nombre"
[[ -n "$ADMIN_NAME" ]] || die "El nombre no puede estar vacío."
ask ADMIN_EMAIL "Email"
[[ "$ADMIN_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+$ ]] || die "Ese email no parece válido."
while true; do
  ask_secret ADMIN_PASSWORD "Contraseña (mín. 8 caracteres)"
  if (( ${#ADMIN_PASSWORD} < 8 )); then info "Demasiado corta."; continue; fi
  ask_secret ADMIN_PASSWORD2 "Repite la contraseña"
  [[ "$ADMIN_PASSWORD" == "$ADMIN_PASSWORD2" ]] && break
  info "No coinciden, prueba otra vez."
done

echo
ask OPEN "¿Permitir que cualquiera se registre? Si dices que no, tú añades a la gente desde Equipo (s/n)" "n"
[[ "$OPEN" =~ ^[sSyY] ]] && ALLOW=true || ALLOW=false

# ── Configuración ───────────────────────────────────────────────────────────
echo
bold "Descargando y configurando en $DIR"
curl -fsSL "$RAW/docker-compose.yml" -o docker-compose.yml
umask 077
cat > .env <<ENV
POSTGRES_PASSWORD=$(random)
PORT=$PORT
ALLOW_REGISTRATION=$ALLOW
ENV
info ".env creado (solo legible por ti)."

# ── Arranque ────────────────────────────────────────────────────────────────
bold "Arrancando contenedores (la primera vez tarda un poco)…"
docker compose pull
docker compose up -d

printf '  Esperando a que Estante responda'
for _ in $(seq 1 60); do
  if docker compose exec -T app wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1; then ok=1; break; fi
  printf '.'; sleep 2
done
echo
[[ "${ok:-}" == 1 ]] || die "Estante no ha arrancado. Mira los registros con: cd $DIR && docker compose logs app"

printf '%s\n' "$ADMIN_PASSWORD" | docker compose exec -T app node dist/cli.js create-admin \
  --email "$ADMIN_EMAIL" --name "$ADMIN_NAME"
unset ADMIN_PASSWORD ADMIN_PASSWORD2

# ── Listo ───────────────────────────────────────────────────────────────────
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
echo
bold "¡Listo!"
info "Abre http://${IP:-localhost}:$PORT y entra con $ADMIN_EMAIL."
info "Para usarlo desde fuera, ponlo detrás de HTTPS (Caddy, Nginx Proxy Manager, Coolify…)."
info "Añade a tu equipo desde el menú de tu cuenta → Equipo."
echo
info "Comandos útiles (dentro de $DIR):"
info "  docker compose logs -f app        ver registros"
info "  bash <(curl -fsSL $RAW/install.sh)  actualizar"
info "  docker compose exec app node dist/cli.js reset-password --email <email>"
