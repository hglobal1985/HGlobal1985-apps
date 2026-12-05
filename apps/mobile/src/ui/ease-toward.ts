import { useEffect, useRef, useState } from "react";

/** 縮放動畫的最短時間（杜杜龍 2026-12-05）：不管手指滑多快，從頭到尾的漸變至少花這麼久，才看得到形狀慢慢變化。 */
export const MORPH_MS = 500;

/** 往目標走一步：每毫秒最多移動 1/MORPH_MS（等速、不會瞬間跳到位）；慢慢滑時自然跟得上手指。 */
export const stepToward = (cur: number, target: number, dtMs: number): number => {
  const d = target - cur;
  const max = Math.min(dtMs, 64) / MORPH_MS;
  return Math.abs(d) <= max ? target : cur + Math.sign(d) * max;
};

/** React 版：回傳「慢慢追上 target」的值（用 requestAnimationFrame，到位就停）。 */
export function useEasedToward(target: number): number {
  const [v, setV] = useState(target);
  const cur = useRef(target);
  const goal = useRef(target);
  goal.current = target;
  useEffect(() => {
    if (cur.current === target) return;
    let raf = 0;
    let last = performance.now();
    const run = (now: number) => {
      cur.current = stepToward(cur.current, goal.current, now - last);
      last = now;
      setV(cur.current);
      if (cur.current !== goal.current) raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}
