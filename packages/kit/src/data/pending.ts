/**
 * 「先改畫面、再送出」的帳本（純邏輯，測試看 tests/data.test.ts）。
 *
 * 舊網站的毛病：連按兩下讚，第一次的回應回來時把第二次的結果蓋掉；送出失敗把整頁退回很久以前的樣子。
 * 這裡把「伺服器說的」和「還在路上的改動」分開記：畫面＝伺服器說的＋所有還在路上的改動。
 * 哪一個失敗就只拿掉哪一個，其他的不受影響。
 */
export type Change<T> = (old: T) => T;

export class PendingBook {
  private jobs = new Map<string, { id: number; change: Change<unknown> }[]>();
  private seq = 0;

  /** 記下一個還在路上的改動。 */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 不同網址的資料長得不一樣，這裡只是代管
  add(path: string, change: Change<any>): number {
    const id = ++this.seq;
    this.jobs.set(path, [...(this.jobs.get(path) ?? []), { id, change }]);
    return id;
  }
  /** 這個改動有結果了；回傳這個網址還有沒有別的在路上。 */
  done(path: string, id: number): boolean {
    const left = (this.jobs.get(path) ?? []).filter((j) => j.id !== id);
    if (left.length) this.jobs.set(path, left);
    else this.jobs.delete(path);
    return left.length > 0;
  }
  busy(path: string): boolean {
    return this.jobs.has(path);
  }
  /** 伺服器說的 → 畫面要顯示的。 */
  apply<T>(path: string, base: T): T {
    return (this.jobs.get(path) ?? []).reduce<unknown>((v, j) => j.change(v), base) as T;
  }
  clear(): void {
    this.jobs.clear();
  }
}
