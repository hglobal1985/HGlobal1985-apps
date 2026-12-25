/** 卡片牆（網頁版）：交給瀏覽器排，不用先量寬度，畫面不會跳一下。說明看 card-grid.tsx。 */
import { Children, type ReactNode } from "react";
import { useTheme } from "../theme/theme.tsx";

export function CardGrid({ children, cols, min = 150, gap = 12, max = 8 }: { children: ReactNode; cols?: number; min?: number; gap?: number; max?: number }) {
  const { sp, sz } = useTheme();
  const g = sp(gap);
  // 每格至少 min 寬；同時不超過 max 欄（格子寬至少是整排的 1/max）。
  const col = cols ? `repeat(${cols}, minmax(0, 1fr))` : `repeat(auto-fill, minmax(max(min(100%, ${sz(min)}px), calc((100% - ${(max - 1) * g}px) / ${max})), 1fr))`;
  return (
    <div style={{ display: "grid", gridTemplateColumns: col, gap: g }}>
      {Children.toArray(children).map((x, i) => (
        <div key={i} style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
          {x}
        </div>
      ))}
    </div>
  );
}
