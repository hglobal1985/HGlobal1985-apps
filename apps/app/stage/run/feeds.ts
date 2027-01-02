/** 短影音的清單：快看完就先抓下一批、換分類（每一類記得看到哪一支）、重新推薦、讀不到自己再試。 */
import { OFFLINE_MSG, UPGRADING_MSG } from "../../../../packages/shared/src/errors.ts";
import { type Reel, type ReelEntry, type ReelFeed, type ReelTab, REEL_TAB_NAMES } from "../../../../packages/shared/src/stage.ts";
import { pageHtml } from "../view/stage.ts";
import { esc, url } from "../view/text.ts";
import { getFeed, Offline } from "./api.ts";
import type { StageBoot } from "./boot.ts";
import { $ } from "./dom.ts";
import { row } from "./row.ts";
import { type Kept, shelf } from "./shelf.ts";

export type Feeds = {
  readonly items: ReelEntry[];
  now(): ReelTab;
  /** 還有下一批的位置（按上一頁回來時接著抓）。 */
  cursor(): string | null;
  /** 一支播幾輪就自己換下一支；0＝一直重播。 */
  loops(): number;
  /** 微信影片等幾秒還沒有動靜就換下一支。 */
  wait(): number;
  /** 看到第 i 支了：剩不多就抓下一批。 */
  near(i: number): void;
  /** 分享的那一支打不開：整頁寫清楚。播放器都準備好以後才能叫。 */
  lost(): void;
  put(feed: ReelFeed, keep: boolean): void;
  add(feed: ReelFeed): void;
  /** 這一支壞了：拿掉。 */
  cut(id: string): void;
  /** 還沒看到的裡面，這一種全部先拿掉。 */
  cutAll(is: (r: Reel) => boolean): void;
  /** 第 i、j 項對調。 */
  swap(i: number, j: number): void;
  /** 他是點分享的連結進來的：第一支不可以換人。 */
  asked(): boolean;
  /** 換到這一類：以前看過的接著看，隔壁先準備好的馬上有。 */
  tab(t: ReelTab): Promise<void>;
  /** 還沒換過去，上面先亮那一類；字用 ms 毫秒變大。 */
  lit(t: ReelTab, ms?: number): void;
  /** 手指正在拉：上面的字跟著變大變小（row.ts）。 */
  pull(t: ReelTab | undefined, part: number, ms?: number): void;
  beside(d: -1 | 1): ReelTab | undefined;
  /** 換到那一類會先看到的那一頁（還沒抓到就先寫它的名字）。 */
  look(t: ReelTab): string;
  /** 那一類會先看到的那一支（清單抓好了才有）；seen＝他看過的。 */
  peek(t: ReelTab | undefined): { reel: Reel; seen: boolean; sec: number } | null;
  /** 那一類的第一批清單和封面先抓好。 */
  ready(t: ReelTab): Promise<void>;
  /** 那一類的內容不對了（例如剛訂閱了新的）：下次重新抓。 */
  drop(t: ReelTab): void;
  /** 收著的其他幾類裡的每一支。 */
  aside(f: (r: Reel) => void): void;
  /** 回第一支、重新推薦。 */
  reload(): void;
  /** 換了人（剛登入、登出）：正在看的留著，後面悄悄換成這個人的。 */
  renew(): Promise<void>;
};
/** 讀不到第一批：隔幾秒自己再試（毫秒）。 */
const AGAIN = [4000, 8000, 16_000, 32_000, 60_000];
/** 每個人看得到的不一樣：這一類可能一支都沒有。 */
const NONE: [string, string] = ["這一類目前沒有你可以看的短影音", "看得到哪些影片，會依你的身分不同；可以先看「推薦」"];
const EMPTY: Record<ReelTab, [string, string]> = {
  for: ["短影音正在準備中", "等一下再來看看"],
  subs: ["還沒有訂閱的短影音", "看到喜歡的，按頭像旁邊的「訂閱」就會出現在這裡"],
  food: NONE,
  beauty: NONE,
  tech: NONE,
  biz: NONE,
  give: NONE,
  home: NONE,
  cook: NONE,
  demo: NONE,
};
/** 換分類多久還沒抓到才出現瓢蟲：很快就好的不要閃一隻出來。 */
const BUG_MS = 350;

type Blank = [title: string, hint: string, button: string];

export function feeds(boot: StageBoot, on: { at(): number; /** 正在看的看到第幾秒。 */ sec(): number; changed(from: number): void; /** at＝接著看以前看到的那一支。 */ fresh(keep: boolean, at?: Kept): void; note(words: string): void; /** 正在抓整批新的。 */ busy(on: boolean): void }): Feeds {
  const root = $("#stage")!;
  /** 分享的那一支打不開：先說清楚，按了才放平常的推薦。 */
  let held: ReelFeed | null = boot.feed?.lost ? boot.feed : null;
  let items: ReelEntry[] = held ? [] : (boot.feed?.items ?? []);
  let open = /^\/reel\//.test(location.pathname) || /[?&](rp|c|reel)=/.test(location.search) ? location.pathname + location.search : "";
  let cursor = boot.feed?.cursor ?? null;
  let tab: ReelTab = boot.feed?.tab ?? "for";
  let loops = boot.feed?.loops ?? 1;
  let wait = boot.feed?.wait ?? 3;
  let turn = 0;
  let loading = false;
  let tries = 0;
  let timer = 0;
  let slow = 0;
  /** items 是哪一類的：剛換分類、還沒抓到時，和 tab 不一樣。 */
  let of: ReelTab | null = tab;
  const kept = shelf();
  const top = row(root);
  const going = new Map<ReelTab, Promise<void>>();

  /** 沒有影片可以放時，整頁寫清楚為什麼、可以按什麼。 */
  const say = ([title, hint, button]: Blank) => `<div class="em${hint ? "" : " ld"}"><b>${esc(title)}</b>${hint ? `<p>${esc(hint)}</p>` : ""}${button ? `<button type="button" data-a="${button === "免費登入" ? "login" : "again"}">${esc(button)}</button>` : ""}</div>`;
  const blank = (b?: Blank) => {
    $(".em", root)?.remove();
    if (b) $(".ar", root)!.insertAdjacentHTML("beforeend", say(b));
  };
  const none = (t: ReelTab): Blank => [EMPTY[t][0], EMPTY[t][1], boot.who === "guest" && t !== "for" ? "免費登入" : "再試一次"];
  const put = (feed: ReelFeed, keep: boolean, at?: Kept) => {
    const cur = keep ? items[on.at()] : undefined;
    turn++;
    loading = false;
    clearTimeout(slow);
    on.busy(false);
    tries = 0;
    clearTimeout(timer);
    on.note("");
    items = cur ? [cur, ...feed.items.filter((x) => x.id !== cur.id)] : feed.items;
    cursor = feed.cursor;
    tab = of = feed.tab;
    loops = feed.loops ?? 1;
    wait = feed.wait ?? wait;
    if (feed.tabs) top.put(feed.tabs, tab);
    else top.mark(tab, true);
    blank(items.length ? undefined : none(tab));
    on.fresh(!!cur, at);
  };
  const add = (feed: ReelFeed) => {
    const have = new Set(items.map((x) => x.id));
    const from = items.length;
    items.push(...feed.items.filter((x) => !have.has(x.id)));
    cursor = feed.cursor;
    on.changed(from);
  };
  /** 拿到第一批；分享的那一支打不開就先停在說明。 */
  const got = (f: ReelFeed) => {
    if (!f.lost) return put(f, false);
    put({ ...f, items: [] }, false);
    held = f;
    blank([f.lost, "可以先看其他的短影音", "看其他短影音"]);
  };
  /** 抓第一批；抓不到就說清楚，並且自己再試。 */
  const first = async (t: ReelTab): Promise<void> => {
    const me = ++turn;
    loading = true;
    clearTimeout(slow);
    if (of === t) on.busy(true);
    else slow = window.setTimeout(() => on.busy(true), BUG_MS);
    clearTimeout(timer);
    try {
      const f = await getFeed(t, { open: t === "for" ? open : "" });
      if (me !== turn) return;
      open = "";
      got(f);
    } catch (e) {
      if (me !== turn) return;
      loading = false;
      clearTimeout(slow);
      on.busy(false);
      const words = e instanceof Offline ? OFFLINE_MSG : UPGRADING_MSG;
      if (items.length) on.note(words);
      else blank([words, "會自己再試，不用一直按", "再試一次"]);
      timer = window.setTimeout(() => void first(t), AGAIN[Math.min(tries++, AGAIN.length - 1)]);
    }
  };
  const near = (i: number) => {
    if (loading || !cursor || items.length - i > 5) return;
    loading = true;
    const me = turn;
    getFeed(tab, { cursor })
      .then((f) => me === turn && add(f), () => undefined)
      .finally(() => me === turn && (loading = false));
  };
  /** 換走以前，把現在這一類收起來。 */
  const away = () => {
    if (items.length && of) kept.put(of, { feed: { items, cursor, tab: of, loops }, i: on.at(), sec: on.sec(), seen: true });
  };
  const ready = (t: ReelTab): Promise<void> => {
    if (kept.get(t) || t === of) return Promise.resolve();
    const had = going.get(t);
    if (had) return had;
    const who = boot.me?.id;
    const job = getFeed(t).then(
      (feed) => {
        // 抓到一半換了人、那一類已經打開了、後台剛好關掉那一類：不留。
        if (t === of || feed.tab !== t || who !== boot.me?.id) return;
        kept.put(t, { feed, i: 0, sec: 0, seen: false });
        const one = feed.items[0];
        const src = one && !("insert" in one) ? url(one.poster) : "";
        if (src) void Object.assign(new Image(), { fetchPriority: "low", src }).decode?.().catch(() => undefined); // 先解好圖：手指一拉就要畫，那一下才不會頓
      },
      () => undefined,
    ).finally(() => going.delete(t));
    going.set(t, job);
    return job;
  };
  top.mark(tab, false);
  addEventListener("online", () => !items.length && void first(tab));
  return {
    get items() {
      return items;
    },
    now: () => tab,
    cursor: () => cursor,
    loops: () => loops,
    wait: () => wait,
    near,
    lost: () => held && got(held),
    put,
    add,
    cut(id) {
      const i = items.findIndex((x) => x.id === id);
      if (i <= on.at()) return;
      items.splice(i, 1);
      on.changed(i);
    },
    cutAll(is) {
      const from = items.findIndex((x, i) => i > on.at() && !("insert" in x) && is(x));
      if (from < 0) return;
      items.splice(from, items.length - from, ...items.slice(from).filter((x) => "insert" in x || !is(x)));
      on.changed(from);
      near(on.at());
    },
    swap: (i, j) => void ([items[i], items[j]] = [items[j]!, items[i]!]),
    asked: () => !!open,
    async tab(t) {
      if (t !== of) away();
      const had = kept.take(t);
      tab = t;
      if (had) return put(had.feed, false, had);
      top.mark(t, true);
      // 還沒抓到：先換成乾淨的一頁寫那一類的名字，不要停在上一類的影片。
      const me = ++turn;
      [items, cursor, of, loading, held] = [[], null, null, true, null];
      blank([REEL_TAB_NAMES[t], "", ""]);
      on.fresh(false);
      // 滑的時候已經在抓了：等它，不要抓兩次。
      await going.get(t);
      if (me !== turn) return;
      const got = kept.take(t);
      if (got) put(got.feed, false);
      else await first(t);
    },
    lit: (t, ms) => top.mark(t, true, ms),
    pull: (t, part, ms) => top.pull(t, part, ms),
    beside: (d) => top.beside(d),
    look(t) {
      const k = kept.get(t);
      const e = k?.feed.items[k.i];
      return e ? `<div class="dk">${pageHtml(e, 0)}</div>` : say(k ? none(t) : [REEL_TAB_NAMES[t], "", ""]);
    },
    peek(t) {
      const k = t && kept.get(t);
      const e = k && k.feed.items[k.i];
      return e && !("insert" in e) ? { reel: e, seen: k.seen, sec: k.sec } : null;
    },
    ready,
    drop: (t) => kept.drop(t),
    aside: (f) => kept.each(f),
    reload() {
      const f = held;
      held = null;
      if (f) put({ ...f, lost: undefined }, false);
      else void first(tab);
    },
    async renew() {
      kept.drop();
      const me = ++turn;
      loading = true;
      const f = await getFeed(tab, { keep: items.length > 0 }).catch(() => null);
      if (me !== turn) return;
      loading = false;
      if (f) put(f, items.length > 0);
      else if (!items.length) void first(tab);
    },
  };
}
