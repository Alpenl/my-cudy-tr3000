# 01 · 备份、刷机与救砖

## 前置检查

```sh
cat /proc/mtd                      # 确认是 128MB 型号：mtd5 = 64 MiB
cat /sys/class/mtd/mtd0/size       # BL2 大小
grep -m1 "spi-nand" /proc/kmsg 2>/dev/null   # 或 dmesg | grep spi-nand
```

Cudy TR3000 有两个版本：**128 MB**（`cudy_tr3000-v1`）和 **256 MB**（`cudy_tr3000-256mb-v1`）。镜像选错会拒刷或变砖。

## 分区布局

| mtd | 大小 | 名称 | 作用 |
|---|---|---|---|
| 0 | 1 MiB | `BL2` | 一级引导 |
| 1 | 512 KiB | `u-boot-env` | U-Boot 环境变量 |
| 2 | 2 MiB | `Factory` | **MAC 与射频校准，丢失则无线报废** |
| 3 | 256 KiB | `bdinfo` | 板级信息 |
| 4 | 2 MiB | `FIP` | U-Boot 主体 |
| 5 | 64 MiB | `ubi` | 系统（kernel + rootfs + overlay） |

## 备份

设备上没有 `nanddump` 也没关系，用 `dd` 读 mtdblock：

```sh
mkdir -p /tmp/nb
for n in 0 1 2 3 4 5; do dd if=/dev/mtdblock$n of=/tmp/nb/mtd$n.bin bs=4096; done
sha256sum /tmp/nb/*.bin
```

然后用 `scp` / LuCI 的 **System → Backup / Flash Firmware → Save mtdblock** 取回电脑，并保留哈希。

> 这些文件包含设备 MAC 和校准数据，**不要提交到公开仓库**。

## 刷入 OpenWrt

1. 从 <https://downloads.openwrt.org/releases/> 下载对应版本的 `mediatek/filogic` 镜像
2. 核对 `sha256sums`
3. 上传到路由器 `/tmp`，执行：

```sh
sysupgrade -n /tmp/openwrt-*-cudy_tr3000-v1-squashfs-sysupgrade.bin
```

`-n` 表示**不保留配置**。跨大版本（23.05 → 25.12）保留配置极容易导致 LuCI 起不来。

刷写完约 1 分钟自动重启，LAN 地址回到 `192.168.1.1`，WiFi 默认关闭。

## 救砖

### 软砖（配置错误、开机但进不去后台）

断电 → 按住 Reset 不放 → 上电，保持 10 秒 → 进入原厂 TFTP 恢复模式：

- PC 设 `192.168.1.88/24`
- 起 TFTP 服务，放入**原厂签名固件**
- 恢复完成后重新刷 OpenWrt

### 硬砖（BL2/FIP 损坏）

需要拆机接 UART，使用 `mtk_uartboot` 加载 `mt7981` 的 RAM 版 BL2，再写入正常固件。

只要没执行过 `mtd write` 到 `BL2`/`FIP`，就不用走这一步。

## 校验清单

- [ ] `mtd0`–`mtd5` 六个文件都有，大小与 `/proc/mtd` 一致
- [ ] 备份文件的 sha256 已记录
- [ ] 镜像型号与闪存容量匹配
- [ ] 刷写期间供电稳定（USB-C 5V/3A）
