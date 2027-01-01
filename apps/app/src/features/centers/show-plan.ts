/** 封面輪播一頁放哪幾張（中心、課程、系列共用；純計算，測試看 tests/center-show.test.ts）：直的一次三張並排、整張看得到，橫的一次一張；全部徹底隨機，輪完一輪才重複（杜杜龍 2027-01-01）。 */

/** 比這個瘦的算直式（正方形也算）：整張放進去，不可以裁掉頭和腳。 */
const TALL = 1.15;
export const isTall = (ratio: number | undefined): boolean => ratio !== undefined && ratio < TALL;
/** 直的並排幾張：手機三張；很寬的螢幕多放幾張才不會兩邊空一大塊。 */
export const tallPer = (box: number): number => Math.max(3, Math.round(box / 0.78));
/** 橫的並排幾張：手機一張，寬的螢幕兩三張。 */
export const widePer = (box: number): number => Math.max(1, Math.round(box / 1.7));
export function shuffled<T>(list: readonly T[], roll: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
/** 排一輪：每一張至少出現一次；直的湊不滿一頁時拿同一種的補，整個中心就是不夠的才少放。 */
export function planRound(ratios: readonly (number | undefined)[], box: number, roll: () => number): number[][] {
  const order = shuffled(ratios.map((_, i) => i), roll);
  const kinds = [order.filter((i) => isTall(ratios[i])), order.filter((i) => !isTall(ratios[i]))] as const;
  const per = [tallPer(box), widePer(box)] as const;
  const used = new Set<number>();
  const pages: number[][] = [];
  for (const i of order) {
    if (used.has(i)) continue;
    const k = isTall(ratios[i]) ? 0 : 1;
    const page = kinds[k].filter((x) => !used.has(x)).slice(0, per[k]);
    page.forEach((x) => used.add(x));
    if (page.length < per[k]) page.push(...shuffled(kinds[k].filter((x) => !page.includes(x)), roll).slice(0, per[k] - page.length));
    pages.push(page);
  }
  return pages;
}
/**
 * 並排的海報要不要裁邊填滿這一格：裁掉的不到四成就填滿，不留空白；整頁只剩一張直的（填滿會裁掉大半張）就整張放。
 * pic＝圖的寬÷高；cell＝這一格的寬÷高。
 */
export const fillsCell = (pic: number, cell: number): boolean => Math.min(pic / cell, cell / pic) >= 0.6;
/** 一直給下一頁：一輪排完再重新打散一輪，接縫的地方不會馬上又是同一頁。first＝一打開先看到哪一張（課程的橫式封面）。 */
export function endless(ratios: readonly (number | undefined)[], box: number, roll: () => number = Math.random, first?: number): () => readonly number[] {
  let left: number[][] = first === undefined ? [] : [[first]];
  let last: readonly number[] = [];
  return () => {
    if (!left.length) {
      left = planRound(ratios, box, roll);
      if (left.length > 1 && left[0]!.some((i) => last.includes(i))) left.push(left.shift()!);
    }
    return (last = left.shift() ?? []);
  };
}
