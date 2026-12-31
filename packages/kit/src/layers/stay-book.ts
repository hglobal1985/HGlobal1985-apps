/** 每一筆瀏覽紀錄記得的事：捲到哪、選了什麼（純邏輯，畫面那一半在 stay.web.ts，測試看 tests/stay.test.ts）。 */

/** 畫面最上面是哪一筆：第幾份清單、第幾組、組裡第幾筆、離頂端多遠。清單的高度是估的，只記「捲了幾點」回來會對不準。 */
export type Anchor = [list: number, group: number, item: number, top: number];
export type Spot = { href: string; y: number; at?: Anchor; stay?: Record<string, unknown> };

export const pathOf = (href: string): string => href.split("?")[0]!;
const MOST = 40;

export class SpotBook {
  private spots = new Map<number, Spot>();

  /** 現在這一筆；同一筆換成別頁了（轉址）就重新記，只換了「?」後面的不算換頁。 */
  here(pos: number, href: string): Spot {
    const had = this.find(pos, href);
    if (had) return Object.assign(had, { href });
    const s: Spot = { href, y: 0 };
    this.spots.set(pos, s);
    return s;
  }
  find(pos: number, href: string): Spot | null {
    const s = this.spots.get(pos);
    return s && pathOf(s.href) === pathOf(href) ? s : null;
  }
  put(pos: number, spot: Spot): void {
    this.spots.set(pos, spot);
  }
  /** 往裡走到第 pos 筆：它和它後面的都是新的，以前記的不算。 */
  pushed(pos: number): void {
    for (const k of [...this.spots.keys()]) if (k >= pos) this.spots.delete(k);
  }
  drop(pos: number): void {
    this.spots.delete(pos);
  }
  /** 存起來的字；太多筆只留最近的。 */
  dump(): [number, Spot][] {
    return [...this.spots].sort((a, b) => a[0] - b[0]).slice(-MOST);
  }
  static from(list: unknown): SpotBook {
    const b = new SpotBook();
    if (Array.isArray(list))
      for (const e of list as [number, Spot][])
        if (Array.isArray(e) && typeof e[0] === "number" && typeof e[1]?.href === "string") b.spots.set(e[0], { ...e[1], y: Number(e[1].y) || 0 });
    return b;
  }
}
