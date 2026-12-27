/** 寰宇明星的一位：圓形的大頭照（好幾張時每秒換一張，全站的 Avatar 都這樣）、右下角疊獎章；傳統職業一行，好幾個就每秒換一個。獎銜不寫字（杜杜龍 2026-12-27）。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, Button, lazyPart, Text } from "@kit/ui";
import { fitLine } from "@kit/ui/fit-line.ts";
import { useTurn } from "@kit/ui/turn.ts";
import type { Pic } from "@shared/content.ts";
import type { StarAsk, StarSays } from "@shared/walk/find.ts";

const AskSheet = lazyPart(() => import("../ask/sheet"));

export function StarFace({ name, pic, who, size }: { name: string; pic: Pic | null; who?: StarSays; size: number }) {
  return (
    <View role="img" aria-label={[name, who?.rank].filter(Boolean).join("，")} style={{ width: size, height: size }}>
      <Avatar fixed name={name} src={pic?.src} size={size} badge={who?.badge} />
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
/** 大頭照下面的「問 AI ○○」：在原地打開問答；現在不能問的是灰色，下面寫原因。ask 還沒讀到時先佔好位置，下面的清單才不會跳。 */
export function AskStar({ name, ask, wait }: { name: string; ask: StarAsk | null; wait: boolean }) {
  const { sp } = useTheme();
  const [open, setOpen] = useState(false);
  if (!ask && !wait) return null;
  return (
    <View style={{ gap: sp(4) }}>
      <Button fullWidth variant="secondary" icon="ph-sparkle-fill" label={`問 AI ${name}`} disabled={!ask || !!ask.why} onPress={() => setOpen(true)} />
      {ask?.why ? (
        <Text variant="callout" tone="muted" center>
          {ask.why}
        </Text>
      ) : null}
      {open && ask ? <AskSheet at={{ kind: "person", id: ask.id, name }} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}
