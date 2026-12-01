/**
 * 「美國總部亞達城」風格的置頂按鈕列（杜杜龍 2026-12-02）：這款風格全站沒有底部選單，
 * 原本底部的「作業」「通知（老師回覆）」「我的」「批改」改成跟首頁「老師回覆」一樣的按鈕（圖示方框＋下方描邊字），
 * 永遠固定在每一頁的最上方。首頁（AdaHome）本身已有同樣功能的按鈕，所以首頁不顯示這一列（AdaHome 用 useAdaHomeFlag 登記）。
 */
import { router, usePathname } from "expo-router";
import { useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Text, View, type TextStyle } from "react-native";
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

/**
 * 全站統一的置頂按鈕列（亞達城風格，每一頁都一樣、位置固定）：左邊「返回」（第一層頁面沒有）；
 * 右邊「作業」（回到最近進入的作業首頁，沒有就回清單）、「老師回覆」（通知）、「批改」（老師才有）、「我的」。
 */
export function AdaDock() {
  const { me } = useSession();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const last = useLastActivity();
  const home = path === "/" || path.startsWith("/activity");
  return (
    <View style={{ paddingTop: insets.top + 4, paddingBottom: 4, paddingHorizontal: 10, flexDirection: "row", alignItems: "flex-start", gap: 4, backgroundColor: "#9ad7ff", borderBottomWidth: 3, borderBottomColor: INK, zIndex: 40 }}>
      {path !== "/" ? <DockButton icon={<Text style={{ fontSize: 34, fontWeight: "900", color: INK, marginTop: -5 }}>‹</Text>} label="返回" onPress={goBack} /> : null}
      <View style={{ flex: 1 }} />
      <DockButton art="house" label="作業" on={home} onPress={() => (last ? router.navigate(`/activity/${last}`) : router.navigate("/"))} />
      <DockButton art="letter" label="老師回覆" badge={me?.unread ?? 0} on={path === "/notices"} onPress={() => router.navigate("/notices")} />
      {me?.staff ? <DockButton art="tick" label="批改" badge={me.toReview ?? 0} on={path.startsWith("/review")} onPress={() => router.navigate("/review")} /> : null}
      <DockButton art="farmer" label="我的" on={path === "/me"} onPress={() => router.navigate("/me")} />
    </View>
  );
}
