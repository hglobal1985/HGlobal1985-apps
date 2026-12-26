/**
 * 獎銜的獎章圖。width 是「基準寬」，獎章本身大約是它的七成。
 * 伺服器一律給預設的那一套；自己挑過樣式的人，他看到的每一個人都換成他挑的（只有他自己看得到）。
 */
import { Image, View } from "react-native";
import type { Badge } from "../../../shared/src/member.ts";
import { apiUrl } from "../data/client.ts";
import { kv } from "../store/kv";
import { createStore } from "../store/store.ts";
import { badgeBox } from "./badge-box.ts";

const KEY = "hg:badges";
/** 獎銜代碼 → 圖。 */
export type BadgeStyle = Record<string, Badge>;
const read = (): BadgeStyle | null => {
  try {
    return JSON.parse(kv.get(KEY) ?? "null") as BadgeStyle | null;
  } catch {
    return null;
  }
};
const style = createStore<BadgeStyle | null>(read());
/** 換成這一套；null＝用預設的。記在這支手機，下次一打開就是他挑的。 */
export function wearBadges(next: BadgeStyle | null): void {
  const text = next && JSON.stringify(next);
  if (text === (kv.get(KEY) ?? null)) return;
  if (text) kv.set(KEY, text);
  else kv.del(KEY);
  style.set(next);
}
/** 圖檔的名字就是獎銜代碼。 */
const rankOf = (url: string): string => /\/([^/?]+)\.png(\?|$)/.exec(url)?.[1] ?? "";

export type RankBadgeProps = { badge: Badge | null | undefined; width?: number; label?: string; /** 照給的這一張畫，不換成他挑的（挑樣式的畫面用）。 */ asIs?: boolean };
export function RankBadge({ badge, width = 48, label, asIs }: RankBadgeProps) {
  const mine = style.use();
  if (!badge) return null;
  const pic = (!asIs && mine?.[rankOf(badge.url)]) || badge;
  const b = badgeBox(pic, width);
  return (
    <View style={{ width: b.w, height: b.h, overflow: "hidden" }} aria-label={label} role={label ? "img" : undefined}>
      <Image source={{ uri: apiUrl(pic.url) }} style={{ position: "absolute", left: b.img.x, top: b.img.y, width: b.img.w, height: b.img.h }} />
    </View>
  );
}
