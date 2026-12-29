/** 截圖要用的純計算：點一則以後範圍怎麼變、長長的一段要在哪裡切成好幾張（測試看 tests/shot-core.test.ts）。 */

/** 選好的範圍：a＝先選的那一則，b＝後來點的那一則（可以在 a 的上面）；null＝還沒選。 */
export type Shot = { a: string; b: string } | null;
export const MAX_PAGES = 10;

/** 範圍是第幾則到第幾則；有一頭已經不在畫面上（例如被刪掉）就當作沒選。 */
export function spanOf(keys: readonly string[], shot: Shot): [number, number] | null {
  if (!shot) return null;
  const [a, b] = [keys.indexOf(shot.a), keys.indexOf(shot.b)];
  return a < 0 || b < 0 ? null : [Math.min(a, b), Math.max(a, b)];
}
export const countOf = (keys: readonly string[], shot: Shot): number => {
  const s = spanOf(keys, shot);
  return s ? s[1] - s[0] + 1 : 0;
};
/** 點了一則：還沒選就從這一則開始；選過了就從先選的那一則一路選到這裡。 */
export const tapped = (keys: readonly string[], shot: Shot, key: string): Shot => (shot && spanOf(keys, shot) ? { a: shot.a, b: key } : { a: key, b: key });

/**
 * 手機畫不出太長的圖，所以長的範圍切成好幾張。盡量切在兩則訊息中間；單獨一則就比一張長的，只好從中間切。
 * edges＝每一則的最上面在哪裡。回傳每一張的 [從, 到]。
 */
export function cutPages(top: number, bottom: number, edges: readonly number[], most: number): [number, number][] {
  const out: [number, number][] = [];
  for (let y = top; y < bottom - 0.5; ) {
    const end = y + most;
    const fit = edges.filter((e) => e > y + 1 && e <= end);
    const to = bottom <= end ? bottom : fit.length ? Math.max(...fit) : end;
    out.push([y, to]);
    y = to;
  }
  return out;
}
