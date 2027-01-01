/** 封面輪播一頁放哪幾張（中心、課程、系列共用；純計算，測試看 tests/center-show.test.ts）：直的一次三張並排、填滿不留白，橫的一次一張；全部徹底隨機，輪完一輪才重複（杜杜龍 2027-01-01）。 */

/** 比這個瘦的算直式（正方形也算）：幾張並排。 */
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
/** 指定必播的（must）先排：一頁必播、一頁隨機輪流，直到必播的都播過，一打開很快就看得到；每一輪都一樣。 */
function mustFirst(pages: number[][], must: ReadonlySet<number>): number[][] {
  const front = pages.filter((p) => p.some((i) => must.has(i)));
  const rest = pages.filter((p) => !p.some((i) => must.has(i)));
  return [...front.flatMap((p, n) => [p, ...rest.slice(n, n + 1)]), ...rest.slice(front.length)];
}
const NONE: ReadonlySet<number> = new Set();
/** 排一輪：每一張至少出現一次；直的湊不滿一頁時拿同一種的補，整個中心就是不夠的才少放。 */
export function planRound(ratios: readonly (number | undefined)[], box: number, roll: () => number, must = NONE): number[][] {
  const mixed = shuffled(ratios.map((_, i) => i), roll);
  const order = must.size ? [...mixed.filter((i) => must.has(i)), ...mixed.filter((i) => !must.has(i))] : mixed;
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
  return must.size ? mustFirst(pages, must) : pages;
}
/**
 * 直的要不要裁邊填滿這一格：兩張以上並排就一定填滿，再窄長的海報也一樣，不留空白（杜杜龍 2027-01-01）；
 * 整頁只有一張直的，填滿會裁掉大半張，才整張放。of＝這一頁並排幾張。
 */
export const fillsCell = (of: number): boolean => of >= 2;
/** 一直給下一頁：一輪排完再重新打散一輪，接縫的地方不會馬上又是同一頁。first＝一打開先看到哪一張（課程的橫式封面）。 */
export function endless(ratios: readonly (number | undefined)[], box: number, roll: () => number = Math.random, first?: number, must = NONE): () => readonly number[] {
  let left: number[][] = first === undefined ? [] : [[first]];
  let last: readonly number[] = [];
  return () => {
    if (!left.length) {
      left = planRound(ratios, box, roll, must);
      if (left.length > 1 && left[0]!.some((i) => last.includes(i))) left.push(left.shift()!);
    }
    return (last = left.shift() ?? []);
  };
}
