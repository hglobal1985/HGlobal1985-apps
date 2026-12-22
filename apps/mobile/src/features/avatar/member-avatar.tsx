import { useSyncExternalStore, type ReactNode } from "react";
import { api } from "@/api/client";
import { PersonAvatar } from "@/features/sharers/person-avatar";

/**
 * 全站統一頭像模組（杜杜龍 2026-12-18 永久：「整個 APP 所有地方的頭像，都要優先使用手動上傳設定的頭像庫並且會輪播每秒一張，
 * 除非沒有上傳頭像，才會使用他登入註冊時的預設頭像」）。規則見 docs/rules/covers-media.md「全站統一頭像」。
 *
 * - 頭像庫＝課程「人物」同一份人物封面照（後端 GET /people/photos，一次最多 100 位，伺服器記憶體 3 分鐘）。
 * - 同一個畫面很多頭像：50 毫秒內要查的會員併成一次查詢；查過的記住 3 分鐘。
 * - 有頭像庫＝PersonAvatar（兩張以上每秒隨機換一張）；沒有＝顯示 fallback（各畫面原本的註冊頭像／名字圓圈）。
 * 新增任何顯示會員頭像的地方，一律用 MemberAvatar（有會員編號）或 useMemberPhotos，不可直接放 <Image>。
 */
type Entry = { urls: string[]; at: number };
const cache = new Map<string, Entry>();
const want = new Set<string>();
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let version = 0;
let fails = 0;
const TTL = 3 * 60_000;

function flush() {
  timer = null;
  const list = [...want].slice(0, 100);
  for (const s of list) want.delete(s);
  if (want.size) timer = setTimeout(flush, 0);
  if (!list.length) return;
  api<{ photos: Record<string, string[]> }>("GET", `/people/photos?subs=${list.map(encodeURIComponent).join(",")}`)
    .then((r) => {
      const now = Date.now();
      for (const s of list) cache.set(s, { urls: r.photos[s] ?? [], at: now });
      fails = 0;
      version++;
      for (const f of subs) f();
    })
    .catch(() => {
      // 連不上：先顯示註冊頭像，過幾秒自動再查（最多 5 次、間隔越來越長）。以前失敗一次就一直停在註冊頭像，要重新打開才會變回上傳的大頭照（杜杜龍 2026-12-22）。
      const now = Date.now() - TTL + 60_000;
      for (const s of list) if (!cache.has(s)) cache.set(s, { urls: [], at: now });
      if (++fails > 5) return;
      for (const s of list) want.add(s);
      if (!timer) timer = setTimeout(flush, 3000 * fails);
    });
}
function request(sub: string) {
  const e = cache.get(sub);
  if (e && Date.now() - e.at < TTL) return;
  if (want.has(sub)) return;
  want.add(sub);
  if (!timer) timer = setTimeout(flush, 50);
}
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
const snap = () => version;

/** 這位會員手動上傳的頭像庫（還沒查到或沒有＝空陣列）。 */
export function useMemberPhotos(sub: string | null | undefined): string[] {
  useSyncExternalStore(subscribe, snap, snap);
  if (!sub || sub.startsWith("@")) return [];
  request(sub);
  return cache.get(sub)?.urls ?? [];
}

/** 會員頭像：有頭像庫就輪播（每秒一張、隨機），沒有才顯示 fallback（註冊頭像或名字圓圈）。 */
export function MemberAvatar({ sub, size, name, fallback }: { sub: string | null | undefined; size: number; name: string; fallback: ReactNode }) {
  const urls = useMemberPhotos(sub);
  if (!urls.length) return <>{fallback}</>;
  return <PersonAvatar url={urls[0]!} urls={urls} size={size} name={name} />;
}
