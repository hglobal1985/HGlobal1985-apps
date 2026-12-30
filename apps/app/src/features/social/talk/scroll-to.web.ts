/** 把畫面捲到某一塊（nativeID＝那一塊的名字）。通知點進來直接到位，自己按的慢慢捲。 */
export const scrollTo = (id: string, where: "top" | "middle"): void =>
  document.getElementById(id)?.scrollIntoView(where === "top" ? { behavior: "smooth", block: "start" } : { block: "center" });
/** 已經捲過頭了才捲回那一塊的最前面（還看得到的不動）。貼在上面的那一排（position: sticky）多高，就往下留多少。 */
export function toTop(id: string): void {
  const el = document.getElementById(id);
  const bar = el?.previousElementSibling?.getBoundingClientRect();
  if (!el || !bar || el.getBoundingClientRect().top >= bar.bottom - 1) return;
  el.style.scrollMarginTop = `${bar.height}px`;
  el.scrollIntoView({ block: "start" });
}
