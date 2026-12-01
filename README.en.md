# My Cudy TR3000

Turn a **Cudy TR3000** into a travel router that just works: transparent proxy with China/global split routing, WiFi uplink, IPv6, and self-healing.

[中文](README.md) · [Quick start](#quick-start) · [Docs](#docs) · [Recovery](#recovery) · [FAQ](#faq)

---

## What this is

A **field-tested** OpenWrt configuration kit: from full flash backup, to TUN-based split routing, subscription automation, WiFi relay, IPv6, firewall zones and performance tuning — all reproducible.

It targets the travel-router use case: the uplink changes with every location, while devices should keep the same WiFi and the same routing policy. Prebuilt "all-in-one" images hide their changes and leave you reflashing when something breaks; here every switch is documented and reversible.

Built for people who are comfortable editing configs over SSH and want to keep their router for years.

| Item | Version |
|---|---|
| Device | Cudy TR3000 v1 (MediaTek MT7981B, 512 MB RAM, 128 MB NAND) |
| System | OpenWrt 25.12.6 (kernel 6.12, apk) |
| Proxy core | sing-box 1.13.21 (TUN + rule sets) |
| UI | Vantage theme + dashboard |

> The 256 MB flash variant is not covered here; pick the `cudy_tr3000-256mb-v1` image for that model.

## Screenshots

![Dashboard](docs/images/dashboard.png)

| Login | WiFi relay |
|---|---|
| ![Login](docs/images/login.png) | ![Travelmate](docs/images/travelmate.png) |

> Hostnames, IPs, uplink SSIDs and device names are placeholders or redacted. No credentials are stored in this repository.

## Features

- **Reversible**: dump all 6 MTD partitions before flashing; templates keep configs portable
- **Split routing**: TUN inbound, CN direct / global proxied, DNS split with no leaks
- **Subscription automation**: daily refresh, config validation, automatic rollback
- **Node control**: a LuCI panel under Services plus `sb-node` on the CLI; the choice survives reboots
- **Triple uplink**: wired WAN, USB tethering, WiFi relay — chosen by metric
- **WiFi relay**: travelmate with captive-portal detection
- **Self-healing**: watchcat bounces the failing interface instead of rebooting the router
- **IPv6**: RA + DHCPv6 + prefix delegation
- **Lightweight**: no CDNs or web fonts; theme ≈ 1.5 MB, MetaCubeXD installed on demand (≈ 8 MB overlay)

## Routing model

```mermaid
flowchart LR
  C[LAN / WiFi clients] --> T[TUN 172.19.0.1]
  T --> D{DNS query?}
  D -->|yes| S{CN domain}
  S -->|yes| L[223.5.5.5 direct]
  S -->|no| R[1.1.1.1 DoH via proxy]
  D -->|no| M{private / geoip-cn / geosite-cn}
  M -->|match| X[direct]
  M -->|miss| P[proxy -> urltest]
```

## Quick start

```sh
# 0. Backup on the old system
sh scripts/backup-mtd.sh

# 1. Flash OpenWrt 25.12.6
#    Use openwrt-25.12.6-mediatek-filogic-cudy_tr3000-v1-squashfs-sysupgrade.bin
#    Do not keep settings across major versions.

# 2. Base configuration (subnet, timezone, WiFi, firewall, sysctl)
sh config/uci-bootstrap.sh

# 3. Proxy core (see docs/02-proxy.md)
mkdir -p /etc/sing-box
cp config/singbox-template.json /etc/sing-box/template.json
echo 'https://example.com/api/v1/client/subscribe?token=YOUR_TOKEN' > /etc/sing-box/subscription.url
chmod 600 /etc/sing-box/subscription.url
cp scripts/sub-update /usr/bin/sub-update && chmod 700 /usr/bin/sub-update
/usr/bin/sub-update

# 4. Enable at boot
/etc/init.d/sing-box enable && /etc/init.d/sing-box start

# 5. Panel (optional, the router needs GitHub access)
sh scripts/install-panel.sh
```

Placeholders such as `192.168.8.1`, SSID, WiFi key and root password must be edited for your setup.

## Layout

```
.
├── README.md            Chinese (default)
├── README.en.md         English
├── docs/                step-by-step guides
├── scripts/             sub-update, net-recover, backup
└── config/              sing-box template, UCI bootstrap
```

## Privacy

No credentials live in this repository:

- The subscription URL is stored on the device at `/etc/sing-box/subscription.url` (mode 600)
- The generated `/etc/sing-box/config.json` holds node secrets (mode 600) and is git-ignored
- All MACs, IPs, passwords and node keys in docs are placeholders
- Nothing exposes LuCI or SSH to the internet; use ZeroTier/Tailscale for remote access

## Docs

| Doc | Contents |
|---|---|
| [01-flash](docs/01-flash.md) | Partition backup, sysupgrade, vendor TFTP recovery, UART rescue |
| [02-proxy](docs/02-proxy.md) | TUN inbound, DNS split, rule sets, subscription updates |
| [03-network](docs/03-network.md) | Subnet choice, cascade vs AP mode, IPv6 |
| [04-wifi](docs/04-wifi.md) | Single-radio channel limit, travelmate, DFS |
| [05-tuning](docs/05-tuning.md) | Proxy firewall zone, BBR, conntrack, offload |

## Recovery

1. **Soft brick**: power off, hold Reset while powering on, use the vendor TFTP recovery (signed images only)
2. **Bootloader damage**: requires UART and `mtk_uartboot`
3. As long as `BL2`/`FIP` are untouched, any failed sysupgrade is recoverable with step 1

## FAQ

**Why not PassWall/OpenClash?** They are not in the official feeds. This kit stays on official packages plus a self-maintained sing-box config.

**Why `192.168.8.0/24`?** Hotels, campuses and carrier hotspots commonly use `192.168.1.x`; overlapping subnets break LAN connectivity.

**Double NAT?** Cascading (upstream LAN → this WAN) costs P2P and port forwarding; browsing, proxying and overlay networks are unaffected. See [docs/03-network.md](docs/03-network.md).

**All nodes down?** `/etc/init.d/sing-box stop` restores direct access; failed subscription updates roll back automatically.

## License

[MIT](LICENSE)
