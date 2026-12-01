# 05 · 防火墙区域与性能调优

## 让 LAN 客户端走 TUN

TUN 是一个新的网络设备，默认不在任何防火墙区域里，fw4 的 forward 策略是 drop——**路由器自己**能上网，**客户端**的转发包会被丢弃。

需要单独建一个区域：

```sh
uci set firewall.proxyzone=zone
uci set firewall.proxyzone.name='proxy'
uci set firewall.proxyzone.input='REJECT'
uci set firewall.proxyzone.output='ACCEPT'
uci set firewall.proxyzone.forward='ACCEPT'
uci add_list firewall.proxyzone.device='tun0'

uci set firewall.lan_proxy=forwarding
uci set firewall.lan_proxy.src='lan'
uci set firewall.lan_proxy.dest='proxy'
uci set firewall.proxy_lan=forwarding
uci set firewall.proxy_lan.src='proxy'
uci set firewall.proxy_lan.dest='lan'

uci commit firewall && /etc/init.d/firewall reload
```

验证：从 LAN 客户端访问一个境外站点，200 即通过。

> `device='tun0'` 在 TUN 尚未创建时 reload 可能失败，排查时先确认 `ip link show tun0`。

## watchcat：断网自愈

内置的 `restart_iface` 只接受**一个**接口名，而旅行路由器的上行可能是 `wan`、`usb` 或 `trm_wwan`。用 `run_script` 模式自己判断：

```sh
uci set watchcat.@watchcat[0].mode='run_script'
uci set watchcat.@watchcat[0].script='/usr/bin/net-recover.sh'
uci set watchcat.@watchcat[0].period='10m'
uci set watchcat.@watchcat[0].pingperiod='2m'
uci set watchcat.@watchcat[0].pinghosts='223.5.5.5 1.1.1.1'
uci set watchcat.@watchcat[0].reset_failure_timer='1'
uci commit watchcat
/etc/init.d/watchcat enable && /etc/init.d/watchcat restart
```

脚本逻辑见 `scripts/net-recover.sh`：找出承载默认路由的接口 → `ifup` 它 → 如果 `tun0` 丢了再重启 sing-box。

**不要**在无外网时启用默认的 `ping_reboot`（6 小时周期），否则会无限重启。

## 内核与 TCP

```sh
apk add kmod-tcp-bbr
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
sysctl -p /etc/sysctl.d/99-perf.conf
```

| 项 | 理由 |
|---|---|
| BBR + fq_codel | 在有丢包的移动网络/跨境链路上吞吐更稳 |
| conntrack 131072 | 2.5G 口 + 多设备时默认 31232 容易被 proxy 连接填满 |
| 16 MB 缓冲 | 跨境链路 BDP 较大，默认窗口限制速度 |

## 硬件 offload

```sh
uci set firewall.@defaults[0].flow_offloading='1'
uci set firewall.@defaults[0].flow_offloading_hw='1'
uci commit firewall && /etc/init.d/firewall reload
```

MT7981 的 PPE 硬件转发能显著降低 2.5G 下的 CPU 占用。

> SQM/QoS 与硬件 offload 冲突，二者只能选一个。旅行场景优先 offload。

## 服务取舍

| 服务 | 体积 | 说明 |
|---|---|---|
| `adblock` | ~250 KiB | DNS 层拦截，19 万域名约占 dnsmasq 16 MB 内存 |
| `nlbwmon` | 82 KiB | 按设备统计流量，DB 在 overlay，可移到 `/tmp` |
| `usteer` | 99 KiB | 双频引导，会增加少量空口扫描 |
| `ttyd` | 610 KiB | 网页终端，不需要可删 |
| `ksmbd` | 368 KiB | USB 共享，无 U 盘时可停用 |
| `usbmuxd` | 6.6 MB 虚拟内存 | 仅 iPhone 共享需要 |

## 主题与面板

Vantage 的仪表盘会周期拉数据。省电：**系统 → 外观与首页 → 低功耗模式**（对应 `uci set vantage_theme.appearance.power='low'`），轮询间隔从秒级放宽到 30 秒。

## 容量参考

| 项 | 值 |
|---|---|
| overlay | 44 MB；安装全套后约 15 MB，另装 MetaCubeXD 面板再占约 8 MB（余约 7 MB） |
| 内存 | 空载约 95 MB，sing-box + 规则集约 +25 MB |
| 最大占位 | `sing-box` 二进制 43 MB（UBIFS 压缩后约 12 MB） |
