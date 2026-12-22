/**
 * 課程頁切換「瀏覽／編輯／預覽」時，畫面停在原本看的那一列（杜杜龍 2026-12-07：按教材卡的「編輯」要維持編輯前的捲軸位置）。
 *
 * 兩種模式的版面不同（編輯模式上面多了「設定」、清單換成可編輯的列），直接沿用捲軸數字會跑掉，所以用「錨點」：
 * 切換前記下畫面中間看得到的幾列（教材列 `anc-<教材編號>`、區塊 `blk-<區塊編號>`）和它們在畫面上的位置，
 * 切換後找到同一列，把捲軸調到它還在原本的高度。原本在最上面（沒捲動）就維持在最上面。
 * 只在網頁版作用（App 版維持原樣）。教材列的錨點由 `CompactRow` 的 `anchor`、區塊標題列提供（編輯模式用同一套清單元件，錨點相同）。
 */
export type ScrollAnchor = { ids: string[]; top: number[] };

const SEL = '[id^="anc-"], [id^="blk-"]';

const hasDom = () => typeof document !== "undefined" && typeof window !== "undefined";
/** 畫面上方標題列的下緣（內容從這裡開始看得到）。 */
const viewTop = () => document.getElementById("app-top-bar")?.getBoundingClientRect().bottom ?? 0;

/** 這個元素所在的捲動區（React Native Web 的 ScrollView 是一個可捲動的 div）；找不到＝整個視窗。 */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}

/** 捲動區看得到的範圍（上緣扣掉標題列、編輯模式的綠色橫條）。 */
function visible(sc: HTMLElement | null): { top: number; bottom: number } {
  const r = sc?.getBoundingClientRect();
  return { top: Math.max(r?.top ?? 0, viewTop()), bottom: Math.min(r?.bottom ?? window.innerHeight, window.innerHeight) };
}

/**
 * 切換前呼叫：記下最靠近畫面中間的三列（使用者正在看的地方；編輯模式每列比較高，以中間對位最不會跑掉）。
 * 位置用「離捲動區上緣多遠」記，編輯模式多出來的綠色橫條就不會造成偏移。沒捲動（在最上面）或找不到可對位的列＝null。
 */
export function captureAnchor(): ScrollAnchor | null {
  if (!hasDom()) return null;
  const els = Array.from(document.querySelectorAll<HTMLElement>(SEL));
  if (!els.length) return null;
  const sc = scroller(els[0]!);
  if ((sc ? sc.scrollTop : window.scrollY) < 4) return null;
  const v = visible(sc);
  const mid = (v.top + v.bottom) / 2;
  const seen: { id: string; top: number; d: number }[] = [];
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (!r.height || r.top < v.top - 2 || r.top > v.bottom - 20) continue; // 上緣要在看得到的範圍裡
    seen.push({ id: el.id, top: r.top - v.top, d: Math.abs(r.top + Math.min(r.height, 60) / 2 - mid) });
  }
  if (!seen.length) return null;
  seen.sort((a, b) => a.d - b.d);
  const pick = seen.slice(0, 3);
  return { ids: pick.map((x) => x.id), top: pick.map((x) => x.top) };
}

/** 切換後呼叫：找到同一列（依序試記下的三列），把捲軸調到它還在原本的高度；畫面還在繪製就每 60ms 再找，最多約 1.5 秒，找到後再校正一次。 */
export function restoreAnchor(a: ScrollAnchor | null): void {
  if (!a || !hasDom()) return;
  const align = (): boolean => {
    for (const [i, id] of a.ids.entries()) {
      const el = document.getElementById(id);
      if (!el || !el.getBoundingClientRect().height) continue;
      const sc = scroller(el);
      const delta = el.getBoundingClientRect().top - visible(sc).top - a.top[i]!;
      if (Math.abs(delta) > 1) {
        if (sc) sc.scrollTop += delta;
        else window.scrollBy(0, delta);
      }
      return true;
    }
    return false;
  };
  let tries = 0;
  const t = setInterval(() => {
    if (align()) {
      clearInterval(t);
      for (const ms of [350, 900]) setTimeout(align, ms); // 圖片、區塊展開、播放器換版之後再對兩次
    } else if (++tries > 25) clearInterval(t);
  }, 60);
}
