/** 展開後的一張大卡：按了進去；按住（或按右下角的小圖示）翻面，先看最新三門。 */
import { useRef, useState } from "react";
import { type HostInstance, View } from "react-native";
import { BigCard } from "@kit/content";
import { warm } from "@kit/data";
import { useTheme } from "@kit/theme";
import { IconButton, lazyPart, Text } from "@kit/ui";
import type { BigTile } from "@shared/walk/find.ts";
import { turnAway, turnBack } from "./motion";

export const peekPath = (t: BigTile): string => `/find/peek?kind=${t.kind}&id=${encodeURIComponent(t.id)}`;
const Peek = lazyPart(() => import("./peek"));

export type Spot = { x: number; y: number; w: number; h: number };
export function TileCard({ tile: t, width, ink }: { tile: BigTile; width: number; ink: string }) {
  const { c, simple, sp } = useTheme();
  const box = useRef<HostInstance>(null);
  const [open, setOpen] = useState<{ at: Spot; hold: boolean } | null>(null);
  const look = (hold: boolean) => {
    void warm(peekPath(t)).catch(() => undefined);
    box.current?.measureInWindow((x, y, w, h) => {
      const show = () => setOpen({ at: { x, y, w, h }, hold });
      if (simple) show();
      else turnAway(box.current, show);
    });
  };
  // 有東西可以看的才翻得過去。
  const can = t.courses > 0 && t.lessons > 0;
  const seen = t.seen === undefined || !can ? "" : t.kind === "course" ? (t.seen ? "看過了" : "還沒看") : t.seen ? `看過 ${t.seen} 門` : "還沒看過";
  return (
    <View ref={box} style={{ flex: 1 }} onPointerDown={can ? () => void Peek.load() : undefined}>
      <BigCard
        tile={t}
        width={width}
        onLongPress={can ? () => look(true) : undefined}
        foot={
          can ? (
            <View style={{ minHeight: 24, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(8), paddingRight: 34 }}>
              {seen ? (
                <Text variant="caption" tone="muted">
                  {seen}
                </Text>
              ) : null}
              {t.fresh ? (
                <Text variant="caption" bold tone="danger">
                  有新的
                </Text>
              ) : null}
            </View>
          ) : null
        }
      />
      {can ? (
        <View style={{ position: "absolute", right: 0, bottom: 0 }}>
          <IconButton icon="ph-cards-fill" size={20} color={c.textMuted} label={`先看一眼「${t.title}」`} onPress={() => look(false)} />
        </View>
      ) : null}
      {open ? (
        <Peek
          tile={t}
          at={open.at}
          hold={open.hold}
          ink={ink}
          onClose={() => {
            setOpen(null);
            if (!simple) turnBack(box.current);
          }}
        />
      ) : null}
    </View>
  );
}
