/** 捲到第 n 段：長清單把很遠的先收起來了，所以先捲到那一組，等它畫出來再對準。 */
const GROUP = 10;
export function jumpTo(box: string, n: number): void {
  const find = () => document.getElementById(`${box}-${n}`);
  if (!find()) document.getElementById(box)?.querySelector(`[data-g="${Math.floor(n / GROUP)}"]`)?.scrollIntoView({ block: "center" });
  let tries = 0;
  const go = () => {
    const el = find();
    if (el) el.scrollIntoView({ block: "center" });
    else if (++tries < 30) requestAnimationFrame(go);
  };
  requestAnimationFrame(go);
}
