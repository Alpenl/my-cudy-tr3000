#!/bin/sh
# net-recover.sh — watchcat run_script hook.
#
# Finds the interface currently carrying the default route and bounces it.
# Unlike watchcat's built-in restart_iface (single interface name), this
# handles wired WAN, USB tethering and WiFi relay with one config.

IF=$(ip route show default 2>/dev/null | awk '{print $5}' | head -n 1)
logger -t net-recover "uplink down, restarting interface: ${IF:-none}"

case "$IF" in
    usb0|usb*)  ifup usb ;;
    eth0|eth*)  ifup wan ;;
    *)
        # Unknown: try both, one is harmless if absent.
        ifup wan 2>/dev/null
        ifup usb 2>/dev/null
        ;;
esac

sleep 3

# If the tunnel lost its route after the bounce, restart the proxy core too.
ip link show tun0 >/dev/null 2>&1 || /etc/init.d/sing-box restart >/dev/null 2>&1
