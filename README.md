# My Cudy TR3000

把一台 **Cudy TR3000** 打磨成能出差、能分流、能自愈的旅行路由器。

[English](README.en.md) · [快速开始](#快速开始) · [文档](#文档) · [恢复](#救砖与恢复) · [FAQ](#faq)

---

## 这是什么

一份**经过实机验证**的 OpenWrt 配置套件：从刷机备份，到透明代理分流、WiFi 中继、IPv6、防火墙与性能调优，全部可复现。

它解决的是"旅行路由器"这一类需求：换一个地方就要换一个上行网络，同时希望所有设备无感地继续使用同一套 WiFi、同一套分流策略。市面上的一键固件往往打包了一堆不可见改动，出问题只能重刷；这里的每个开关都写在文档里，随时能改回去。

不是"一键脚本"，而是**可读、可改、可回滚**的配置集合——每一处改动都能在文档里找到原因。

适合：愿意用 SSH 改配置、希望长期维护自己路由器的人。
不适合：想插上就用、不接受命令行的用户。

| 项 | 版本 |
|---|---|
| 设备 | Cudy TR3000 v1（MediaTek MT7981B，512 MB RAM，128 MB NAND） |
| 系统 | OpenWrt 25.12.6（内核 6.12，apk 包管理） |
| 代理内核 | sing-box 1.13.21（TUN + 规则集分流） |
| 界面 | Vantage 主题 + 仪表盘（中英双语） |

> 256 MB 闪存版本不适用本仓库的镜像命名，请按 `cudy_tr3000-256mb-v1` 选择固件。

## 界面

![仪表盘](docs/images/dashboard.png)

| 登录页 | WiFi 中继 |
|---|---|
| ![登录页](docs/images/login.png) | ![Travelmate](docs/images/travelmate.png) |

> 图中主机名、内外网 IP、上行 SSID 与设备名均为示意或已打码，仓库不包含真实凭据。

## 特性

- **可回滚**：刷机前导出全部 6 个 mtd 分区；配置模板单独存放，随时恢复
- **透明分流**：TUN 全局代理，国内直连、境外走节点，DNS 按域名分流，无泄漏
- **订阅自动化**：每天拉取订阅、重建节点、校验配置、失败自动回滚
- **节点可控**：**服务 → Sing-box 面板**（MetaCubeXD 静态界面）+ `sb-node` 命令行，查看流量/连接/日志，测速与切换节点，选择持久化到重启之后
- **双上行**：有线 WAN / USB 共享 / WiFi 中继三选一，按 metric 自动择优
- **WiFi 中继**：travelmate 自动连接酒店/校园网，含 Captive Portal 检测
- **自愈**：watchcat 断网检测，只重启出问题的接口，不重启整机
- **IPv6**：RA + DHCPv6 + 前缀委派，LAN 自动分配
- **轻量**：无 CDN、无外部字体；主题约 1.5 MB，MetaCubeXD 面板按需安装（overlay 约 8 MB）

## 分流架构

```mermaid
flowchart LR
  C[LAN / WiFi 客户端] --> T[TUN 172.19.0.1]
  T --> D{DNS 查询?}
  D -->|是| S{CN 域名}
  S -->|是| L[223.5.5.5 直连]
  S -->|否| R[1.1.1.1 DoH 经代理]
  D -->|否| M{私网 / geoip-cn / geosite-cn}
  M -->|命中| X[direct]
  M -->|未命中| P[proxy → urltest 自动选节点]
```

## 快速开始

```sh
# 0. 备份（在旧系统上执行，导出到 /tmp 后拷回电脑）
sh scripts/backup-mtd.sh

# 1. 刷入 OpenWrt 25.12.6
#    128MB 型号：openwrt-25.12.6-mediatek-filogic-cudy_tr3000-v1-squashfs-sysupgrade.bin
#    刷写时不要保留旧配置（跨大版本保留配置常导致 LuCI 无法启动）

# 2. 基础配置（网段、时区、WiFi、防火墙、sysctl）
sh config/uci-bootstrap.sh

# 3. 代理内核（详见 docs/02-proxy.md）
mkdir -p /etc/sing-box
cp config/singbox-template.json /etc/sing-box/template.json
echo 'https://example.com/api/v1/client/subscribe?token=YOUR_TOKEN' > /etc/sing-box/subscription.url
chmod 600 /etc/sing-box/subscription.url
cp scripts/sub-update /usr/bin/sub-update && chmod 700 /usr/bin/sub-update
/usr/bin/sub-update

# 4. 开机自启
/etc/init.d/sing-box enable && /etc/init.d/sing-box start

# 5. 面板（可选，需路由器能访问 GitHub）
sh scripts/install-panel.sh
```

配置里的 `192.168.8.1`、WiFi 名称/密码、root 密码都是占位符，按需修改。

## 目录结构

```
.
├── README.md            中文说明（默认）
├── README.en.md         English
├── docs/
│   ├── 01-flash.md      备份、刷机、救砖
│   ├── 02-proxy.md      sing-box 分流与订阅更新
│   ├── 03-network.md    网段规划、WAN/LAN/wwan、IPv6
│   ├── 04-wifi.md       AP/STA、travelmate、信道
│   └── 05-tuning.md     防火墙区域与性能调优
├── scripts/
│   ├── sub-update       订阅更新（校验 + 回滚）
│   ├── net-recover.sh   watchcat 恢复钩子
│   └── backup-mtd.sh    分区备份
└── config/
    ├── singbox-template.json  分流模板（无节点）
    └── uci-bootstrap.sh       基础配置
```

## 安全与隐私

本仓库**不包含任何凭据**：

- 订阅地址放在 `/etc/sing-box/subscription.url`（权限 600），不进入仓库
- 生成的 `/etc/sing-box/config.json` 含节点密钥，权限 600，已在 `.gitignore` 中排除
- 文档与示例中的 MAC、IP、密码、节点信息均为占位符
- 没有把 LuCI、SSH 暴露到公网；远程访问请用 ZeroTier/Tailscale 之类的叠加网络

## 文档

| 文档 | 内容 |
|---|---|
| [01-flash](docs/01-flash.md) | 备份 6 个分区、sysupgrade、原厂 TFTP 恢复、UART 救砖 |
| [02-proxy](docs/02-proxy.md) | TUN 入站、DNS 分流、规则集、订阅更新与回滚 |
| [03-network](docs/03-network.md) | 为什么用 `192.168.8.0/24`、级联与 AP 模式、IPv6 |
| [04-wifi](docs/04-wifi.md) | 单射频同信道限制、travelmate、DFS 信道 |
| [05-tuning](docs/05-tuning.md) | proxy 防火墙区域、BBR、conntrack、硬件 offload |

## 救砖与恢复

1. **软砖**（配置错误、LuCI 打不开）：断电 → 按住 Reset 上电 → 进入原厂 TFTP 恢复（只接受原厂签名固件）
2. **改坏了 bootloader**：需要 UART + `mtk_uartboot`，TR3000 的串口焊点较特殊
3. 只要没动 `BL2`/`FIP`，`sysupgrade` 失败都能通过第 1 步救回

细节见 [docs/01-flash.md](docs/01-flash.md)。

## FAQ

**为什么不用 PassWall / OpenClash？**
官方源里没有这些 LuCI 面板。为了保证可升级、可校验，本项目只用官方 feed 里的 sing-box 二进制 + 自维护配置。

**为什么 LAN 改成 192.168.8.1？**
酒店、校园网、运营商热点大量使用 `192.168.1.x`。旅行路由器的 LAN 与上行同网段会导致 ARP 混乱、LAN 假死。`192.168.8.0/24` 冲突概率低。

**双 NAT 有问题吗？**
级联（主路由 LAN → 本机 WAN）会有双 NAT，P2P 和端口映射受影响；日常上网、代理、远程叠加网络不受影响。需要同网段请改用 AP 模式，见 [docs/03-network.md](docs/03-network.md)。

**节点全挂了怎么办？**
`/etc/init.d/sing-box stop` 立即恢复直连。订阅更新失败会自动回滚到上一份可用配置。

**会不会把 WiFi 密码写进仓库？**
不会。所有示例都是占位符，真实配置只存在于设备上。

## 贡献

欢迎提 Issue / PR。改动请附带"为什么"和验证方式，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可

[MIT](LICENSE)
