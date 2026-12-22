import Ionicons from "@expo/vector-icons/Ionicons";
import { router, usePathname, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Dimensions, Keyboard, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { runGuarded } from "@/lib/unsaved-guard";
import { getBottomGap, onBottomGap } from "@/lib/bottom-gap";
import { MODE_PROFILES, useModeProfile } from "@/lib/app-mode";
import * as NavConfig from "@/lib/nav-tabs";
import { MODE_PAGE, NAV_TABS, onModeKey, useNavBadges, useNavHidden, useNavSkin, useNavTrack } from "@/lib/nav-tabs";

/** App 在 lib/nav-tabs.tsx 宣告 `export const SHOW_MODE_KEY = false` 就不顯示右邊的模式鍵（繳作業系統已取消至尊模式；沒宣告的 App 照舊顯示）。 */
const SHOW_MODE_KEY = (NavConfig as { SHOW_MODE_KEY?: boolean }).SHOW_MODE_KEY !== false;
/** App 選擇性提供的迷你新手提示（nav-types 的 NavHint）；沒提供就永遠沒有。 */
const useNavHint: (pathname: string) => NavHint | null = (NavConfig as { useNavHint?: (p: string) => NavHint | null }).useNavHint ?? (() => null);
import { CrownIcon } from "@/features/elder/crown-icon";
import { useLayout } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { UI_SCALE } from "@/theme/ui-scale";
import { AppText } from "@/ui/text";
import type { NavHint, NavIconName } from "./nav-types";

/**
 * 底部主選單（共用元件：寰宇行動大學與寰宇繳作業系統同一個；杜杜龍 2026-11-26）。
 * 外觀、動畫、至尊／超派模式鍵都在這裡；每個 App 只在自己的 src/lib/nav-tabs.tsx 提供：
 * NAV_TABS（分頁清單）、useNavBadges（未讀數）、useNavHidden（目前要藏起來的分頁）、useNavSkin（特殊配色；目前兩個 App 都沒有用到，回傳 null）、useNavTrack（記住分頁位置）、onModeKey（按模式鍵）、MODE_PAGE（模式頁網址）。
 * 要顯示哪些分頁、選單要不要放大，看各 App 的模式設定檔（lib/app-mode.tsx 的 tabs、bigNav、modeKey）。
 */

/** 底部分頁列高度（杜杜龍 2026-11-20：比一般工具列矮一點）。 */
const navHeight = Math.round((UI_SCALE > 1 ? 58 : 50) * UI_SCALE);
/** 至尊模式（杜杜龍 2026-11-24）：底部選單加高、字與圖示加大（固定大小，不跟著至尊字體倍數再放大，否則四個分頁會擠不下）。 */
const elderNavHeight = Math.round((UI_SCALE > 1 ? 80 : 72) * UI_SCALE);
/** 超派模式的模式鍵圖示（杜杜龍 2026-11-24 從五個方案挑選：方案 3 火箭）。 */
const MAKER_ICON: NavIconName = "rocket-outline";
/** 只吃平板／電腦倍數、不吃至尊模式倍數（lib/global-scale.ts）。 */
const UI_ONLY = { dataSet: { uiOnly: "" } } as object;

/**
 * 底部分頁列：放在根版面，所有頁面都會顯示，不會被推入的頁面蓋掉。
 * 登入中繼頁（/auth/*）與手機鍵盤開啟時隱藏。
 */
/**
 * 暫時把整條主選單收起來（杜杜龍 2026-12-22：短影音的 IG 式留言面板打開時蓋住主選單，最下面只剩 emoji 列＋輸入列；關閉後選單回來）。
 * 呼叫的地方負責在關閉時還原（hideNavBar(false)）。
 */
let navSuppressed = false;
const navSubs = new Set<(v: boolean) => void>();
export function hideNavBar(v: boolean) {
  if (navSuppressed === v) return;
  navSuppressed = v;
  navSubs.forEach((f) => f(v));
}
function useNavSuppressed() {
  const [v, setV] = useState(navSuppressed);
  useEffect(() => {
    navSubs.add(setV);
    setV(navSuppressed);
    return () => void navSubs.delete(setV);
  }, []);
  return v;
}

export function BottomBar() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const badges = useNavBadges();
  const skin = useNavSkin();
  // 至尊模式：分頁較少、選單放大；最右邊的模式鍵（超派模式顯示「至尊」、至尊模式顯示「超派」）。
  const profile = useModeProfile();
  const elder = profile.bigNav;
  const hiddenTabs = useNavHidden();
  const shown = profile.tabs.filter((k) => !hiddenTabs.includes(k)).map((k) => NAV_TABS.find((t) => t.key === k)!).filter(Boolean);
  const [keyboard, setKeyboard] = useState(false);
  // 加到主畫面的 App 底部多出的一塊（lib/bottom-gap.ts）：它本身就是底部安全距離，選單不再額外留白；一般瀏覽器分頁沒有這一塊，才自己留一點。
  const [edge, setEdge] = useState(getBottomGap());
  useEffect(() => onBottomGap(setEdge), []);
  // 大螢幕（杜杜龍 2026-11-18）：分頁集中在中間（不要散在整條寬螢幕兩端），圖示與文字放大一點。
  const { large } = useLayout();
  const iconSize = elder ? (UI_SCALE > 1 ? 36 : 30) : UI_SCALE > 1 ? 30 : 24; // 平板放大由 lib/global-scale.ts 統一處理；平板再加大（杜杜龍 2026-11-20）
  const iconBox = Math.round((iconSize + 4) * UI_SCALE); // 圖示本身會被全站放大，外框也要跟著放大，否則圖示會壓到下面的文字
  useEffect(() => {
    if (Platform.OS === "web") return;
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboard(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboard(false));
    return () => (show.remove(), hide.remove());
  }, []);
  useNavTrack(pathname);
  const hint = useNavHint(pathname);
  const [rowW, setRowW] = useState(0);
  // 提示出現時，點螢幕任意處（包括提示本身）就關掉（網頁：不攔截那一下點擊，照常作用）。
  useEffect(() => {
    if (!hint || Platform.OS !== "web" || typeof document === "undefined") return;
    const off = () => hint.dismiss();
    document.addEventListener("pointerdown", off, true);
    return () => document.removeEventListener("pointerdown", off, true);
  }, [hint]);
  // 網頁（加到主畫面的 App）：選單下方若有沒被畫面蓋到的區塊，底色與選單同色，不會露出白色。
  const barBg = skin ? skin.bg : c.navBar;
  // 聊天室、好友、加好友頁（/chat/…）也一律顯示底部選單（杜杜龍 2026-12-18：和會員聊天打字的畫面，主選單不可隱藏）；輸入列在選單上面。
  const suppressed = useNavSuppressed();
  const hidden = pathname.startsWith("/auth") || keyboard || suppressed;
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined" || hidden) return;
    const el = document.documentElement;
    const old = el.style.backgroundColor;
    el.style.backgroundColor = barBg;
    return () => {
      el.style.backgroundColor = old;
    };
  }, [barBg, hidden]);
  // 模式鍵固定顯示目前的模式（杜杜龍 2026-12-07：取消「超派／至尊」輪流閃爍的動畫，常常亂閃）。
  const showElder = profile.key === "elder";
  if (hidden) return null;
  // 在模式頁時，模式鍵跟其他分頁一樣亮起黃色膠囊。
  const modeOn = !skin && !!MODE_PAGE && pathname === MODE_PAGE;
  const modeColor = modeOn ? c.navPillText : "#FFFFFF";
  const labelSize = elder ? (UI_SCALE > 1 ? 19 : 17) : UI_SCALE > 1 ? 16 : 12;
  const tabStyle = [styles.tab, elder && { minHeight: elderNavHeight }];
  return (
    <View style={[styles.bar, elder && { minHeight: elderNavHeight }, { backgroundColor: barBg, paddingBottom: edge > 0 ? 0 : Math.min(insets.bottom, UI_SCALE > 1 ? 8 : 20) }]} accessibilityRole="tablist">
      {/* App 上（沒有網頁的點擊監聽）：提示出現時鋪一層透明遮罩，點任意處關掉提示。 */}
      {hint && Platform.OS !== "web" ? <Pressable accessibilityLabel="關閉提示" onPress={hint.dismiss} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: Dimensions.get("window").height }} /> : null}
      <View style={[styles.row, large && styles.rowLarge]} onLayout={(e) => setRowW(e.nativeEvent.layout.width)}>
        {hint && rowW ? (() => {
          const n = shown.length + (skin || !SHOW_MODE_KEY ? 0 : 1);
          const i = shown.findIndex((t) => t.key === hint.key);
          if (i < 0) return null;
          const cx = ((i + 0.5) / n) * rowW;
          const W = 170;
          const left = Math.max(8, Math.min(rowW - W - 8, cx - W / 2));
          return (
            <Pressable onPress={hint.dismiss} accessibilityRole="alert" accessibilityLabel={`${hint.text}（點一下關閉）`} style={[styles.hint, { left, width: W, backgroundColor: c.navPill, borderColor: c.accent }]}>
              <AppText variant="callout" style={{ color: c.navPillText, fontWeight: "800", textAlign: "center", flex: 1 }} {...UI_ONLY}>
                {hint.text}
              </AppText>
              {/* 提示泡泡＝黃色填滿＋綠色外框、三角形箭頭綠色填滿（杜杜龍 2026-12-10）。 */}
              <View style={[styles.hintArrow, { left: cx - left - 8, borderTopColor: c.accent }]} />
            </Pressable>
          );
        })() : null}
        {shown.map((t) => {
          const on = !skin && t.match(pathname);
          // 方案 1（杜杜龍 2026-11-20）：整條深綠實心、白字白圖示；目前所在分頁是黃色膠囊＋深色字。特殊配色維持自己的樣式。
          const color = skin ? skin.fg : on ? c.navPillText : "#FFFFFF";
          const badge = badges[t.key] ?? 0;
          return (
            <Pressable
              key={t.key}
              style={tabStyle}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t.a11y ?? t.title}
              onPress={() => runGuarded(() => (t.onPress ? t.onPress(t.match(pathname)) : router.navigate(t.href as Href)))}
            >
              <View style={[styles.cell, elder && styles.cellElder, on && { backgroundColor: c.navPill }]}>
                <View style={{ width: iconBox, height: iconBox, alignItems: "center", justifyContent: "center" }}>
                  {t.renderIcon ? t.renderIcon(iconSize, color, on) : <Ionicons name={on ? t.active : t.icon} size={iconSize} color={color} {...({ uiOnly: true } as object)} />}
                  {badge > 0 ? (
                    <View style={[styles.badge, { backgroundColor: "#E0382E", borderColor: barBg }]}>
                      <AppText variant="caption" style={{ color: "#FFFFFF", fontSize: elder ? 13 : 10, lineHeight: elder ? 15 : 12, fontWeight: "700" }} {...UI_ONLY}>
                        {badge > 9 ? "9+" : String(badge)}
                      </AppText>
                    </View>
                  ) : null}
                </View>
                <AppText variant="caption" numberOfLines={1} style={{ color, fontWeight: "800", fontSize: labelSize, lineHeight: Math.round(labelSize * 1.2) }} {...UI_ONLY}>
                  {t.title}
                </AppText>
              </View>
            </Pressable>
          );
        })}
        {/* 模式鍵（杜杜龍 2026-11-24）：放在最右邊，樣式跟其他分頁一樣；文字與圖示顯示「目前的模式」。特殊配色時不顯示。 */}
        {skin || !SHOW_MODE_KEY ? null : (
          <Pressable
            style={tabStyle}
            accessibilityRole="button"
            accessibilityLabel={profile.key === "elder" ? `目前是${profile.name}模式。按這裡調整或換回${MODE_PROFILES.super.name}模式` : `目前是${profile.name}模式。按這裡切換到${MODE_PROFILES.elder.name}模式（大字簡易版）`}
            onPress={() => runGuarded(onModeKey)}
          >
            <View style={[styles.cell, elder && styles.cellElder, modeOn && { backgroundColor: c.navPill }]}>
              <View style={{ width: iconBox, height: iconBox, alignItems: "center", justifyContent: "center" }}>
                {showElder ? <CrownIcon size={Math.round(iconSize * UI_SCALE)} color={modeColor} /> : <Ionicons name={MAKER_ICON} size={iconSize} color={modeColor} {...({ uiOnly: true } as object)} />}
              </View>
              <AppText variant="caption" numberOfLines={1} style={{ color: modeColor, fontWeight: "800", fontSize: labelSize, lineHeight: Math.round(labelSize * 1.2) }} {...UI_ONLY}>
                {showElder ? MODE_PROFILES.elder.name : profile.name}
              </AppText>
            </View>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { alignItems: "center", minHeight: navHeight, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: -3 }, elevation: 10 },
  row: { flexDirection: "row", width: "100%" },
  rowLarge: { maxWidth: 760 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 3, paddingBottom: 3, minHeight: navHeight },
  cell: { alignItems: "center", justifyContent: "center", gap: UI_SCALE > 1 ? 4 : 1, paddingVertical: UI_SCALE > 1 ? 6 : 3, paddingHorizontal: UI_SCALE > 1 ? 12 : 8, borderRadius: 16, minWidth: UI_SCALE > 1 ? 100 : 56 },
  cellElder: { paddingHorizontal: 6, paddingVertical: UI_SCALE > 1 ? 8 : 6, minWidth: UI_SCALE > 1 ? 110 : 66 },
  hint: { position: "absolute", bottom: "100%", marginBottom: 10, flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 2, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 12, zIndex: 50 },
  hintArrow: { position: "absolute", bottom: -10, width: 0, height: 0, borderLeftWidth: 8, borderRightWidth: 8, borderTopWidth: 8, borderLeftColor: "transparent", borderRightColor: "transparent" },
  badge: { position: "absolute", top: -4, right: -12, minWidth: 16, height: 16, borderRadius: 8, borderWidth: 1.5, paddingHorizontal: 3, alignItems: "center", justifyContent: "center" },
});
