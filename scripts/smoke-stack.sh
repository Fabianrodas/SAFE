#!/usr/bin/env bash
# PROD-14 / CI-4 — smoke del stack de producción con Docker Compose.
#
# Levanta Caddy + API + worker + migrate + PostgreSQL (bundled-db) con las
# imágenes de deploy/compose.yaml en modo production, más Mailpit (STARTTLS)
# como SMTP, y comprueba:
#   1. readiness de la API a través de Caddy (HTTPS con la CA interna de Caddy);
#   2. HTTP -> HTTPS con 308;
#   3. /metrics responde 404 desde fuera;
#   4. un registro de Empresa entrega su correo de verificación por SMTP real;
#   5. el worker sigue en pie.
# ClamAV y S3 no se levantan: la configuración los exige, pero el arranque no
# los usa y ningún paso del smoke sube archivos.
#
# Uso: scripts/smoke-stack.sh   (SAFE_SMOKE_SKIP_BUILD=1 reutiliza imágenes ya construidas)
# Todo es desechable: credenciales y certificados se generan aquí y se borran al final.
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
project="safe-smoke"
export SAFE_SMOKE_CERTS="$work/certs"
export SAFE_RELEASE="${SAFE_RELEASE:-smoke}"

compose() {
  docker compose -p "$project" \
    -f "$repo_root/deploy/compose.yaml" \
    -f "$repo_root/deploy/smoke/compose.smoke.yaml" \
    --env-file "$work/smoke.env" --profile bundled-db "$@"
}

cleanup() {
  status=$?
  if [ "$status" -ne 0 ] && [ -f "$work/smoke.env" ]; then
    echo "::group::Logs del stack (smoke fallido)"
    compose logs --no-color --tail=200 caddy migrate api worker mailpit postgres || true
    echo "::endgroup::"
  fi
  [ -f "$work/smoke.env" ] && compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT

fail() { echo "SMOKE FALLÓ: $*" >&2; exit 1; }

# --- Certificados desechables para el STARTTLS de Mailpit -----------------------
mkdir -p "$SAFE_SMOKE_CERTS"
(
  cd "$SAFE_SMOKE_CERTS"
  # Extensiones explícitas: Python 3.13 verifica con VERIFY_X509_STRICT y exige,
  # entre otras, Authority Key Identifier en el certificado del servidor.
  openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=SAFE smoke CA" \
    -addext "basicConstraints=critical,CA:TRUE" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "subjectKeyIdentifier=hash" \
    -keyout ca.key -out ca.crt >/dev/null 2>&1
  openssl req -newkey rsa:2048 -nodes -subj "/CN=mailpit" \
    -keyout mailpit.key -out mailpit.csr >/dev/null 2>&1
  printf '%s\n' "basicConstraints=critical,CA:FALSE" \
    "keyUsage=critical,digitalSignature,keyEncipherment" \
    "extendedKeyUsage=serverAuth" "subjectAltName=DNS:mailpit" \
    "subjectKeyIdentifier=hash" "authorityKeyIdentifier=keyid" > ext.cnf
  openssl x509 -req -in mailpit.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 1 \
    -extfile ext.cnf -out mailpit.crt >/dev/null 2>&1
  rm -f ca.key mailpit.csr ext.cnf ca.srl
  chmod 644 ./*
)

# --- Configuración desechable ---------------------------------------------------
db_password="$(openssl rand -hex 16)"
cat > "$work/smoke.env" <<EOF
SAFE_DOMAIN=localhost
SAFE_ACME_EMAIL=smoke@example.com
SAFE_CORS_ORIGINS=https://localhost
SAFE_DATABASE_URL=postgresql://safe_app:${db_password}@postgres:5432/safe
SAFE_POSTGRES_PASSWORD=${db_password}
SAFE_MFA_ENCRYPTION_KEY=$(openssl rand -hex 24)
SAFE_UPLOAD_S3_BUCKET=safe-smoke-sin-uso
SAFE_RELEASE=${SAFE_RELEASE}
SAFE_SMTP_HOST=mailpit
SAFE_SMTP_PORT=1025
SAFE_SMTP_SECURITY=starttls
SAFE_EMAIL_FROM=SAFE Smoke <no-reply@example.com>
EOF

# El worker no tiene healthcheck (no sirve HTTP). Algunas versiones de Compose
# (la del runner de GitHub) hacen fallar `up --wait` si un servicio no tiene
# healthcheck, así que se espera al resto y el worker se levanta aparte; el
# paso 5 comprueba que siga corriendo sin reinicios.
services=(caddy api migrate postgres mailpit)
if [ "${SAFE_SMOKE_SKIP_BUILD:-0}" != "1" ]; then
  echo "==> Construyendo imágenes safe-api y safe-web:${SAFE_RELEASE}"
  compose build api caddy
fi
echo "==> Levantando el stack"
compose up -d --no-build --wait --wait-timeout 180 "${services[@]}" \
  || fail "el stack no quedó en pie (ver logs)"
compose up -d --no-build worker || fail "el worker no arrancó (ver logs)"

curl_https() { curl -sS --cacert "$work/caddy-root.crt" --resolve localhost:443:127.0.0.1 "$@"; }

# Caddy emite el certificado de localhost con su CA interna: se confía en ella
# explícitamente en vez de usar -k.
for _ in $(seq 1 30); do
  if compose exec -T caddy cat /data/caddy/pki/authorities/local/root.crt \
    > "$work/caddy-root.crt" 2>/dev/null && [ -s "$work/caddy-root.crt" ]; then break; fi
  sleep 1
done
[ -s "$work/caddy-root.crt" ] || fail "Caddy no generó su CA interna"

echo "==> 1. Readiness a través de Caddy"
ready=""
for _ in $(seq 1 30); do
  ready="$(curl_https -f https://localhost/api/v1/health/ready 2>/dev/null || true)"
  [ -n "$ready" ] && break
  sleep 2
done
echo "$ready" | grep -q '"status":"ready"' || fail "readiness no respondió ready: ${ready:-sin respuesta}"
echo "    $ready"

echo "==> 2. HTTP redirige a HTTPS con 308"
read -r code location < <(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' http://localhost/plan)
[ "$code" = "308" ] || fail "HTTP respondió $code en vez de 308"
[ "$location" = "https://localhost/plan" ] || fail "redirección inesperada: $location"
echo "    308 -> $location"

echo "==> 3. /metrics no es público"
code="$(curl_https -o /dev/null -w '%{http_code}' https://localhost/metrics)"
[ "$code" = "404" ] || fail "/metrics respondió $code en vez de 404"
echo "    404"

echo "==> 4. Registro de Empresa entrega el correo de verificación"
docs="$(curl_https -f https://localhost/api/v1/legal/documents/current)"
ids="$(python3 -c 'import json,sys; print(json.dumps([d["id"] for d in json.load(sys.stdin)]))' <<<"$docs")"
[ "$ids" != "[]" ] || fail "no hay documentos legales vigentes"
correo="smoke-$(openssl rand -hex 4)@example.com"
# Aleatoria y desechable en cada corrida; no es un valor fijo.
password="Smoke-$(openssl rand -hex 12)-Aa1!" # pragma: allowlist secret
body="$(python3 -c 'import json,sys; print(json.dumps({"nombres":"Smoke","apellidos":"CI","correo":sys.argv[1],"password":sys.argv[2],"legal_document_ids":json.loads(sys.argv[3])}))' "$correo" "$password" "$ids")"
code="$(curl_https -o "$work/register.json" -w '%{http_code}' -X POST \
  -H 'Content-Type: application/json' -H 'Origin: https://localhost' \
  --data "$body" https://localhost/api/v1/auth/register)"
[ "$code" = "201" ] || fail "registro respondió $code: $(cat "$work/register.json")"
recibido=""
for _ in $(seq 1 30); do
  recibido="$(curl -sS "http://127.0.0.1:8025/api/v1/search?query=to:${correo}" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin).get("messages_count",0))' || true)"
  [ "${recibido:-0}" -ge 1 ] && break
  sleep 1
done
[ "${recibido:-0}" -ge 1 ] || fail "Mailpit no recibió el correo de verificación"
echo "    correo de verificación recibido por SMTP con STARTTLS"

echo "==> 5. El worker sigue en pie"
estado="$(docker inspect -f '{{.State.Status}} {{.RestartCount}}' "$(compose ps -q worker)")"
[ "$estado" = "running 0" ] || fail "worker en estado '$estado'"
echo "    running, sin reinicios"

echo "SMOKE OK (safe-api/safe-web:${SAFE_RELEASE})"
