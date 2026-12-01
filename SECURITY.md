# Security

## 凭据处理

本仓库刻意**不包含**任何可用凭据：

| 数据 | 存放位置 | 权限 |
|---|---|---|
| 订阅地址 | 设备 `/etc/sing-box/subscription.url` | 600 |
| 节点配置 | 设备 `/etc/sing-box/config.json` | 600 |
| WiFi 密码 | 设备 `/etc/config/wireless` | 600 |
| root 密码 | 设备 `/etc/shadow` | 600 |

`.gitignore` 已排除 `config.json`、`subscription.url`、`*.bak` 和固件备份。提交前请自行执行：

```sh
grep -rniE "token=|uuid|password|key=|([0-9a-f]{2}:){5}" . --exclude-dir=.git
```

## 暴露面

- 默认**不把 LuCI / SSH 暴露到公网**
- 远程访问推荐叠加网络（ZeroTier / Tailscale），而不是端口映射
- `sing-box` 的 Clash API 仅监听 `127.0.0.1`
- 防火墙中 `wan` 区域默认拒绝入站

## 设备加固清单

- [ ] 设置 root 密码（`passwd`）
- [ ] WiFi 使用 WPA2/WPA3，不使用开放网络
- [ ] 不需要的服务关闭：`ttyd`、`ksmbd`、`usbmuxd`
- [ ] 订阅地址与配置权限为 600
- [ ] 定期 `apk upgrade`

## 报告漏洞

请通过仓库的 **Security → Report a vulnerability** 私下提交，不要开公开 Issue。请附上复现步骤与影响范围。
