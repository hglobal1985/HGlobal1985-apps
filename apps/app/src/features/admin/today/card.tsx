/** 一件要決定的事：左上是哪一種、右上多久以前、圖、標題、細節、兩顆按鈕。手機的一疊和電腦右邊的明細用同一張。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { shadow, useTheme, type Tint } from "@kit/theme";
import { Button, Icon, Img, Press, Text, type IconName } from "@kit/ui";
import type { TodoButton } from "@shared/talk.ts";
import { agoText } from "@shared/time.ts";
import { splitLine, type Task } from "./model.ts";

export function Badge({ t, size = 38 }: { t: Pick<Task, "icon" | "tint">; size?: number }) {
  const { sz, tint } = useTheme();
  const color = tint(t.tint as Tint);
  return (
    <View style={{ width: sz(size), height: sz(size), borderRadius: 13, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: color, opacity: 0.14 }} />
      <Icon name={t.icon as IconName} size={Math.round(size * 0.54)} color={color} />
    </View>
  );
}
export type CardUse = { onPress: (b: TodoButton) => void; onOpen: () => void; onLater: () => void };
export function TaskCard({ t, wide, use, over }: { t: Task; /** 電腦：細節排成兩欄。 */ wide?: boolean; use: CardUse; over?: ReactNode }) {
  const { c, sp, sz, tint } = useTheme();
  const lines = t.lines.map(splitLine);
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: sz(28), padding: sp(18), gap: sp(14), boxShadow: shadow.float }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Badge t={t} />
        <Text variant="callout" bold lines={1} style={{ flex: 1, color: tint(t.tint as Tint) }}>
          {t.label}
        </Text>
        <Text variant="caption" tone="muted">
          {agoText(t.at)}
        </Text>
      </View>
      {t.pic ? <Img src={t.pic.src} w={wide ? 640 : 420} ratio={16 / 9} radius={18} eager /> : null}
      <Text variant="title" lines={4}>
        {t.title}
      </Text>
      {!lines.length ? null : wide ? (
        <View style={{ gap: sp(10) }}>
          {lines.map((l, i) => (
            <View key={i} style={{ flexDirection: "row", gap: sp(12) }}>
              {l.k ? (
                <Text tone="muted" style={{ width: sz(104) }}>
                  {l.k}
                </Text>
              ) : null}
              <Text bold={!!l.k} style={{ flex: 1 }}>
                {l.v}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          {lines.map((l, i) => (
            <View key={i} style={{ maxWidth: "100%", backgroundColor: c.surfaceMuted, borderRadius: 11, paddingHorizontal: sp(11), paddingVertical: sp(6) }}>
              <Text variant="callout" tone="muted" lines={3}>
                {l.k ? `${l.k} ${l.v}` : l.v}
              </Text>
            </View>
          ))}
        </View>
      )}
      <Actions t={t} use={use} />
      {over}
    </View>
  );
}
function Actions({ t, use }: { t: Task; use: CardUse }) {
  const { c, sp, sz } = useTheme();
  const main = t.main ? { label: t.main.label, run: () => use.onPress(t.main!) } : { label: "去看看", run: use.onOpen };
  const left = t.no ? { label: t.no.label, run: () => use.onPress(t.no!) } : { label: "晚點再看", run: use.onLater };
  const box = { minHeight: sz(52), borderRadius: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: sp(12) } as const;
  return (
    <View style={{ gap: sp(10), marginTop: sp(4) }}>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <Press onPress={left.run} style={[box, { flex: 2, backgroundColor: c.surfaceMuted }]}>
          <Text variant="headline" lines={1}>
            {left.label}
          </Text>
        </Press>
        <Press sound="done" onPress={main.run} style={[box, { flex: 3, backgroundColor: c.accent }]}>
          <Text variant="headline" lines={1} style={{ color: c.textOnAccent }}>
            {main.label}
          </Text>
        </Press>
      </View>
      {t.more.length || t.no || (t.main && t.link) ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: sp(4) }}>
          {t.more.map((b) => (
            <Button key={b.label} variant="ghost" size="small" label={b.label} onPress={() => use.onPress(b)} />
          ))}
          {t.main && t.link ? <Button variant="ghost" size="small" label="看完整內容" onPress={use.onOpen} /> : null}
          {t.no ? <Button variant="ghost" size="small" label="晚點再看" onPress={use.onLater} /> : null}
        </View>
      ) : null}
    </View>
  );
}
