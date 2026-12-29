/**
 * 聊天訊息的捲動區（網頁版）。
 *  ・停在最下面時，有新訊息、圖片載好、鍵盤打開，都還是停在最下面。
 *  ・正在看舊的時，上面多載入一頁、下面來新訊息，正在看的那一則一動也不動。
 *  ・離開這一頁再回來，停在原本的地方。
 */
import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import type { ScrollerProps } from "./scroll-types.ts";

/** 離最下面這麼近就算「在最下面」。 */
const END = 80;
/** 離最上面這麼近就先拿更舊的。 */
const TOP = 900;
/** 正在看哪裡：end＝最下面；不然記住畫面最上面那一列：off＝它在內容裡多高、top＝它離畫面頂端多遠。 */
type Spot = { end: boolean; k: string; off: number; top: number };

export function Scroller({ ref, children, turn, start, onTop, onAway, label, over }: ScrollerProps) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const spot = useRef<Spot>({ end: true, k: "", off: 0, top: 0 });
  const touched = useRef(false);
  const placed = useRef(-1);
  const away = useRef(false);
  const act = useRef({ onTop, onAway });
  useLayoutEffect(() => {
    act.current = { onTop, onAway };
  });

  const rowOf = (k: string): HTMLElement | null => (k ? (inner.current?.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`) ?? null) : null);
  /** 記下現在看到哪裡。 */
  const note = (): void => {
    const el = box.current;
    if (!el?.clientHeight) return;
    const y = el.scrollTop;
    const end = el.scrollHeight - el.clientHeight - y <= END;
    const rows = inner.current!.children;
    // 一列一列往下排，用對半找的方式找畫面最上面那一列。
    let [a, b] = [0, rows.length - 1];
    while (a < b) {
      const mid = (a + b) >> 1;
      const r = rows[mid] as HTMLElement;
      if (r.offsetTop + r.offsetHeight > y) b = mid;
      else a = mid + 1;
    }
    const row = rows[a] as HTMLElement | undefined;
    spot.current = { end, k: row?.dataset.k ?? "", off: row?.offsetTop ?? 0, top: (row?.offsetTop ?? 0) - y };
    if (away.current === end) act.current.onAway((away.current = !end));
    if (y < TOP) act.current.onTop();
  };
  /** 內容的高度變了：正在看的不可以跑掉。back＝剛回到這一頁，整個放回去。 */
  const hold = (back = false): void => {
    const el = box.current;
    if (!el?.clientHeight) return;
    const s = spot.current;
    if (s.end) {
      if (el.scrollTop < el.scrollHeight - el.clientHeight - 1) el.scrollTop = el.scrollHeight;
      return;
    }
    const row = rowOf(s.k);
    if (!row) return;
    if (back) el.scrollTop = row.offsetTop - s.top;
    else if (row.offsetTop !== s.off) el.scrollTop += row.offsetTop - s.off;
    s.off = row.offsetTop;
  };
  useLayoutEffect(() => {
    if (placed.current !== turn) {
      placed.current = turn;
      // 剛拿到整份：停在還沒看的第一則，或最新的一則。人已經自己捲過就不搶。
      const row = !touched.current && start ? rowOf(start) : null;
      if (row) {
        box.current!.scrollTop = row.offsetTop - 28;
        return note();
      }
      if (!touched.current) spot.current.end = true;
    }
    hold();
  });
  useEffect(() => {
    hold(true);
    const ro = new ResizeObserver(() => hold());
    ro.observe(box.current!);
    ro.observe(inner.current!);
    const mark = () => void (touched.current = true);
    const el = box.current!;
    const opt = { passive: true } as const;
    for (const k of ["touchmove", "wheel"]) el.addEventListener(k, mark, opt);
    return () => {
      ro.disconnect();
      for (const k of ["touchmove", "wheel"]) el.removeEventListener(k, mark);
    };
    // eslint-disable-next-line hooks/exhaustive-deps -- 只在打開、回到這一頁時接一次；裡面讀的都是最新的
  }, []);
  useImperativeHandle(ref, () => ({
    toEnd: (smooth) => {
      const el = box.current;
      if (!el) return;
      if (smooth) return el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      spot.current.end = true;
      hold();
    },
    toRow: (k) => {
      const [el, row] = [box.current, rowOf(k)];
      if (!el || !row) return false;
      touched.current = true;
      el.scrollTop = row.offsetTop - Math.max(40, (el.clientHeight - row.offsetHeight) / 2);
      note();
      return true;
    },
  }));
  return (
    <div ref={box} data-scroll="chat" role="log" aria-label={label} tabIndex={0} onScroll={note} style={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", outline: "none", position: "relative" }}>
      <div ref={inner} style={{ display: "flex", flexDirection: "column", minHeight: "100%", justifyContent: "flex-end", boxSizing: "border-box", padding: "10px 0 14px" }}>
        {children}
      </div>
      {over}
    </div>
  );
}
