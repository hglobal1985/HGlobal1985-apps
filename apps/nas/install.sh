#!/bin/sh
# 在 NAS 上裝影片小程式（要用最高權限跑）。重跑不會換鑰匙，也不會動影片；換新版也是重跑。用法：sudo sh install.sh <網址>
# 拿掉：在這個資料夾執行 docker compose down。
set -eu
cd "$(dirname "$0")"
PATH="$PATH:/usr/local/bin:/usr/local/sbin:/usr/builtin/bin:/usr/builtin/sbin"
stop() { echo "【停】$1"; exit 1; }
HOST="${1:-}"
[ -n "$HOST" ] || stop "沒有給網址"
[ "$(id -u)" = 0 ] || stop "要用最高權限（sudo）"
command -v docker >/dev/null || stop "找不到 Docker"
if docker compose version >/dev/null 2>&1; then dc() { docker compose "$@"; }
elif command -v docker-compose >/dev/null; then dc() { docker-compose "$@"; }
else stop "這台 Docker 沒有 compose"; fi

# 只掛微信那一個資料夾；找到不只一個就停下來，不要猜。
DIR="${VIDEO_DIR_ON_NAS:-$(find /volume*/home /volume*/* -maxdepth 4 -type d -name '*微信視頻號*' ! -path '*/[@.]*' 2>/dev/null | sort -u)}"
[ -n "$DIR" ] || stop "找不到微信視頻號的資料夾"
[ "$(printf '%s\n' "$DIR" | wc -l)" -eq 1 ] || stop "找到不只一個資料夾：
$DIR"
echo "影片資料夾：找到了，$(find "$DIR" -type f -name '*.mp4' | wc -l) 支影片"

# 443 被別的程式用掉就停；是自己的大門就沒關係。
if [ -z "$(dc ps -q door 2>/dev/null || true)" ] && netstat -ltn 2>/dev/null | grep -Eq '[:.]443[[:space:]]'; then stop "443 已經被 NAS 的其他程式用掉"; fi

KEY="$(sed -n 's/^NAS_SECRET=//p' .env 2>/dev/null || true)"
[ -n "$KEY" ] || KEY="$(openssl rand -hex 32)"
MOST="$(sed -n 's/^SEND_MOST=//p' .env 2>/dev/null || true)"
umask 077
# 用資料夾主人的身分，不用最高權限。
cat > .env <<END
NAS_SECRET=$KEY
VIDEO_DIR_ON_NAS='$DIR'
NAS_HOST=$HOST
SEND_MOST=${MOST:-0}
FILM_USER=$(stat -c '%u:%g' "$DIR")
END
dc up -d --build
sleep 15
dc ps
dc logs --tail 5 films
# 「垃圾桶」和改檔名要搬得動檔案；只看權限，不動任何東西。
dc exec -T films node -e '
const { accessSync, readdirSync, constants } = require("node:fs");
let [n, bad] = [0, 0];
const walk = (d) => {
  n++;
  try { accessSync(d, constants.W_OK | constants.X_OK); } catch { bad++; }
  for (const x of readdirSync(d, { withFileTypes: true })) if (x.isDirectory() && !/^[.#@]/.test(x.name)) walk(d + "/" + x.name);
};
walk("/videos");
console.log(bad ? `【注意】${n} 個資料夾裡有 ${bad} 個搬不動檔案` : `搬得動檔案：${n} 個資料夾都可以`);
' || echo "【注意】沒有檢查到能不能搬檔案"
# 鑰匙用公鑰鎖起來才顯示，只有網站那一邊打得開。
if [ -f site.pub ]; then echo "鎖起來的鑰匙：$(printf %s "$KEY" | openssl pkeyutl -encrypt -pubin -inkey site.pub -pkeyopt rsa_padding_mode:oaep | openssl base64 -A)"; fi
echo "【好了】"
