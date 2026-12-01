#!/bin/sh
# install-metacubexd.sh [version]
#
# Installs the pinned MetaCubeXD static build under /www/metacubexd/ for the
# LuCI "Services -> Sing-box panel" entry. The SPA talks to /cgi-bin/sbapi
# (the session-checked proxy from install-panel.sh), never to the Clash API
# port, so it works over the same SSH tunnel as LuCI itself.
#
# Run from the repository root on the router. Idempotent: re-running with the
# same version keeps the extracted build and only refreshes the bootstrap.

set -eu

VER="${1:-v1.278.1}"
CONFIG_REV=20261201c
DEST=/www/metacubexd
TMP=/tmp/metacubexd.tgz
SRC=config/luci-app-singbox-panel/htdocs/metacubexd

[ -f "$SRC/config.js" ] || { echo "run from the repository root" >&2; exit 1; }

LAN=$(uci -q get network.lan.ipaddr | cut -d/ -f1)
[ -n "$LAN" ] || LAN=192.168.8.1

if [ "$(cat "$DEST/.version" 2>/dev/null)" != "$VER" ]; then
    echo "downloading MetaCubeXD $VER ..."
    curl -fsSL -o "$TMP" "$URL" || { echo "download failed: $URL" >&2; exit 1; }
    rm -rf "$DEST"
    mkdir -p "$DEST"
    tar -xzf "$TMP" -C "$DEST"
    rm -f "$TMP"
    printf '%s\n' "$VER" > "$DEST/.version"
fi

# The build ships a Workbox precache worker; a cached shell would keep loading
# an outdated dashboard. Replace it with a cache-clearing stub that never
# intercepts requests, and drop the Workbox runtime.
rm -f "$DEST"/workbox-*.js
cat > "$DEST/sw.js" <<'SW'
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.clients.claim();
  })());
});
SW
chmod 644 "$DEST/sw.js"

# Endpoint pinning + HTTP streams for the live sockets + LuCI login guard.
cp "$SRC/config.js" "$DEST/config.js"
chmod 644 "$DEST/config.js"

# The shell is served with only Last-Modified/ETag, so browsers may use a
# heuristic cache. A versioned URL makes an updated bootstrap take effect
# immediately; bump CONFIG_REV whenever config.js changes.
for f in index.html 200.html; do
    [ -f "$DEST/$f" ] || continue
    sed -i "s#src=\"config.js[^\"]*\"#src=\"config.js?$CONFIG_REV\"#" "$DEST/$f"
done

echo "installed: http://${LAN}/metacubexd/ (entry: Services -> Sing-box panel)"
echo "backend  : same-origin /cgi-bin/sbapi, LuCI session required"
echo "overlay  : $(du -sk "$DEST" | cut -f1) KiB in $DEST"
