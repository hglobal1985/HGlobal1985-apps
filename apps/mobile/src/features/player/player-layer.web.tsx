import { lessonHref } from "@/lib/lesson-href";
import { MiniWindow } from "@/ui/mini-window";
import { getMiniPref } from "@/ui/mini-pref";
import { useBandScroll } from "@/ui/band-scroll";
import { getBandRect } from "@/ui/band-rect";
import { miniProgress } from "@/ui/collapse-band";
import { STAGE_VIDEO_FIT } from "@/ui/stage-frame";
import { stepToward } from "@/ui/ease-toward";
import { MINI_RADIUS } from "@/ui/mini-spec";
import { router } from "expo-router";
import { PlayerControls } from "./player-controls";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { useSession } from "@/state/session";
import { FRAME_KEYFRAMES, FRAME_PAD, frameBoxStyle } from "@/ui/gradient-frame.web";
import { engine, lessonThumb } from "./engine.web";
import { setStayMini } from "./stay-mini";
import { usePlayer } from "./use-player";
import { PipHelp } from "./pip-help";
import { LoadingLadybug } from "@/ui/loading-ladybug";

/** 頁面往下滑多少像素，影片就完全縮成迷你播放器。 */
const ROTATE_HINT_OFF = "hglobal:learn:rotate-hint-off";
const SHRINK_PX = 140;


function bottomEdge() {
  const bar = document.querySelector('[role="tablist"]');
  return bar ? bar.getBoundingClientRect().top : window.innerHeight;
}
// 迷你播放器的按鈕：實心黑底白字（杜杜龍 2026-11-17：取消半透明）。
/** 長按快轉的最高倍數：YouTube 內嵌播放器最高 2 倍（不分會員、免費，Premium 不影響內嵌播放速度）。 */
const MAX_RATE = 2;

/**
 * Web 全站播放畫面層（只有一份、永遠存在）：
 * - 在課程頁：疊在頁面上方釘住的影片區塊上（內嵌，用瀏覽器原生控制列）。
 * - 離開課程頁：縮成右下角浮動小視窗，手指按住可任意拖曳位置；點一下回到課程頁；有播放／暫停、縮小與關閉。
 * - 按「縮小」：變成一個小圓圖（課程 EDM，播放中 360 度旋轉），可拖曳，點一下恢復小視窗。
 * - 純音檔平常由底部迷你列控制；按「縮小」後也會變成同樣的小圓圖。
 */
export function PlayerLayer() {
  const s = usePlayer();
  const { ready, member } = useSession();
  const boxRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<unknown>(null); // 共用迷你小視窗（ui/mini-window.tsx）裡放畫面的那一格；真正的影片疊在它上面
  const [circleLive, setCircleLive] = useState(false); // 小圓圖且是影片：圓圈裡直接顯示影片即時畫面並 360 度旋轉（杜杜龍 2026-12-04）
  const [mini, setMini] = useState<"off" | "fade" | "on">("off"); // 迷你小視窗：off＝不顯示、fade＝縮小途中（只有影片在動）、on＝已縮成迷你
  // 手機、平板橫放且影片播放中＝自動全螢幕；轉回直式就還原（杜杜龍 2026-11-24）。fullRef 給 tick 用（鋪滿整個視窗），pFull 給畫面（縮小鈕）。
  const fullRef = useRef(false);
  const dismissed = useRef(false); // 使用者在橫放時自己按了縮小／退出全螢幕：這次橫放不再自動進入
  const realFs = useRef(false);
  const [pFull, setPFull] = useState(false);
  const [fsHint, setFsHint] = useState(false); // 橫放時只能鋪滿視窗（網址列還在）：提示「點一下」升級成真正全螢幕
  // 直式播放影片時的提示「轉橫式會自動全螢幕」（杜杜龍 2026-12-05）：每支影片開始播放時顯示 3 秒，可按「不再提醒」永久關閉。
  const [rotateHint, setRotateHint] = useState(false);
  const hintKey = useRef("");
  // 往下滑頁面時，內嵌影片慢慢縮成迷你播放器（杜杜龍 2026-11-24）：scrollP＝頁面捲動的進度（0～1）、shrinkC＝畫面上平滑後的進度；
  // 暫停播放且手機橫放（空間不夠）也直接縮成迷你。shrunk＝已完全縮成迷你播放器（顯示三顆按鈕、可拖曳）。
  const scrollP = useRef(0);
  const bandY = useBandScroll();
  const bandYRef = useRef(0);
  bandYRef.current = bandY;
  const prefApplied = useRef(false); // 這一次縮小到底，已套用「最後一次的縮小狀態」
  const audioInit = useRef<string | null>(null); // 純音檔從別頁播放時，每首只在開始時套用一次預設狀態
  const scroller = useRef<HTMLElement | null>(null);
  const shrinkC = useRef(0);
  const shrinkT = useRef(0);
  const [shrunk, setShrunk] = useState(false);
  const [barOn, setBarOn] = useState(true); // 全螢幕控制列：2 秒沒動作自動隱藏，點畫面任意處再顯示
  const barTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const barHold = useRef(false);
  const barOnRef = useRef(true);
  const barRef = useRef<HTMLDivElement>(null);
  const tap = useRef<{ x: number; y: number; t: number; onBar: boolean; wasOn: boolean } | null>(null);
  const wakeBar = useCallback(() => {
    barOnRef.current = true;
    setBarOn(true);
    if (barTimer.current) clearTimeout(barTimer.current);
    if (!barHold.current) barTimer.current = setTimeout(() => setBarOn(false), 2000);
  }, []);
  // 全螢幕手勢（杜杜龍 2026-11-24）：點左半邊＝倒退 10 秒、點右半邊＝快轉 10 秒；連續點（每次間隔不到 0.7 秒）每下 30 秒；
  // 長按＝用最快速度（2 倍）播放，放開還原。每次都在畫面上顯示簡短提示。控制列：碰一下畫面就顯示，2 秒沒動作自動隱藏。
  const [gHint, setGHint] = useState<{ text: string; side: "l" | "r" | "c"; n: number } | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showHint = (text: string, side: "l" | "r" | "c", hold = false, ms = 800) => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setGHint((h) => ({ text, side, n: (h?.n ?? 0) + 1 }));
    if (!hold) hintTimer.current = setTimeout(() => setGHint(null), ms);
  };
  // 點左右兩邊要「點兩次」才動作（杜杜龍 2026-12-05）：第一次只顯示文字提示（2.5 秒），同一邊再點一次才倒退／快轉；之後 2.5 秒內繼續點都算數。
  const armed = useRef<{ side: "l" | "r"; at: number } | null>(null);
  const combo = useRef<{ side: "l" | "r"; total: number; at: number } | null>(null);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holding = useRef(false);
  const hideBar = () => {
    if (barTimer.current) clearTimeout(barTimer.current);
    barOnRef.current = false;
    setBarOn(false);
  };
  const barDown = (e: PointerEvent<HTMLDivElement>) => {
    barHold.current = true;
    if (barTimer.current) clearTimeout(barTimer.current);
    tap.current = { x: e.clientX, y: e.clientY, t: Date.now(), onBar: !!barRef.current?.contains(e.target as Node), wasOn: barOnRef.current };
    if (!(fullRef.current || document.fullscreenElement === boxRef.current) || tap.current.onBar) return;
    if (press.current) clearTimeout(press.current);
    press.current = setTimeout(() => {
      holding.current = true;
      engine.holdRate(MAX_RATE);
      showHint(`${MAX_RATE}× 快轉中`, "c", true);
    }, 400);
  };
  const endHold = () => {
    if (press.current) clearTimeout(press.current);
    press.current = null;
    if (holding.current) {
      holding.current = false;
      engine.holdRate(null);
      setGHint(null);
    }
  };
  const barUp = (e: PointerEvent<HTMLDivElement>) => {
    barHold.current = false;
    const d = tap.current;
    tap.current = null;
    const wasHolding = holding.current;
    endHold();
    const inFull = fullRef.current || document.fullscreenElement === boxRef.current;
    const isTap = !!d && !wasHolding && !d.onBar && Date.now() - d.t < 400 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12;
    if (!isTap || !inFull) return void wakeBar();
    // 畫面分三塊各 33%：左＝倒退、中間＝顯示／隱藏控制列、右＝快轉（杜杜龍 2026-11-24）
    const r = boxRef.current?.getBoundingClientRect();
    const frac = (e.clientX - (r?.left ?? 0)) / (r?.width || window.innerWidth);
    if (frac >= 1 / 3 && frac < 2 / 3) return void (d.wasOn ? hideBar() : wakeBar());
    wakeBar();
    const side: "l" | "r" = frac < 1 / 3 ? "l" : "r";
    const now = Date.now();
    const c = combo.current;
    const chain = !!c && c.side === side && now - c.at < 700;
    const a = armed.current;
    if (!chain && !(a && a.side === side && now - a.at < 2500)) {
      armed.current = { side, at: now };
      return void showHint(side === "l" ? "再點一次：倒退 10 秒" : "再點一次：快轉 10 秒", side, false, 2500);
    }
    armed.current = { side, at: now };
    const step = chain ? 30 : 10;
    const total = chain ? c!.total + step : step;
    combo.current = { side, total, at: now };
    engine.skip(side === "l" ? -step : step);
    showHint(side === "l" ? `⏪ 倒退 ${total} 秒` : `快轉 ${total} 秒 ⏩`, side);
  };
  const [fsOn, setFsOn] = useState(false); // 這個播放框正處於瀏覽器全螢幕
  useEffect(() => {
    if (pFull || fsOn) wakeBar();
    return () => {
      if (barTimer.current) clearTimeout(barTimer.current);
    };
  }, [pFull, fsOn, wakeBar]);
  const exitRef = useRef<(() => void) | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  // YouTube 影片上的點擊一律擋掉（杜杜龍永久指示：不讓使用者點到 YouTube 自己的按鈕與連結，播放暫停只用下方控制列）。
  // 杜杜龍 2026-11-17：LINE 等 App 內建瀏覽器也一律封鎖（不再有「第一次播放前放行」的例外），使用者要改用系統瀏覽器開啟才能播放（見紅色警示條）。
  const justSwitched = () => engine.recentlySwitched();
  const t = s.track;
  useEffect(() => {
    if (!s.playing || !t || t.mode === "audio" || hintKey.current === t.key) return;
    hintKey.current = t.key;
    try {
      if (localStorage.getItem(ROTATE_HINT_OFF) === "1") return;
    } catch {
      /* 讀不到就照常提醒 */
    }
    if (!window.matchMedia?.("(pointer: coarse)").matches || window.matchMedia("(orientation: landscape)").matches || fullRef.current) return;
    setRotateHint(true);
  }, [s.playing, t?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!rotateHint) return;
    const id = setTimeout(() => setRotateHint(false), 3000);
    return () => clearTimeout(id);
  }, [rotateHint]);
  const isAudio = t?.mode === "audio";
  const inlineSlot = !!t && s.slotKey === t.key;
  // 影片／YouTube：在課程頁內嵌，其餘時間是浮動小視窗；純音檔只有「縮小」時才有畫面（小圓圖）。
  const inline = !!t && !isAudio && inlineSlot;
  const floating = !!t && !inlineSlot && true;
  const windowed = (floating && !s.collapsed) || (inline && shrunk && !s.collapsed);

  // 影片區的點擊擋板（只擋 YouTube 自己的按鈕與連結；播放暫停只用下方控制列）。已移除雙指放大與拖曳（杜杜龍 2026-11-24）。
  const canBlock = inline && !shrunk && (t?.mode === "video" || t?.mode === "youtube");

  // 播放／暫停時，外框的反光流動跟著動或停。
  useEffect(() => {
    if (boxRef.current) boxRef.current.style.animationPlayState = s.playing ? "running" : "paused";
  }, [s.playing]);

  useEffect(() => {
    hostRef.current?.appendChild(engine.element());
    engine.setFullscreenTarget(boxRef.current);
  }, []);

  // 登出就關閉播放（不留下上一位會員的聲音）。
  useEffect(() => {
    if (ready && !member) engine.close();
  }, [ready, member]);

  // 播放控制列在影片外面（PlayerControls）；只有全螢幕時才用瀏覽器內建的控制列（全螢幕裡看不到外面的控制列）。
  useEffect(() => {
    const el = engine.element();
    const sync = () => {
      el.controls = false; // 全螢幕裡改在播放框內放自家控制列（含時間軸），不用瀏覽器內建的（YouTube 本來就關掉了）
      setFsOn(!!document.fullscreenElement && document.fullscreenElement === boxRef.current);
    };
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  // 橫放自動全螢幕：影片（不含純音檔）播放中、觸控裝置（手機、平板）轉成橫放 → 進入全螢幕；轉回直式 → 退出。
  // 瀏覽器常拒絕「沒有手指點擊」的全螢幕要求，拒絕時改用「鋪滿整個視窗」的假全螢幕，效果一樣（杜杜龍 2026-11-24）。
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const land = window.matchMedia("(orientation: landscape)");
    const coarse = window.matchMedia("(pointer: coarse)");
    const leave = () => {
      fullRef.current = false;
      setPFull(false);
      setFsHint(false);
      if (realFs.current && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      realFs.current = false;
      engine.element().controls = false;
    };
    exitRef.current = () => {
      dismissed.current = true;
      leave();
    };
    let fsPending = false; // 轉動手機那一刻的全螢幕要求還在等結果
    const enter = () => {
      fullRef.current = true;
      setPFull(true);
      const box = boxRef.current;
      if (document.fullscreenEnabled && box && !document.fullscreenElement) {
        if (fsPending) return; // 轉動手機那一刻已經在要求全螢幕了
        box.requestFullscreen({ navigationUI: "hide" }).then(() => { realFs.current = true; setPFull(false); setFsHint(false); }).catch(() => !document.fullscreenElement && setFsHint(true)); // 被拒絕就維持鋪滿視窗，並提示點一下
      }
    };
    // 手機瀏覽器（安卓 Chrome）不准「轉橫放」自己進全螢幕，只能先鋪滿視窗（網址列、狀態列還在）；
    // 杜杜龍 2026-12-04：之後手指在畫面上點第一下，就趁這次點擊升級成真正的全螢幕（收起網址列與狀態列）。
    const upgrade = () => {
      setFsHint(false);
      const box = boxRef.current;
      if (!fullRef.current || realFs.current || document.fullscreenElement || !box || !document.fullscreenEnabled) return;
      box.requestFullscreen({ navigationUI: "hide" }).then(() => { realFs.current = true; setPFull(false); }).catch(() => undefined);
    };
    document.addEventListener("pointerup", upgrade, true);
    // 轉成橫放的「那一刻」直接要求真正的全螢幕（杜杜龍 2026-12-05：打橫還要再點一下，不要分兩步）：
    // Chrome 只在「使用者轉動手機」的事件（orientationchange／screen.orientation 的 change）裡，允許網頁不經點擊就進全螢幕，
    // 所以一定要在事件當下同步呼叫 requestFullscreen（不能等計時器或 matchMedia 的 change，那時已經不算轉動手機了）。
    const isLand = () => {
      const type = (screen as Screen & { orientation?: { type?: string } }).orientation?.type;
      if (type) return type.startsWith("landscape");
      const o = (window as unknown as { orientation?: number }).orientation;
      return typeof o === "number" ? Math.abs(o) === 90 : land.matches;
    };
    const onRotate = () => {
      if (!isLand() || fsPending || dismissed.current || !coarse.matches) return;
      const sn = engine.getSnapshot();
      if (!sn.track || sn.track.mode === "audio" || sn.collapsed || !sn.playing) return;
      if (!fullRef.current) {
        fullRef.current = true;
        setPFull(true);
      }
      const box = boxRef.current;
      if (!box || document.fullscreenElement || !document.fullscreenEnabled) return;
      fsPending = true;
      box
        .requestFullscreen({ navigationUI: "hide" })
        .then(() => {
          realFs.current = true;
          setPFull(false);
          setFsHint(false);
        })
        .catch(() => setFsHint(true)) // 這個瀏覽器不允許：維持鋪滿視窗，提示點一下
        .finally(() => void (fsPending = false));
    };
    window.addEventListener("orientationchange", onRotate);
    const so = (screen as Screen & { orientation?: EventTarget }).orientation;
    so?.addEventListener?.("change", onRotate);
    const check = () => {
      const sn = engine.getSnapshot();
      const isVideo = !!sn.track && sn.track.mode !== "audio" && !sn.collapsed;
      if (!land.matches) {
        dismissed.current = false;
        if (fullRef.current) leave();
        return;
      }
      if (!isVideo && fullRef.current) leave();
      else if (isVideo && sn.playing && coarse.matches && !fullRef.current && !dismissed.current) enter();
    };
    const onFs = () => {
      if (realFs.current && !document.fullscreenElement) {
        realFs.current = false;
        dismissed.current = true; // 使用者自己退出全螢幕
        fullRef.current = false;
        setPFull(false);
      }
    };
    const id = window.setInterval(check, 400);
    land.addEventListener("change", check);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.clearInterval(id);
      land.removeEventListener("change", check);
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("pointerup", upgrade, true);
      window.removeEventListener("orientationchange", onRotate);
      so?.removeEventListener?.("change", onRotate);
    };
  }, []);

  useEffect(() => {
    const onScroll = (e: Event) => {
      const el = e.target as HTMLElement | null;
      // 頁面主要捲動區（data-stable-gutter）一律算：影片舞台縮矮的瞬間內容變短、「可捲高度」會短暫小於 40，原本因此漏掉這次捲動事件，
      // 縮小進度停在舊值（杜杜龍 2026-12-06 錄影：很慢很慢捲動時迷你播放器與封面來回錯亂）；與 band-scroll.web.ts 同一個判斷。
      if (!el || el === (document as unknown)) return;
      if (!el.hasAttribute?.("data-stable-gutter") && (el.clientHeight < 200 || el.scrollHeight - el.clientHeight < 40)) return; // 其他捲動區要夠高、真的能捲才算
      scroller.current = el;
      scrollP.current = Math.min(1, Math.max(0, el.scrollTop / SHRINK_PX));
    };
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, []);
  useEffect(() => {
    scrollP.current = 0;
    shrinkC.current = 0;
  }, [s.slotKey, t?.key]);

  // 每個畫面更新時對齊位置：內嵌＝貼齊課程頁的播放區塊；浮動＝使用者拖曳過的位置；縮小＝小圓圖。
  useEffect(() => {
    let raf = 0;
    let last = "";
    const landMq = window.matchMedia?.("(orientation: landscape)");
    const coarseMq = window.matchMedia?.("(pointer: coarse)");
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const box = boxRef.current;
      if (!box) return;
      const sn = engine.getSnapshot();
      const tr = sn.track;
      // 共用迷你小視窗（ui/mini-window.tsx）畫好的那一格：影片疊在它上面。MiniWindow 沒顯示時 slotRef 是空的。
      const miniRect = () => {
        const el = slotRef.current as unknown as HTMLElement | null;
        const m = el && el.isConnected ? el.getBoundingClientRect() : null;
        return m && m.width > 0 ? m : null;
      };
      // fl：0＝內嵌／全螢幕（無邊框）、3＝縮小途中（自帶流光邊框）、4＝在迷你小視窗的畫面格裡、5＝小圓圖（影片藏起來，畫面由 MiniWindow 畫封面）
      let css = "none";
      let nextMini: "off" | "fade" | "on" = "off";
      if (tr) {
        const slot = sn.slotKey === tr.key ? engine.slotElement() : null;
        if (fullRef.current && tr.mode !== "audio") {
          css = `0|0|${window.innerWidth}|${window.innerHeight}|0`; // 橫放全螢幕：鋪滿整個視窗
        } else if (tr.mode !== "audio" && slot && slot.isConnected) {
          const r = slot.getBoundingClientRect();
          const band = slot.parentElement as HTMLElement | null;
          const phoneLand = !!coarseMq?.matches && !!landMq?.matches && window.innerHeight < 520;
          const target = Math.max(scrollP.current, phoneLand && !sn.playing && !fullRef.current ? 1 : 0);
          shrinkC.current = stepToward(shrinkC.current, target, performance.now() - shrinkT.current); // 等速漸變、最短 MORPH_MS：快速滑動也看得到形狀慢慢變
          shrinkT.current = performance.now();
          const pr = shrinkC.current;
          // 舞台區塊跟著縮矮，頁面的課程文字才看得到更多內容。
          if (band) {
            band.style.overflow = pr > 0 ? "hidden" : "";
            band.style.height = pr > 0 ? `${Math.round(slot.offsetHeight * (1 - pr))}px` : "";
          }
          const atMini = pr >= 0.99;
          setShrunk((v) => (v === atMini ? v : atMini));
          if (pr <= 0 && sn.collapsed) engine.setCollapsed(false); // 回到頁面最上方：小圓圖還原
          if (pr <= 0) prefApplied.current = false;
          else if (pr > 0.02 && !prefApplied.current) {
            prefApplied.current = true; // 每次縮到底只套用一次：照使用者最後一次選的狀態（沒選過＝小視窗）
            const want = getMiniPref() ?? false;
            if (want !== sn.collapsed) engine.setCollapsed(want);
          }
          const m = pr > 0 ? miniRect() : null;
          if (r.width > 0 && pr <= 0) css = `${r.left}|${r.top}|${r.width}|${r.height}|0`;
          else if (r.width > 0 && m) {
            nextMini = atMini ? "on" : "fade";
            if (atMini) css = `${m.left}|${m.top}|${m.width}|${m.height}|${sn.collapsed ? 5 : 4}`;
            else {
              const f = (a: number, b: number) => Math.round(a + (b - a) * pr);
              css = `${f(r.left, m.left - FRAME_PAD)}|${f(r.top, m.top - FRAME_PAD)}|${f(r.width, m.width + FRAME_PAD * 2)}|${f(r.height, m.height + FRAME_PAD * 2)}|${sn.collapsed ? 6 : 3}${sn.collapsed ? `|${Math.round(MINI_RADIUS + (Math.min(m.width, m.height) / 2 + FRAME_PAD - MINI_RADIUS) * pr)}` : ""}`; // 6＝縮向小圓圖：圓角由矩形的圓角慢慢加大成圓（不用 50%，否則中途會變橢圓）
            }
          } else if (r.width > 0) {
            nextMini = "fade"; // 小視窗剛要出現、還沒量到位置：先留在原處
            css = `${r.left}|${r.top}|${r.width}|${r.height}|0`;
          }
        } else if (tr.mode === "audio" && sn.slotKey === tr.key) {
          // 純音檔在課程頁：頁面往下滑過控制列＝自動縮成迷你小視窗（和影片一樣；滑回最上方還原）
          const bp = miniProgress(bandYRef.current);
          if (bp > 0.02) {
            nextMini = "on"; // 漸變縮小由 MiniWindow 的 morph 畫（和封面同一套，見下方 morph）
            if (!prefApplied.current) {
              prefApplied.current = true; // 純音檔預設小圓圖（和純圖片封面一樣），之後照使用者最後一次選的狀態
              const want = getMiniPref("audio") ?? true;
              if (want !== sn.collapsed) engine.setCollapsed(want);
            }
          } else {
            prefApplied.current = false;
            if (sn.collapsed) engine.setCollapsed(false);
          }
        } else if (sn.slotKey !== tr.key && !engine.isPip()) {
          // 影片已經浮到手機桌面（系統浮動視窗）時，頁面內的迷你播放器不顯示，避免出現兩個小視窗。
          nextMini = "on";
          if (tr.mode === "audio" && audioInit.current !== tr.key) {
            audioInit.current = tr.key;
            const want = getMiniPref("audio") ?? true; // 純音檔預設小圓圖（杜杜龍 2026-12-05）
            if (want !== sn.collapsed) engine.setCollapsed(want);
          }
          const m = miniRect();
          if (m && tr.mode !== "audio") css = `${m.left}|${m.top}|${m.width}|${m.height}|${sn.collapsed ? 5 : 4}`; // 純音檔沒有影片畫面，小視窗自己放封面
        }
      }
      if (sn.switching && nextMini === "on") nextMini = "fade"; // 換章節的空檔：小視窗不顯示（聲音照常播）
      setMini((v) => (v === nextMini ? v : nextMini));
      const flNow = css.split("|")[4];
      const live = flNow === "5" && tr?.mode !== "audio"; // 影片的小圓圖：影片本身就是圓圖畫面（不再放封面）
      setCircleLive((v) => (v === live ? v : live));
      {
        // 影片一律維持原始比例（杜杜龍 2026-12-05）：Mux 與 YouTube 同一個值（ui/stage-frame.tsx 的 STAGE_VIDEO_FIT）。
        const vid = tr?.mode !== "audio" && engine.element();
        if (vid && vid.style) {
          vid.style.objectFit = STAGE_VIDEO_FIT;
          vid.style.background = "transparent"; // 黑邊露出下面的模糊背景
        }
      }
      box.style.opacity = sn.switching || (flNow === "5" && !live) ? "0" : "1";
      box.style.pointerEvents = sn.switching || flNow === "3" || flNow === "4" || flNow === "5" || flNow === "6" ? "none" : "auto"; // 迷你時觸摸交給 MiniWindow（拖曳、按鈕、點一下暫停）
      if (css === last) return;
      last = css;
      if (css === "none") {
        box.style.display = "none";
        return;
      }
      const [l, tp, w, h, fl, rad] = css.split("|");
      const framed = fl === "3" || fl === "6";
      box.style.setProperty("--pad", framed ? `${FRAME_PAD}px` : "0px");
      Object.assign(box.style, {
        display: "block",
        left: `${l}px`,
        top: `${tp}px`,
        width: `${w}px`,
        height: `${h}px`,
        borderRadius: fl === "5" ? "50%" : fl === "6" ? `${rad}px` : fl === "3" ? `${MINI_RADIUS}px` : fl === "4" ? `${Math.max(0, MINI_RADIUS - FRAME_PAD)}px` : "0",
        ...frameBoxStyle(framed),
      });
      box.style.animationPlayState = engine.getSnapshot().playing ? "running" : "paused"; // 暫停播放時，外框反光也暫停
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const setFrame = useCallback((f: HTMLIFrameElement | null) => engine.setYoutubeFrame(f), []);

  /** 最大化＝進入這支影片的課程頁。 */
  const maximize = () => {
    // 已在課程頁、只是被滑動縮成迷你：回到頁面最上方就會自動還原。
    if ((inline && shrunk) || (isAudio && inlineSlot && scrollP.current >= 0.99)) return void scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
    setStayMini(false); // 最大化＝回到整頁播放
    if (t) router.push(lessonHref(t.courseId, t.lessonId) as never);
  };

  // YouTube 的 iframe 在「連續播放 YouTube」期間固定不重建：第一次載入用網址，之後換章節用 loadVideoById 在原 iframe 內切換。
  const ytNow = t?.mode === "youtube" && t.playback.kind === "youtube" ? t.playback : null;
  const ytKeyNow = t ? `${t.key}:${s.loadId}` : "";
  const ytFirst = useRef<string | null>(null);
  if (!ytNow) ytFirst.current = null;
  else if (ytFirst.current === null) ytFirst.current = ytKeyNow;
  const ytShown = useRef<string | null>(null);
  const ytSrc = useRef<string | null>(null); // iframe 網址只在第一次載入時決定，之後不再變（變了會重建、歸零播放許可）
  useEffect(() => {
    if (!ytNow) return void (ytShown.current = null);
    if (ytShown.current === null) ytShown.current = ytKeyNow; // 第一次：iframe 自己用網址載入
    else if (ytShown.current !== ytKeyNow) {
      ytShown.current = ytKeyNow;
      engine.loadYoutube(ytNow.videoId, Math.floor(ytNow.resumeAt ?? ytNow.start ?? 0), ytNow.end || undefined);
    }
  }, [ytKeyNow, ytNow?.videoId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (typeof document === "undefined") return null;
  const yt = t?.mode === "youtube" && t.playback.kind === "youtube" ? t.playback : null;
  // 影片黑邊的背景＝同一支影片的固定縮圖，超級模糊（杜杜龍 2026-12-05，Mux 與 YouTube 統一）：YouTube＝YouTube 縮圖；Mux＝指定秒數（預設起點＋20 秒）的截圖；都沒有就用這一堂的封面。
  const [muxBg, setMuxBg] = useState<{ key: string; url: string } | null>(null);
  const bgKey = t && t.mode === "video" && t.playback.kind === "hls" ? t.key : null;
  useEffect(() => {
    if (!t || !bgKey) return;
    let dead = false;
    void lessonThumb(t).then((url) => !dead && url && setMuxBg({ key: bgKey, url }));
    return () => {
      dead = true;
    };
  }, [bgKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const videoBg = yt ? `https://i.ytimg.com/vi/${encodeURIComponent(yt.videoId)}/mqdefault.jpg` : muxBg && muxBg.key === bgKey ? muxBg.url : t && t.mode !== "audio" ? (s.artworkUrl ?? null) : null;
  // 起點：有續播記憶（resumeAt）就從那一秒接著播，否則從這一堂的起點（YouTube 只接受整數秒）。
  const ytBegin = yt ? Math.floor(yt.resumeAt ?? yt.start ?? 0) : 0;
  const range = yt ? `${ytBegin ? `&start=${ytBegin}` : ""}${yt.end ? `&end=${yt.end}` : ""}` : "";
  if (!yt) ytSrc.current = null;
  else if (!ytSrc.current) ytSrc.current = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt.videoId)}?controls=0&disablekb=1&fs=0&iv_load_policy=3&cc_load_policy=0&rel=0&modestbranding=1&autoplay=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}${range}`;
  const art = s.artworkUrl ? (/^(https?:|blob:|data:)/.test(s.artworkUrl) ? s.artworkUrl : s.artworkUrl) : "/icon-512.png";
  return createPortal(
    <>
    <div ref={boxRef} onPointerDownCapture={barDown} onPointerUpCapture={barUp} onPointerCancelCapture={() => { barHold.current = false; tap.current = null; endHold(); wakeBar(); }} style={{ position: "fixed", left: 0, top: 0, display: "none", zIndex: 1000, overflow: "hidden", background: "#000" }}>
      <style>{`@keyframes hg-spin{to{transform:rotate(360deg)}}${FRAME_KEYFRAMES}`}</style>
      {pFull ? (
        <button type="button" aria-label="縮小回原本大小" onClick={() => exitRef.current?.()} style={{ position: "absolute", top: 10, left: 10, zIndex: 5, opacity: barOn ? 1 : 0, pointerEvents: barOn ? "auto" : "none", transition: "opacity 0.25s", minHeight: 44, padding: "0 16px", borderRadius: 22, border: 0, background: "rgba(0,0,0,0.55)", color: "#fff", font: "700 15px system-ui, sans-serif" }}>
          縮小
        </button>
      ) : null}
      {gHint && (pFull || fsOn) ? (
        <div key={gHint.n} style={{ position: "absolute", top: "42%", zIndex: 7, pointerEvents: "none", ...(gHint.side === "l" ? { left: "4%" } : gHint.side === "r" ? { right: "4%" } : { left: "50%", transform: "translateX(-50%)" }), padding: "14px 30px", borderRadius: 48, background: "rgba(0,0,0,0.6)", color: "#fff", font: "800 50px/1.25 system-ui, sans-serif", whiteSpace: "nowrap" }}>
          {gHint.text}
        </div>
      ) : null}
      {pFull || fsOn ? (
        // 全螢幕裡看不到頁面下方的播放控制列，所以在播放框內放同一個控制列（時間軸、播放／暫停、倍速…；杜杜龍 2026-11-24 回報時間軸不見了）
        <div ref={barRef} style={{ position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 6, paddingBottom: "env(safe-area-inset-bottom, 0px)", opacity: barOn ? 1 : 0, pointerEvents: barOn ? "auto" : "none", transition: "opacity 0.25s" }}>
          <PlayerControls overlay />
        </div>
      ) : null}
      <div style={{ position: "absolute", inset: "var(--pad, 0px)", borderRadius: "inherit", overflow: "hidden", background: "#000", ...(circleLive ? { animation: "hg-spin 8s linear infinite", animationPlayState: s.playing ? "running" : "paused" } : {}) }}>
      <div style={circleLive ? { position: "absolute", top: 0, bottom: 0, left: "-38.89%", width: "177.78%" } : { position: "absolute", inset: 0 }}>
        {videoBg && !circleLive ? <img src={videoBg} alt="" draggable={false} aria-hidden style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "blur(28px)", transform: "scale(1.3)", pointerEvents: "none" }} /> : null}
        <div ref={hostRef} style={{ position: "absolute", inset: 0, display: yt ? "none" : "block" }} />
        {yt ? (
          <iframe
            key="yt-frame"
            ref={setFrame}
            title="課程影片"
            src={ytSrc.current ?? undefined}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            style={{ position: "absolute", top: 0, bottom: 0, left: "50%", height: "100%", maxWidth: "100%", aspectRatio: "16 / 9", transform: "translateX(-50%)", border: 0 }} // 影片原始比例置中（左右露出模糊背景）；iframe 自己不再留黑邊
          />
        ) : null}
      </div>
      {/* 影片上的點擊一律擋掉（只用下方控制列）；僅 App 內建瀏覽器第一次播放前放行，見上面 everPlayed 的說明。 */}
      {canBlock ? <div data-no-pull-refresh="" style={{ position: "absolute", inset: 0, touchAction: "pan-y", pointerEvents: "auto" }} aria-hidden /> : null}
      {fsHint && pFull ? (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 18, display: "flex", justifyContent: "center", pointerEvents: "none" }} role="status">
          <div style={{ color: "#fff", font: "800 18px/1.3 sans-serif", background: "rgba(0,0,0,0.6)", borderRadius: 999, padding: "8px 18px" }}>點一下畫面，隱藏網址列</div>
        </div>
      ) : null}
      {rotateHint && mini === "off" && !pFull ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, background: "rgba(0,0,0,0.55)", pointerEvents: "none" }} role="status">
          <div style={{ color: "#fff", font: "800 22px/1.25 sans-serif", textAlign: "center", textShadow: "0 1px 4px rgba(0,0,0,0.9)", padding: "0 12px" }}>轉橫式會自動全螢幕</div>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem(ROTATE_HINT_OFF, "1");
              } catch {
                /* 存不了就只關這一次 */
              }
              setRotateHint(false);
            }}
            style={{ pointerEvents: "auto", minHeight: 40, padding: "0 16px", borderRadius: 999, border: "2px solid #fff", background: "transparent", color: "#fff", font: "700 15px sans-serif" }}
          >
            不再提醒
          </button>
        </div>
      ) : null}
      {s.loading && !s.error ? (
        // 讀取中瓢蟲（杜杜龍 2026-12-04）：大播放器、迷你播放器、小圓圖都疊在影片正中央，轉到真的開始播放為止。
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none", background: "rgba(0,0,0,0.25)" }}>
          <LoadingLadybug size={s.collapsed || mini !== "off" ? 30 : 56} />
        </div>
      ) : null}
      {windowed && !s.playing && !s.loading ? (
        <div style={{ position: "absolute", left: "50%", top: "50%", width: 52, height: 52, transform: "translate(-50%,-50%)", borderRadius: 999, background: "rgba(0,0,0,0.6)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", font: "700 20px sans-serif", pointerEvents: "none" }}>▶</div>
      ) : null}
      </div>
    </div>
    <PipHelp />
    {/* 迷你小視窗＝全站同一個元件（ui/mini-window.tsx，封面迷你小視窗也用它）：按鈕列、拖曳、位置記憶、小圓圖都由它負責；這裡只提供畫面格（影片疊在上面）與動作 */}
    <div style={{ position: "fixed", inset: 0, zIndex: 999, pointerEvents: "none" }}>
      <MiniWindow
        prefKind={isAudio ? "audio" : "other"}
        visible={mini !== "off" && !pFull && !fsOn}
        opacity={mini === "on" ? 1 : 0}
        windowContent={isAudio ? (
          <div style={{ position: "relative", width: "100%", height: "100%", background: "#000" }}>
            <img src={art} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            {!s.playing ? <div style={{ position: "absolute", left: "50%", top: "50%", width: 52, height: 52, transform: "translate(-50%,-50%)", borderRadius: 999, background: "rgba(0,0,0,0.6)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", font: "700 20px sans-serif", pointerEvents: "none" }}>{s.loading && !s.error ? <LoadingLadybug size={30} /> : "▶"}</div> : null}
          </div>
        ) : <div style={{ width: "100%", height: "100%", background: "#000" }} />}
        circleContent={
          <div style={{ position: "relative", width: "100%", height: "100%", background: "#000" }}>
            {circleLive ? null : <img src={art} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "cover", animation: "hg-spin 8s linear infinite", animationPlayState: s.playing ? "running" : "paused" }} />}
            {!s.playing ? <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.35)", color: "#fff", font: "700 20px sans-serif" }}>{s.loading && !s.error ? <LoadingLadybug size={30} /> : "▶"}</div> : null}
          </div>
        }
        label={s.playing ? "暫停（按住可拖曳移動）" : "播放（按住可拖曳移動）"}
        maximizeLabel="最大化（進入課程頁）"
        onMaximize={() => !justSwitched() && maximize()}
        onClose={() => !justSwitched() && engine.close()}
        onTap={() => !justSwitched() && engine.toggle()}
        morph={isAudio && inlineSlot ? { p: miniProgress(bandY), from: getBandRect() } : undefined}
        collapsed={s.collapsed}
        onCollapsedChange={(v) => engine.setCollapsed(v)}
        priority={2}
        slotRef={slotRef}
        running={s.playing}
        getBottomEdge={bottomEdge}
      />
    </div>
    </>,
    document.body,
  );
}
