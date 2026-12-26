/** App 開著的時候，有新訊息、新通知就從最上面滑下來一小塊：點了過去，往上滑或過五秒自己收掉。同一則只跳一次。 */
import { useEffect, useRef } from "react";
import { View, type GestureResponderEvent } from "react-native";
import { go } from "@kit/layers";
import { createStore } from "@kit/store";
import { useTheme } from "@kit/theme";
import { useDeviceInsets } from "@kit/theme/safe-area";
import { through } from "@kit/theme/through.ts";
import { shadow } from "@kit/theme/tokens.ts";
import { Icon, IconButton, Overlay, Press, Text } from "@kit/ui";
import type { ChatPeer } from "@shared/chat.ts";
import { Face } from "./face.tsx";

export type Say = { key: string; peer?: Pick<ChatPeer, "id" | "name" | "avatar" | "badge">; title: string; text: string; link: string };
const now = createStore<Say | null>(null);
/** 已經跳過、或手機通知已經響過的。 */
const done = new Set<string>();
export function say(s: Say): void {
  if (done.has(s.key)) return;
  heard(s.key);
  now.set(s);
}
/** 這一則手機通知已經跳過了，畫面上就不用再跳。 */
export function heard(key: string): void {
  done.add(key);
  if (done.size > 300) done.delete(done.values().next().value!);
}
/** 收回了、或已經打開那一頁了：還掛在上面的馬上拿掉。 */
export const silence = (keyOrLink: string): void => now.set((s) => (s && (s.key === keyOrLink || s.link === keyOrLink) ? null : s));
const SHOW = 5000;

export function Banner() {
  const s = now.use();
  return s ? <Card key={s.key} s={s} /> : null;
}
function Card({ s }: { s: Say }) {
  const { c, sp } = useTheme();
  const safe = useDeviceInsets();
  const close = () => now.set((x) => (x === s ? null : x));
  const from = useRef(0);
  const swipe = {
    onTouchStart: (e: GestureResponderEvent) => void (from.current = e.nativeEvent.touches[0]?.pageY ?? 0),
    onTouchEnd: (e: GestureResponderEvent) => void ((e.nativeEvent.changedTouches[0]?.pageY ?? 0) < from.current - 16 && close()),
  };
  useEffect(() => {
    const t = setTimeout(() => now.set((x) => (x === s ? null : x)), SHOW);
    return () => clearTimeout(t);
  }, [s]);
  return (
    <Overlay label="新訊息" level="flash" through>
      <View style={[{ paddingTop: safe.top + 8, paddingHorizontal: 10, alignItems: "center" }, through]}>
        <View {...swipe} {...({ dataSet: { in: "rise" } } as object)} style={{ width: "100%", maxWidth: 460, flexDirection: "row", alignItems: "center", borderRadius: 18, backgroundColor: c.surface, boxShadow: shadow.float, borderWidth: 1, borderColor: c.border }}>
          <Press
            label={`${s.title}：${s.text}`}
            onPress={() => {
              close();
              go(s.link);
            }}
            squeeze="row"
            style={{ flex: 1, minWidth: 0, minHeight: 64, flexDirection: "row", alignItems: "center", gap: sp(10), paddingLeft: sp(12), paddingVertical: 8 }}
          >
            {s.peer ? <Face peer={s.peer} size={42} /> : <Icon name="notifications" size={28} color={c.accent} />}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text bold lines={1}>
                {s.title}
              </Text>
              <Text variant="callout" tone="muted" lines={1}>
                {s.text}
              </Text>
            </View>
          </Press>
          <IconButton icon="close" label="收起來" color={c.textMuted} onPress={close} />
        </View>
      </View>
    </Overlay>
  );
}
