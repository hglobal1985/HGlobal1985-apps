/**
 * 「美國總部亞達城」風格的置頂按鈕列（杜杜龍 2026-12-02）：這款風格全站沒有底部選單，
 * 原本底部的「作業」「通知（老師回覆）」「我的」「批改」改成跟首頁「老師回覆」一樣的按鈕（圖示方框＋下方描邊字），
 * 永遠固定在每一頁的最上方。首頁（AdaHome）本身已有同樣功能的按鈕，所以首頁不顯示這一列（AdaHome 用 useAdaHomeFlag 登記）。
 */
import { router, useFocusEffect, usePathname } from "expo-router";
import { useCallback, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Text, View, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { goBack } from "@/kit";
import { useSession } from "@/state/session";
import { Squish } from "./fx";
import { Sprite } from "./sprite";
import type { ArtName } from "./art";

const INK = "#4a3a5a";
let homeActive = false;
const subs = new Set<() => void>();
const setHome = (v: boolean) => {
  homeActive = v;
  subs.forEach((s) => s());
};
const sub = (l: () => void) => {
  subs.add(l);
  return () => {
    subs.delete(l);
  };
};
export const useAdaHome = (): boolean => useSyncExternalStore(sub, () => homeActive, () => homeActive);
/** 亞達城首頁掛載期間呼叫：告訴根版面「這一頁自己有按鈕，不用再畫置頂按鈕列」。 */
export function useAdaHomeFlag(): void {
  // 要用「畫面是否在最上層」判斷：堆疊裡下面那層的首頁還活著，但看的是交誼廳等其他頁，這時要顯示置頂按鈕列
  useFocusEffect(
    useCallback(() => {
      setHome(true);
      return () => setHome(false);
    }, []),
  );
}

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

export function AdaDock() {
  const { me } = useSession();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 4, paddingBottom: 2, paddingHorizontal: 10, flexDirection: "row", alignItems: "flex-start", gap: 4, backgroundColor: "#86d374", borderBottomWidth: 3, borderBottomColor: INK, zIndex: 40 }}>
      {path !== "/" ? <DockButton icon={<Text style={{ fontSize: 34, fontWeight: "900", color: INK, marginTop: -5 }}>‹</Text>} label="返回" onPress={goBack} /> : null}
      <View style={{ flex: 1 }} />
      <DockButton art="house" label="作業" on={path === "/"} onPress={() => router.navigate("/")} />
      <DockButton art="letter" label="老師回覆" badge={me?.unread ?? 0} on={path === "/notices"} onPress={() => router.navigate("/notices")} />
      {me?.staff ? <DockButton art="tick" label="批改" badge={me.toReview ?? 0} on={path.startsWith("/review")} onPress={() => router.navigate("/review")} /> : null}
      <DockButton art="farmer" label="我的" on={path === "/me"} onPress={() => router.navigate("/me")} />
    </View>
  );
}
