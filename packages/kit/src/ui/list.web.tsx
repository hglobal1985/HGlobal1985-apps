/** 長清單（網頁版）：十筆十筆一組，離畫面很遠的那幾組先收起來、留著原本的高度。說明看 list.tsx。 */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ListProps } from "./list-types.ts";

const NEAR = "900px 0px";
/** 往上找到真正在捲的那一層；拿它當「看得到的範圍」，提前量才算得準。 */
function scroller(el: HTMLElement): HTMLElement | null {
  let root = el.parentElement;
  while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
  return root;
}

export function List<T>({ items, render, keyOf, rowHeight = 72, gap = 0, header, footer, empty, more, group = 10, columns = 1 }: ListProps<T>) {
  const groups = useMemo(() => {
    const out: T[][] = [];
    const per = group * columns;
    for (let i = 0; i < items.length; i += per) out.push(items.slice(i, i + per));
    return out;
  }, [items, group, columns]);
  const rows = (g: T[]) => Math.ceil(g.length / columns);
  return (
    <div role="list" data-list="" style={{ display: "flex", flexDirection: "column", gap }}>
      {header}
      {items.length ? null : empty}
      {groups.map((g, i) => (
        <Group key={keyOf(g[0]!, i)} nth={i} guess={rows(g) * rowHeight + (rows(g) - 1) * gap} start={i < 2} gap={gap} columns={columns} items={g} from={i * group * columns} render={render as Row} keyOf={keyOf as KeyOf} />
      ))}
      {footer}
      {more ? <End more={more} /> : null}
    </div>
  );
}
type Row = (item: unknown, index: number) => ReactNode;
type KeyOf = (item: unknown, index: number) => string | number;

const Group = memo(function Group({ items, nth, from, render, keyOf, guess, start, gap, columns }: { items: unknown[]; nth: number; from: number; render: Row; keyOf: KeyOf; guess: number; start: boolean; gap: number; columns: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(start);
  const height = useRef(guess);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e) return;
        if (!e.isIntersecting && el.offsetHeight > 0) height.current = el.offsetHeight;
        setNear(e.isIntersecting);
      },
      { root: scroller(el), rootMargin: NEAR },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} data-g={nth} style={near ? { display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap } : { height: height.current }}>
      {near
        ? items.map((item, i) => (
            <div role="listitem" key={keyOf(item, from + i)} style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
              {render(item, from + i)}
            </div>
          ))
        : null}
    </div>
  );
});

/** 快捲到底時自動載入下一頁。 */
function End({ more }: { more: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const run = useRef(more);
  useEffect(() => {
    run.current = more;
  }, [more]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && run.current(), { root: scroller(el), rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more]);
  return <div ref={box} style={{ height: 1 }} />;
}
export type { ListProps } from "./list-types.ts";
