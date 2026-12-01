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

**服务 → Sing-box 面板** 在 LuCI 页面内嵌打开 [MetaCubeXD](https://github.com/MetaCubeX/metacubexd)：流量曲线、内存、代理组与延迟测试、活动连接、日志、规则。面板以同源 `<iframe>` 填满内容区，侧栏和顶栏保留，浏览器地址始终是 LuCI 路由；直接访问 `/metacubexd/` 也可作为书签使用。

```sh
sh scripts/install-panel.sh            # LuCI 入口 + 同源代理 + MetaCubeXD v1.278.1
# 打开 http://<LAN IP>/cgi-bin/luci/admin/services/singbox
```

安装脚本会：

- 复制内嵌视图 `open.js`、菜单项、ACL 和 `/www/cgi-bin/sbapi`
- 下载固定版本 `v1.278.1` 的静态构建到 `/www/metacubexd/`（overlay 约 8 MB；不需要时直接删掉整个目录即可）
- 写入 `/www/metacubexd/config.js`：把界面固定指向同源代理，并把实时连接换成 HTTP 流

### 同源代理

浏览器只请求 `/cgi-bin/sbapi/*`，由 CGI 带上 `/etc/sing-box/clash.secret` 转发到 `127.0.0.1:9090`：

- **不需要额外端口转发**：只把 LuCI 的 80 端口映射出来（例如 SSH `-L 8080:192.168.8.1:80`），面板就能用
- 页面源码和 `localStorage` 里都没有 secret
- 每个请求都通过 ubus 校验 LuCI 会话；父页面在 iframe 加载前把 `sbsid` cookie（来自 `L.env.sessionid`）和 `sbproxy` 端点写进同源存储。直接打开 `/metacubexd/` 而没有会话时，会被送回 LuCI 登录页/面板
- 流量、内存、日志在 API 上是长连接；uhttpd 不能把 CGI 升级成 WebSocket。`config.js` 用等价的 HTTP 实现：日志保留一条分块流，流量/内存用 `?once=1` 单次采样轮询，连接每秒拉一次快照
- uhttpd 的 `max_requests` 实际是**全局 CGI 脚本槽**（默认 3），同一来源地址最多占一半。面板每页只留 1 条长流，避免打开 Proxies/Config 时普通 REST 请求排不到槽位；安装脚本把槽位调到 20
- 面板自带的预缓存 Service Worker 被替换为不缓存的空 worker，之前打开过旧版本的浏览器不会卡在旧界面

`config.js` 每次加载都会把 `sbproxy` 端点写回 `localStorage`，所以面板始终指向同源代理；自定义端点刷新后会失效，这是有意的。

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
