import { useEffect, useState, useSyncExternalStore } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * 手機鍵盤收起（杜杜龍 2026-12-13 選「第5款＋第3款」，全站統一；規則見 docs/old-rules/ui-modules.md「鍵盤收起」）：
 * - 第5款：鍵盤打開時，「取消｜⌄ 收鍵盤｜儲存」整列貼在鍵盤正上方；沒有取消／儲存的地方只有「⌄ 收起鍵盤」。
 * - 第3款：鍵盤打開時按「上一頁」／安卓返回手勢，第一次只收鍵盤（不離開、不詢問）；點畫面空白處也收鍵盤。
 * 這個檔案負責：①判斷鍵盤現在是不是打開的；②收鍵盤；③「誰負責畫這一列」的登記（最後打開的那一個負責）。
 */

const web = Platform.OS === "web" && typeof window !== "undefined";
let open = false;
let kbHeight = 0; // 只有 App 版用（網頁版直接看可視範圍）
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const set = (v: boolean) => {
  if (v === open) return;
  open = v;
  emit();
};

/** 正在打字的欄位（文字框、多行文字框、可編輯區）。 */
function editable(el: Element | null): el is HTMLElement {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") return !/^(button|checkbox|radio|range|submit|file|color|reset|image|hidden)$/i.test((el as HTMLInputElement).type);
  return !!(el as HTMLElement).isContentEditable;
}

// 網頁：欄位在打字狀態、而且看得到的範圍比平常矮一大截（被鍵盤擋住）＝鍵盤打開。
// 電腦版沒有螢幕鍵盤，高度不會變，所以不會出現這一列。鍵盤被手機自己收起但欄位還在打字狀態時，高度會恢復＝當作已收起。
let baseH = 0;
let baseW = 0;
function computeWeb() {
  const vv = window.visualViewport;
  const h = vv ? vv.height * (vv.scale || 1) : window.innerHeight;
  if (window.innerWidth !== baseW) {
    baseW = window.innerWidth; // 轉向：重新量平常的高度
    baseH = 0;
  }
  const typing = editable(document.activeElement);
  if (!typing) baseH = Math.max(baseH, window.innerHeight, h);
  else baseH = Math.max(baseH, window.innerHeight);
  set(typing && baseH - h > 120);
}

if (web) {
  const later = () => setTimeout(computeWeb, 60);
  window.visualViewport?.addEventListener("resize", computeWeb);
  window.addEventListener("resize", computeWeb);
  document.addEventListener("focusin", later);
  document.addEventListener("focusout", later);
  computeWeb();
  // 鍵盤開著時，visualViewport 的大小變化有時晚一點才到，補量幾次。
  document.addEventListener("focusin", () => [250, 600].forEach((ms) => setTimeout(computeWeb, ms)));

  // 第3款①：鍵盤開著時按「上一頁」／返回手勢＝只收鍵盤。這裡最早登記，攔下這一次的上一頁（其他面板、頁面都收不到），
  // 再往前一步把剛退掉的那一筆紀錄找回來（那一次「往前」也一併攔下）。
  let skipForward = false;
  window.addEventListener(
    "popstate",
    (e) => {
      if (skipForward) {
        skipForward = false;
        e.stopImmediatePropagation();
        return;
      }
      if (!open) return;
      e.stopImmediatePropagation();
      dismissKeyboard();
      skipForward = true;
      window.history.forward();
      setTimeout(() => void (skipForward = false), 800); // 保險：瀏覽器沒有回應「往前」就不要一直攔
    },
    true,
  );

  // 第3款②：鍵盤開著時點畫面空白處（不是欄位、按鈕、選項）＝收鍵盤。用 click（點一下才算，手指滑動捲畫面不會收）。
  document.addEventListener(
    "click",
    (e) => {
      if (!open) return;
      const t = e.target as Element | null;
      if (!t || typeof t.closest !== "function") return;
      if (t.closest('input,textarea,select,[contenteditable="true"],button,a,[role="button"],[role="link"],[role="checkbox"],[role="switch"],[role="radio"],[role="tab"],[role="option"],[role="menuitem"],[role="combobox"],[data-keep-keyboard]')) return;
      dismissKeyboard();
    },
    true,
  );
} else if (Platform.OS !== "web") {
  Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (e) => {
    kbHeight = e.endCoordinates?.height ?? 0;
    set(true);
  });
  Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => {
    kbHeight = 0;
    set(false);
  });
}

/** 收鍵盤（網頁：讓正在打字的欄位離開打字狀態；App：系統的收鍵盤）。 */
export function dismissKeyboard(): void {
  if (web) {
    const a = document.activeElement;
    if (editable(a)) a.blur();
    setTimeout(computeWeb, 60);
  } else Keyboard.dismiss();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
/** 鍵盤現在是不是打開的（會跟著變）。 */
export const useKeyboardOpen = (): boolean => useSyncExternalStore(subscribe, () => open, () => false);
export const keyboardOpenNow = (): boolean => open;
/** App 版鍵盤高度（iPhone 要把這一列往上推這麼多；安卓視窗會自己縮，不用推）。 */
export const keyboardHeight = (): number => kbHeight;

/** 鍵盤上方那一列的按鈕。cancel／save 都沒有＝只有「⌄ 收起鍵盤」。 */
export type KeyboardActions = {
  cancel?: { label: string; onPress: () => void; disabled?: boolean };
  save?: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean };
};
/**
 * 誰負責畫鍵盤上方那一列：最後打開（最上層）的那一個。
 * inline＝自己畫在自己身上（上拉面板本來就貼在鍵盤正上方，在自己的按鈕列中間加「⌄」）；
 * 不是 inline＝交給全站的 KeyboardBarHost 浮在鍵盤上方畫（設定頁的儲存列、至尊模式整頁面板）。
 * 沒有人登記＝全站浮動一條「⌄ 收起鍵盤」（搜尋框、登入欄位…）。
 */
type Owner = { id: number; inline: boolean; actions?: KeyboardActions };
let owners: Owner[] = [];
let ownerSeq = 0;
const ownerSubs = new Set<() => void>();
const ownerEmit = () => ownerSubs.forEach((f) => f());
const subscribeOwners = (f: () => void) => {
  ownerSubs.add(f);
  return () => void ownerSubs.delete(f);
};
const sig = (a?: KeyboardActions) =>
  a ? `${a.cancel ? `${a.cancel.label}|${!!a.cancel.disabled}` : "-"}/${a.save ? `${a.save.label}|${!!a.save.disabled}|${!!a.save.loading}` : "-"}` : "";
const topOwner = (): Owner | null => owners.reduce<Owner | null>((a, b) => (!a || b.id > a.id ? b : a), null);
export const useTopKeyboardOwner = (): Owner | null => useSyncExternalStore(subscribeOwners, topOwner, () => null);

/**
 * 登記「我負責鍵盤上方那一列」。回傳 mine＝現在是我負責、而且鍵盤打開（inline 的就在自己的按鈕列中間畫「⌄」）。
 * spec 傳 null＝這次不登記（例如留言框沒在打字）。順序用畫面出現的先後（外層面板先、裡面的編輯面板後，裡面的優先）。
 */
export function useKeyboardOwner(spec: { inline: boolean; actions?: KeyboardActions } | null): boolean {
  const [id] = useState(() => ++ownerSeq);
  const on = !!spec;
  const inline = !!spec?.inline;
  useEffect(() => {
    if (!on) return;
    owners = [...owners.filter((o) => o.id !== id), { id, inline, actions: spec?.actions }];
    ownerEmit();
    return () => {
      owners = owners.filter((o) => o.id !== id);
      ownerEmit();
    };
  }, [on, inline]); // eslint-disable-line react-hooks/exhaustive-deps
  // 按鈕的文字、能不能按、按了做什麼每次畫面更新都要跟上（不重新排順序）。
  useEffect(() => {
    if (!on) return;
    const o = owners.find((x) => x.id === id);
    if (!o) return;
    if (sig(o.actions) === sig(spec?.actions)) {
      // 看起來一樣：只換掉「按了做什麼」（不通知，避免畫面一直重畫）。
      if (o.actions && spec?.actions) {
        if (o.actions.cancel && spec.actions.cancel) o.actions.cancel.onPress = spec.actions.cancel.onPress;
        if (o.actions.save && spec.actions.save) o.actions.save.onPress = spec.actions.save.onPress;
      }
      return;
    }
    owners = owners.map((x) => (x.id === id ? { ...x, actions: spec?.actions } : x));
    ownerEmit();
  });
  const top = useTopKeyboardOwner();
  const kb = useKeyboardOpen();
  return kb && on && top?.id === id;
}
