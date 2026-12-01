#!/bin/sh
# install-proxy-ui.sh [page.html]
#
# Installs the small node-switching page under /www/proxy/ and exposes the
# Clash API on the LAN with a random secret.
#
# The API reveals node credentials to anything that can reach port 9090, so it
# is protected by a bearer token and only reachable from the LAN: the wan
# firewall zone rejects inbound traffic by default.

set -eu

HTML="${1:-/tmp/proxy-ui.html}"
SECRET_FILE=/etc/sing-box/clash.secret
TPL=/etc/sing-box/template.json
CFG=/etc/sing-box/config.json

[ -r "$HTML" ] || { echo "page source not found: $HTML" >&2; exit 1; }

if [ -s "$SECRET_FILE" ]; then
    SECRET=$(cat "$SECRET_FILE")
else
    SECRET=$(head -c 32 /dev/urandom | sha256sum | cut -c1-32)
    printf '%s' "$SECRET" > "$SECRET_FILE"
    chmod 600 "$SECRET_FILE"
fi

mkdir -p /www/proxy
sed "s/__SECRET__/$SECRET/" "$HTML" > /www/proxy/index.html
chmod 644 /www/proxy/index.html

for f in "$TPL" "$CFG"; do
    [ -f "$f" ] || continue
    jq --arg s "$SECRET" '
        if .experimental.clash_api then
            .experimental.clash_api.external_controller = "0.0.0.0:9090"
            | .experimental.clash_api.secret = $s
        else . end' "$f" > "$f.tmp"
    mv "$f.tmp" "$f"
    chmod 600 "$f"
done

/etc/init.d/sing-box restart
sleep 3

LAN=$(uci -q get network.lan.ipaddr | cut -d/ -f1)
echo "installed: http://${LAN:-192.168.8.1}/proxy/"
