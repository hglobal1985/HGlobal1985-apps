/**
 * 網頁的上一頁怎麼配合面板（純邏輯，瀏覽器由外面給，測試用假的瀏覽紀錄，看 tests/history.test.ts）。
 *
 * 做法：有任何一層打開時，在瀏覽紀錄多放「一筆」同網址的紀錄（不管開幾層都只有一筆）。
 *   按上一頁 → 瀏覽器退掉那一筆、畫面沒有換頁 → 我們關最上面一層；還有別層就走回那一筆。
 *   全部關掉了 → 自己把那一筆退掉。
 * 每一筆紀錄都寫上位置編號（hgPos），所以永遠知道現在停在哪裡，不用靠時間差猜是誰按的。
 *
 * 為什麼用「走回去」（go(1)）而不是「再放一筆」：Chrome 會把「使用者沒碰過就自己放的紀錄」當成惡意，
 * 下次按上一頁直接跳過，整頁就離開了。走回去不會新增紀錄，不會被跳過。
 *
 * 「在原地打開的一格」（inside）多一條：從裡面換到別的頁時，那一筆留著不讓新的一頁接手。
 * 退回來會先停在那一筆上，那一格還開著，再按一次上一頁才關它；不用回來以後才補放一筆（使用者還沒碰畫面，會被 Chrome 跳過）。
 *
 * 換頁程式（expo-router）直接呼叫 history.pushState／replaceState／go，這裡把它們接過來，
 * 所以畫面照平常寫 `onClose(); router.push("/x")` 就好，不用等面板關完。
 */
import type { LayerStack } from "./stack.ts";

export const MARK = "hgLayer";
export const POS = "hgPos";
/** 這一筆是「在原地打開的一格」的，換頁時留著。 */
export const HOLD = "hgHold";
type State = Record<string, unknown> | null;

/** 瀏覽器原本的能力（還沒被我們接過來之前的）。 */
export type Nav = {
  state(): unknown;
  push(state: unknown, url?: string | null): void;
  replace(state: unknown, url?: string | null): void;
  go(n: number): void;
  /** 過一會兒再做；回傳取消的方法。 */
  later(fn: () => void, ms: number): () => void;
  /** 鍵盤開著就收起來，回傳有沒有收。 */
  hideKeyboard(): boolean;
};

const obj = (v: unknown): NonNullable<State> => (v && typeof v === "object" ? (v as NonNullable<State>) : {});

export class HistoryGuard {
  private stack: LayerStack;
  private nav: Nav;
  /** 我們多放的那一筆的位置；null＝沒有放。 */
  private guard: number | null = null;
  /** 剛剛停在第幾筆：分得出是退回來的，還是按「下一頁」走過去的。 */
  private last = 0;
  /** 正在把那一筆退掉（等瀏覽器回報）。 */
  private leaving = false;
  /** 使用者按了上一頁，我們正在走回那一筆。 */
  private returning = false;
  /** 按過返回、等它關完的那一層（關到一半不再按一次）。 */
  private asked = 0;
  /** 面板開著時，換頁程式改過目前網址（切分頁、改篩選）：退回底下那一筆後要補上。 */
  private mirror: { state: unknown; url?: string | null } | null = null;
  private waiting: (() => void)[] = [];
  private cancelLeave: (() => void) | null = null;
  private cancelWatch: (() => void) | null = null;

  /** first＝這一頁是新打開的時候，算第幾筆（同一個分頁裡整頁換過來的，前面還有我們的頁）。 */
  constructor(stack: LayerStack, nav: Nav, first = 0) {
    this.stack = stack;
    this.nav = nav;
    const s = obj(nav.state());
    if (typeof s[POS] !== "number") nav.replace({ ...s, [POS]: first });
    else if (s[MARK]) {
      // 重新載入時剛好停在我們多放的那一筆：面板已經不在了，退掉它（換頁程式這段時間的動作先排隊）。
      this.guard = s[POS] as number;
      if (s[HOLD]) this.watch();
      else this.leave();
    }
    this.last = Number(obj(nav.state())[POS] ?? 0);
    stack.subscribe(() => this.sync());
  }

  /** 目前停在第幾筆（0＝這個分頁的第一頁，前面沒有我們的頁面了）。 */
  get pos(): number {
    const p = obj(this.nav.state())[POS];
    const n = typeof p === "number" ? p : 0;
    return obj(this.nav.state())[MARK] ? n - 1 : n;
  }

  /** 層數變了：該放的放、該退的退。 */
  private sync(): void {
    if (this.stack.size > 0) {
      this.cancelLeave?.();
      this.cancelLeave = null;
      if (this.guard === null && !this.leaving) this.place();
      else this.flag();
      return;
    }
    this.asked = 0;
    if (this.guard === null || this.leaving || this.cancelLeave) return;
    // 等一下再退：常常是關掉這個面板、接著開另一個，或接著換頁，那一筆可以直接接手。
    this.cancelLeave = this.nav.later(() => {
      this.cancelLeave = null;
      if (this.stack.size === 0 && this.guard !== null && !this.returning) this.leave();
    }, 30);
  }
  private place(hold = this.stack.inside): void {
    const s = obj(this.nav.state());
    const at = (typeof s[POS] === "number" ? (s[POS] as number) : 0) + 1;
    this.push({ ...s, [POS]: at, [MARK]: true, ...(hold ? { [HOLD]: true } : {}) });
    this.guard = at;
    this.mirror = null;
  }
  private push(state: NonNullable<State>, url?: string | null): void {
    this.nav.push(state, url);
    this.last = state[POS] as number;
  }
  /** 那一筆換人用了（先看一眼的小窗關掉、換成原地打開的一格）：記號跟著改。 */
  private flag(): void {
    const { [HOLD]: had, ...s } = obj(this.nav.state());
    if (this.guard !== null && s[MARK] && !!had !== this.stack.inside) this.nav.replace(this.stack.inside ? { ...s, [HOLD]: true } : s);
  }
  /** 停在留著的那一筆上，等那一格自己打開；一直沒有人用就退掉。 */
  private watch(): void {
    this.nav.later(() => {
      if (this.guard !== null && !this.stack.size && !this.leaving && !this.returning && obj(this.nav.state())[HOLD]) this.leave();
    }, 1500);
  }
  private leave(): void {
    this.leaving = true;
    this.nav.go(-1);
    // 瀏覽器偶爾不回報（例如剛好離開頁面）：過一會兒自己收尾，不可以永遠卡住換頁。
    this.cancelWatch = this.nav.later(() => this.arrive(), 400);
  }
  private arrive(): void {
    if (!this.leaving) return;
    this.cancelWatch?.();
    this.cancelWatch = null;
    this.leaving = false;
    this.guard = null;
    this.patchHome();
    const jobs = this.waiting;
    this.waiting = [];
    jobs.forEach((job) => job());
    if (this.stack.size > 0 && this.guard === null) this.place();
  }
  /** 回到底下那一筆：把面板開著時改過的網址補上。 */
  private patchHome(): void {
    if (!this.mirror) return;
    const { state, url } = this.mirror;
    this.mirror = null;
    this.nav.replace({ ...obj(state), [POS]: obj(this.nav.state())[POS] ?? 0 }, url);
  }

  /** 瀏覽器回報「換到另一筆紀錄了」。回 true＝我們處理掉了，不要讓換頁程式知道。 */
  onPop(): boolean {
    const s = obj(this.nav.state());
    const at = typeof s[POS] === "number" ? (s[POS] as number) : 0;
    const back = at < this.last;
    this.last = at;
    if (this.leaving) {
      if (s[MARK]) return true;
      this.arrive();
      return true;
    }
    if (this.returning && this.guard !== null) {
      if (at === this.guard) this.returning = false;
      else this.nav.go(this.guard - at);
      if (!this.returning && this.stack.size === 0) this.sync();
      return true;
    }
    if (s[HOLD] && back && this.guard === null) {
      // 從那一格裡面的頁退回來：停在這一筆，換頁程式會換回原來那一頁，那一格還開著。
      this.guard = at;
      this.mirror = null;
      this.watch();
      return false;
    }
    if (s[MARK] && this.guard === null) {
      // 按「下一頁」走到舊的那一筆，或從後面的頁面退回來時踩到：跳過它。底下那一筆要讓換頁程式知道。
      this.nav.go(-1);
      return true;
    }
    if (this.guard === null) return false;
    if (at === this.guard) return true;

    // 走到這裡＝有一層開著，使用者按了上一頁。
    if (this.nav.hideKeyboard()) return this.comeBack(at);
    const top = this.stack.top();
    const asking = this.stack.asking();
    if (at < this.guard - 1 && !asking) {
      // 一次退好幾頁（長按上一頁選的）：面板收掉，照他的意思換頁。
      this.guard = null;
      this.mirror = null;
      this.stack.closePlain();
      return false;
    }
    if (!top) {
      this.guard = null;
      this.patchHome();
      return true;
    }
    if (this.stack.size > 1 || top.asks || at < this.guard - 1) {
      this.comeBack(at);
      if (this.asked !== top.id) this.askClose(top.id, top.close);
      return true;
    }
    // 只有一層、而且不會問：那一筆已經被他退掉了，直接關就好，不用走回去。
    this.guard = null;
    this.patchHome();
    this.askClose(top.id, top.close);
    // 萬一它沒關成（自己攔下來了），把那一筆補回來，下一次按上一頁才攔得到。
    this.nav.later(() => {
      if (this.guard === null && !this.leaving && this.stack.size > 0) this.place();
    }, 700);
    return true;
  }
  private askClose(id: number, close: () => void): void {
    this.asked = id;
    close();
    this.nav.later(() => {
      if (this.asked === id) this.asked = 0;
    }, 500);
  }
  private comeBack(at: number): true {
    this.returning = true;
    this.nav.go(this.guard! - at);
    return true;
  }

  /** 換頁程式要放新的一筆（換頁）。 */
  onPush(state: unknown, url?: string | null): void {
    if (this.leaving) return void this.waiting.push(() => this.onPush(state, url));
    const here = obj(this.nav.state());
    const at = typeof here[POS] === "number" ? (here[POS] as number) : 0;
    this.cancelLeave?.();
    this.cancelLeave = null;
    if (this.guard !== null && here[MARK]) {
      // 我們多放的那一筆直接變成新的一頁：返回時就不會多按一次。
      this.guard = null;
      this.returning = false;
      const { mirror } = this;
      this.mirror = null;
      const hold = !!here[HOLD];
      if (!mirror && hold) this.push({ ...obj(state), [POS]: at + 1 }, url);
      else if (!mirror) this.nav.replace({ ...obj(state), [POS]: at }, url);
      else {
        // 底下那一筆的網址還是舊的：先退回去補上，再放新的一頁（要留著的那一筆也重新放好）。
        this.leaving = true;
        this.mirror = mirror;
        this.waiting.push(() => {
          if (hold) this.place(true);
          this.onPush(state, url);
        });
        this.nav.go(-1);
        this.cancelWatch = this.nav.later(() => this.arrive(), 400);
      }
    } else this.push({ ...obj(state), [POS]: at + 1 }, url);
    // 新的一頁一進來就開了面板：在新的這一頁上面補放一筆。
    if (this.stack.floats && this.guard === null && !this.leaving) this.place();
  }
  /** 換頁程式要改目前這一筆（切分頁、改篩選、轉址）。 */
  onReplace(state: unknown, url?: string | null): void {
    if (this.leaving) return void this.waiting.push(() => this.onReplace(state, url));
    const here = obj(this.nav.state());
    const keep: NonNullable<State> = { [POS]: here[POS] ?? 0 };
    if (here[MARK]) {
      keep[MARK] = true;
      if (here[HOLD]) keep[HOLD] = true;
      this.mirror = { state, url };
    }
    this.nav.replace({ ...obj(state), ...keep }, url);
  }
  /** 換頁程式（或畫面）要退幾頁。 */
  onGo(n: number): void {
    if (this.leaving) return void this.waiting.push(() => this.onGo(n));
    // 在原地打開的一格自己就是一步：左上角的返回鈕和手機的上一頁一樣，先關它，不會連那一頁一起離開。
    if (n === -1 && this.guard !== null && this.stack.top()?.inside && obj(this.nav.state())[HOLD]) return this.nav.go(-1);
    if (n < 0 && this.guard !== null && obj(this.nav.state())[MARK]) {
      this.guard = null;
      this.returning = false;
      this.mirror = null;
      this.cancelLeave?.();
      this.cancelLeave = null;
      this.nav.go(n - 1);
      return;
    }
    this.nav.go(n);
  }
}
