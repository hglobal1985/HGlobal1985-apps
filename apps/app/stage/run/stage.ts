/**
 * 短影音舞台的主程式：把頁面、播放器、手勢、聲音、按鈕接在一起，給 App 一個 window.__stage。
 * 規則正本：docs/rules/reels-home.md；資料格式與約定：packages/shared/src/stage.ts。
 */
import type { Reel, ReelStage, ReelTab, StageAction, StageEvent } from "../../../../packages/shared/src/stage.ts";
import { isReel } from "../view/insert.ts";
import { ratioOf } from "../view/reel.ts";
import { pageHtml } from "../view/stage.ts";
import { lengthOf } from "../view/text.ts";
import { ambient } from "./ambient.ts";
import { away } from "./away.ts";
import { played, saw, sendEvents } from "./api.ts";
import { appLoader, type StageBoot } from "./boot.ts";
import { buttons } from "./buttons.ts";
import { captions } from "./captions.ts";
import { deck } from "./deck.ts";
import { $, cls, frame, text } from "./dom.ts";
import { feeds } from "./feeds.ts";
import { fitTo, shaped } from "./fit.ts";
import { gesture } from "./gesture.ts";
import { guard, whole } from "./guard.ts";
import { lanes } from "./lanes.ts";
import { netNote, note } from "./note.ts";
import { order } from "./order.ts";
import { curtain } from "./player/curtain.ts";
import { pool } from "./player/pool.ts";
import type { Report } from "./player/types.ts";
import { waits } from "./player/watch.ts";
import { now } from "./env.ts";
import { bar } from "./progress.ts";
import { keys } from "./keys.ts";
import { readySw, tellSw } from "./offline.ts";
import { STALE_MS } from "./memory.ts";
import { sides } from "./sides.ts";
import { rubber, settleMs, stepOf } from "./snap.ts";
import { sound, tip } from "./sound.ts";
import { talk } from "./talk.ts";
import { track } from "./track.ts";
import { tuck } from "./tuck.ts";

/** 切到背景超過多久，回來就重建播放器（系統會把它收掉）。 */
const ASLEEP_MS = 3 * 60_000;

/** page＝伺服器先畫好的整頁（不是 App 後來才放上去的）。 */
export function runStage(root: HTMLElement, boot: StageBoot, page = false): ReelStage {
  let host: { action(a: StageAction): void; events(e: StageEvent[]): void } | null = null;
  let waitingAction: StageAction | null = null;
  let shown = !root.hidden;
  /** 離開了，聲音還在後面繼續播（他自己在設定打開的）：播完照樣接下一支。 */
  let behind = false;
  const live = () => shown || behind;
  let began = false;
  let hinted = false;
  /** 他指定要看的那一支（分享連結、從別頁點的）：再慢也不換人。 */
  let pin = "";
  /** 這一支播完幾輪了。 */
  let laps = 0;
  let seen = 0; // 這次看了幾支：看得多，離開時就請離線程式重新挑下一次的
  /** 上一次換分類往哪一邊；turned＝剛換過來，還沒上下滑。 */
  let way: -1 | 1 = 1;
  let turned = false;
  /** 第一支還沒動：先不畫後面幾頁，它們的封面會跟第一支的影片搶網路。 */
  let calm = true;

  const nt = note(root);
  const paint = ambient(root);
  const [cc, tu] = [captions(root), tuck()];
  const app = appLoader(() => fingers.touching() || dk.moving());
  const tr = track((e, closing) => {
    sendEvents(e, closing);
    host?.events(e);
  }, page && !boot.spot);
  const fd = feeds(boot, {
    at: () => dk.at(),
    sec: () => pl.now()?.sec() ?? 0,
    changed: (from) => {
      if (from) dk.redo(from);
      dk.fill();
      if (from && from <= dk.at() + 2) prepare();
    },
    fresh: (keep, at) => fresh(keep, at),
    note: (words) => nt.stay("feed", words),
    busy(on) {
      g.fetching = on;
      g.center();
    },
  });
  const reelAt = (i: number): Reel | null => {
    const e = fd.items[i];
    return isReel(e) ? e : null;
  };
  const dk = deck($(".dk", root)!, {
    html: (i) => (fd.items[i] ? pageHtml(fd.items[i]!, i) : null),
    rest: () => rested(),
    renumber: () => place(),
  });
  const ct = curtain(dk, () => pl);
  const mid = $(".bg", root)!;
  /** 播放器、中間的圓鈕照現在的頁碼和影片比例重新擺好；靜音提示只換頁，高度一律照橫式影片。 */
  const place = () => {
    pl.place();
    const r = reelAt(dk.at());
    frame(mid, dk.slot(dk.at()), r ? ratioOf(r) : 1.7778); frame($(".um", root)!, dk.slot(dk.at()), 1.7778);
  };
  const g = guard(nt, {
    on: () => live() && !!reelAt(dk.at()),
    reel: () => !!reelAt(dk.at()),
    player: () => pl.now(),
    talking: () => tk.on(),
    hushed: () => snd.muted() && snd.want(),
    ask(through) {
      nt.stay("ask", "點一下播放", "play");
      cls(root, "thru", through);
    },
  });

  const out: Report = {
    heard(p) {
      if (p !== pl.now() || g.dog.heard) return;
      g.dog.heard = true;
      if (!began) pl.first();
    },
    bare: (p) => ct.shut(p),
    wait(p, on) {
      if (p !== pl.now()) return;
      waits(g.dog, now(), on);
      if (on) line.at(p.sec(), false);
    },
    go(p) {
      if (p !== pl.now() || aw.asleep()) return;
      const i = dk.at();
      g.moved();
      const asked = g.asking; // 要人點一下才播的：等多久是他決定的，不算速度
      g.asking = false;
      nt.stay("ask", "");
      g.center();
      cls(root, "thru", false);
      ct.open(p), tu.go();
      const took = tr.started();
      if (took && !asked) played(took, reelAt(i)?.source.type === "yt");
      if (took && !began) {
        began = true;
        setTimeout(() => ((hinted = true), showSound()), 1500); // 等四個播放器都有回應再請他點，最多等 1.5 秒
        more();
        performance.mark("hg:play");
        app.start();
        setTimeout(readySw, 6000);
      }
      ord.fine();
      showSound();
      line.at(p.sec(), true);
      // 正在看的真的動了，才準備下一支：不跟它搶網路。
      setTimeout(() => dk.at() === i && prepare(), seen > 1 ? 220 : 0);
      // 他有在往下看，左右兩類的第一批才先抓好：滑過去就有畫面。
      if (seen > 1) setTimeout(() => dk.at() === i && shown && !tk.on() && sd.warm(way, prepare), turned ? 300 : 1500);
    },
    icon(p) {
      if (p !== pl.now()) return;
      g.cover(true);
      g.center();
    },
    ready: () => (prepare(), showSound(), ord.check()),
    tick(p, sec) {
      if (p !== pl.now()) return;
      g.moved();
      line.at(sec, true);
      cc.at(sec);
      const r = p.reel;
      if (!r) return;
      left(r, sec);
      if (tr.tick()) bt.change(r.target, { views: r.views + 1 });
    },
    /** 播完了自己換下一支（杜杜龍 2026-12-22 第 26 項）；留言開著、手指在畫面上、拖時間軸時不換，下一次播完再看。 */
    lap(p) {
      tr.lap();
      const n = fd.loops();
      if (p !== pl.now() || !n || ++laps < n || tk.held() || line.dragging() || g.holding || fingers.touching() || !fd.items[dk.at() + 1]) return false;
      step(1, 240);
      return true;
    },
    forever: () => !fd.loops(),
    denied: (p) => p === pl.now() && (g.dog.denied = true),
    hushed(p) {
      if (p === pl.now()) snd.refused();
    },
    dead(p, why) {
      const r = p.reel;
      if (!r) return;
      tr.note(r, "fail", p.sec(), 0);
      console.warn("短影音播不了", r.id, why);
      if (p !== pl.now()) return pl.bad(r.id), fd.cut(r.id); // 下一支壞了：還沒看到就先拿掉
      ord.broken(r);
    },
    shape: (p, ratio) => p.reel && shaped(p.reel, ratio, dk, reelAt) && place(),
  };
  const pl = lanes((slot, at) => pool($(".dk", root)!, slot, at, out, () => snd.sure()), { at: dk.at, slot: dk.slot, reel: reelAt, beside: (d) => fd.peek(fd.beside(d)) });
  const line = bar(root, (sec) => {
    pl.now()?.seek(sec);
    if (g.paused) resume();
  });
  const snd = sound(root, { loud: !!boot.loud, each: pl.each, now: pl.now, paint: () => (showSound(), g.center()) });
  const tk = talk(root, () => dk.page(dk.at()), () => pl.now()?.box ?? null, () => {
    bt.sound(snd.muted());
    bt.mini();
    g.center();
  });

  const left = (r: Reel, sec: number) => text($(".fu i", dk.page(dk.at()) ?? undefined), `${Math.max(0, Math.ceil(lengthOf(r) - sec))} 秒`);
  const showSound = () => {
    bt.sound(snd.muted());
    tip(root, snd.muted() && began && (hinted ||= pl.primed()) && !!reelAt(dk.at()));
  };
  const more = () => {
    calm = false;
    dk.fill();
  };
  const rested = () => {
    if (!calm) dk.fill();
    ct.rested();
    const i = dk.at();
    const r = reelAt(i);
    if (r) paint($<HTMLImageElement>(".ps img", dk.page(i) ?? undefined), r.tiny);
    fd.near(i);
    ord.check();
  };
  /** 把後面的先準備好；準備好一支會再叫一次，接著準備再下一支。只在背後放聲音時，只準備下一支。 */
  const prepare = () => {
    if (live() && !tk.on()) pl.ahead(shown);
  };
  /** 換到第 i 頁（已經決定了）：先讓它開始播，再處理其他的。 */
  function enter(i: number, ms: number, sec = 0) {
    const T: number[] = [performance.now()]; // 量測用
    const r = reelAt(i);
    g.fresh();
    calm &&= !i;
    seen++;
    laps = 0;
    cls(root, "thru", false);
    const e = fd.items[i];
    cls(root, "in", !!e && !isReel(e)); // 穿插頁：沒有影片，字幕和聲音的按鈕收起來
    cls(root, "lt", !!e && !isReel(e) && e.kind === "promo"); // 淺色的頁：上面的字換成深色
    nt.stay("ask", "");
    T.push(performance.now()); // 量測用
    dk.settle(i, ms);
    T.push(performance.now()); // 量測用
    const p = pl.show(r, i, live(), sec);
    T.push(performance.now()); // 量測用
    place();
    g.center();
    snd.on(p);
    tr.to(r);
    if (r) saw(r);
    line.of(r ? lengthOf(r) : 0);
    cc.to(r, dk.page(i)), tu.to(r && dk.page(i));
    showSound();
    T.push(performance.now()); // 量測用
    (window as unknown as { __cost?: string }).__cost = T.slice(1).map((t, k) => Math.round(t - T[k]!)).join("+"); // 量測用
    setTimeout(() => dk.at() === i && prepare(), r ? 220 : 200);
  }
  function step(d: -1 | 1, ms = 180) {
    const i = dk.at() + d;
    if (!fd.items[i] || tk.on()) return;
    dk.grab();
    enter(i, ms);
  }
  /** 整批換掉：從第一支（或這一類以前看到的那一支）開始。keep＝正在播的留著，後面換新的。 */
  function fresh(keep: boolean, was?: { i: number; sec: number }) {
    const page = keep ? dk.page(dk.at()) : null;
    pl.hop(was?.i ?? 0, keep);
    dk.reset(was?.i ?? 0, page);
    if (!keep) return enter(was?.i ?? 0, 0, was?.sec);
    // 正在播的那一支還是同一支：播放器不重來，只告訴它現在排第一。
    pl.show(reelAt(0), 0, live() && !g.paused);
    place();
    dk.fill();
    setTimeout(prepare, 300);
  }
  const ord = order({
    ...{ fd, dk, pl, tr, nt, step, reel: reelAt, touching: () => fingers.touching() },
    busy: () => !live() || tk.on() || g.asking || g.paused || fingers.touching() || dk.moving(),
    opening: () => !began,
    asked: () => reelAt(dk.at())?.id === pin,
    again: () => enter(dk.at(), 0),
  });

  const pause = () => {
    if (g.paused || !reelAt(dk.at())) return;
    g.paused = true;
    const p = pl.now();
    p?.pause();
    tr.stop();
    line.at(p?.sec() ?? 0, false);
    g.center();
  };
  function resume() {
    if (!reelAt(dk.at())) return;
    g.again(true);
    const p = pl.now();
    g.cover(p?.kind === "yt"); // YouTube 要一下子才會回報，先蓋住，不讓它的圖示閃出來
    g.replay(p);
    g.center();
  }
  /** 使用者點一下：該開聲音的開聲音，該播的播，不然就是暫停／繼續。 */
  const tap = () => {
    if (tk.on()) return act({ type: "shut" });
    if (snd.fresh()) return;
    if (g.asking) {
      nt.stay("ask", "");
      g.again(false);
      pl.now()?.bless();
      return pl.now()?.play();
    }
    if (g.paused) resume();
    else if (pl.now()?.stuck()) pl.now()!.play();
    else pause();
  };
  /** 換分類。 */
  // 量測用
  const lane = (t: ReelTab) => {
    const k = fd.peek(t);
    let h = k ? (k.seen ? "看過" : "新") : "無";
    pl.each((p) => p.reel?.id === k?.reel.id && k && (h += p.kind + (p.ready() ? "好" : "載") + Math.round(p.sec() - k.sec)));
    return h;
  };
  const turn = (t: ReelTab) => {
    (window as unknown as { __lane?: string }).__lane += ">" + lane(t); // 量測用
    host?.action({ type: "tab", tab: t });
    pl.now()?.pause();
    // 左右滑過來的，上面那一排已經先亮新的那一類了（lit）。
    way = fd.beside(-1) === fd.now() || fd.beside(1) === t ? 1 : fd.beside(1) === fd.now() || fd.beside(-1) === t ? -1 : 1;
    const again = turned;
    turned = true;
    pl.leave(way, reelAt(dk.at()));
    void fd.tab(t);
    if (again) sd.warm(way, prepare); // 一類一類逛：再下一類的清單現在就抓
  };
  const sd = sides(root, { ...fd, can: () => !tk.on(), aim: (t) => (t && ((window as unknown as { __lane?: string }).__lane = lane(t)) /* 量測用 */, pl.aim(fd.peek(t)), t || setTimeout(prepare, 400)), leave: (t, ms) => (pl.now()?.pause(), fd.lit(t, ms)), go: turn });
  const fingers = gesture(root, {
    side: sd,
    down: () => dk.moving() || sd.moving(),
    start() {
      if (tk.on() || sd.moving()) return false;
      if (calm) more();
      dk.grab();
      return true;
    },
    move(dy) {
      const i = dk.at();
      const wall = (dy > 0 && !fd.items[i - 1]) || (dy < 0 && !fd.items[i + 1]);
      dk.drag(wall ? rubber(dy, dk.h()) : dy);
      pl.roll(wall ? 0 : -Math.sign(dy)); // 還沒放手，那一支就先在後面動起來
    },
    end(dy, v) {
      const i = dk.at();
      const s = stepOf({ dy, v, h: dk.h() });
      if (s && fd.items[i + s]) (turned = false), enter(i + s, settleMs(dk.h() - Math.abs(dy), v));
      else pl.roll(0), dk.settle(i, settleMs(dy, 0));
    },
    tap,
    double(x, y) {
      const r = reelAt(dk.at());
      if (r) bt.like(r, true, x, y);
    },
    hold(on) {
      if (on && (g.paused || !reelAt(dk.at()))) return;
      g.holding = on;
      pl.now()?.rate(on ? 2 : 1);
      if (on) nt.flash("2 倍速", 1e7);
      else nt.flash("", 0);
      const p = pl.now();
      if (p) line.at(p.sec(), true, on ? 2 : 1);
    },
  });

  const act = (a: StageAction) => {
    if (host) return host.action(a);
    waitingAction = a;
    app.hurry();
    if (app.none) nt.flash("示範頁沒有這個功能");
    else nt.flash("馬上打開…", 6000);
  };
  const bt = buttons(root, boot, {
    act,
    ready: () => !!host,
    reel: () => reelAt(dk.at()),
    entry: (i) => fd.items[i],
    page: () => dk.page(dk.at()),
    each: (f) => (fd.items.forEach((e, i) => isReel(e) && f(e, dk.page(i))), fd.aside((r) => f(r, null))),
    mute() {
      if (!snd.fresh()) snd.set(!snd.muted(), true); // 這一下剛好就是「第一次碰到」：已經打開了
    },
    cc: () => nt.flash(cc.toggle(), 1200),
    tab: (t) => sd.moving() || turn(t),
    followed: () => fd.drop("subs"),
    info: tu.open,
    again: () => fd.reload(),
    opening(r) {
      const sec = pl.now()?.sec() ?? 0;
      tr.note(r, "open", sec);
      return r.start + sec;
    },
    flash: (w) => nt.flash(w),
    liked: (r, on) => tr.note(r, on ? "like" : "unlike"),
  });

  netNote(nt);

  const aw = away({
    shown: () => shown,
    loud: () => !snd.muted() && !g.paused && !!pl.now(),
    spot() {
      const r = reelAt(dk.at());
      return r && { who: boot.me?.id ?? "-", at: Date.now(), tab: fd.now(), cursor: fd.cursor(), loops: fd.loops(), items: fd.items, i: dk.at(), sec: pl.now()?.sec() ?? 0 };
    },
    stop() {
      pl.now()?.pause();
      tr.stop();
      tellSw({ hg: "bye", seen });
      if (seen > 2) seen = 0;
    },
    back(gone) {
      if (gone > ASLEEP_MS) pl.forget(gone > STALE_MS);
      if (gone > STALE_MS) return fd.reload();
      const r = reelAt(dk.at());
      if (!r || g.paused) return;
      g.again(true);
      const p = pl.show(r, dk.at(), true);
      snd.on(p);
      if (gone > ASLEEP_MS) p?.rebuild();
    },
  });

  keys(root, {
    on: () => shown && !tk.on(),
    busy: () => fingers.touching(),
    step,
    tap,
    mute: () => snd.set(!snd.muted(), true),
    jump(d) {
      const p = pl.now();
      if (p?.reel) p.seek(Math.max(0, Math.min(lengthOf(p.reel) - 1, p.sec() + d)));
    },
  });

  /** 開始播。伺服器先畫的：第一支已經畫好、影片已經在抓了，接手就好。 */
  const wh = whole(pl.each);
  let opened = false;
  const open = () => {
    opened = true;
    const spot = boot.spot;
    if (spot) dk.reset(spot.i);
    if (spot || fd.asked()) pin = fd.items[dk.at()]?.id ?? "";
    if (fd.items.length) enter(spot?.i ?? 0, 0, spot?.sec);
    else if (boot.feed?.lost) fd.lost();
    else fd.reload();
  };
  if (shown) open();
  else {
    // App 先開在別的分頁：頁面和封面先畫好放著，影片等真的進來才載。
    calm = false;
    dk.reset(0);
    dk.fill();
  }
  // 影片一直不動（要點一下才播、網路很慢）也不能讓 App 一直等。
  setTimeout(() => (app.start(), calm && more()), 3500);

  const stage: ReelStage = {
    version: boot.v,
    el: root,
    state: () => ({ tab: fd.now(), index: dk.at(), muted: snd.muted(), playing: shown && !g.paused && !g.asking && g.dog.moved, reel: reelAt(dk.at()), sec: (reelAt(dk.at())?.start ?? 0) + (pl.now()?.sec() ?? 0) }),
    show() {
      if (shown) return;
      if (!behind) snd.renew(); // 自己打開「離開以後聲音繼續播」的，回來不切斷
      shown = true;
      behind = false;
      cls(root, "bk", (root.hidden = false));
      if (!opened) return open();
      aw.wake(), wh.back(), setTimeout(prepare, 600);
    },
    hide(quiet = false) {
      if (!shown && !(quiet && behind)) return;
      aw.sleep(quiet), pl.rest(() => !shown);
      shown = false;
      behind = !aw.asleep();
      // 還要繼續播聲音的：墊在 App 後面就好，藏起來有些手機會停。
      if ((root.hidden = !behind)) wh.gone();
      cls(root, "bk", behind);
    },
    attach(on) {
      host = on;
      nt.flash("", 0);
      const a = waitingAction;
      waitingAction = null;
      if (a) setTimeout(() => host === on && on.action(a), 0);
      return () => void (host === on && (host = null));
    },
    fit(box) {
      fitTo(root, box);
      place();
    },
    load: (feed, opts) => fd.put(feed, !!opts?.keep),
    append: (feed) => fd.add(feed),
    patch: (target, c) => bt.change(target, c),
    go(id) {
      const i = fd.items.findIndex((e) => e.id === id);
      if (i >= 0 && i !== dk.at()) (pin = id), enter(i, 0);
    },
    pause,
    resume,
    mute: (on) => snd.set(on, true),
    identity(who, me) {
      const [was, id] = [boot.who, boot.me?.id];
      boot.me = me ?? null;
      if (was === (boot.who = who) && id === boot.me?.id) return;
      if (was !== "unknown" || who === "member") void fd.renew();
    },
    talk: tk.set,
    hold: tk.hold,
    room: tk.room,
    full: () => bt.full(),
    badge: (n) => bt.badge(n),
    refresh: () => fd.reload(),
  };
  return stage;
}
