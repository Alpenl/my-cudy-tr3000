#!/bin/sh
# install-panel.sh — install the Sing-box LuCI panel on a running router.
#
# Run from the repository root. The panel reads the Clash API secret through
# rpcd and needs the API reachable from the LAN (see install-proxy-ui.sh).

set -eu

SRC=config/luci-app-singbox-panel
[ -d "$SRC" ] || { echo "run from the repository root" >&2; exit 1; }

mkdir -p /www/luci-static/resources/view/singbox
cp "$SRC/htdocs/luci-static/resources/view/singbox/panel.js" \
   /www/luci-static/resources/view/singbox/panel.js
cp "$SRC/root/usr/share/luci/menu.d/luci-app-singbox-panel.json" \
   /usr/share/luci/menu.d/luci-app-singbox-panel.json
cp "$SRC/root/usr/share/rpcd/acl.d/luci-app-singbox-panel.json" \
   /usr/share/rpcd/acl.d/luci-app-singbox-panel.json
cp "$SRC/root/www/cgi-bin/sbapi" /www/cgi-bin/sbapi

chmod 644 /www/luci-static/resources/view/singbox/panel.js \
          /usr/share/luci/menu.d/luci-app-singbox-panel.json \
          /usr/share/rpcd/acl.d/luci-app-singbox-panel.json
chmod 755 /www/cgi-bin/sbapi

rm -f /tmp/luci-indexcache*
/etc/init.d/rpcd restart >/dev/null 2>&1 || true
/etc/init.d/uhttpd restart >/dev/null 2>&1 || true

LAN=$(uci -q get network.lan.ipaddr | cut -d/ -f1)
echo "installed: http://${LAN:-192.168.8.1}/cgi-bin/luci/admin/services/singbox"
