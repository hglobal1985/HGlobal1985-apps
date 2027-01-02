#!/bin/sh
# 外面連不進影片的門時，在 NAS 上看卡在哪裡。只看，什麼都不改；不會印出鑰匙。用法：sudo sh look.sh <網址>
cd "$(dirname "$0")"
PATH="$PATH:/usr/local/bin:/usr/local/sbin:/usr/builtin/bin:/usr/builtin/sbin:/sbin:/usr/sbin"
HOST="${1:-}"
part() { echo; echo "＝＝ $1"; }
have() { command -v "$1" >/dev/null 2>&1; }

part "網路介面"; ip -4 -o addr 2>/dev/null || ifconfig
part "往外走哪一條"; ip route 2>/dev/null || route -n
part "分流規則"; ip rule 2>/dev/null; ip route show table all 2>/dev/null | grep default
part "查網址的主機"; cat /etc/resolv.conf
for h in acme-v02.api.letsencrypt.org "$HOST"; do
  [ -n "$h" ] || continue
  if nslookup "$h" >/dev/null 2>&1; then echo "查得到 $h"; else echo "查不到 $h"; fi
done
part "每一條線出不出得去"
for i in $(ip -4 -o addr 2>/dev/null | awk '$2 ~ /^(ppp|eth|bond|ovs)/ {print $2}' | sort -u); do
  have curl && echo "$i：$(curl -sS -o /dev/null -m 6 --interface "$i" -w '%{http_code}' https://1.1.1.1/ 2>&1 | tail -1)"
done
part "回程檢查（0＝不擋、1＝嚴格、2＝寬鬆）"
for f in /proc/sys/net/ipv4/conf/*/rp_filter; do echo "$(basename "$(dirname "$f")") $(cat "$f")"; done
part "防火牆（前面兩欄是擋過、放過幾個）"
for c in INPUT FORWARD DOCKER-USER; do iptables -L "$c" -n -v --line-numbers 2>/dev/null | head -40; done
iptables -S 2>/dev/null | grep -vE 'DOCKER|docker|br-' | head -80
part "443 轉到哪裡"; iptables -t nat -L -n -v 2>/dev/null | grep -E 'Chain|443|MASQ'
part "現在連 443 的"; grep -h 'dport=443 ' /proc/net/nf_conntrack /proc/net/ip_conntrack 2>/dev/null | head -20
part "大門的紀錄"
if docker compose version >/dev/null 2>&1; then docker compose logs --tail 25 door; else docker-compose logs --tail 25 door; fi
echo; echo "【看完了】"
