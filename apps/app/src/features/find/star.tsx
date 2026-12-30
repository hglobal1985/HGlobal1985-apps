/** 寰宇明星的一位：圓形的大頭照（好幾張時每秒換一張，全站的 Avatar 都這樣）、右下角疊獎章；傳統職業一行，好幾個就每秒換一個。獎銜不寫字（杜杜龍 2026-12-27）。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, Button, fromPic, Img, RankBadge, Silhouette, Text } from "@kit/ui";
import { fitLine } from "@kit/ui/fit-line.ts";
import { useTurn } from "@kit/ui/turn.ts";
import { askRoom } from "@shared/asks.ts";
import type { Pic } from "@shared/content.ts";
import type { StarAsk, StarSays } from "@shared/walk/find.ts";

export function StarFace({ name, pic, who, size }: { name: string; pic: Pic | null; who?: StarSays; size: number }) {
  return (
    <View role="img" aria-label={[name, who?.rank].filter(Boolean).join("，")} style={{ width: size, height: size }}>
      <Avatar fixed shape name={name} src={pic?.src} size={size} badge={who?.badge} />
    </View>
  );
}
/** 第一個畫面那一排：和其他區一樣的圓角矩形，臉對在中間偏上；獎章在右下角。照片不輪播，只放第一張，總覽才不會亂（杜杜龍 2026-12-28；圓形的 StarFace 照樣每秒換一張）。沒有照片的畫剪影。 */
export function StarCover({ pic, who, w, h, radius, children }: { pic: Pic | null; who: StarSays; w: number; h: number; radius: number; children?: ReactNode }) {
  return (
    <View {...({ dataSet: { still: "" } } as object)}>
    <Img {...fromPic(pic)} avatar w={w} ratio={w / h} radius={radius} fallback={<Silhouette w={w} h={h} />}>
      {who.badge ? (
        <View style={{ position: "absolute", right: 2, bottom: 2 }}>
          <RankBadge badge={who.badge} width={Math.min(w, h) * 0.4} />
        </View>
      ) : null}
      {children}
    </Img>
    </View>
  );
}
/** 傳統職業，一行；字太長就縮小，不會折成兩行、也不會跳動。 */
export function Jobs({ list, room, size, center }: { list: readonly string[]; room: number; size: number; center?: boolean }) {
  const { c, dark } = useTheme();
  const at = useTurn(list.length > 1);
  const now = list[at % list.length];
  if (!now) return null;
  const px = fitLine(now, room, size, 9);
  return (
    <Text fixed lines={1} center={center} style={{ color: dark ? c.textMuted : c.text, opacity: dark ? 1 : 0.72, fontSize: px, lineHeight: size * 1.35, flexShrink: 1 }}>
      {now}
    </Text>
  );
}
/** 大頭照下面的「問 AI ○○」：打開的就是聊天裡的那一個視窗（杜杜龍 2026-12-28）；沒有逐字稿的是灰色，下面寫原因。ask 還沒讀到時先佔好位置，下面的清單才不會跳。 */
export function AskStar({ name, ask, wait }: { name: string; ask: StarAsk | null; wait: boolean }) {
  const { sp } = useTheme();
  if (!ask && !wait) return null;
  return (
    <View style={{ gap: sp(4) }}>
      <Button fullWidth variant="secondary" icon="ph-sparkle-fill" label={`問 AI ${name}`} disabled={!ask || !!ask.why} href={ask && !ask.why ? askRoom(ask.id) : undefined} />
      {ask?.why ? (
        <Text variant="callout" tone="muted" center>
          {ask.why}
        </Text>
      ) : null}
    </View>
  );
}
