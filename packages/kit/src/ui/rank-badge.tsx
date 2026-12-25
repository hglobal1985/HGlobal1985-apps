/** 獎銜的獎章圖。width 是「基準寬」，獎章本身大約是它的七成。會閃光的大獎章用 ShinyBadge。 */
import { Image, View } from "react-native";
import type { Badge } from "../../../shared/src/member.ts";
import { apiUrl } from "../data/client.ts";
import { badgeBox } from "./badge-box.ts";

export function RankBadge({ badge, width = 48, label }: { badge: Badge | null | undefined; width?: number; label?: string }) {
  if (!badge) return null;
  const b = badgeBox(badge, width);
  return (
    <View style={{ width: b.w, height: b.h, overflow: "hidden" }} aria-label={label} role={label ? "img" : undefined}>
      <Image source={{ uri: apiUrl(badge.url) }} style={{ position: "absolute", left: b.img.x, top: b.img.y, width: b.img.w, height: b.img.h }} />
    </View>
  );
}
