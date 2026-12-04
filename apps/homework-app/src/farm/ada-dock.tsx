/**
 * 「美國總部亞達城」風格的浮動按鈕（杜杜龍 2026-12-02）：沒有漢堡選單、沒有返回鈕、沒有「我的」「作業」鈕。
 * - 花園首頁（與作業清單）：只有右上角一顆「班主任回覆」（通知，紅色數字＝未讀）。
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
import { useSession } from "@/state/session";
import { Squish } from "./fx";
import { Sprite } from "./sprite";
import { Mci } from "./ui";
import type { ArtName } from "./art";
import { INK } from "./util";

let lastActivity: string | null = null;
/** 從哪一頁按「班主任回覆」進信箱的：信箱是分頁，按 ✕ 要回到那一頁（不是分頁清單）。 */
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
/** 課程編號對照（杜杜龍 2026-12-02：網址用純數字短編號 /1、/2…）：看過的課程記在記憶體，要回交誼廳時用得到。 */
const courseNos = new Map<string, number>();
export function noteCourse(id: string, shortNo: number): void {
  if (id && shortNo) courseNos.set(id, shortNo);
}
/** 某門課程交誼廳的網址（有編號用編號，不然退回用課程代碼）。 */
export const hallHref = (id: string): never => `/${courseNos.get(id) ?? id}` as never;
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
let hidden = 0;
/** 目前登記「滿版」的頁面（每個頁面一個編號）。換頁時新頁面先登記、舊頁面後離開；用編號各管各的，舊頁面離開不會把新頁面的登記一起關掉
 *  （以前用單一開關，進交誼廳後首頁才離開、把「滿版」關掉，交誼廳以為還要為按鈕留 54px，左上角金幣就掉下來了）。 */
const bleedOwners = new Set<number>();
let bleedSeq = 0;
const syncBleed = () => {
  fullBleed = bleedOwners.size > 0;
  subs.forEach((s) => s());
};
/** 滿版場景頁（首頁、交誼廳）呼叫：頁面在最上層期間，根版面不為浮動按鈕多留上方空間；kind="home" 表示花園首頁（右上顯示班主任回覆而不是 ✕）。 */
export function useFullBleed(): void {
  useFocusEffect(
    useCallback(() => {
      const id = (bleedSeq += 1);
      bleedOwners.add(id);
      syncBleed();
      return () => {
        bleedOwners.delete(id);
        syncBleed();
      };
    }, []),
  );
}
export const useIsFullBleed = (): boolean => useSyncExternalStore(sub, () => fullBleed, () => fullBleed);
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

/** 一圈圓形外框的 text-shadow：外圈 24 個方向、內圈 12 個方向（半徑一半），把筆畫的縫隙補滿。 */
export function ringShadow(r: number, color: string = INK): string {
  const pts: string[] = [];
  for (let i = 0; i < 24; i += 1) pts.push(`${(r * Math.cos((i * Math.PI) / 12)).toFixed(2)}px ${(r * Math.sin((i * Math.PI) / 12)).toFixed(2)}px 0 ${color}`);
  for (let i = 0; i < 12; i += 1) pts.push(`${((r / 2) * Math.cos((i * Math.PI) / 6)).toFixed(2)}px ${((r / 2) * Math.sin((i * Math.PI) / 6)).toFixed(2)}px 0 ${color}`);
  return pts.join(",");
}

/** 外圈深色描邊的字。 */
export function OutlinedLabel({ children, size = 12, color = "#fff" }: { children: string; size?: number; color?: string }) {
  // 網頁：字不換行（「班主任回覆」在較寬的螢幕上曾折成兩行；杜杜龍 2026-12-03）
  const base: TextStyle = { fontSize: size, fontWeight: "900", textAlign: "center", ...(Platform.OS === "web" ? ({ whiteSpace: "nowrap" } as object) : null) };
  // 網頁：圓形外圈描邊——用多個不同角度的 text-shadow 疊成一圈（外圈一圈＋內圈半徑一半），轉角是圓的、不會有尖角；
  // 不用 -webkit-text-stroke（Chrome 的轉角是尖的，反而更刺；杜杜龍 2026-12-04：舊的「複製 8 份偏移」在筆畫轉折處會刺刺的）
  if (Platform.OS === "web") return <Text style={[base, { color, textShadow: ringShadow(Math.max(1.6, size * 0.14)) } as object]}>{children}</Text>;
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
function FloatBtn({ icon, label, badge, onPress, tone, a11y }: { icon: ReactNode; label: string; badge?: number; onPress: () => void; tone?: "close"; a11y?: string }) {
  return (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y ?? (badge ? `${label}，${badge} 則新訊息` : label)}>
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

/** 瀏覽軌跡（杜杜龍 2026-12-02：右上角返回鈕要寫出「會回到哪一頁」的簡稱）：換頁時記錄；退回上一頁時把最後一筆拿掉。 */
const trail: string[] = [];
function track(path: string): void {
  const n = trail.length;
  if (trail[n - 1] === path) return;
  if (n >= 2 && trail[n - 2] === path) trail.pop();
  else trail.push(path);
  if (trail.length > 40) trail.shift();
}
/** 交誼廳的網址：`/`（上次的課程）或 `/<課程編號>`；其他單一段的網址是固定頁面（我的、班主任回覆、批改分頁）。 */
const isHallPath = (p: string): boolean => p === "/" || (/^\/[^/]+$/.test(p) && !/^\/(me|notices|review|garden)$/.test(p));
/** 頁面的簡稱（四個字以內）。 */
export function pageName(p: string): string {
  if (isHallPath(p)) return "交誼廳";
  if (p.startsWith("/activity/")) return "大花園";
  if (p === "/garden") return "後花園";
  if (p.startsWith("/garden/")) return "他的花園";
  if (p.startsWith("/item/")) return "作業";
  if (p.startsWith("/me")) return "我的";
  if (p.startsWith("/notices")) return "班主任回覆";
  if (p.startsWith("/review")) return "批改";
  if (p.startsWith("/groups")) return "分組名單";
  if (p.startsWith("/houses")) return "選小屋";
  if (p.startsWith("/journal")) return "花園日誌";
  if (p.startsWith("/scores")) return "成績總表";
  if (p.startsWith("/manage")) return "作業設定";
  if (p.startsWith("/files")) return "作業檔案";
  if (p.startsWith("/student")) return "學員";
  if (p.startsWith("/sub")) return "繳交內容";
  if (p.startsWith("/settings")) return "設定";
  return "交誼廳";
}

/** 頂端個人資訊卡（AdaTopBar）有沒有在畫面上：有的話「班主任回覆」鈕放在它右邊，沒有就由 AdaDock 放在左上角。 */
let topBars = 0;
const useHasTopBar = (): boolean => useSyncExternalStore(sub, () => topBars > 0, () => topBars > 0);
export function useRegisterTopBar(): void {
  useEffect(() => {
    topBars += 1;
    subs.forEach((s) => s());
    return () => {
      topBars -= 1;
      subs.forEach((s) => s());
    };
  }, []);
}

/** 「班主任回覆」鈕（永遠顯示，杜杜龍 2026-12-02：放在左上角個人資訊卡的右邊；沒有資訊卡的頁面放在左上角）。 */
export function MailButton() {
  const { me } = useSession();
  const path = usePathname();
  return (
    <FloatBtn icon={<Sprite name="letter" px={2.4} />} label="班主任回覆" badge={me?.unread ?? 0} onPress={() => {
      mailFrom = path;
      router.push("/notices");
    }} />
  );
}

/**
 * 全站統一的浮動按鈕：右上角永遠是「✕ 關閉」（杜杜龍 2026-12-02：任何頁面都要能離開，從後花園進學員花園後不能回不去）；
 * 「班主任回覆」永遠顯示在左上角（個人資訊卡的右邊；沒有資訊卡的頁面由這裡放）。
 */
export function AdaDock() {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const hide = useDockHidden();
  const hasTopBar = useHasTopBar();
  track(path);
  if (hide) return null;
  const top = insets.top + 6;
  // 交誼廳是起點，沒有地方可以返回，所以不顯示返回鈕（杜杜龍 2026-12-02：「關閉」會誤導）
  const hall = isHallPath(path);
  const garden = path === "/garden";
  // 會回到哪一頁：後花園地圖＝交誼廳、信箱＝按「班主任回覆」之前的那一頁、其他＝瀏覽軌跡的上一頁（沒有就回交誼廳）
  const target = garden ? "/" : path === "/notices" && mailFrom ? mailFrom : (trail[trail.length - 2] ?? "/");
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 70 }]}>
      {hasTopBar || garden || path === "/notices" ? null : (
        <View style={{ position: "absolute", left: 6, top }}>
          <MailButton />
        </View>
      )}
      {hall ? null : (
        <View style={{ position: "absolute", right: 6, top }}>
          <FloatBtn tone="close" icon={<Mci name="arrow-left-bold" size={30} color="#fff" />} label={pageName(String(target))} a11y={`返回${pageName(String(target))}`} onPress={() => {
            if (garden) router.replace("/");
            else if (path === "/notices" && mailFrom) router.replace(mailFrom as never);
            else goBack();
          }} />
        </View>
      )}
    </View>
  );
}
