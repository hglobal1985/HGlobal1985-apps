import { leavePage } from "@/lib/nav-trail";
import { consumeFromSearch } from "@/lib/search-memory";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, usePathname } from "expo-router";
import { useCallback, useState, useSyncExternalStore, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { runGuarded } from "@/lib/unsaved-guard";
import { useTheme } from "@/theme/theme";
import { UI_SCALE } from "@/theme/ui-scale";
import { barHeight, minTouch } from "@/theme/tokens";
import { runPageBack } from "@/lib/page-back";

/**
 * 全站「上方返回工具列」的唯一來源（杜杜龍 2026-11-15 永久指示：所有頁面的上方工具列一律一致）。
 * 返回鍵（左）＋標題＋右側按鈕（編輯、分享…）；高度、字型、陰影都只在這裡定義。
 * 用法有兩種：①全站頁面堆疊（app/_layout.tsx 的 Stack header）自動套用；②頁面內的狀態頁（例如中心專屬頁）直接放這個元件。
 * safeTop＝畫面延伸到手機狀態列底下時，把安全區算進高度（頁面堆疊用 true；放在 Screen 裡的用 false，Screen 已經留了）。
 */
/**
 * backTo（杜杜龍 2026-11-17）：沒有上一頁可回（直接從分享網址進來）時，返回鍵要去的「上一層」頁面，例如中心主辦的課程＝該中心專屬頁。
 * 有上一頁就照常回上一頁；沒有傳 backTo 才用下面依網址判斷的預設。
 */
const TITLE_FS = 18;
/** 一行時字小於這個就改成換行（杜杜龍 2026-12-11）。 */
const TITLE_MIN = 15;
const TITLE_LH = 1.18;

export function TopBar({ title, onBack, right, safeTop = false, shadow = !safeTop, backTo, backAlways }: { title: string; onBack?: () => void; right?: ReactNode; safeTop?: boolean; shadow?: boolean; backTo?: string; /** 一律去 backTo（不管有沒有上一頁）：例如清單頁返回一定回到寰宇大學並定位到那張卡。 */ backAlways?: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const fallback = path.startsWith("/course") || path.startsWith("/learn") ? "/courses" : path.startsWith("/orders") || path.startsWith("/admin") || path.startsWith("/settings") || path.startsWith("/achievements") ? "/me" : "/";
  const back = onBack ?? (() => {
    if (runPageBack()) return; // 頁面裡還有一層可以退（相簿的資料夾、單道食譜…），先退那一層
    const fromSearch = consumeFromSearch(); // 從搜尋結果點進來：返回一定回到搜尋結果那一頁（杜杜龍 2026-11-25）
    // 回上一頁全站只有一個做法（leavePage）：真的從別頁走進來就回那一頁；直接開網址、被瀏覽器重新載入、底部選單的頁面就回實際走過的上一頁，都沒有才去預設的上一層（杜杜龍 2026-12-17）。
    leavePage(backTo ?? fallback, { skipHistory: !!backAlways && !fromSearch });
  });
  const top = safeTop ? insets.top : 0;
  // 標題完整顯示不出現「…」（杜杜龍 2026-12-10）：量出標題可用寬度，字太多就自動縮小字級。
  const [titleW, setTitleW] = useState(0);
  const units = [...title].reduce((n, ch) => n + (ch.charCodeAt(0) < 128 ? (ch === " " ? 0.32 : 0.6) : 1), 0);
  // 空間不夠（右邊按鈕多、名稱長）時改成「縮小字體＋換兩行或三行」（杜杜龍 2026-12-11，取代強制一行）：先試一行，字會小於 TITLE_MIN 才換兩行，再不夠換三行；
  // 每一種行數都要塞得進標題列的高度。三行仍放不下才用最小字 11（不出現「…」）。
  const fit = (lines: number) => {
    const byWidth = ((titleW - 2) * lines * (lines > 1 ? 0.86 : 1)) / (units * 1.04); // 換行時每行尾端會留空，打 86 折
    const byHeight = (barHeight - 6) / (lines * TITLE_LH);
    return Math.floor(Math.min(TITLE_FS, byWidth, byHeight) * 10) / 10;
  };
  const pick = !titleW || !units ? { lines: 1, fs: TITLE_FS } : ([1, 2, 3].map((n) => ({ lines: n, fs: fit(n) })).find((x) => x.fs >= TITLE_MIN) ?? { lines: 3, fs: Math.max(11, fit(3)) });
  const titleFs = pick.fs;
  return (
    <View style={styles.wrap} nativeID="app-top-bar">
      <View style={[styles.bar, { height: barHeight + top, paddingTop: top, backgroundColor: c.surface }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="返回上一頁" hitSlop={8} onPress={() => runGuarded(back)} style={styles.back}>
          <Ionicons name="arrow-back" size={26} color={c.text} />
        </Pressable>
        <View style={styles.titleBox} onLayout={(e) => setTitleW(Math.floor(e.nativeEvent.layout.width))}>
          <Text numberOfLines={pick.lines} ellipsizeMode="clip" accessibilityRole="header" style={[styles.title, { color: c.text, fontSize: titleFs, lineHeight: Math.round(titleFs * TITLE_LH) }]}>
            {title}
          </Text>
        </View>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {/* 放在頁面內容裡的工具列（例如中心專屬頁）自己畫下緣陰影；全站頁面堆疊的標題列改由根版面的 TopBarShadow 統一疊上去（頁面內容會蓋住標題列本身的陰影）。 */}
      {shadow ? (
        <View pointerEvents="none" style={styles.shadow}>
          <ShadowStrips />
        </View>
      ) : null}
    </View>
  );
}

/** 下緣陰影：四層由深到淺的漸層，與底部主選單的陰影呼應。 */
function ShadowStrips() {
  return (
    <>
      {[0.16, 0.1, 0.05, 0.02].map((o, i) => (
        <View key={i} style={{ height: 2, backgroundColor: `rgba(0,0,0,${o})` }} />
      ))}
    </>
  );
}

// 底部選單的主分頁沒有堆疊標題列；新增主分頁要加進來（杜杜龍 2026-12-19 回報「搜尋」分頁上方多一條陰影＝漏加 /search）。
const TAB_ROOTS = new Set(["/", "/search", "/courses", "/learning", "/notices", "/me"]);
/**
 * 自己畫上方工具列、沒有堆疊標題列的頁面（Stack.Screen headerShown:false）：不疊這條陰影。
 * 杜杜龍 2026-12-19 回報聊天室工具列中間多一條陰影（就是這條陰影疊在聊天室自己的工具列上）。新增 headerShown:false 的頁面要加進來。
 */
const NO_STACK_HEADER = /^\/(chat\/(\d+|secretary)|recipe\/)/;

/** 會換樣式的頁面（自己畫工具列、或改回全站標題列）網址一樣，用這個告訴根版面「現在不要疊陰影」；離開這一頁就自動恢復（杜杜龍 2026-12-22）。 */
let ownBars = 0;
const barListeners = new Set<() => void>();
const setOwnBars = (d: number) => {
  ownBars += d;
  barListeners.forEach((f) => f());
};
export function useOwnTopBar() {
  useFocusEffect(
    useCallback(() => {
      setOwnBars(1);
      return () => setOwnBars(-1);
    }, []),
  );
}

/** 全站頁面堆疊標題列的下緣陰影（放在根版面，疊在所有頁面內容上）。五個主分頁與登入中繼頁沒有堆疊標題列，不顯示。 */
export function TopBarShadow() {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const own = useSyncExternalStore((f) => (barListeners.add(f), () => void barListeners.delete(f)), () => ownBars > 0, () => false);
  if (own || TAB_ROOTS.has(path) || path.startsWith("/auth") || NO_STACK_HEADER.test(path)) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: insets.top + barHeight, zIndex: 20 }}>
      <ShadowStrips />
    </View>
  );
}

/** 上方工具列右側的按鈕（圖示＋文字）：「編輯」「分享」等都用它，字型與間距永遠一樣。tone＝accent（綠色，例如編輯）、text（一般文字色，例如分享）或 white（白色：疊在黑色影片上的透明工具列，例如首頁短影音，杜杜龍 2026-12-21）。 */
export function TopBarButton({ label, icon, iconName, onPress, tone = "accent", accessibilityLabel }: { label: string; icon?: ReactNode; iconName?: React.ComponentProps<typeof Ionicons>["name"]; onPress: () => void; tone?: "accent" | "text" | "white"; accessibilityLabel?: string }) {
  const { c } = useTheme();
  const color = tone === "white" ? "#FFFFFF" : tone === "accent" ? c.accent : c.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} hitSlop={8} style={styles.btn}>
      {icon ?? (iconName ? <Ionicons name={iconName} size={22} color={color} /> : null)}
      <Text style={{ color, fontSize: 17, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { zIndex: 10, position: "relative" },
  bar: { flexDirection: "row", alignItems: "center" },
  // 平板上圖示會被放大 1.3 倍，按鈕寬度也要跟著放大，否則箭頭會超出按鈕左緣、貼到畫面邊（杜杜龍 2026-11-26 iPad 實測）。
  back: { width: Math.round(48 * UI_SCALE), height: 48, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  titleBox: { flex: 1, minWidth: 0, marginLeft: 4 },
  title: { fontSize: TITLE_FS, fontWeight: "500" },
  right: { flexDirection: "row", alignItems: "center", paddingRight: 6 },
  btn: { minWidth: minTouch, height: 40, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 6 },
  shadow: { position: "absolute", left: 0, right: 0, top: "100%" },
});
