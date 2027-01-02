/** 畫面上所有可以按的東西，以及「按了馬上生效」的讚和訂閱（送不出去才退回來）。 */
import { bellWord } from "../../../../packages/shared/src/title-block.ts";
import { OFFLINE_MSG, UPGRADING_MSG } from "../../../../packages/shared/src/errors.ts";
import type { Reel, ReelEntry, ReelStage, ReelTab, StageAction } from "../../../../packages/shared/src/stage.ts";
import { icon } from "../view/icons.ts";
import { likeAria, likersHtml, subAria } from "../view/reel.ts";
import { countLine, nText } from "../view/text.ts";
import { Offline, postFollow, postLike } from "./api.ts";
import type { StageBoot } from "./boot.ts";
import { $, cls, html, text } from "./dom.ts";
import { buzz, leaves, thumb } from "./fx.ts";

type Change = Parameters<ReelStage["patch"]>[1] & { views?: number };
type Target = { kind: string; id: string };
export type Buttons = {
  like(r: Reel, on: boolean, x?: number, y?: number): void;
  change(t: Target, c: Change): void;
  sound(muted: boolean): void;
  /** 留言面板打開、影片縮成小卡時：小卡旁邊那顆讚。 */
  mini(): void;
  badge(n: number): void;
  /** 按了「看完整版」：記一筆，回要去的網址（從同一秒接著看）。 */
  full(): string;
};
export type ButtonHost = {
  act(a: StageAction): void;
  /** App 接手了沒：還沒接手時，連結就照一般網頁換頁（伺服器會先畫那一頁的外框）。 */
  ready(): boolean;
  reel(): Reel | null;
  entry(i: number): ReelEntry | undefined;
  page(): HTMLElement | null;
  each(f: (r: Reel, page: HTMLElement | null) => void): void;
  mute(): void;
  cc(): void;
  tab(t: ReelTab): void;
  again(): void;
  /** 按了「看完整版」：回傳現在是整支影片的第幾秒，過去以後從同一秒接著看。 */
  opening(r: Reel): number;
  flash(words: string): void;
  /** 訂閱、取消訂閱了：「訂閱」那一類的內容不一樣了。 */
  followed(): void;
  /** 按了縮小的頭像：左下角的資訊回來。 */
  info(): void;
  /** 按了讚或收回：記進成效。 */
  liked(r: Reel, on: boolean): void;
};
const HOME = { series: "/series/", course: "/course/", brand: "/brand/", tag: "/tag/" } as const;
const same = (a: Target, b: Target) => a.kind === b.kind && a.id === b.id;

export function buttons(root: HTMLElement, boot: StageBoot, h: ButtonHost): Buttons {
  const why = (e: unknown) => h.flash(e instanceof Offline ? OFFLINE_MSG : (e as { words?: string }).words || UPGRADING_MSG);
  const paintLike = (box: HTMLElement | null, r: Reel) => {
    const b = box && $("[data-a=like]", box);
    if (!b) return;
    cls(b, "on", r.liked);
    b.setAttribute("aria-label", likeAria(r));
    b.setAttribute("aria-pressed", String(r.liked));
    text($("span", b), nText(r.likes));
  };
  const change = (t: Target, c: Change) => {
    h.each((r, page) => {
      const mine = same(r.target, t);
      const owner = same(r.owner, t) || (mine && c.subscribed !== undefined);
      if (!mine && !owner) return;
      if (mine) for (const k of ["likes", "liked", "comments", "views", "likers"] as const) if (c[k] !== undefined) (r as Record<string, unknown>)[k] = c[k];
      if (owner && c.subscribed !== undefined) r.owner.subscribed = c.subscribed;
      if (owner && c.subs !== undefined) r.owner.subs = c.subs;
      if (r === h.reel()) paintLike($(".mi", root), r);
      if (!page) return;
      paintLike(page, r);
      text($("[data-a=comments] span", page), nText(r.comments));
      text($(".nm small", page), countLine(r));
      text($(".sb small", page), bellWord(r.owner.subscribed));
      for (const sub of page.querySelectorAll("[data-a=sub]")) {
        cls(sub, "on", r.owner.subscribed);
        sub.setAttribute("aria-label", subAria(r));
        sub.setAttribute("aria-pressed", String(r.owner.subscribed));
      }
      if (c.likers || c.liked !== undefined) {
        const lk = $(".lk", page)!;
        const v = likersHtml(r);
        html(lk, v);
        lk.hidden = !v;
      }
    });
    if (c.subscribed !== undefined) h.followed();
  };

  const like = (r: Reel, on: boolean, x?: number, y?: number) => {
    buzz(on ? 14 : 6);
    if (x !== undefined) thumb(root, x, y!);
    if (r.liked === on) return;
    const before = { liked: r.liked, likes: r.likes, likers: r.likers };
    const rest = r.likers.filter((p) => !p.me);
    change(r.target, { liked: on, likes: Math.max(0, r.likes + (on ? 1 : -1)), likers: on && boot.me ? [{ ...boot.me, me: true }, ...rest] : rest });
    if (on && x === undefined) {
      const i = $("[data-a=like] i", h.page() ?? undefined);
      if (i) {
        cls(i, "pop", false);
        void i.offsetWidth;
        cls(i, "pop", true);
        const b = i.getBoundingClientRect();
        leaves(root, b.left + b.width / 2, b.top + b.height / 2, 60);
      }
    }
    h.liked(r, on);
    postLike(r.target, on).then(
      (got) => r.liked === on && change(r.target, { likes: got.n }),
      (e) => (change(r.target, before), why(e)),
    );
  };
  const follow = (r: Reel) => {
    if (boot.who === "guest") return h.act({ type: "login" });
    const on = !r.owner.subscribed;
    const before = { subscribed: r.owner.subscribed, subs: r.owner.subs };
    buzz();
    change(r.owner, { subscribed: on, subs: Math.max(0, r.owner.subs + (on ? 1 : -1)) });
    postFollow(r.owner, on).then(
      (got) => r.owner.subscribed === on && change(r.owner, { subs: got.n }),
      (e) => {
        change(r.owner, before);
        if ((e as { status?: number }).status === 401) h.act({ type: "login" });
        else why(e);
      },
    );
  };
  /** 連結：App 接手了就請它換頁；還沒接手，讓瀏覽器自己去（右鍵、Ctrl 按下一律照瀏覽器）。 */
  const link = (e: MouseEvent, el: HTMLElement, a: StageAction) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || !h.ready()) return void cls(el, "wt", !h.ready());
    e.preventDefault();
    h.act(a);
  };

  const full = (r: Reel): string => {
    const at = Math.floor(h.opening(r));
    return r.kind === "lesson" ? `${r.href}${r.href.includes("?") ? "&" : "?"}at=${at}` : r.href;
  };

  root.addEventListener("click", (e) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-a]");
    if (!el || e.defaultPrevented) return;
    const a = el.dataset.a!;
    const r = h.reel();
    const href = el.getAttribute("href") ?? "";
    if (a === "nav") {
      if (el.dataset.t !== "reels") return link(e, el, { type: "open", href });
      e.preventDefault();
      return h.again();
    }
    if (a === "tab") return el.classList.contains("on") ? undefined : h.tab(el.dataset.t as ReelTab);
    if (a === "mute") return h.mute();
    if (a === "cc") return h.cc();
    if (a === "again") return h.again();
    if (a === "login") return h.act({ type: "login" });
    if (a === "card") return link(e, el, { type: "open", href });
    if (!r) return;
    if (a === "like") return like(r, !r.liked);
    if (a === "sub") return follow(r);
    if (a === "info") return h.info();
    if (a === "owner") return h.act({ type: "open", href: HOME[r.owner.kind] + encodeURIComponent(r.owner.id), reel: r });
    if (a === "full") {
      const to = full(r);
      el.setAttribute("href", to); // 讓瀏覽器自己換頁時也帶著秒數
      return link(e, el, { type: "open", href: to, reel: r });
    }
    if (a === "comments" || a === "share" || a === "save" || a === "likers" || a === "desc") {
      buzz();
      h.act({ type: a, reel: r });
    }
  });
  return {
    like,
    change,
    full: () => (h.reel() ? full(h.reel()!) : "/"),
    sound(muted) {
      root.querySelectorAll<HTMLElement>(".vo").forEach((b) => {
        if (b.dataset.m === String(muted)) return;
        b.dataset.m = String(muted);
        html(b, icon(muted ? "mute" : "loud"));
        b.setAttribute("aria-label", muted ? "打開聲音" : "關掉聲音");
      });
    },
    mini: () => (h.reel() ? paintLike($(".mi", root), h.reel()!) : undefined),
    badge: (n) => text($(".nv [data-t=chat] u", root), n > 99 ? "99+" : n > 0 ? String(n) : ""),
  };
}
