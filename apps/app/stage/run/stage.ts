/**
 * 短影音舞台的主程式：把頁面、播放器、手勢、聲音、按鈕接在一起，給 App 一個 window.__stage。
 * 規則正本：docs/rules/reels-home.md；資料格式與約定：packages/shared/src/stage.ts。
 */
import { OFFLINE_MSG } from "../../../../packages/shared/src/errors.ts";
import type { Reel, ReelFeed, ReelStage, StageAction, StageEvent } from "../../../../packages/shared/src/stage.ts";
import { isReel } from "../view/insert.ts";
import { ratioOf } from "../view/reel.ts";
import { pageHtml } from "../view/stage.ts";
import { lengthOf } from "../view/text.ts";
import { ambient } from "./ambient.ts";
import { sendEvents } from "./api.ts";
import { appLoader, type StageBoot } from "./boot.ts";
import { buttons } from "./buttons.ts";
import { captions } from "./captions.ts";
import { deck } from "./deck.ts";
import { $, cls, frame, text } from "./dom.ts";
import { IOS, now, recall, remember, standalone, touching } from "./env.ts";
import { feeds } from "./feeds.ts";
import { gesture } from "./gesture.ts";
import { note } from "./note.ts";
import { pool } from "./player/pool.ts";
import type { Report } from "./player/types.ts";
import { autoplayDenied, look, newDog, progress, waits, type Dog } from "./player/watch.ts";
import { bar } from "./progress.ts";
import { newWheelGate, rubber, settleMs, stepOf, wheelStep } from "./snap.ts";
import { talk } from "./talk.ts";
import { track } from "./track.ts";

const SOUND_KEY = "hg_reels_sound"; // 自己按過靜音才記 0；沒記過＝要聲音
/** 離開多久，回來就整串重新推薦。 */
const STALE_MS = 4 * 3600_000;
/** 切到背景超過多久，回來就重建播放器（系統會把它收掉）。 */
const ASLEEP_MS = 3 * 60_000;
/**
 * YouTube 每次開始播，正中間會冒出它自己的暫停圖示（直徑 56），約 3.9 秒才淡掉（2026-12-25 手機、iPhone、電腦三種都量過）。
 * 沒有參數可以關掉，所以用我們自己的圓鈕蓋住（杜杜龍 2026-12-22）；上面畫的就是「點下去會發生的事」。
 */
const ICON_MS = 3900;

export function runStage(root: HTMLElement, boot: StageBoot): ReelStage {
  let host: { action(a: StageAction): void; events(e: StageEvent[]): void } | null = null;
  let waitingAction: StageAction | null = null;
  let shown = !root.hidden;
  /** 使用者自己按了暫停。 */
  let paused = false;
  let asking = false;
  /** 要聲音嗎；瀏覽器准了沒（碰過螢幕才准）；現在是不是靜音。 */
  let wantSound = recall(SOUND_KEY) !== "0";
  let allowed = !IOS && standalone();
  let muted = !(wantSound && allowed);
  let unlockedAt = -1e9;
  let since = now();
  let away = 0;
  let skips = 0;
  let dog: Dog = newDog(now());
  let began = false;
  /** 正在抓整批新的；蓋住 YouTube 的圖示到什麼時候。 */
  let fetching = false;
  let coverTo = 0;
  let holding = false;

  const nt = note(root);
  const paint = ambient(root);
  const cc = captions(root);
  const app = appLoader(() => fingers.touching() || dk.moving());
  const tr = track((e, closing) => {
    sendEvents(e, closing);
    host?.events(e);
  });
  const fd = feeds(boot, {
    at: () => dk.at(),
    changed: (from) => {
      if (from) dk.redo(from);
      dk.fill();
      if (from && from <= dk.at() + 1) prepare();
    },
    fresh: (keep) => fresh(keep),
    note: (words) => nt.stay("feed", words),
    busy(on) {
      fetching = on;
      center();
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
  const mid = $(".bg", root)!;
  /** 播放器、中間的圓鈕：照現在的頁碼和影片比例重新擺好。 */
  const place = () => {
    pl.place();
    const r = reelAt(dk.at());
    frame(mid, dk.slot(dk.at()), r ? ratioOf(r) : 1.7778);
  };
  /** 中間的圓鈕現在該是什麼。 */
  const center = (slow = false) => {
    const t = now();
    if (!reelAt(dk.at()) && !fetching) return nt.middle("");
    if (fetching) return nt.middle("bug");
    if (asking || paused) return nt.middle("play");
    if (slow && t - since > 700) return nt.middle("bug");
    nt.middle(t < coverTo && !tk.on() ? (muted && wantSound ? "mute" : "pause") : "", true);
  };

  const out: Report = {
    heard: (p) => p === pl.now() && (dog.heard = true),
    wait(p, on) {
      if (p !== pl.now()) return;
      waits(dog, now(), on);
      if (on) line.at(p.sec(), false);
    },
    go(p) {
      if (p !== pl.now() || !shown) return;
      const i = dk.at();
      progress(dog, now());
      asking = false;
      nt.stay("ask", "");
      center();
      cls(root, "thru", false);
      cls($(".ps", dk.page(i) ?? undefined), "off", true);
      if (tr.started() && !began) {
        began = true;
        performance.mark("hg:play");
        app.start();
      }
      skips = 0;
      showSound();
      line.at(p.sec(), true);
      // 正在看的真的動了，才準備下一支：不跟它搶網路。
      setTimeout(() => dk.at() === i && prepare(), 350);
    },
    icon(p) {
      if (p !== pl.now()) return;
      coverTo = now() + ICON_MS;
      center();
    },
    ready: () => undefined,
    tick(p, sec) {
      if (p !== pl.now()) return;
      progress(dog, now());
      line.at(sec, true);
      cc.at(sec);
      const r = p.reel;
      if (!r) return;
      left(r, sec);
      if (tr.tick()) bt.change(r.target, { views: r.views + 1 });
    },
    lap: () => tr.lap(),
    denied: (p) => p === pl.now() && (dog.denied = true),
    hushed(p) {
      if (p !== pl.now()) return;
      muted = true;
      allowed = false;
      showSound();
    },
    dead(p, why) {
      const r = p.reel;
      if (!r) return;
      tr.note(r, "fail", p.sec(), 0);
      console.warn("短影音播不了", r.id, why);
      if (p !== pl.now()) return fd.cut(r.id); // 下一支壞了：還沒看到就先拿掉
      broken(r);
    },
    shape(p, ratio) {
      const r = p.reel;
      if (!r || Math.abs(ratioOf(r) - ratio) < 0.02) return;
      r.ratio = ratio;
      for (let i = dk.at() - 1; i <= dk.at() + 2; i++) {
        const pg = reelAt(i)?.id === r.id ? dk.page(i) : null;
        pg?.style.setProperty("--r", String(ratioOf(r)));
        cls(pg, "v", ratio < 1);
      }
      place();
    },
  };
  const pl = pool($(".dk", root)!, dk.slot, out);
  const line = bar(root, (sec) => {
    pl.now()?.seek(sec);
    if (paused) resume();
  });
  const tk = talk(root, () => dk.page(dk.at()), () => pl.now()?.box ?? null, () => {
    bt.sound(muted);
    bt.mini();
    center();
  });

  const left = (r: Reel, sec: number) => text($(".fu i", dk.page(dk.at()) ?? undefined), `${Math.max(0, Math.ceil(lengthOf(r) - sec))} 秒`);
  const showSound = () => {
    bt.sound(muted);
    nt.stay("sound", muted && wantSound && began && !!reelAt(dk.at()) ? "點一下開聲音" : "", "mute");
  };
  /** 上一支的封面放回去（已經滑出畫面了），下次回來才不會先看到停住的畫面。 */
  const covers = () => {
    for (let i = dk.at() - 1; i <= dk.at() + 2; i++) if (i !== dk.at()) cls($(".ps", dk.page(i) ?? undefined), "off", false);
  };
  const rested = () => {
    dk.fill();
    covers();
    const i = dk.at();
    const r = reelAt(i);
    if (r) paint($<HTMLImageElement>(".ps img", dk.page(i) ?? undefined), r.tiny);
    fd.near(i);
  };
  const prepare = () => {
    const i = dk.at() + 1;
    if (shown && !tk.on()) pl.prepare(reelAt(i), i);
  };
  /** 換到第 i 頁（已經決定了）：先讓它開始播，再處理其他的。 */
  function enter(i: number, ms: number, sec = 0) {
    const r = reelAt(i);
    paused = asking = false;
    since = now();
    dog = newDog(since);
    coverTo = 0;
    cls(root, "thru", false);
    const e = fd.items[i];
    cls(root, "in", !!e && !isReel(e)); // 穿插頁：沒有影片，字幕和聲音的按鈕收起來
    cls(root, "lt", !!e && !isReel(e) && e.kind === "promo"); // 淺色的頁：上面的字換成深色
    nt.stay("ask", "");
    dk.settle(i, ms);
    const p = pl.show(r, i, shown, sec);
    place();
    center();
    p?.sound(!muted);
    tr.to(r);
    line.of(r ? lengthOf(r) : 0);
    cc.to(r, dk.page(i));
    showSound();
    if (!r) setTimeout(() => dk.at() === i && prepare(), 200);
  }
  function step(d: -1 | 1, ms = 180) {
    const i = dk.at() + d;
    if (!fd.items[i] || tk.on()) return;
    dk.grab();
    enter(i, ms);
  }
  /** 整批換掉：從第一支開始。keep＝正在播的留著，後面換新的。 */
  function fresh(keep: boolean) {
    const page = keep ? dk.page(dk.at()) : null;
    dk.reset(0, page);
    if (!keep) return enter(0, 0);
    // 正在播的那一支還是同一支：播放器不重來，只告訴它現在排第一。
    pl.show(reelAt(0), 0, shown && !paused);
    place();
    dk.fill();
    setTimeout(prepare, 300);
  }
  function broken(r: Reel) {
    const i = dk.at();
    if (!navigator.onLine) return;
    if (skips >= 3 || !fd.items[i + 1]) return nt.stay("ask", "影片暫時無法試看，按「看完整版」看課程");
    skips++;
    nt.flash("這支暫時看不到，換下一支", 1600);
    setTimeout(() => reelAt(dk.at())?.id === r.id && !fingers.touching() && step(1, 200), 900);
  }

  const pause = () => {
    if (paused || !reelAt(dk.at())) return;
    paused = true;
    const p = pl.now();
    p?.pause();
    tr.stop();
    line.at(p?.sec() ?? 0, false);
    center();
  };
  function resume() {
    if (!reelAt(dk.at())) return;
    paused = false;
    dog = newDog(now(), true);
    const p = pl.now();
    // YouTube 要一下子才會回報，先蓋住，不讓它的圖示閃出來。
    coverTo = p?.kind === "yt" ? now() + ICON_MS : 0;
    p?.play();
    center();
  }
  /** 使用者點一下：該開聲音的開聲音，該播的播，不然就是暫停／繼續。 */
  const tap = () => {
    if (now() - unlockedAt < 700) return;
    if (asking) {
      asking = false;
      nt.stay("ask", "");
      dog = newDog(now());
      pl.now()?.bless();
      return pl.now()?.play();
    }
    if (paused) resume();
    else pause();
  };
  const setMuted = (on: boolean, byHand: boolean) => {
    if (byHand) remember(SOUND_KEY, (wantSound = !on) ? "1" : "0");
    muted = on;
    if (!on) allowed = true;
    pl.now()?.sound(!on);
    showSound();
    center();
  };
  /**
   * 碰到螢幕的這一刻，向瀏覽器要「可以出聲音」的許可（兩個播放器都要）。
   * 第一次碰到＝順便打開聲音；那一下不可以又當成暫停。
   */
  const unlock = () => {
    if (!touching()) return;
    pl.each((p) => p.bless());
    if (allowed && !muted) return;
    allowed = true;
    if (!wantSound || !muted) return;
    unlockedAt = now();
    setMuted(false, false);
  };
  for (const k of ["touchend", "click"]) root.addEventListener(k, unlock, { capture: true, passive: true });

  const fingers = gesture(root, {
    down: () => undefined,
    start() {
      if (tk.on()) return false;
      dk.grab();
      return true;
    },
    move(dy) {
      const i = dk.at();
      const wall = (dy > 0 && !fd.items[i - 1]) || (dy < 0 && !fd.items[i + 1]);
      dk.drag(wall ? rubber(dy, dk.h()) : dy);
    },
    end(dy, v) {
      const i = dk.at();
      const s = stepOf({ dy, v, h: dk.h() });
      if (s && fd.items[i + s]) enter(i + s, settleMs(dk.h() - Math.abs(dy), v));
      else dk.settle(i, settleMs(dy, 0));
    },
    tap,
    double(x, y) {
      const r = reelAt(dk.at());
      if (r) bt.like(r, true, x, y);
    },
    hold(on) {
      if (on && (paused || !reelAt(dk.at()))) return;
      holding = on;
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
    each: (f) => fd.items.forEach((e, i) => isReel(e) && f(e, dk.page(i))),
    mute() {
      if (now() - unlockedAt < 700) return; // 這一下剛好就是「第一次碰到」：已經打開了
      setMuted(!muted, true);
    },
    cc: () => nt.flash(cc.toggle() ? "字幕：打開" : "字幕：關掉", 1200),
    tab: (t) => {
      host?.action({ type: "tab", tab: t });
      pl.now()?.pause();
      void fd.tab(t);
    },
    again: () => fd.reload(),
    opening: (r) => tr.note(r, "open", pl.now()?.sec() ?? 0),
    flash: (w) => nt.flash(w),
  });

  // 每 0.3 秒看一次：畫面上這支沒有自己動起來就幫它。
  setInterval(() => {
    if (!shown || paused || asking || holding || fetching || !reelAt(dk.at())) return;
    const p = pl.now();
    if (!p) return;
    const t = now();
    const b = look(dog, t, navigator.onLine, document.hidden);
    if (b.do === "nudge") {
      p.nudge(dog.nudged);
      if (p.kind === "yt") void autoplayDenied().then((no) => no && p === pl.now() && (dog.denied = true));
    }
    if (b.do === "rebuild") p.rebuild();
    if (b.do === "ask") {
      asking = true;
      nt.stay("ask", "點一下播放", "play");
      // 這時只有直接按到 YouTube 自己，它才肯播：讓這一下穿過去。
      cls(root, "thru", p.kind === "yt");
    }
    center(b.slow);
  }, 300);

  const online = () => nt.stay("net", navigator.onLine ? "" : OFFLINE_MSG);
  addEventListener("online", online);
  addEventListener("offline", online);
  online();

  /** 切到背景、切到別的分頁再回來。 */
  const sleep = () => {
    away ||= Date.now();
    pl.now()?.pause();
    tr.stop();
  };
  const wake = () => {
    const gone = away ? Date.now() - away : 0;
    away = 0;
    if (gone > STALE_MS) return fd.reload();
    const r = reelAt(dk.at());
    if (!r || paused) return;
    dog = newDog(now(), true);
    const p = pl.show(r, dk.at(), true);
    p?.sound(!muted);
    if (gone > ASLEEP_MS) p?.rebuild();
  };
  document.addEventListener("visibilitychange", () => shown && (document.hidden ? sleep() : wake()));
  addEventListener("pageshow", (e) => e.persisted && shown && wake());

  const gate = newWheelGate();
  root.addEventListener(
    "wheel",
    (e) => {
      if (e.cancelable) e.preventDefault();
      if (e.ctrlKey || fingers.touching() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const d = wheelStep(gate, e.deltaMode ? e.deltaY * 30 : e.deltaY, e.timeStamp);
      if (d) step(d, 200);
    },
    { passive: false },
  );
  addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (!shown || tk.on() || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || (t !== document.body && !root.contains(t))) return;
    const p = pl.now();
    const k = e.key;
    if (k === "ArrowDown" || k === "PageDown") step(1);
    else if (k === "ArrowUp" || k === "PageUp") step(-1);
    else if (k === " " && !t.closest("button,a")) tap();
    else if (k === "m" || k === "M") setMuted(!muted, true);
    else if (k === "ArrowLeft" && p) p.seek(Math.max(0, p.sec() - 5));
    else if (k === "ArrowRight" && p?.reel) p.seek(Math.min(lengthOf(p.reel) - 1, p.sec() + 5));
    else return;
    e.preventDefault();
  });

  // 開始：第一支伺服器已經畫好、影片已經在抓了，接手就好。
  if (fd.items.length) enter(0, 0);
  else void fd.reload();
  // 影片一直不動（要點一下才播、網路很慢）也不能讓 App 一直等。
  setTimeout(app.start, 3500);
  setTimeout(() => dk.fill(), 0);

  const stage: ReelStage = {
    version: boot.v,
    el: root,
    state: () => ({ tab: fd.now(), index: dk.at(), muted, playing: !paused && !asking && dog.moved, reel: reelAt(dk.at()) }),
    show() {
      if (shown) return;
      shown = true;
      root.hidden = false;
      wake();
    },
    hide() {
      if (!shown) return;
      sleep();
      shown = false;
      root.hidden = true;
    },
    attach(on) {
      host = on;
      nt.flash("", 0);
      const a = waitingAction;
      waitingAction = null;
      if (a) setTimeout(() => host === on && on.action(a), 0);
      return () => void (host === on && (host = null));
    },
    load(feed: ReelFeed, opts) {
      fd.put(feed, !!opts?.keep);
    },
    append: (feed) => fd.add(feed),
    patch: (target, c) => bt.change(target, c),
    go(id) {
      const i = fd.items.findIndex((e) => e.id === id);
      if (i >= 0 && i !== dk.at()) enter(i, 0);
    },
    pause,
    resume,
    mute: (on) => setMuted(on, true),
    identity: (who) => (boot.who = who),
    talk: (k) => tk.set(k),
    badge: (n) => bt.badge(n),
    refresh: () => fd.reload(),
  };
  return stage;
}
