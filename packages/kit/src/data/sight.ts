/** 一份資料的狀態有沒有「看得出來的」改變（純計算，測試看 tests/data.test.ts）。 */
export type Seen = { data: unknown; error: unknown; status: string; isFetching: boolean; hasNextPage?: boolean; isFetchingNextPage?: boolean };
export type Sight<R extends Seen> = {
  /** 有畫面在顯示「正在更新」：開始抓、抓完也算改變。 */
  busy: boolean;
  /** 回傳一個數字：看得出來的東西變了就加一。hash＝哪一份資料。 */
  look(r: R, hash: string): number;
};
const SHOWN = ["data", "error", "status", "hasNextPage", "isFetchingNextPage"] as const;

export function sight<R extends Seen>(): Sight<R> {
  let last: R | null = null;
  let which = "";
  let n = 0;
  const eye: Sight<R> = {
    busy: false,
    look(r, hash) {
      if (last && which === hash && SHOWN.every((k) => r[k] === last![k]) && (!eye.busy || r.isFetching === last.isFetching)) return n;
      last = r;
      which = hash;
      return ++n;
    },
  };
  return eye;
}
