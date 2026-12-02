/**
 * 「美國總部亞達城」風格的浮動按鈕（杜杜龍 2026-12-02）：沒有漢堡選單、沒有返回鈕、沒有「我的」「作業」鈕。
 * - 花園首頁（與作業清單）：只有右上角一顆「老師回覆」（通知，紅色數字＝未讀）。
 * - 其他所有頁面與視窗：只有右上角一顆「✕」，按了關閉、回到上一層。
 * 首頁與交誼廳是滿版場景（useFullBleed 登記），按鈕直接浮在場景上；其他頁面內容自動往下留出空間，避免被蓋住。
 */
import { router, useFocusEffect, usePathname } from "expo-router";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import { Platform, StyleSheet, Text, View, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { goBack } from "@/kit";
import { setSoundOn, useSoundOn } from "@/lib/sound";
import { useSession } from "@/state/session";
import { Squish } from "./fx";
import { Sprite } from "./sprite";
import type { ArtName } from "./art";

const INK = "#4a3a5a";
let lastActivity: string | null = null;
/** 從哪一頁按「老師回覆」進信箱的：信箱是分頁，按 ✕ 要回到那一頁（不是分頁清單）。 */
let mailFrom: string | null = null;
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
    try {
      if (Platform.OS === "web") window.localStorage.setItem(LAST_KEY, id);
      else void SecureStore.setItemAsync(LAST_KEY, id);
    } catch {
      /* 存不了就算了（下次進來選第一份作業） */
    }
  }
}
const LAST_KEY = "homework.last-activity";
/** 上次進入的作業（開 App 時直接進它的交誼廳；杜杜龍 2026-12-02）。讀不到為 null。 */
export async function getLastActivity(): Promise<string | null> {
  if (lastActivity) return lastActivity;
  try {
    const v = Platform.OS === "web" ? window.localStorage.getItem(LAST_KEY) : await SecureStore.getItemAsync(LAST_KEY);
    return v || null;
  } catch {
    return null;
  }
}
let fullBleed = false;
let homeScreen = false;
let hidden = 0;
/** 目前登記「滿版」的頁面（每個頁面一個編號）。換頁時新頁面先登記、舊頁面後離開；用編號各管各的，舊頁面離開不會把新頁面的登記一起關掉
 *  （以前用單一開關，進交誼廳後首頁才離開、把「滿版」關掉，交誼廳以為還要為按鈕留 54px，左上角金幣就掉下來了）。 */
const bleedOwners = new Map<number, "home" | "hall">();
let bleedSeq = 0;
const syncBleed = () => {
  fullBleed = bleedOwners.size > 0;
  homeScreen = [...bleedOwners.values()].includes("home");
  subs.forEach((s) => s());
};
/** 滿版場景頁（首頁、交誼廳）呼叫：頁面在最上層期間，根版面不為浮動按鈕多留上方空間；kind="home" 表示花園首頁（右上顯示老師回覆而不是 ✕）。 */
export function useFullBleed(kind: "home" | "hall" = "hall"): void {
  useFocusEffect(
    useCallback(() => {
      const id = (bleedSeq += 1);
      bleedOwners.set(id, kind);
      syncBleed();
      return () => {
        bleedOwners.delete(id);
        syncBleed();
      };
    }, [kind]),
  );
}
export const useIsFullBleed = (): boolean => useSyncExternalStore(sub, () => fullBleed, () => fullBleed);
const useIsHomeScreen = (): boolean => useSyncExternalStore(sub, () => homeScreen, () => homeScreen);
/** 遊戲視窗開著時，浮動按鈕先藏起來（視窗自己有 ✕）。 */
export function useHideDock(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    hidden += 1;
    subs.forEach((s) => s());
    return () => {
      hidden -= 1;
      subs.forEach((s) => s());
    };
  }, [on]);
}
const useDockHidden = (): boolean => useSyncExternalStore(sub, () => hidden > 0, () => hidden > 0);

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
function FloatBtn({ icon, label, badge, onPress, tone }: { icon: ReactNode; label: string; badge?: number; onPress: () => void; tone?: "close" }) {
  return (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={badge ? `${label}，${badge} 則新訊息` : label}>
      <View style={{ alignItems: "center", width: 58 }}>
        <View style={[adaChip, { width: 48, height: 48, alignItems: "center", justifyContent: "center" }, tone === "close" ? { backgroundColor: "#ff6f91", borderColor: "#b8345a" } : null]}>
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

/** 喇叭小鈕（右上角主按鈕下面）：開關全站音效與背景音樂（杜杜龍 2026-12-02）。 */
function SoundToggle() {
  const sound = useSoundOn();
  return (
    <View style={{ position: "absolute", right: 72, top: 4 }}>
      <Squish onPress={() => setSoundOn(!sound)} accessibilityRole="button" accessibilityLabel={sound ? "關閉音樂與音效" : "開啟音樂與音效"}>
        <View style={[adaChip, { width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: sound ? "#fff2b8" : "#d7d3dc" }]}>
          <Text style={{ fontSize: 20, fontWeight: "900", color: INK }}>{sound ? "♪" : "×"}</Text>
        </View>
      </Squish>
    </View>
  );
}

/** 全站統一的浮動按鈕：花園首頁與作業清單＝「老師回覆」；其他頁面＝「✕ 關閉」（都在右上角）。 */
export function AdaDock() {
  const { me } = useSession();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const home = useIsHomeScreen();
  const hide = useDockHidden();
  if (hide) return null;
  const unread = me?.unread ?? 0;
  const top = insets.top + 6;
  // 交誼廳就是進 App 的第一頁（杜杜龍 2026-12-02）：右上角是「老師回覆」，不是 ✕
  const showMail = home || path === "/" || /^\/farm\/[^/]+$/.test(path);
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 70 }]}>
      <View style={{ position: "absolute", right: 6, top }}>
        <SoundToggle />
        {showMail ? (
          <FloatBtn icon={<Sprite name="letter" px={2.4} />} label="老師回覆" badge={unread} onPress={() => {
            mailFrom = path;
            router.push("/notices");
          }} />
        ) : (
          <FloatBtn tone="close" icon={<Text style={{ fontSize: 28, fontWeight: "900", color: "#fff", marginTop: -2 }}>✕</Text>} label="關閉" onPress={() => {
            // 從信箱按 ✕ 回到按「老師回覆」之前的那一頁；其他頁面回到上一頁
            // 中央花園（後花園地圖）的 ✕：回到這份作業的交誼廳
            const garden = /^\/garden\/([^/]+)$/.exec(path);
            if (garden) router.replace(`/farm/${garden[1]}` as never);
            else if (path === "/notices" && mailFrom) router.replace(mailFrom as never);
            else goBack();
          }} />
        )}
      </View>
    </View>
  );
}
