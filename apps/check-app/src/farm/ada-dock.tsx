/**
 * 「美國總部亞達城」風格的浮動按鈕（杜杜龍 2026-12-02：頂端的按鈕列太占空間，改成浮在畫面上、不占版面）：
 * 左上角一顆「返回」，右上角一顆「選單」——按下展開成一排按鈕（作業、老師回覆〔通知〕、批改〔老師才有〕、我的），點旁邊收起。
 * 每一頁都一樣、位置固定。首頁與交誼廳是滿版場景（useFullBleed 登記），按鈕直接浮在場景上；
 * 其他頁面的內容會自動往下留出一點空間（根版面把上方安全區加大），避免被按鈕蓋住。
 */
import { router, useFocusEffect, usePathname } from "expo-router";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { goBack } from "@/kit";
import { useSession } from "@/state/session";
import { Squish } from "./fx";
import { Sprite } from "./sprite";
import type { ArtName } from "./art";

const INK = "#4a3a5a";
let lastActivity: string | null = null;
const subs = new Set<() => void>();
const sub = (l: () => void) => {
  subs.add(l);
  return () => {
    subs.delete(l);
  };
};
/** 記住最近進入的作業：置頂列的「作業」鈕永遠回到它的首頁（不用每次從清單重新點進去）。 */
export function rememberActivity(id: string): void {
  if (id && id !== lastActivity) {
    lastActivity = id;
    subs.forEach((s) => s());
  }
}
let fullBleed = false;
const setBleed = (v: boolean) => {
  fullBleed = v;
  subs.forEach((s) => s());
};
/** 滿版場景頁（首頁、交誼廳）呼叫：頁面在最上層期間，根版面不為浮動按鈕多留上方空間。 */
export function useFullBleed(): void {
  useFocusEffect(
    useCallback(() => {
      setBleed(true);
      return () => setBleed(false);
    }, []),
  );
}
export const useIsFullBleed = (): boolean => useSyncExternalStore(sub, () => fullBleed, () => fullBleed);
const useLastActivity = (): string | null => useSyncExternalStore(sub, () => lastActivity, () => lastActivity);

/** 外圈深色描邊的字。 */
export function OutlinedLabel({ children, size = 12, color = "#fff" }: { children: string; size?: number; color?: string }) {
  const base: TextStyle = { fontSize: size, fontWeight: "900", textAlign: "center" };
  const offs: [number, number][] = [[-2, 0], [2, 0], [0, -2], [0, 2], [-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]];
  return (
    <View>
      {offs.map(([x, y], i) => (
        <Text key={i} style={[base, { position: "absolute", left: x, top: y, right: -x, color: INK }]}>{children}</Text>
      ))}
      <Text style={[base, { color }]}>{children}</Text>
    </View>
  );
}

export const adaChip = { backgroundColor: "#fff2b8", borderWidth: 3, borderColor: INK, borderTopLeftRadius: 20, borderTopRightRadius: 10, borderBottomRightRadius: 18, borderBottomLeftRadius: 10 } as const;

export function DockButton({ art, icon, label, badge, on, onPress }: { art?: ArtName; icon?: ReactNode; label: string; badge?: number; on?: boolean; onPress: () => void }) {
  return (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={badge ? `${label}，${badge} 則新訊息` : label}>
      <View style={{ alignItems: "center", width: 64 }}>
        <View style={[adaChip, { width: 52, height: 52, alignItems: "center", justifyContent: "center", backgroundColor: on ? "#ffd23f" : "#fff2b8" }]}>
          {icon ?? (art ? <Sprite name={art} px={2.4} /> : null)}
          {badge ? (
            <View style={{ position: "absolute", top: -9, right: -9, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: "#f0453a", borderWidth: 2.5, borderColor: "#fff", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 }}>
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>{badge > 99 ? "99+" : badge}</Text>
            </View>
          ) : null}
        </View>
        <OutlinedLabel>{label}</OutlinedLabel>
      </View>
    </Squish>
  );
}

/** 浮動小按鈕（圓角方框＋下方描邊字）。 */
function FloatBtn({ icon, label, badge, onPress }: { icon: ReactNode; label: string; badge?: number; onPress: () => void }) {
  return (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={badge ? `${label}，${badge} 則新訊息` : label}>
      <View style={{ alignItems: "center", width: 54 }}>
        <View style={[adaChip, { width: 46, height: 46, alignItems: "center", justifyContent: "center" }]}>
          {icon}
          {badge ? (
            <View style={{ position: "absolute", top: -8, right: -8, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: "#f0453a", borderWidth: 2.5, borderColor: "#fff", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 }}>
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 11 }}>{badge > 99 ? "99+" : badge}</Text>
            </View>
          ) : null}
        </View>
        <OutlinedLabel size={11}>{label}</OutlinedLabel>
      </View>
    </Squish>
  );
}

/** 全站統一的浮動按鈕：左上「返回」、右上「選單」（展開：作業、老師回覆、批改、我的）。 */
export function AdaDock() {
  const { me } = useSession();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const last = useLastActivity();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const go = (to: string) => {
    setOpen(false);
    router.navigate(to as never);
  };
  const unread = me?.unread ?? 0;
  const review = me?.staff ? me.toReview ?? 0 : 0;
  const top = insets.top + 6;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 70 }]}>
      {path !== "/" ? (
        <View style={{ position: "absolute", left: 6, top }}>
          <FloatBtn icon={<Text style={{ fontSize: 32, fontWeight: "900", color: INK, marginTop: -4 }}>‹</Text>} label="返回" onPress={goBack} />
        </View>
      ) : null}
      <View style={{ position: "absolute", right: 6, top }}>
        <FloatBtn icon={<Text style={{ fontSize: 26, fontWeight: "900", color: INK, marginTop: -2 }}>{open ? "✕" : "☰"}</Text>} label={open ? "收起" : "選單"} badge={open ? 0 : unread + review} onPress={() => setOpen((o) => !o)} />
      </View>
      {open ? (
        <>
          <Pressable accessibilityLabel="收起選單" onPress={() => setOpen(false)} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(40,30,50,.28)" }]} />
          <View style={{ position: "absolute", right: 6, top: top + 66, flexDirection: "row", gap: 2, backgroundColor: "#fffdf0", borderWidth: 3, borderColor: INK, borderTopLeftRadius: 20, borderTopRightRadius: 8, borderBottomRightRadius: 18, borderBottomLeftRadius: 8, paddingHorizontal: 8, paddingTop: 10, paddingBottom: 2 }}>
            <DockButton art="house" label="作業" onPress={() => go(last ? `/activity/${last}` : "/")} />
            <DockButton art="letter" label="老師回覆" badge={unread} onPress={() => go("/notices")} />
            {me?.staff ? <DockButton art="tick" label="批改" badge={review} onPress={() => go("/review")} /> : null}
            <DockButton art="farmer" label="我的" onPress={() => go("/me")} />
          </View>
        </>
      ) : null}
    </View>
  );
}
