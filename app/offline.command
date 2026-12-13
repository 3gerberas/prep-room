#!/bin/bash
# Builds the app and serves it on this Mac at http://127.0.0.1:5180 (another port: start it with GRE_PORT=<port>).
# It also serves it over https on the home Wi-Fi, for an iPhone (port 5443). It is off by default (PHONE=1 here, or starting it with GRE_PHONE=1, turns it on).
PHONE="${GRE_PHONE:-0}"
set -e
cd "$(dirname "$0")"
. scripts/use-node.sh
export npm_config_cache="$PWD/.npm-cache"
if [ ! -d node_modules ]; then npm ci; fi
npm run build

# The iPhone's server: a private certificate authority made once (the iPhone trusts it, the Mac keeps the key), and a server
# certificate renewed on every start so it lists today's name and address.
phone_certificates() {
  mkdir -p "$CERT"
  if [ ! -f "$CERT/ca.pem" ]; then
    printf '[req]\ndistinguished_name = dn\nx509_extensions = v3\nprompt = no\n[dn]\nCN = GRE Studio Local CA\n[v3]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n' > "$CERT/ca.cnf"
    openssl genrsa -out "$CERT/ca.key" 2048 2>/dev/null
    openssl req -x509 -new -key "$CERT/ca.key" -sha256 -days 3650 -config "$CERT/ca.cnf" -out "$CERT/ca.pem"
    cp "$CERT/ca.pem" "$CERT/GRE-Studio-Local-CA.crt"
    echo "Made the local certificate authority. AirDrop $CERT/GRE-Studio-Local-CA.crt to the iPhone and trust it."
    open -R "$CERT/GRE-Studio-Local-CA.crt" || true
  fi
  [ -f "$CERT/server.key" ] || openssl genrsa -out "$CERT/server.key" 2048 2>/dev/null
  printf '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = GRE Studio\n[v3]\nbasicConstraints = CA:FALSE\nkeyUsage = digitalSignature,keyEncipherment\nextendedKeyUsage = serverAuth\nsubjectAltName = @alt\n[alt]\nDNS.1 = %s\nDNS.2 = localhost\nIP.1 = 127.0.0.1\n%s' \
    "$NAME" "${IP:+IP.2 = $IP}" > "$CERT/server.cnf"
  openssl req -new -key "$CERT/server.key" -config "$CERT/server.cnf" -out "$CERT/server.csr"
  openssl x509 -req -in "$CERT/server.csr" -CA "$CERT/ca.pem" -CAkey "$CERT/ca.key" -CAcreateserial \
    -out "$CERT/server.pem" -days 800 -sha256 -extfile "$CERT/server.cnf" -extensions v3 2>/dev/null
}

if [ "$PHONE" = "1" ]; then
  PORT="${GRE_PHONE_PORT:-5443}" CERT="${GRE_PHONE_CERT_DIR:-$PWD/.phone-cert}"
  NAME="$(scutil --get LocalHostName 2>/dev/null || hostname -s).local"
  IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
  phone_certificates
  GRE_PHONE_CERT="$CERT" node node_modules/vite/bin/vite.js preview --host 0.0.0.0 --port "$PORT" --strictPort &
  PHONE_PID=$!
  trap 'kill "$PHONE_PID" 2>/dev/null || true' EXIT   # Control-C or closing the window stops the iPhone's server too
  trap 'exit 130' INT TERM HUP
  echo
  echo "On the iPhone (same Wi-Fi), open in Safari:  https://$NAME:$PORT"
  [ -n "$IP" ] && echo "If that name does not open, use:             https://$IP:$PORT"
  echo "Devices on this Wi-Fi can reach the app while this window is open."
  echo
fi
npm run preview
