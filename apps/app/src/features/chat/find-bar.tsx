/** 在這間聊天室裡搜尋：上面是輸入框，下面是「第幾筆／共幾筆」、上一筆、下一筆、用日曆跳到某一天。 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, withQuery } from "@kit/data";
import { useLayer } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { shadow } from "@kit/theme/tokens.ts";
import { useVisible } from "@kit/theme/visible";
import { BottomSheet, Button, DateSelect, Field, flashText, IconButton, Text, today, useSheetDismiss } from "@kit/ui";
import type { Sec } from "./core.ts";

/** seqs＝每一筆在第幾則（從舊到新，同一則出現兩次算兩筆）；at＝現在停在哪一筆；want＝從搜尋結果點進來，先停在這一則。 */
export type FindState = { q: string; seqs: number[]; at: number; want?: number };
type Props = { conv: number; sec: Sec; find: FindState; onFind: (f: FindState | null) => void; onJump: (seq: number) => void; part: "top" | "bottom" };
export default function FindBar(p: Props) {
  return p.part === "top" ? <Top {...p} /> : <Bottom {...p} />;
}
function Top({ conv, sec, find, onFind, onJump }: Props) {
  const { c, sp } = useTheme();
  const safe = useSafeAreaInsets();
  const [text, setText] = useState(find.q);
  const act = useRef({ onFind, onJump });
  const want = useRef(find.want);
  useEffect(() => {
    act.current = { onFind, onJump };
  });
  useLayer(true, () => onFind(null));
  // 停下來 0.3 秒才找；先停在最新的那一筆。
  useEffect(() => {
    const q = text.trim();
    let live = true;
    const t = setTimeout(() => {
      if (!q) return act.current.onFind({ q: "", seqs: [], at: 0 });
      api<{ seqs: number[] }>("GET", withQuery(`/chat/${conv}/find`, { q, as: sec || undefined })).then(
        ({ seqs }) => {
          if (!live) return;
          const at = want.current ? seqs.indexOf(want.current) : -1;
          want.current = undefined;
          act.current.onFind({ q, seqs, at: at < 0 ? Math.max(0, seqs.length - 1) : at });
          if (seqs.length && at < 0) act.current.onJump(seqs.at(-1)!);
        },
        () => live && flashText("現在連不上，請再試一次", "bad"),
      );
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [text, conv, sec]);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4), backgroundColor: c.bar, boxShadow: shadow.bar, paddingTop: safe.top + 4, paddingBottom: 4, paddingLeft: sp(4), paddingRight: sp(12), zIndex: 2 }}>
      <IconButton icon="chevron-back" label="不找了" size={28} color={c.text} onPress={() => onFind(null)} />
      <View style={{ flex: 1 }}>
        <Field kind="search" icon="search" placeholder="搜尋這裡的訊息" value={text} onChange={setText} autoFocus />
      </View>
    </View>
  );
}
function Bottom({ conv, sec, find, onFind, onJump }: Props) {
  const { c, sp } = useTheme();
  const safe = useSafeAreaInsets();
  const { bottom, typing } = useVisible();
  const [days, setDays] = useState(false);
  const n = find.seqs.length;
  const step = (by: number) => {
    const at = find.at + by;
    onFind({ ...find, at });
    onJump(find.seqs[at]!);
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.bar, boxShadow: shadow.nav, paddingHorizontal: sp(6), paddingTop: 4, paddingBottom: 4 + (bottom || typing ? 0 : safe.bottom), marginBottom: bottom }}>
      <IconButton icon="chevron-up" label="更舊的一筆" size={28} color={c.text} disabled={find.at <= 0} onPress={() => step(-1)} />
      <IconButton icon="chevron-down" label="更新的一筆" size={28} color={c.text} disabled={find.at >= n - 1} onPress={() => step(1)} />
      <Text center style={{ flex: 1 }}>
        {n ? `第 ${n - find.at} 筆 / 共 ${n} 筆` : find.q ? "找不到" : "輸入要找的字"}
      </Text>
      <IconButton icon="calendar-outline" label="跳到某一天" size={26} color={c.text} onPress={() => setDays(true)} />
      {days ? (
        <BottomSheet title="跳到哪一天的訊息" onClose={() => setDays(false)}>
          <Days
            onGo={async (day) => {
              const [y, m, d] = day.split("-").map(Number);
              const { seq } = await api<{ seq: number | null }>("GET", withQuery(`/chat/${conv}/date`, { from: new Date(y!, m! - 1, d!).toISOString(), as: sec || undefined }));
              if (seq) onJump(seq);
              else flashText("這裡還沒有訊息");
            }}
          />
        </BottomSheet>
      ) : null}
    </View>
  );
}
function Days({ onGo }: { onGo: (day: string) => Promise<void> }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [day, setDay] = useState(today());
  return (
    <View style={{ gap: sp(12) }}>
      <DateSelect label="日期" value={day} onChange={(d) => setDay(d ?? today())} />
      <Button label="前往" onPress={() => close(() => void onGo(day).catch(() => flashText("現在連不上，請再試一次", "bad")))} />
    </View>
  );
}
