#!/bin/sh
# uci-bootstrap.sh — base configuration for a travel router.
#
# Run ON the router after a fresh OpenWrt install (25.12+).
# Everything here is idempotent: safe to re-run.
#
# Edit the variables below before running.

set -eu

HOSTNAME='TR3000'
LAN_IP='192.168.8.1/24'
SSID='TR3000'
WIFI_KEY='CHANGE_ME_8PLUS'        # WPA2/WPA3 needs >= 8 characters
TZ_OFFSET='CST-8'
TZ_ZONE='Asia/Shanghai'
NTP_SERVERS='ntp.aliyun.com ntp1.aliyun.com'
PROXY_ZONE_DEVICE='tun0'

# Optional: install the package set used by this kit (needs internet).
INSTALL_PACKAGES=1

log() { echo "== $*"; }

log "system identity"
uci set system.@system[0].hostname="$HOSTNAME"
uci set system.@system[0].timezone="$TZ_OFFSET"
uci set system.@system[0].zonename="$TZ_ZONE"
uci set system.ntp.enabled='1'
uci set system.ntp.server="$NTP_SERVERS"
uci commit system

log "LAN subnet $LAN_IP"
uci set network.lan.ipaddr="$LAN_IP"
uci set network.lan.proto='static'
uci set network.lan.ip6assign='60'
uci commit network

log "WiFi AP (2.4G + 5G, WPA2/WPA3 mixed)"
for r in radio0 radio1; do
    uci set wireless.$r.disabled='0'
    uci set wireless.$r.country='CN'
done
for i in default_radio0 default_radio1; do
    uci set wireless.$i.ssid="$SSID"
    uci set wireless.$i.encryption='sae-mixed'
    uci set wireless.$i.key="$WIFI_KEY"
    uci set wireless.$i.disabled='0'
done
uci commit wireless

log "IPv6 client on WAN"
uci set network.wan6=interface
uci set network.wan6.device='eth0'
uci set network.wan6.proto='dhcpv6'
uci set network.wan6.reqaddress='try'
uci set network.wan6.reqprefix='auto'
uci commit network

log "firewall zone for TUN ($PROXY_ZONE_DEVICE)"
uci -q delete firewall.proxyzone
uci set firewall.proxyzone=zone
uci set firewall.proxyzone.name='proxy'
uci set firewall.proxyzone.input='REJECT'
uci set firewall.proxyzone.output='ACCEPT'
uci set firewall.proxyzone.forward='ACCEPT'
uci add_list firewall.proxyzone.device="$PROXY_ZONE_DEVICE"
uci -q delete firewall.lan_proxy
uci set firewall.lan_proxy=forwarding
uci set firewall.lan_proxy.src='lan'
uci set firewall.lan_proxy.dest='proxy'
uci -q delete firewall.proxy_lan
uci set firewall.proxy_lan=forwarding
uci set firewall.proxy_lan.src='proxy'
uci set firewall.proxy_lan.dest='lan'
uci commit firewall

log "hardware offload"
uci set firewall.@defaults[0].flow_offloading='1'
uci set firewall.@defaults[0].flow_offloading_hw='1'
uci commit firewall

log "watchcat (10m outage -> bounce the uplink, never reboot)"
uci set watchcat.@watchcat[0].mode='run_script'
uci set watchcat.@watchcat[0].script='/usr/bin/net-recover.sh'
uci set watchcat.@watchcat[0].period='10m'
uci set watchcat.@watchcat[0].pingperiod='2m'
uci set watchcat.@watchcat[0].pinghosts='223.5.5.5 1.1.1.1'
uci set watchcat.@watchcat[0].reset_failure_timer='1'
uci commit watchcat

log "kernel / TCP tuning"
cat > /etc/sysctl.d/99-perf.conf <<'EOF'
net.core.default_qdisc=fq_codel
net.ipv4.tcp_congestion_control=bbr
net.ipv4.tcp_fastopen=3
net.ipv4.tcp_tw_reuse=1
net.ipv4.tcp_fin_timeout=15
net.netfilter.nf_conntrack_max=131072
net.core.rmem_max=16777216
net.core.wmem_max=16777216
net.ipv4.tcp_rmem=4096 131072 16777216
net.ipv4.tcp_wmem=4096 65536 16777216
EOF
echo tcp_bbr > /etc/modules.d/99-tcp-bbr

if [ "$INSTALL_PACKAGES" = "1" ]; then
    log "packages"
    apk update
    apk add --no-progress \
        kmod-tcp-bbr kmod-wireguard wireguard-tools luci-proto-wireguard \
        luci-app-nlbwmon nlbwmon luci-app-usteer usteer \
        luci-app-adblock adblock \
        kmod-usb-storage block-mount kmod-fs-ext4 kmod-fs-vfat kmod-fs-exfat e2fsprogs \
        kmod-usb-net kmod-usb-net-rndis kmod-usb-net-cdc-ether usb-modeswitch \
        watchcat luci-app-watchcat travelmate luci-app-travelmate
fi

log "apply"
/etc/init.d/network reload
/etc/init.d/firewall reload
/etc/init.d/dnsmasq restart
/etc/init.d/system reload
wifi reload || true
sysctl -p /etc/sysctl.d/99-perf.conf >/dev/null

cat <<EOF

Done. Next:

  1. Set the root password:            passwd
  2. Install the proxy core:           apk add sing-box
  3. Deploy the routing template:      see docs/02-proxy.md
  4. LuCI is at                         http://${LAN_IP%/*}/

NOTE: the LAN changed, reconnect your devices.
EOF
