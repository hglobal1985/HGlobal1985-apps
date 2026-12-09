import { NavigationRouteContext } from "expo-router/react-navigation";
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";

/**
 * 功能權限模組在「共用元件」這一側的接點（杜杜龍 2026-12-10）。
 * 共用元件（Section／Fold／FormBlock／Button…）在這裡問三件事：這個元素要不要藏起來、現在是不是權限編輯模式、編輯模式要顯示的鑰匙標記。
 * 真正的規則與畫面在 App 那邊（行動大學：apps/mobile/src/features/perm），App 啟動時用 `installPermDriver` 接上；
 * 沒有接上的 App（例如寰宇繳作業系統）、或不在設定功能頁裡的元件，一律「不藏、不顯示標記」，完全不受影響。
 * 元素屬於哪一頁，直接讀導覽套件的「目前這個元件在哪個頁面裡」（NavigationRouteContext），頁面本身不用寫任何程式。
 */
export type PermPointKind = "tab" | "chip" | "chips" | "sec" | "block" | "btn" | "part";
export type PermPoint = { /** `<種類>:<名稱>`（同一頁裡唯一）。 */ id: string; kind: PermPointKind; label: string };
export type PermDriver = {
  subscribe: (cb: () => void) => () => void;
  version: () => number;
  /** 這個路由是不是可以分配權限的設定功能頁。 */
  managed: (route: string) => boolean;
  /** 元素名稱 → 穩定的代碼（去掉會變動的數字）。 */
  key: (label: string) => string;
  hidden: (route: string, id: string) => boolean;
  editing: (route: string) => boolean;
  /** 這個人在這一頁只能看、不能改。 */
  readOnly: (route: string) => boolean;
  /** 這一頁被關閉、不開放給這個人。 */
  closed: (route: string) => boolean;
  /** 編輯模式的鑰匙標記（點了打開權限面板）。 */
  marker: (route: string, title: string, points: PermPoint[]) => ReactNode;
  /** 編輯模式點了按鈕：問要「設定權限」還是「照常執行」（run 為 undefined＝按鈕目前不能按，只能設定權限）。 */
  ask: (route: string, point: PermPoint, run: (() => void) | undefined) => void;
};

let driver: PermDriver | null = null;
export const installPermDriver = (d: PermDriver): void => void (driver = d);

const noSub = () => () => undefined;
const zero = () => 0;
const OffCtx = createContext(false);
/** 包住的內容不參與權限（權限面板自己、或資料一列一列的清單不想每列都出現標記時用）。 */
export function PermOff({ children }: { children?: ReactNode }) {
  return <OffCtx.Provider value>{children}</OffCtx.Provider>;
}

function useScope(): { route: string; d: PermDriver } | null {
  const route = useContext(NavigationRouteContext)?.name;
  const off = useContext(OffCtx);
  // 只有「設定功能頁裡」的元件才訂閱權限狀態；全站其他頁面的按鈕、區塊完全不訂閱，權限狀態變動時不會跟著重畫。
  const on = !!driver && !off && !!route && driver.managed(route);
  useSyncExternalStore(on ? driver!.subscribe : noSub, on ? driver!.version : zero, zero);
  return on ? { route: route!, d: driver! } : null;
}

export type PermPointState = { hidden: boolean; editing: boolean; marker: ReactNode; ask: ((run: (() => void) | undefined) => void) | null };
const OFF: PermPointState = { hidden: false, editing: false, marker: null, ask: null };

/**
 * 一個可以分配權限的元素。label＝畫面上的名稱（同時用來算代碼；給 false／空字串＝這個元素不參與）；key＝自訂代碼（名稱會變動時用）。
 * 回傳 hidden＝這個人看不到（元件請直接不畫）；marker＝編輯模式的鑰匙標記（請畫在元素上方）；ask＝編輯模式攔下按鈕點擊。
 */
export function usePermPoint(kind: PermPointKind, label: string | false | undefined, key?: string): PermPointState {
  const sc = useScope();
  if (!sc || !label) return OFF;
  const k = key ?? sc.d.key(label);
  if (!k) return OFF;
  // 顯示在權限面板上的名稱：用去掉計數的那一份（「待審核（12）」→「待審核」）；自訂代碼的照頁面給的名稱。
  const point: PermPoint = { id: `${kind}:${k}`, kind, label: key ? label : k };
  const editing = sc.d.editing(sc.route);
  return {
    hidden: sc.d.hidden(sc.route, point.id),
    editing,
    marker: editing && kind !== "btn" ? sc.d.marker(sc.route, label, [point]) : null,
    ask: editing ? (run) => sc.d.ask(sc.route, point, run) : null,
  };
}

/**
 * 一排選項（子分頁 SegmentTabs、分類標籤 Chips）。**要頁面明確給 group（元件的 `perm` 屬性）才參與**：
 * 這兩個元件也常拿來當表單的開關或選項（選了就存檔），不能自動把選項藏起來或替使用者改選。
 * 給了 group：看不到的選項不畫；目前選中的剛好看不到，就自動換到第一個看得到的（頁面等於宣告「這是切換檢視用的」，換選項不會改到資料）。
 * rowTitle 有給（Chips 的標題）＝整排也是一個可以隱藏的點；整排都看不到時 hiddenAll＝true。
 */
export function usePermOptions<T extends string>(kind: "tab" | "chip", group: string | undefined, options: { key: T; label: string }[], value: T | null, onChange: (key: T) => void, rowTitle?: string): { options: { key: T; label: string }[]; marker: ReactNode; hiddenAll: boolean } {
  const sc = useScope();
  const on = !!sc && !!group;
  const rowId = on && kind === "chip" ? `chips:${group}` : null;
  const hiddenAll = !!rowId && sc!.d.hidden(sc!.route, rowId);
  const shown = on ? options.filter((o) => !sc!.d.hidden(sc!.route, `${kind}:${group}/${o.key}`)) : options;
  const first = shown[0]?.key;
  const lost = on && !hiddenAll && value !== null && shown.length > 0 && shown.length < options.length && !shown.some((o) => o.key === value);
  useEffect(() => {
    if (lost && first !== undefined) onChange(first);
  }, [lost, first]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on) return { options, marker: null, hiddenAll: false };
  const points: PermPoint[] = [...(rowId ? [{ id: rowId, kind: "chips" as const, label: `整排「${rowTitle || "分類標籤"}」` }] : []), ...options.map((o) => ({ id: `${kind}:${group}/${o.key}`, kind, label: sc!.d.key(o.label) || o.label }))];
  return { options: shown, marker: sc!.d.editing(sc!.route) ? sc!.d.marker(sc!.route, rowTitle || (kind === "tab" ? "子分頁" : "分類標籤"), points) : null, hiddenAll };
}

/** 這個人在目前這一頁是不是「只能看」（儲存列用它改成說明文字）。 */
export function usePermReadOnly(): boolean {
  const sc = useScope();
  return !!sc && sc.d.readOnly(sc.route);
}

/** 目前這一頁是不是被關閉、不開放給這個人（整頁外框 Screen 用它把內容換成說明；每一頁不用各自寫）。 */
export function usePermClosed(): boolean {
  const sc = useScope();
  return !!sc && sc.d.closed(sc.route);
}

/**
 * 自訂的權限區塊：共用元件沒涵蓋到的內容（自己排的一塊畫面）想讓超級管理員分配誰看得到，就用它包起來。
 * id＝這一頁裡唯一的代碼（不要改，改了舊設定會對不上）；label＝顯示在權限面板的名稱。
 */
export function PermGate({ id, label, children }: { id: string; label: string; children?: ReactNode }) {
  const p = usePermPoint("part", label, id);
  if (p.hidden) return null;
  return (
    <>
      {p.marker}
      {children}
    </>
  );
}
