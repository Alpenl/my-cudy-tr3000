# 02 · sing-box 透明分流

## 为什么是 sing-box

官方 feed 没有 PassWall/OpenClash 这类面板，但有 `sing-box` 二进制。本项目用手写配置 + 订阅脚本，换来三件事：

- 配置可版本化、可 diff
- 每次更新都 `sing-box check` 校验，失败回滚
- 不依赖第三方源，`apk upgrade` 不会破坏它

## 结构

```
/etc/sing-box/
├── template.json        # 固定部分：inbounds / dns / route / rule_set
├── config.json          # 生成物：模板 + 从订阅提取的 outbounds（600）
├── config.json.bak      # 上一次可用配置
└── subscription.url     # 订阅地址（600，不入库）
```

`config/singbox-template.json` 里 `outbounds` 为空，由 `scripts/sub-update` 填充。

## 关键配置

| 段 | 作用 |
|---|---|
| `inbounds.tun` | `172.19.0.1/30`，`auto_route` + `strict_route` + `gvisor` 栈 |
| `inbounds.mixed` | `127.0.0.1:7890`，仅本机，便于调试 |
| `dns.servers.local` | `223.5.5.5`，UDP 直连 |
| `dns.servers.remote` | `1.1.1.1` DoH，`detour: proxy` |
| `route.rules` | sniff → hijack-dns → 私网直连 → geoip-cn → geosite-cn → 其余代理 |
| `route.rule_set` | `SagerNet/sing-geosite`、`SagerNet/sing-geoip` 的 `.srs`，每日更新 |

## 与 dnsmasq 的配合

局域网客户端仍然把 `192.168.8.1`（或你的 LAN 地址）当 DNS。dnsmasq 把查询转发给上游 `223.5.5.5`，这个包会被 TUN 捕获，由 sing-box 按域名规则决定：

- 国内域名 → `223.5.5.5` 直连解析
- 其它域名 → DoH 经代理解析

所以**客户端不需要改 DNS**，也不会泄漏。

## 订阅更新

```sh
/usr/bin/sub-update          # 手动
```

流程：

1. `curl` 拉取订阅，`User-Agent` 设为 `sing-box/<version>`
2. `jq` 过滤掉 IPv6 节点（无 v6 上行时）
3. 与 `template.json` 合并，生成 `selector(proxy) + urltest(auto) + 节点 + direct`
4. `sing-box check` 校验
5. 有变化才替换并重启，6 秒后确认 `tun0` 存在，否则回滚

定时任务：

```cron
17 4 * * * /usr/bin/sub-update >/dev/null 2>&1
```

日志：`logread -e sub-update`。

## 关于自动选路

`urltest` **只测延迟，不测带宽**。实测同一订阅里存在延迟 300 ms、吞吐却只有 7 KB/s 的节点，被自动选中后表现为"网页能打开、视频完全跑不动"。

因此 `scripts/sub-update` 生成配置时，把自动组限制为 **hysteria2 节点**（在丢包链路上吞吐通常最好）；没有 hy2 节点时才退回全部节点。

排查吞吐问题时先量一下：

```sh
# 当前节点
curl -s http://127.0.0.1:9090/proxies/proxy | grep -o '"now": "[^"]*"'
# 10 秒实测吞吐
curl -sL -o /dev/null -m 10 -w '%{speed_download} B/s\n' \
  "https://speed.cloudflare.com/__down?bytes=50000000"
# 换一个节点再测
curl -s -X PUT -d '{"name":"MIN-Hy2"}' http://127.0.0.1:9090/proxies/proxy
```

## 自动组的优先级与回退

`urltest` 只按延迟排序，低延迟不代表高带宽。`scripts/sub-update` 因此按下面的顺序挑一组节点放进 `auto`，前一组为空就退到下一组：

| 顺序 | 条件 | 典型结果 |
|---|---|---|
| 1 | 名字以 `BWG` 开头 + `hysteria2` | `BWG-JP-Hy2` |
| 2 | 任意 `hysteria2` | 所有 hy2 节点 |
| 3 | 名字以 `BWG` 开头 | BWG 的 reality / trojan |
| 4 | 全部节点 | 兜底 |

前缀默认 `BWG`，可通过 `/etc/sing-box/prefer.txt` 改成你订阅里的关键字（一行）。

订阅更新时若某个分组消失（例如机场下架全部 hy2），下一次 `sub-update` 会自动落到下一级，不会生成空组。

除了 `auto`，还会生成第二个自动组 **`auto-all`**：包含**所有** hy2 节点（没有 hy2 时退化为全部节点）。它按延迟选，适合在首选节点变慢时一键切过去。

## 手动切换节点

```sh
sb-node            # 当前节点 / auto 实际选中 / 已保存的选择
sb-node list       # 全部节点，* 标出当前
sb-node test       # 逐个测延迟
sb-node use MIN-Hy2   # 立即切换，并写入配置，重启后保持
sb-node auto          # 回到自动组
```

`sb-node use` 会同时改写 `/etc/sing-box/selected` 和 `config.json` 里 selector 的 `default`，所以重启、断电都不会丢；下次 `sub-update` 更新节点时会校验该名字是否仍存在，不存在则回落到 `auto`。

## 图形界面

`config/luci-app-singbox-panel/` 是随本项目维护的 LuCI 面板，装完后在 **服务 → Sing-box 面板**，由主题接管样式。

```sh
sh scripts/install-panel.sh
# 打开 http://<LAN IP>/cgi-bin/luci/admin/services/singbox
```

| 标签页 | 内容 |
|---|---|
| 概览 | 上下行总量、活动连接数、当前节点（自动组会展开到实际节点）、内核版本、重启服务 |
| 节点 | 三个组（proxy / auto / auto-all），全部测速、逐节点切换 |
| 连接 | 活动连接列表（域名、链路、流量），单条关闭 / 全部关闭 |
| 规则 | 从内核拉取当前规则表 |
| 日志 | 抓取内核日志 20 秒（SSE 流） |
| 订阅 | 地址编辑（默认掩码，可显示）、立即更新、启动/停止/重启服务 |

面板不直接访问 9090：浏览器请求同源的 `/cgi-bin/sbapi/*`，由这个小 CGI 带上
secret 转发到 `127.0.0.1:9090`。所以：

- 不需要额外端口转发，通过 SSH 隧道打开 LuCI 也能用
- 页面源码里没有 secret
- CGI 校验 LuCI 会话（`sbsid` cookie，由面板从 `L.env.sessionid` 写入）

> 想要更完整的社区面板（连接详情、流量曲线、规则命中），可另装静态版 **MetaCubeXD**：
> `sh scripts/install-metacubexd.sh`，打开 `http://<LAN IP>/metacubexd/`，它和本面板可以共存。

## 修改分流规则

编辑 `template.json` 的 `route.rules`，**顺序即优先级**：

```jsonc
// 某站点强制代理（放在 geoip-cn 之前）
{"domain_suffix": ["openai.com", "chatgpt.com"], "outbound": "proxy"},

// 某站点强制直连
{"domain_suffix": [".mycompany.cn"], "outbound": "direct"},

// 某网段直连
{"ip_cidr": ["10.0.0.0/8"], "outbound": "direct"}
```

改完执行：

```sh
sing-box check -c /etc/sing-box/template.json   # 若模板含空 outbounds 会报错，属正常
/usr/bin/sub-update                              # 重新合并并重启
```

## 排障

| 现象 | 排查 |
|---|---|
| `tun0` 不存在 | `logread -e sing-box`；常见为缓存目录不存在、DNS detour 指向空 direct |
| 能 ping 不能解析 | 上游 DNS 不可达，检查 `dns.servers` |
| 站点全走直连 | 规则集未下载，检查 `rule_set` 的 URL 可达性 |
| 全部超时 | 节点不可用：`/etc/init.d/sing-box stop` 恢复直连 |
