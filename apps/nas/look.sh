#!/bin/sh
# 外面連不進影片的門時，在 NAS 上看卡在哪裡。只看，什麼都不改；不會印出鑰匙。用法：sudo sh look.sh <網址>
cd "$(dirname "$0")"
PATH="$PATH:/usr/local/bin:/usr/local/sbin:/usr/builtin/bin:/usr/builtin/sbin:/sbin:/usr/sbin"
HOST="${1:-}"
part() { echo; echo "＝＝ $1"; }
have() { command -v "$1" >/dev/null 2>&1; }

part "網路介面"; ip addr 2>/dev/null | grep -E '^[0-9]|inet'
part "收了多少、送了多少、丟掉多少"; cat /proc/net/dev
part "往外走哪一條"; ip route; echo "—"; ip route show table all 2>/dev/null | grep default; echo "—"; ip rule
part "查網址的主機"; cat /etc/resolv.conf
part "每一條線出不出得去"
for i in $(ip addr 2>/dev/null | awk '/inet / {print $NF}' | grep -E '^(ppp|eth)' | sort -u); do
  have curl && echo "$i：$(curl -sS -o /dev/null -m 6 --interface "$i" -w '%{http_code}' https://1.1.1.1/ 2>&1 | tr '\n' ' ')"
done
for h in $(ip route 2>/dev/null | awk '/^default/ {print $3; exit}') 1.1.1.1 "$HOST"; do [ -z "$h" ] || echo "敲 $h：$(ping -c 2 -W 3 "$h" 2>&1 | tail -2 | tr '\n' ' ')"; done

# 送出去的有沒有人回：回應有走到這條線，收到的數字就會跟著多；有多卻說逾時＝被 NAS 自己擋掉，沒多＝線路那一邊就不見了。
part "回應有沒有走到 PPPoE（收到／送出）"
nums() { awk '/ppp0:/ {sub(/.*ppp0:/, ""); print $2, $10}' /proc/net/dev; }
more() { set -- $(nums) $1 $2 "$3"; echo "$5：收到 $(($1 - $3))、送出 $(($2 - $4))"; }
if grep -q ppp0: /proc/net/dev; then
  n="$(nums)"; sleep 6; more $n "什麼都不做六秒"
  n="$(nums)"; ping -c 6 -W 2 1.1.1.1 >/dev/null 2>&1; more $n "簡單敲門六次"
  n="$(nums)"; for i in 1 2 3 4 5 6; do curl -s -o /dev/null -m 5 https://1.1.1.1/ & done; sleep 6; more $n "一般連線六條"
fi

# NAS 裡可能不只一套防火牆工具，各看各的；只看一套會以為是空的（2027-01-02 遇過）。
part "有哪些防火牆工具"
# 有的資料夾是捷徑，後面要加斜線才會走進去。
TOOLS="$(find /sbin/ /bin/ /usr/ /usr/local/ /usr/builtin/ /usr/local/AppCentral/ /opt/ -type f -o -type l 2>/dev/null | grep -E 'bin/(ip6?tables(-legacy|-nft)?|xtables-(legacy|nft)-multi|nft|ebtables|ipset)$' | sort -u)"
echo "$TOOLS"
echo "核心裡有的表：$(cat /proc/net/ip_tables_names 2>/dev/null | tr '\n' ' ')／新式位址：$(cat /proc/net/ip6_tables_names 2>/dev/null | tr '\n' ' ')"
lsmod 2>/dev/null | grep -iE 'nf_tables|ip_tables|ip6_tables|xt_|defend|firewall' | awk '{print $1}' | tr '\n' ' '; echo
part "防火牆規則（中括號裡是碰過幾個）"
for t in $(echo "$TOOLS" | grep -E '/ip6?tables(-legacy|-nft)?$'); do
  for k in filter nat mangle raw; do
    r="$("$t" -t "$k" -S -v 2>&1 | grep -vE -- '^-P .* -c 0 0$')"
    [ -z "$r" ] || { echo "—— $t　$k"; echo "$r" | head -90; }
  done
done
for t in $(echo "$TOOLS" | grep '/nft$'); do echo "—— $t"; "$t" list ruleset 2>&1 | head -200; done

part "哪些門開著"; netstat -ltn 2>/dev/null | awk 'NR > 2 {print $4}' | sort -u | tr '\n' ' '; echo
part "正在連的（只列走固定 IP 的）"
P="$(ip addr show ppp0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1)"
[ -z "$P" ] || cat /proc/net/nf_conntrack 2>/dev/null | grep -F "$P" | head -25
part "Docker 怎麼設"; docker version --format '{{.Server.Version}}' 2>&1; docker info 2>/dev/null | grep -iE 'firewall|security|proxy'; ps 2>/dev/null | grep -iE 'dockerd|docker-proxy' | grep -v grep | head -5
part "大門最近的紀錄"
docker compose logs --no-color --tail 4 door 2>/dev/null | cut -c1-300
echo; echo "【看完了】"
