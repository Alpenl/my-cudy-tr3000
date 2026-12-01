#!/bin/sh
# backup-mtd.sh — dump every MTD partition of the running router.
#
# Run ON the router (OpenWrt). Then copy /tmp/nb/*.bin to your computer.
# These files contain device MACs and radio calibration data: never publish them.

set -u

[ "$(id -u)" = "0" ] || { echo "run as root" >&2; exit 1; }

OUT=/tmp/nb
mkdir -p "$OUT"

if [ -r /proc/mtd ]; then
    echo "Partitions found:"
    cat /proc/mtd
    echo
else
    echo "no /proc/mtd — is this an MTD device?" >&2
    exit 1
fi

for dev in /dev/mtdblock*; do
    [ -e "$dev" ] || continue
    num=${dev##*/mtdblock}
    dst="$OUT/mtd${num}.bin"
    printf 'dumping %s -> %s ... ' "$dev" "$dst"
    dd if="$dev" of="$dst" bs=4096 2>/dev/null
    echo "done ($(wc -c < "$dst") bytes)"
done

echo
echo "Checksums:"
sha256sum "$OUT"/*.bin

cat <<'EOF'

Next steps:
  1. Copy the files to your computer:
       scp root@<router>:/tmp/nb/*.bin .
  2. Or use LuCI: System -> Backup / Flash Firmware -> Save mtdblock.
  3. Keep mtd2 (Factory: MAC + RF calibration) and mtd5 (full system) safe.

Reminder: this directory contains device-specific data. Do not commit it.
EOF
