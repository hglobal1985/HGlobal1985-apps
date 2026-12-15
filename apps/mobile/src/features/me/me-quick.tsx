import { useEffect, useState } from "react";
import { api } from "@/api/client";
import { Platform } from "react-native";
import { AppText, Button, Check } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import type { MeTile, MeTileKey } from "./me-grid";

/**
 * 「我」頁的快捷按鈕（杜杜龍 2026-12-11）：頁面只顯示 4 個快捷按鈕，其他格子收在「其他功能」裡；
 * 要放哪 4 個可以自己選（依勾選的先後排順序）。預設依序＝學習中、報名紀錄、我的最愛、Line儲存櫃。
 * 選擇存在雲端、所有裝置同步（這支裝置另外記一份，開頁面時先用它畫、不會閃）；沒有的功能（例如 App 版沒有報名紀錄）自動由後面的遞補。
 */
export const QUICK_MAX = 4;
const KEY = "hglobal:me-quick";
let mem: MeTileKey[] | null = null;
function load(): MeTileKey[] {
  if (mem) return mem;
  try {
    const v = Platform.OS === "web" && typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    const a = v ? (JSON.parse(v) as unknown) : null;
    if (Array.isArray(a) && a.every((x) => typeof x === "string")) mem = a as MeTileKey[];
  } catch {
    /* 讀不到就用預設 */
  }
  return (mem ??= []); // 沒自訂過＝空的，照後台設定的預設順序（杜杜龍 2026-12-12）
}
function save(v: MeTileKey[]): void {
  mem = v;
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* 存不了就只記在這次開啟期間 */
  }
}

/**
 * 記住選了哪幾個（放在頁面最上面呼叫）。**存在雲端、所有裝置同步**（杜杜龍 2026-12-11，`GET/PUT /me/quick`）：
 * 先用這支裝置上次記的畫出來（不閃），伺服器的回來後以伺服器為準；改了立刻存雲端。
 */
/**
 * 這位會員身份的預設順序也記在這支裝置（杜杜龍 2026-12-15「進『我』會先跳學習中才又跳 LINE儲存櫃」）：
 * 下次進來直接用記住的那組畫第一個格子，不再先用全站預設畫一次再換；伺服器回來不同才更新。鍵含會員與檢視中的身份。
 */
const DEF_KEY = "hglobal:me-quick-defaults";
const defMem = new Map<string, string[]>();
function loadDefaults(who: string): string[] | null {
  if (defMem.has(who)) return defMem.get(who)!;
  try {
    const v = Platform.OS === "web" && typeof localStorage !== "undefined" ? localStorage.getItem(`${DEF_KEY}:${who}`) : null;
    const a = v ? (JSON.parse(v) as unknown) : null;
    if (Array.isArray(a) && a.every((x) => typeof x === "string")) {
      defMem.set(who, a);
      return a;
    }
  } catch {
    /* 讀不到就等伺服器 */
  }
  return null;
}
function saveDefaults(who: string, v: string[]): void {
  defMem.set(who, v);
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem(`${DEF_KEY}:${who}`, JSON.stringify(v));
  } catch {
    /* 存不了就只記在這次開啟期間 */
  }
}

/** 回傳 [自訂, 存自訂, 預設順序, 預設順序是否已確定（false＝第一次進來、伺服器還沒回，先不要決定打開哪一格）]。 */
export function useQuickPicked(on: boolean, /** 訪客或伺服器失敗時用的預設順序：後台設定的「所有人」那一組。 */ fallback: string[], /** 會員＋檢視中的身份（記住預設順序用）。 */ who = ""): [MeTileKey[], (v: MeTileKey[]) => void, MeTileKey[], boolean] {
  const [picked, setPicked] = useState<MeTileKey[]>(load);
  const [defaults, setDefaults] = useState<string[] | null>(() => loadDefaults(who));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    setDefaults(loadDefaults(who));
    api<{ keys: string[]; defaults?: string[] }>("GET", "/me/quick").then((r) => {
      if (!alive) return;
      save(r.keys as MeTileKey[]);
      setPicked(r.keys as MeTileKey[]);
      const d = r.defaults?.length ? r.defaults : fallback; // 依這位會員的身份（三種）決定用哪一組預設
      saveDefaults(who, d);
      setDefaults(d);
    }, () => alive && setFailed(true));
    return () => void (alive = false);
  }, [on, who]); // eslint-disable-line react-hooks/exhaustive-deps
  return [on ? picked : [], (v) => (save(v), setPicked(v), void api("PUT", "/me/quick", { keys: v }).catch(() => flashText("沒有存到雲端，請再試一次"))), ((on ? defaults : null) ?? fallback) as MeTileKey[], !on || !!defaults || failed];
}
/** 把所有格子分成「快捷」與「其他」：選的裡面現在有的，不足 4 個就依預設順序、再依原本順序遞補。 */
export function splitQuick(tiles: MeTile[], picked: MeTileKey[], /** 這位會員身份的預設順序（會員沒自訂時用；自訂不足 4 個時遞補）。 */ defaults: MeTileKey[] = []): { quick: MeTile[]; rest: MeTile[]; keys: MeTileKey[] } {
  const have = (k: MeTileKey) => tiles.some((t) => t.key === k);
  // 依點擊次數自動排序已取消（杜杜龍 2026-12-15）：一律照自訂的順序，沒自訂就照身份的預設順序。
  const keys = [...new Set([...picked.filter(have), ...defaults.filter(have), ...tiles.map((t) => t.key)])].slice(0, QUICK_MAX);
  return { quick: keys.map((k) => tiles.find((t) => t.key === k)!), rest: tiles.filter((t) => !keys.includes(t.key)), keys };
}

/** 自訂快捷按鈕：勾選最多 4 個，依勾選的先後排順序；選了立刻生效。 */
export function QuickPickSheet({ tiles, keys, onChange, onClose }: { tiles: MeTile[]; keys: MeTileKey[]; onChange: (v: MeTileKey[]) => void; onClose: () => void }) {
  const toggle = (k: MeTileKey) => {
    if (keys.includes(k)) return keys.length <= 1 ? flashText("至少要留一個快捷按鈕") : onChange(keys.filter((x) => x !== k));
    if (keys.length >= QUICK_MAX) return flashText(`最多 ${QUICK_MAX} 個，請先取消一個`);
    onChange([...keys, k]);
  };
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">自訂快捷按鈕</AppText>
      <AppText variant="caption" tone="muted">
        最多選 {QUICK_MAX} 個，依勾選的先後排順序。沒選到的收在「其他功能」裡。會同步到你的所有裝置。按「改回預設」就照你這種身份的預設順序。
      </AppText>
      <SheetScroll>
        {tiles.map((t) => (
          <Check key={t.key} label={keys.includes(t.key) ? `${keys.indexOf(t.key) + 1}．${t.label}` : t.label} value={keys.includes(t.key)} onChange={() => toggle(t.key)} />
        ))}
      </SheetScroll>
      <Button variant="secondary" label="改回預設" onPress={() => (onChange([]), flashText("已改回預設順序"))} fullWidth />
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}
