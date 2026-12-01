# Contributing

感谢你愿意改进这个项目。

## 提交前

1. 在真实设备或虚拟机上验证过改动，并在 PR 描述里写清楚**怎么验证的**
2. 不要提交任何凭据：订阅地址、节点密钥、WiFi 密码、MAC 地址、固件备份
3. 文档改动保持中文，必要时同步 `README.en.md`

## 代码风格

- Shell：`#!/bin/sh`，不依赖 bash 扩展；`set -u`；错误走 `logger -t <name>`
- 配置：优先 `uci`，不直接写 `/etc/config/*`
- JSON：2 空格缩进，字段顺序与 `config/singbox-template.json` 一致

## 提交信息

```
<area>: <what changed>

<why, and how it was verified>
```

`area` 取值：`proxy`、`network`、`wifi`、`firewall`、`docs`、`scripts`。

## 报告问题

请附上：

- 设备型号与闪存容量
- `ubus call system board` 输出（隐去序列号）
- 相关日志：`logread -e <service>`
- 已经尝试过的排查步骤

## 许可

提交即表示同意以 [MIT](LICENSE) 许可发布。
