#!/bin/sh
# install-metacubexd.sh [release-tag]
#
# Fetches the static MetaCubeXD build and serves it from /www/metacubexd/.
# It is a pure SPA: no daemon, no extra RAM. It talks to the Clash API that
# sing-box already exposes (see docs/02-proxy.md for the secret setup).

set -eu

VER="${1:-v1.278.1}"
URL="https://github.com/MetaCubeX/metacubexd/releases/download/${VER}/compressed-dist.tgz"
TMP=/tmp/metacubexd.tgz
DEST=/www/metacubexd

LAN=$(uci -q get network.lan.ipaddr | cut -d/ -f1)
[ -n "$LAN" ] || LAN=192.168.8.1

curl -fsSL -o "$TMP" "$URL" || { echo "download failed: $URL" >&2; exit 1; }

rm -rf "$DEST" && mkdir -p "$DEST"
tar -xzf "$TMP" -C "$DEST"
rm -f "$TMP"

cat > "$DEST/config.js" <<CONF
window.__METACUBEXD_CONFIG__ = {
  defaultBackendURL: 'http://${LAN}:9090',
  githubToken: '',
}
CONF

echo "installed: http://${LAN}/metacubexd/"
echo "backend  : http://${LAN}:9090 (secret: /etc/sing-box/clash.secret)"
