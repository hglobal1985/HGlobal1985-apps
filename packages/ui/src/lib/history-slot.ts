/**
 * 上拉面板（sheet-back.ts）與全螢幕視窗（back-close.ts）共用的「多記一筆瀏覽紀錄」管理（杜杜龍 2026-12-12 深度健康檢查）。
 *
 * 為什麼要有這一層：面板／視窗開著時會多記一筆同網址的瀏覽紀錄，關掉時用 history.back() 把它退掉——但 history.back() 是「晚一步」才生效的。
 * 以前各自直接呼叫，遇到「一個關掉的同一瞬間又開另一個」（選單 → 重新命名面板、選單 → 確認視窗…全站到處都是這種流程）就會出事：
 * 新面板先記了自己的那一筆，舊面板晚一步的 back() 卻把「新面板的那一筆」退掉；新面板還開著、但已經沒有紀錄可以攔上一頁，
 * 之後按上一頁就直接離開頁面，或關掉新面板時多退一頁（杜杜龍 2026-12-12 回報：儲存櫃按「壓縮影片」跳回上一頁；本機實測重現）。
 *
 * 現在的做法：
 * ① 關掉時不立刻退，排到下一輪（0 毫秒）才退。
 * ② 這一輪裡如果有新的面板／視窗打開：直接「接手」那一筆紀錄（只換記號，不退也不加），完全沒有先後順序的問題。
 * ③ 已經呼叫 back()、瀏覽器還沒處理完（popstate 還沒到）時又有新的要開：等 popstate 到了才加，不會被退掉。
 * ④ 這一輪裡如果有人前往了別頁（紀錄變多了）：不退，免得把剛開的新頁退掉（殘留的那一筆由 sheet-back 的殘留清除處理）。
 */
export type HistorySlot = { pushed: boolean; dead: boolean; push: () => void };

type Pending = { beforeBack: () => void; onNoBack?: () => void };
let pending: Pending[] = [];
let pendingLen = 0;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
/** 已經呼叫 history.back()／go()、popstate 還沒到。 */
let inFlight = false;
/** 正在處理的這一次 popstate 是自己退的。 */
let selfEvent = false;
/** 這一次「上一頁」是程式自己退掉多記的紀錄、不是使用者按的：全螢幕視窗與「有修改還沒儲存」都要略過（杜杜龍 2026-12-22 視窗疊視窗時補）。 */
export const selfPop = () => inFlight || selfEvent;
/** 自己退一筆（不經過 releaseEntry 的地方用）。 */
export function selfBack(): void {
  install();
  goBack(1);
}
let waiters: (() => void)[] = [];
let installed = false;

const flushWaiters = () => {
  const list = waiters;
  waiters = [];
  list.forEach((f) => f());
};

function install(): void {
  if (installed) return;
  installed = true;
  window.addEventListener(
    "popstate",
    () => {
      if (!inFlight) return;
      inFlight = false;
      selfEvent = true;
      setTimeout(() => {
        selfEvent = false;
        flushWaiters(); // 等這一次 popstate 的其他監聽者都跑完再加新的紀錄
      }, 0);
    },
    true,
  );
}

/** 接手別人的那一筆時，先拿掉舊的記號（不然面板的記號會留在全螢幕視窗的紀錄上，被當成殘留紀錄清掉）。 */
function withoutMarks(state: unknown): Record<string, unknown> {
  const rest = { ...((state ?? {}) as Record<string, unknown>) };
  delete rest.hgSheet;
  delete rest.hgOverlay;
  return rest;
}

/** 開啟時呼叫：多記一筆瀏覽紀錄（mark＝加在這一筆上的記號，例如 { hgSheet: 編號 }）。只在網頁版呼叫。 */
export function acquireEntry(mark: Record<string, unknown>): HistorySlot {
  install();
  const slot: HistorySlot = {
    pushed: false,
    dead: false,
    push: () => {
      if (slot.dead || slot.pushed) return;
      // 沿用目前這筆紀錄的 state（導覽套件靠 state.id 認得紀錄），只多加記號。
      window.history.pushState({ ...((window.history.state ?? {}) as object), ...mark }, "", window.location.href);
      slot.pushed = true;
    },
  };
  if (pending.length === 1 && pendingTimer) {
    // ② 剛剛有一個關掉、那一筆還沒退：直接接手。
    clearTimeout(pendingTimer);
    pendingTimer = null;
    const old = pending[0]!;
    pending = [];
    window.history.replaceState({ ...withoutMarks(window.history.state), ...mark }, "", window.location.href);
    slot.pushed = true;
    old.onNoBack?.();
  } else if (pending.length > 1 || inFlight) {
    // ③ 還有紀錄正在退：等退完才加（最多等 350 毫秒，瀏覽器沒回報也照樣加）。
    waiters.push(slot.push);
    setTimeout(() => {
      const i = waiters.indexOf(slot.push);
      if (i >= 0) {
        waiters.splice(i, 1);
        slot.push();
      }
    }, 350);
  } else slot.push();
  return slot;
}

/**
 * 「不是用上一頁關的」時呼叫（按取消、點背景、按 X…）：把多記的那一筆退掉。
 * beforeBack＝真的要退之前呼叫（用來標記「這次 popstate 是自己退的，不是使用者按上一頁」）；
 * onNoBack＝這一筆不用退（被新的面板接手、還沒記上、或同時有人前往別頁）時呼叫。
 */
export function releaseEntry(slot: HistorySlot, beforeBack: () => void, onNoBack?: () => void): void {
  slot.dead = true;
  const wi = waiters.indexOf(slot.push);
  if (wi >= 0) waiters.splice(wi, 1);
  if (!slot.pushed) return void onNoBack?.(); // 還沒記上就關了：沒有東西要退
  slot.pushed = false;
  if (!pending.length) pendingLen = window.history.length;
  pending.push({ beforeBack, onNoBack });
  if (pendingTimer) return; // 同一輪已經排了：一起退
  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    const list = pending;
    pending = [];
    if (!list.length) return;
    if (window.history.length > pendingLen) {
      // ④ 這一瞬間有人前往了別頁：不退。
      list.forEach((p) => p.onNoBack?.());
      return;
    }
    list.forEach((p) => p.beforeBack());
    goBack(list.length);
  }, 0);
}
function goBack(n: number): void {
  inFlight = true;
  setTimeout(() => {
    if (!inFlight) return;
    inFlight = false; // 瀏覽器沒有回報 popstate（例如已經在最前面那一筆）：不要讓等待的人卡住
    flushWaiters();
  }, 400);
  if (n === 1) window.history.back();
  else window.history.go(-n);
}

/** 使用者按了上一頁、這一筆已經被瀏覽器退掉：標成「沒有記著」（之後面板若還開著，可以用 slot.push() 補回去）。 */
export function entryPopped(slot: HistorySlot): void {
  slot.pushed = false;
}
