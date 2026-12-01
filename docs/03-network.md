# 03 · 网段、上行与 IPv6

## 网段规划

默认使用 **`192.168.8.0/24`** 作为 LAN，原因很实际：酒店、校园网、运营商热点大量使用 `192.168.1.0/24`。一旦上行与本机 LAN 同网段：

- ARP 表出现两条同子网路由，回包走出错误的接口
- LAN 侧看起来"插着线但 192.168.1.1 完全不响应"
- DHCP 服务随之失效

换到 `192.168.8.0/24` 后冲突概率大幅下降。

修改方法：

```sh
uci set network.lan.ipaddr='192.168.8.1/24'
uci commit network && /etc/init.d/network reload
```

> 改完所有客户端需要重新获取地址，静态 IP 设备需手动调整。

## 三种上行

| 接口 | 介质 | 典型来源 | 默认 metric |
|---|---|---|---|
| `wan` | 2.5G 网口 `eth0` | 光猫 / 主路由 | 0 |
| `usb` | USB 共享 | 手机 RNDIS / 4G 网卡 | 10 |
| `trm_wwan` | WiFi 中继 | travelmate 连接的热点 | 100 |

metric 越小优先级越高。三者都在防火墙 `wan` 区域，桥接和 NAT 规则一致。

## 级联：主路由 LAN → 本机 WAN

```mermaid
flowchart LR
  A[主路由] -->|LAN → WAN| B[本机]
  B --> C[设备 192.168.8.x]
```

- 两个 DHCP 服务器在不同广播域，**不会冲突**
- 代价是双 NAT：内网可访问外网，外网访问不到内网
- 只有上行与本机 LAN 同网段时才冲突

## AP 模式：主路由 LAN → 本机 LAN

想要"同一个局域网、无缝漫游"时使用：

```sh
uci set network.lan.proto='static'
uci set network.lan.ipaddr='192.168.110.50/24'   # 主网段内的空闲地址
uci set network.lan.gateway='192.168.110.1'
uci -q delete network.lan.dns
uci add_list network.lan.dns='192.168.110.1'
uci set dhcp.lan.ignore='1'                       # 关闭本机 DHCP
uci commit network && uci commit dhcp
/etc/init.d/network reload
```

此时本机的代理和防火墙策略会对整个主网络生效，需要确认这是想要的效果。

## IPv6

OpenWrt 默认已包含 `odhcp6c`（客户端）和 `odhcpd`（服务端）。本项目只做显式声明：

```sh
# WAN / USB / WiFi 中继的 v6 客户端
uci set network.wan6=interface
uci set network.wan6.device='eth0'
uci set network.wan6.proto='dhcpv6'
uci set network.wan6.reqaddress='try'
uci set network.wan6.reqprefix='auto'
uci commit network
```

LAN 侧：

```sh
uci set network.lan.ip6assign='60'      # 从上游委派的前缀中切 /60
uci set dhcp.lan.dhcpv6='server'
uci set dhcp.lan.ra='server'
uci set dhcp.lan.ra_slaac='1'
uci set dhcp.lan.ra_flags='managed-config' 'other-config'
```

验证：

```sh
ip -6 addr show br-lan scope global     # 有 ULA 说明 RA 正常
cat /tmp/hosts/odhcpd                   # 已分配的前缀
```

上游只给 IPv6 但没有前缀委派（PD）时，LAN 只能拿到 ULA；需要中继模式或 NAT66，本项目未启用。

> 手机 USB 共享通常只有 IPv4，此时 `usb6` 不会拿到地址，属正常现象。
