/** 短影音的清單：快看完就先抓下一批、換分頁、重新推薦、讀不到自己再試。 */
import { OFFLINE_MSG, UPGRADING_MSG } from "../../../../packages/shared/src/errors.ts";
import type { ReelEntry, ReelFeed, ReelTab } from "../../../../packages/shared/src/stage.ts";
import { esc } from "../view/text.ts";
import { getFeed, Offline } from "./api.ts";
import type { StageBoot } from "./boot.ts";
import { $, cls } from "./dom.ts";

export type Feeds = {
  readonly items: ReelEntry[];
  now(): ReelTab;
  /** 還有下一批的位置（按上一頁回來時接著抓）。 */
  cursor(): string | null;
  /** 一支播幾輪就自己換下一支；0＝一直重播。 */
  loops(): number;
  /** 看到第 i 支了：剩不多就抓下一批。 */
  near(i: number): void;
  /** 分享的那一支打不開：整頁寫清楚。播放器都準備好以後才能叫。 */
  lost(): void;
  put(feed: ReelFeed, keep: boolean): void;
  add(feed: ReelFeed): void;
  /** 這一支壞了：拿掉。 */
  cut(id: string): void;
  /** 第 i、j 項對調。 */
  swap(i: number, j: number): void;
  /** 他是點分享的連結進來的：第一支不可以換人。 */
  asked(): boolean;
  tab(t: ReelTab): Promise<void>;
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
};

export function feeds(boot: StageBoot, on: { at(): number; changed(from: number): void; fresh(keep: boolean): void; note(words: string): void; /** 正在抓整批新的。 */ busy(on: boolean): void }): Feeds {
  const root = $("#stage")!;
  /** 分享的那一支打不開：先說清楚，按了才放平常的推薦。 */
  let held: ReelFeed | null = boot.feed?.lost ? boot.feed : null;
  let items: ReelEntry[] = held ? [] : (boot.feed?.items ?? []);
  let open = /^\/reel\//.test(location.pathname) || /[?&](rp|c|reel)=/.test(location.search) ? location.pathname + location.search : "";
  let cursor = boot.feed?.cursor ?? null;
  let tab: ReelTab = boot.feed?.tab ?? "for";
  let loops = boot.feed?.loops ?? 1;
  let turn = 0;
  let loading = false;
  let tries = 0;
  let timer = 0;

  /** 沒有影片可以放時，整頁寫清楚為什麼、可以按什麼。 */
  const blank = (b?: [title: string, hint: string, button: string]) => {
    $(".em", root)?.remove();
    if (!b) return;
    const e = document.createElement("div");
    e.className = "em";
    e.innerHTML = `<b>${esc(b[0])}</b><p>${esc(b[1])}</p>${b[2] ? `<button type="button" data-a="${b[2] === "免費登入" ? "login" : "again"}">${esc(b[2])}</button>` : ""}`;
    $(".ar", root)!.append(e);
  };
  const mark = () => root.querySelectorAll<HTMLElement>(".tp [data-t]").forEach((b) => {
    cls(b, "on", b.dataset.t === tab);
    if (b.dataset.t === tab) b.setAttribute("aria-current", "true");
    else b.removeAttribute("aria-current");
  });
  const put = (feed: ReelFeed, keep: boolean) => {
    const cur = keep ? items[on.at()] : undefined;
    turn++;
    loading = false;
    on.busy(false);
    tries = 0;
    clearTimeout(timer);
    on.note("");
    items = cur ? [cur, ...feed.items.filter((x) => x.id !== cur.id)] : feed.items;
    cursor = feed.cursor;
    tab = feed.tab;
    loops = feed.loops ?? 1;
    mark();
    const guest = boot.who === "guest" && tab !== "for";
    blank(items.length ? undefined : [EMPTY[tab][0], EMPTY[tab][1], guest ? "免費登入" : "再試一次"]);
    on.fresh(!!cur);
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
    on.busy(true);
    clearTimeout(timer);
    try {
      const f = await getFeed(t, { open: t === "for" ? open : "" });
      if (me !== turn) return;
      open = "";
      got(f);
    } catch (e) {
      if (me !== turn) return;
      loading = false;
      on.busy(false);
      const words = e instanceof Offline ? OFFLINE_MSG : UPGRADING_MSG;
      if (items.length && t === tab) on.note(words);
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
  addEventListener("online", () => !items.length && void first(tab));
  return {
    get items() {
      return items;
    },
    now: () => tab,
    cursor: () => cursor,
    loops: () => loops,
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
    swap: (i, j) => void ([items[i], items[j]] = [items[j]!, items[i]!]),
    asked: () => !!open,
    async tab(t) {
      tab = t;
      mark();
      await first(t);
    },
    reload() {
      const f = held;
      held = null;
      if (f) put({ ...f, lost: undefined }, false);
      else void first(tab);
    },
    async renew() {
      const me = ++turn;
      loading = true;
      const f = await getFeed(tab, { keep: items.length > 0 }).catch(() => null);
      if (me !== turn) return;
      loading = false;
      if (f) put(f, items.length > 0);
    },
  };
}
