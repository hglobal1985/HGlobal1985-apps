import { useEffect, useState } from "react";
import { api } from "@/api/client";
import { Platform } from "react-native";
import { AppText, Button, Check } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import type { MeTile, MeTileKey } from "./me-grid";

/**
 * 「我」頁的快捷按鈕（杜杜龍 2026-12-11）：頁面只顯示 4 個快捷按鈕，其他格子收在「其他功能」裡；
 * 要放哪 4 個可以自己選（依勾選的先後排順序）。預設依序＝學習中、報名紀錄、我的清單、Line儲存櫃。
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
export function useQuickPicked(on: boolean, /** 還沒問到伺服器（或訪客）時用的預設順序：後台設定的「所有人」那一組。 */ fallback: string[]): [MeTileKey[], (v: MeTileKey[]) => void, MeTileKey[]] {
  const [picked, setPicked] = useState<MeTileKey[]>(load);
  const [defaults, setDefaults] = useState<string[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    api<{ keys: string[]; defaults?: string[] }>("GET", "/me/quick").then((r) => {
      if (!alive) return;
      save(r.keys as MeTileKey[]);
      setPicked(r.keys as MeTileKey[]);
      if (r.defaults?.length) setDefaults(r.defaults); // 依這位會員的獎銜決定用哪一組預設
    }, () => undefined);
    return () => void (alive = false);
  }, [on]);
  return [on ? picked : [], (v) => (save(v), setPicked(v), void api("PUT", "/me/quick", { keys: v }).catch(() => flashText("沒有存到雲端，請再試一次"))), ((on ? defaults : null) ?? fallback) as MeTileKey[]];
}
// ---------- 點擊次數：4 個快捷按鈕自動把常用的排在最左邊（杜杜龍 2026-12-12） ----------
const CLICK_KEY = "hglobal:me-quick-clicks";
let clicks: Record<string, number> | null = null;
function loadClicks(): Record<string, number> {
  if (clicks) return clicks;
  try {
    const v = Platform.OS === "web" && typeof localStorage !== "undefined" ? localStorage.getItem(CLICK_KEY) : null;
    const o = v ? (JSON.parse(v) as unknown) : null;
    if (o && typeof o === "object") clicks = o as Record<string, number>;
  } catch {
    /* 讀不到就從零開始 */
  }
  return (clicks ??= {});
}
function saveClicks(v: Record<string, number>): void {
  clicks = v;
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem(CLICK_KEY, JSON.stringify(v));
  } catch {
    /* 存不了就只記在這次開啟期間 */
  }
}
/** 點了一個格子：次數加一（這支裝置＋雲端）。畫面上的順序不會馬上跳動，下次進「我」頁才依新的次數排。 */
export function countQuickClick(k: MeTileKey): void {
  const c = { ...loadClicks() };
  c[k] = (c[k] ?? 0) + 1;
  saveClicks(c);
  void api("POST", "/me/quick/click", { key: k }).catch(() => undefined);
}
/**
 * 進頁面時的點擊次數（之後不變，按鈕才不會在手指底下換位置）；雲端的回來後以雲端為準（所有裝置同步）。
 */
export function useQuickClicks(on: boolean): Record<string, number> {
  const [snap, setSnap] = useState<Record<string, number>>(() => ({ ...loadClicks() }));
  useEffect(() => {
    if (!on) return;
    let alive = true;
    api<{ clicks?: Record<string, number> }>("GET", "/me/quick").then((r) => {
      if (alive && r.clicks && Object.keys(r.clicks).length) (saveClicks(r.clicks), setSnap({ ...r.clicks }));
    }, () => undefined);
    return () => void (alive = false);
  }, [on]);
  return snap;
}

/** 把所有格子分成「快捷」與「其他」：選的裡面現在有的，不足 4 個就依預設順序、再依原本順序遞補。 */
export function splitQuick(tiles: MeTile[], picked: MeTileKey[], /** 點擊次數：有給就把常點的排在左邊（次數一樣照原本順序）。 */ clickCount?: Record<string, number>, /** 後台設定的預設順序（會員沒自訂時用；自訂不足 4 個時遞補）。 */ defaults: MeTileKey[] = []): { quick: MeTile[]; rest: MeTile[]; keys: MeTileKey[] } {
  const have = (k: MeTileKey) => tiles.some((t) => t.key === k);
  const keys = [...new Set([...picked.filter(have), ...defaults.filter(have), ...tiles.map((t) => t.key)])].slice(0, QUICK_MAX);
  // 沒自訂過：完全照後台設定的順序（全站一致）；自訂過：常點的排左邊。
  const shown = clickCount && picked.some(have) ? keys.map((k, i) => ({ k, i })).sort((a, b) => (clickCount[b.k] ?? 0) - (clickCount[a.k] ?? 0) || a.i - b.i).map((x) => x.k) : keys;
  return { quick: shown.map((k) => tiles.find((t) => t.key === k)!), rest: tiles.filter((t) => !keys.includes(t.key)), keys };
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
        最多選 {QUICK_MAX} 個；自訂後常點的會自動排到最左邊。沒選到的收在「其他功能」裡。會同步到你的所有裝置。按「改回預設」就照全站統一的預設順序。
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
