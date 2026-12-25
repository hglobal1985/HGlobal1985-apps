/** 一句話提醒和復原列，畫在這裡。只由 hosts.tsx 載入。 */
import { useEffect, useRef } from "react";
import { Animated, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme/theme.tsx";
import { navHeight, shadow } from "../theme/tokens.ts";
import { flashNow } from "./flash.ts";
import { Icon } from "./icon";
import { Overlay } from "./overlay";
import { Press } from "./press";
import { Text } from "./text.tsx";
import { settleUndo, takeBack, undoNow, type Undo } from "./undo.ts";

export default function NoticeHost() {
  return (
    <>
      <FlashCard />
      <UndoLine />
    </>
  );
}

function FlashCard() {
  const { c, dark } = useTheme();
  const now = flashNow.use();
  useEffect(() => {
    if (!now) return;
    const t = setTimeout(() => flashNow.set((f) => (f?.id === now.id ? null : f)), now.hold);
    return () => clearTimeout(t);
  }, [now]);
  if (!now) return null;
  const ink = now.tone === "bad" ? c.danger : now.tone === "plain" ? c.text : c.accentText;
  return (
    <Overlay level="flash" through>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <View key={now.id} role="status" aria-live="polite" {...({ dataSet: { in: "pop" } } as object)} style={{ minWidth: 190, maxWidth: 300, minHeight: 150, borderRadius: 24, paddingVertical: 22, paddingHorizontal: 20, gap: 10, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: dark ? 1 : 0, borderColor: c.border, boxShadow: shadow.float }}>
          <Icon name={now.icon} size={51} color={ink} fixed />
          <Text variant="headline" center style={{ fontSize: 18 }}>
            {now.title}
          </Text>
          {now.body ? (
            <Text variant="caption" tone="muted" center>
              {now.body}
            </Text>
          ) : null}
        </View>
      </View>
    </Overlay>
  );
}

function UndoLine() {
  const now = undoNow.use();
  useEffect(() => {
    if (!now?.commit || typeof document === "undefined") return;
    // 還沒送出就要離開網頁：馬上送，不可以弄丟。
    const go = () => document.visibilityState === "hidden" && settleUndo();
    document.addEventListener("visibilitychange", go);
    return () => document.removeEventListener("visibilitychange", go);
  }, [now]);
  return now ? <UndoCard key={now.id} now={now} /> : null;
}
function UndoCard({ now }: { now: Undo }) {
  const { c, sz, sp } = useTheme();
  const safe = useSafeAreaInsets();
  const left = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(left, { toValue: 0, duration: now.seconds * 1000, useNativeDriver: true }).start();
  }, [left, now]);
  return (
    <Overlay level="flash" through>
      <View style={{ flex: 1, justifyContent: "flex-end", alignItems: "center", paddingHorizontal: 12, paddingBottom: safe.bottom + sz(navHeight) + 14 }}>
        <View role="status" aria-live="polite" {...({ dataSet: { in: "rise" } } as object)} style={{ pointerEvents: "auto", width: "100%", maxWidth: 480, minHeight: sz(54), borderRadius: 18, overflow: "hidden", flexDirection: "row", alignItems: "center", gap: sp(10), paddingLeft: sp(16), paddingRight: sp(8), backgroundColor: c.ink, boxShadow: shadow.float }}>
          <Text lines={2} style={{ flex: 1, color: c.onInk, paddingVertical: 8 }}>
            {now.text}
          </Text>
          <Press onPress={takeBack} sound={false} style={{ minHeight: sz(40), paddingHorizontal: sp(16), borderRadius: 12, justifyContent: "center", backgroundColor: c.gold }}>
            <Text bold style={{ color: c.goldText }}>
              復原
            </Text>
          </Press>
          <Animated.View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: c.gold, transformOrigin: "left", transform: [{ scaleX: left }] }} />
        </View>
      </View>
    </Overlay>
  );
}
