#!/bin/sh
# install-luci-app.sh — copy the LuCI node-switcher app onto a running router.
#
# Run from the repository root:  sh scripts/install-luci-app.sh
#
# The app is three files (a view, a menu entry, an ACL) and needs the Clash API
# reachable from the LAN with the shared secret from install-proxy-ui.sh.

set -eu

SRC=config/luci-app-sbnode
[ -d "$SRC" ] || { echo "run from the repository root" >&2; exit 1; }

mkdir -p /www/luci-static/resources/view/sbnode
cp "$SRC/htdocs/luci-static/resources/view/sbnode/overview.js" \
   /www/luci-static/resources/view/sbnode/overview.js
cp "$SRC/root/usr/share/luci/menu.d/luci-app-sbnode.json" \
   /usr/share/luci/menu.d/luci-app-sbnode.json
cp "$SRC/root/usr/share/rpcd/acl.d/luci-app-sbnode.json" \
   /usr/share/rpcd/acl.d/luci-app-sbnode.json

chmod 644 /www/luci-static/resources/view/sbnode/overview.js \
          /usr/share/luci/menu.d/luci-app-sbnode.json \
          /usr/share/rpcd/acl.d/luci-app-sbnode.json

rm -f /tmp/luci-indexcache*
/etc/init.d/rpcd restart >/dev/null 2>&1 || true
/etc/init.d/uhttpd restart >/dev/null 2>&1 || true

LAN=$(uci -q get network.lan.ipaddr | cut -d/ -f1)
echo "installed: http://${LAN:-192.168.8.1}/cgi-bin/luci/admin/services/sbnode"
