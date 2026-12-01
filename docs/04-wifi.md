# 04 · 双频、AP/STA 与 WiFi 中继

## 硬件

| 射频 | 频段 | 能力 |
|---|---|---|
| `phy0` | 2.4 GHz | 2×2，HE20/HE40 |
| `phy1` | 5 GHz | 2×2，HE80/HE160 |

`iw phy phy0 info` 显示支持 `managed`（客户端）、`AP`、`mesh`、`monitor`。

## 一个射频只能待在一个信道

驱动报告的组合约束：

```
#{ AP, mesh point } <= 16, #{ managed } <= 19, #channels <= 1, STA/AP BI must match
```

含义：同一射频上 AP 与 STA **必须同信道**。你连上酒店 5G 的 ch60，自己的 5G AP 也会跳到 ch60。

因此想"互不干扰"，就要按频段分工：

```
phy0 (2.4G) → AP      给手机/IoT
phy1 (5G)   → STA     连酒店 WiFi 当上行
```

或者反过来。不要在同一射频上同时开 AP 和 STA 又期望各自选信道。

## AP 配置

```sh
uci set wireless.radio0.disabled='0'
uci set wireless.radio0.country='CN'
uci set wireless.default_radio0.ssid='TR3000'
uci set wireless.default_radio0.encryption='sae-mixed'
uci set wireless.default_radio0.key='CHANGE_ME'
uci commit wireless && wifi reload
```

`country` 必填，否则部分信道和功率不可用。

## WiFi 中继（travelmate）

```sh
apk add travelmate luci-app-travelmate luci-i18n-travelmate-zh-cn
/etc/init.d/travelmate setup          # 创建 trm_wwan（metric 100，wan 区域）
uci set travelmate.global.trm_enabled='1'
uci commit travelmate && /etc/init.d/travelmate enable && /etc/init.d/travelmate restart
```

之后在 **服务 → Travelmate → 站点** 里扫描并添加目标 WiFi。它会：

- 断线自动重连
- 切换地点后自动扫描备用热点
- 检测 Captive Portal（网页认证）

## 信道建议

| 情况 | 建议 |
|---|---|
| 只有 AP | 5G 用 149/157/161（非 DFS），2.4G 用 1/6/11 |
| AP + STA 同射频 | 无法选择，跟随对端信道 |
| STA 连到 ch52–64 | 属于 DFS，部分老设备此时扫不到本级 AP 或需等待 |

## 已知限制

- **企业级 WiFi（802.1X）不支持**：`wpad-basic-mbedtls` 不含 EAP。需要时换 `wpad-mbedtls`。
- **WPA3 过渡模式**：`sae-mixed` 兼容性最好；只选 `sae` 会导致部分老设备连不上。
- **STA 连接时 5G AP 会短暂重建**：换信道触发 CAC 时可能中断 30–60 秒。

## 诊断

```sh
iw dev                                   # 接口与当前信道
iwinfo                                   # 链路质量、速率
logread -e travelmate                    # 中继日志
ubus call iwinfo scan '{"device":"phy1-ap0"}'   # 扫描
```
