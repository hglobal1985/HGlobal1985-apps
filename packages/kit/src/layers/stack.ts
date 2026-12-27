/**
 * 「一層一層」的清單：面板、全螢幕視窗、放大看圖、選單、填到一半的頁面，打開就登記一層。
 * 按返回（瀏覽器上一頁、安卓返回鍵、手勢、鍵盤 Esc）一律關最上面那一層。
 * 這個檔只有清單本身；網頁的瀏覽紀錄怎麼配合，在 history.ts。
 */
export type Layer = {
  id: number;
  /** 關掉這一層。可能只是「問要不要存」，不一定真的關掉。then＝關掉之後接著要做的事（例如換到別的分頁）。 */
  close: (then?: () => void) => void;
  /** true＝關閉前會問（填到一半）。返回之後要留在原地，等他回答。 */
  asks: boolean;
  /** true＝它是那一頁的一部分（在原地打開的一格）：換到別的頁再退回來，它還開著，再按一次返回才關它。 */
  inside: boolean;
};

export class LayerStack {
  private list: Layer[] = [];
  private seq = 0;
  private subs = new Set<() => void>();

  get size(): number {
    return this.list.length;
  }
  top(): Layer | undefined {
    return this.list[this.list.length - 1];
  }
  has(id: number): boolean {
    return this.list.some((l) => l.id === id);
  }
  /** 有沒有「關閉前會問」的（填到一半的東西）。 */
  asking(): Layer | undefined {
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]!.asks) return this.list[i];
    return undefined;
  }
  /** 有沒有「那一頁的一部分」；有沒有浮在上面的（換頁就會收掉的）。 */
  get inside(): boolean {
    return this.list.some((l) => l.inside);
  }
  get floats(): boolean {
    return this.list.some((l) => !l.inside);
  }
  open(close: (then?: () => void) => void, asks = false, inside = false): number {
    const id = ++this.seq;
    this.list = [...this.list, { id, close, asks, inside }];
    this.tell();
    return id;
  }
  shut(id: number): void {
    if (!this.has(id)) return;
    this.list = this.list.filter((l) => l.id !== id);
    this.tell();
  }
  /** 換頁了：還開著的面板全部收起來（填到一半的那種不動，它有自己的詢問）。 */
  closePlain(): void {
    for (const l of [...this.list].reverse()) if (!l.asks) l.close();
  }
  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  }
  private tell(): void {
    [...this.subs].forEach((fn) => fn());
  }
}
