#!/bin/sh
# install-panel.sh [metacubexd-version]
#
# Installs the LuCI "Services -> Sing-box panel" entry. The entry is a bridge
# view that plants the LuCI session cookie and opens MetaCubeXD, which talks to
# the same-origin /cgi-bin/sbapi proxy instead of the Clash API port.
#
# Run from the repository root on the router.

set -eu

SRC=config/luci-app-singbox-panel
[ -d "$SRC" ] || { echo "run from the repository root" >&2; exit 1; }

mkdir -p /www/luci-static/resources/view/singbox \
         /usr/share/luci/menu.d \
         /usr/share/rpcd/acl.d \
         /www/cgi-bin

cp "$SRC/htdocs/luci-static/resources/view/singbox/open.js" \
   /www/luci-static/resources/view/singbox/open.js
cp "$SRC/root/usr/share/luci/menu.d/luci-app-singbox-panel.json" \
   /usr/share/luci/menu.d/luci-app-singbox-panel.json
cp "$SRC/root/usr/share/rpcd/acl.d/luci-app-singbox-panel.json" \
   /usr/share/rpcd/acl.d/luci-app-singbox-panel.json
cp "$SRC/root/www/cgi-bin/sbapi" /www/cgi-bin/sbapi

chmod 644 /www/luci-static/resources/view/singbox/open.js \
          /usr/share/luci/menu.d/luci-app-singbox-panel.json \
          /usr/share/rpcd/acl.d/luci-app-singbox-panel.json
chmod 755 /www/cgi-bin/sbapi

# Drop the previous hand-written panel; MetaCubeXD replaces it.
rm -f /www/luci-static/resources/view/singbox/panel.js

sh scripts/install-metacubexd.sh "${1:-v1.278.1}"

# The dashboard keeps one live stream (logs) plus sampled traffic/memory and
# REST calls. uhttpd's max_requests is the global CGI script-slot pool (stock
# 3); the per-source share is half of it, so a couple of streams would starve
# REST requests on the Proxies/Config pages. Leave headroom; lingering streams
# take up to script_timeout (60 s) to expire.
cur=$(uci -q get uhttpd.main.max_requests)
if [ -z "$cur" ] || [ "$cur" -lt 20 ] 2>/dev/null; then
    uci set uhttpd.main.max_requests='20'
    uci commit uhttpd
fi

rm -f /tmp/luci-indexcache*
/etc/init.d/rpcd restart >/dev/null 2>&1 || true
/etc/init.d/uhttpd restart >/dev/null 2>&1 || true

LAN=$(uci -q get network.lan.ipaddr | cut -d/ -f1)
echo "installed: http://${LAN:-192.168.8.1}/cgi-bin/luci/admin/services/singbox"
