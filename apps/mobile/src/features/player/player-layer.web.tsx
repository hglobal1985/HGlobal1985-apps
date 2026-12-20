import { MiniWindow } from "@/ui/mini-window";
import { getMiniPref } from "@/ui/mini-pref";
import { STAGE_VIDEO_FIT } from "@/ui/stage-frame";
import { MINI_CIRCLE, MINI_RADIUS } from "@/ui/mini-spec";
import { resolveUrl } from "@/api/client";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { bubbleShow } from "./bubble";
import { router } from "expo-router";
import { PlayerControls } from "./player-controls";
import { CENTER_PLAY_HIDE_MS, CENTER_PLAY_SIZE, CenterPlayButton } from "@/features/player/center-play-button";
import { cueAt, forceCaptionsOn, useCaptions } from "./captions";
import { CaptionText } from "@/features/player/caption-text";
import { useCaptionStyle } from "@/features/player/caption-style";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { ytAspect, ytAspectNow } from "@/ui/soft-backdrop";
import { createPortal } from "react-dom";
import { useSession } from "@/state/session";
import { FRAME_KEYFRAMES, FRAME_PAD, frameBoxStyle } from "@/ui/gradient-frame.web";
import { engine, lessonThumb } from "./engine.web";
import { trackHref } from "./engine.types";
import { setStayMini } from "./stay-mini";
import { usePlayer } from "./use-player";
import { PipHelp } from "./pip-help";
import { useRotateFullscreen } from "./rotate-fullscreen.web";
import { LoadingLadybug } from "@/ui/loading-ladybug";
import { pageZoom } from "@/lib/page-zoom";
import { useBackToClose } from "@/lib/back-close";

const ROTATE_HINT_OFF = "hglobal:learn:rotate-hint-off";


function bottomEdge() {
  const bar = document.querySelector('[role="tablist"]');
  return bar ? bar.getBoundingClientRect().top / pageZoom() : window.innerHeight / pageZoom();
}
// 迷你播放器的按鈕：實心黑底白字（杜杜龍 2026-11-17：取消半透明）。
/** 控制列與正中間播放／暫停鈕：播放中沒動作多久自動淡出（毫秒；杜杜龍 2026-12-17：跟 YouTube 自己的按鈕同步，約 3 秒）。 */
const BAR_HIDE_MS = CENTER_PLAY_HIDE_MS;

/**
 * Web 全站播放畫面層（只有一份、永遠存在）：
 * - 在課程頁：疊在頁面上方釘住的影片區塊上（內嵌，用瀏覽器原生控制列）。
 * - 離開課程頁：縮成右下角浮動小視窗，手指按住可任意拖曳位置；點一下回到課程頁；有播放／暫停、縮小與關閉。
 * - 按「縮小」：變成一個小圓圖（課程 EDM，播放中 360 度旋轉），可拖曳，點一下恢復小視窗。
 * - 純音檔平常由底部迷你列控制；按「縮小」後也會變成同樣的小圓圖。
 */
/**
 * YouTube 開始播放後，靜止畫面再留多久才淡出（毫秒）：只等 YouTube 的暫停面板（更多影片）收掉。
 * 杜杜龍 2026-12-10 第二次調整：原本整張靜止畫面多留 2.5 秒，拉時間軸、暫停再播放時「有聲音但畫面卡在封面約 2 秒」，改成馬上露出影片。
 */
const YT_COVER_HOLD = 200;
/** 開始播放後，影片最上面一條（YouTube 標題列的位置）再霧化多久（毫秒）：YouTube 的標題列約這段時間內自己收掉。 */
const YT_TOP_HOLD = 2500;

export function PlayerLayer() {
  const s = usePlayer();
  const cap = useCaptions(s.track);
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
  // 按全螢幕鈕「鋪滿整個畫面」（杜杜龍 2026-12-20：iPhone 按全螢幕後逐字稿字幕、時間軸都不見）：iPhone 不准整塊全螢幕，
  // 改成播放框自己鋪滿視窗，字幕、控制列照樣在。直式、橫式都維持鋪滿，按「縮小」、全螢幕鈕或上一頁才離開（和打橫自動全螢幕分開記，不受轉回直式影響）。
  const manRef = useRef(false);
  const [manFull, setManFull] = useState(false);
  const filled = pFull || manFull;
  const [fsHint, setFsHint] = useState(false); // 橫放時只能鋪滿視窗（網址列還在）：提示「點一下」升級成真正全螢幕
  // 直式播放影片時的提示「轉橫式會自動全螢幕」（杜杜龍 2026-12-05）：每支影片開始播放時顯示 3 秒，可按「不再提醒」永久關閉。
  const [rotateHint, setRotateHint] = useState(false);
  const hintKey = useRef("");
  // 影片跟著頁面一起上下捲動，不縮小成迷你播放器（杜杜龍 2026-12-06 永久）；只有離開這一頁才由迷你播放器接手。
  const prefApplied = useRef(false); // 離開頁面後的迷你狀態，已套用「最後一次的縮小狀態」
  const audioInit = useRef<string | null>(null); // 純音檔從別頁播放時，每首只在開始時套用一次預設狀態
  const [barOn, setBarOn] = useState(true); // 控制列：播放中 2.5 秒沒動作自動隱藏，點畫面任意處再顯示
  const barTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const barHold = useRef(false);
  const barOnRef = useRef(true);
  const barRef = useRef<HTMLDivElement>(null);
  const playingRef = useRef(false);
  const tap = useRef<{ x: number; y: number; t: number; onBar: boolean } | null>(null);
  // 正中間的特大「播放／暫停」鈕（杜杜龍 2026-12-17，共用元件 CenterPlayButton）：點畫面任何地方就和控制列一起出現，
  // 播放中 2.5 秒沒動作一起淡出，暫停時一直顯示。取代舊的「點左右快轉／倒退、長按 2 倍速、畫面分左中右三個區域」（已全部移除）。
  const [bigOn, setBigOn] = useState(false);
  const bigOnRef = useRef(false);
  const bigRef = useRef<HTMLDivElement>(null);
  const [boxH, setBoxH] = useState(0); // 播放框目前的高度：決定特大鈕放不放得下標準大小
  const [boxW, setBoxW] = useState(0); // 播放框目前的寬度：字幕照它自動縮放（設定的大小以橫式全螢幕為準）
  const [barH, setBarH] = useState(0); // 疊在影片下緣的控制列（時間軸＋按鈕）實際高度：字幕要排在它上面，不可以壓到時間軸（杜杜龍 2026-12-21 iPad 回報）
  const setBig = useCallback((v: boolean) => {
    bigOnRef.current = v;
    setBigOn(v);
  }, []);
  const wakeBar = useCallback(() => {
    barOnRef.current = true;
    setBarOn(true);
    if (barTimer.current) clearTimeout(barTimer.current);
    // 暫停時控制列一直顯示（和 YouTube 一樣），播放中才 2.5 秒沒動作自動隱藏（特大鈕跟著一起收）。
    if (!barHold.current) barTimer.current = setTimeout(() => {
      if (playingRef.current) {
        barOnRef.current = false;
        setBarOn(false);
        setBig(false);
      }
    }, BAR_HIDE_MS);
  }, [setBig]);
  const hideBar = useCallback(() => {
    if (barTimer.current) clearTimeout(barTimer.current);
    barOnRef.current = false;
    setBarOn(false);
    setBig(false);
  }, [setBig]);
  /**
   * 點一下影片畫面（不是控制列、不是按鈕；杜杜龍 2026-12-17）：整個畫面只有這一種反應，不再分左中右。
   * 控制列與特大鈕都已經在畫面上、而且播放中＝一起收起（保留「全螢幕點一下畫面切換控制列」）；其餘＝一起顯示。
   */
  const tapPicture = useCallback(() => {
    if (barOnRef.current && bigOnRef.current && playingRef.current) return void hideBar();
    setBig(true);
    wakeBar();
  }, [hideBar, setBig, wakeBar]);
  const inFullNow = () => fullRef.current || manRef.current || document.fullscreenElement === boxRef.current;
  const barDown = (e: PointerEvent<HTMLDivElement>) => {
    barHold.current = true;
    if (barTimer.current) clearTimeout(barTimer.current);
    const el = e.target as Element;
    tap.current = { x: e.clientX, y: e.clientY, t: Date.now(), onBar: !!barRef.current?.contains(el) || !!bigRef.current?.contains(el) || !!el.closest?.("button") };
  };
  const barUp = (e: PointerEvent<HTMLDivElement>) => {
    barHold.current = false;
    const d = tap.current;
    tap.current = null;
    // 全螢幕：播放框自己收觸控，在這裡判斷「點一下」。非全螢幕：播放框不收觸控（讓頁面可以上下捲動），點一下由下面的佔位格 click 處理。
    const isTap = !!d && !d.onBar && Date.now() - d.t < 500 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12;
    if (isTap && inFullNow()) return void tapPicture();
    wakeBar();
  };
  const [fsOn, setFsOn] = useState(false); // 這個播放框正處於瀏覽器全螢幕
  // 進入全螢幕（按鈕、鋪滿畫面、轉橫自動全螢幕）一律把字幕重新打開（杜杜龍 2026-12-20）。
  useEffect(() => {
    if (filled || fsOn) forceCaptionsOn();
  }, [filled, fsOn]);
  useEffect(() => {
    wakeBar();
    return () => {
      if (barTimer.current) clearTimeout(barTimer.current);
    };
  }, [pFull, fsOn, wakeBar]);
  // 播放／暫停改變時重新計時：暫停＝控制列一直顯示，開始播放＝約 3 秒後隱藏。
  useEffect(() => {
    playingRef.current = s.playing;
    // YouTube 每次播放／暫停都會自己跳出它那顆藏不掉的按鈕（約 3 秒）：我們的實心黑色鈕同時出現、同時消失，把它蓋住（杜杜龍 2026-12-17）。
    if (s.track?.mode === "youtube") setBig(true);
    wakeBar();
  }, [s.playing, s.track?.mode, setBig, wakeBar]);
  const exitRef = useRef<(() => void) | null>(null);
  /** 離開全螢幕（打橫自動的、按鈕鋪滿的一起退出）。 */
  const exitAll = useCallback(() => {
    manRef.current = false;
    setManFull(false);
    exitRef.current?.();
  }, []);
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
    if (!window.matchMedia?.("(pointer: coarse)").matches || window.matchMedia("(orientation: landscape)").matches || fullRef.current || manRef.current) return;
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
  const windowed = floating && !s.collapsed;

  // 影片區的點擊擋板（只擋 YouTube 自己的按鈕與連結；播放暫停只用下方控制列）。已移除雙指放大與拖曳（杜杜龍 2026-11-24）。
  const canBlock = inline && (t?.mode === "video" || t?.mode === "youtube");

  // 非全螢幕時播放框「不收觸控」（見對齊迴圈裡的 pointerEvents），手指其實是碰到頁面上的播放區佔位格（PlayerSlot）：
  // 上下滑＝瀏覽器照常捲動頁面；點一下＝在這裡叫出控制列與特大播放／暫停鈕（杜杜龍 2026-12-17）。
  useEffect(() => {
    if (!inline) return;
    const slot = engine.slotElement();
    if (!slot) return;
    slot.addEventListener("click", tapPicture);
    slot.setAttribute("data-no-pull-refresh", ""); // 在影片上往下拉不觸發「下拉重新整理」（重新整理會中斷播放）；頁面照常捲動
    return () => slot.removeEventListener("click", tapPicture);
  }, [inline, s.slotKey, tapPicture]);

  // 播放／暫停時，外框的反光流動跟著動或停。
  useEffect(() => {
    if (boxRef.current) boxRef.current.style.animationPlayState = s.playing ? "running" : "paused";
  }, [s.playing]);

  useEffect(() => {
    hostRef.current?.appendChild(engine.element());
    engine.setFullscreenTarget(boxRef.current);
    engine.setFillToggle(() => {
      if (manRef.current || fullRef.current) return exitAll();
      manRef.current = true;
      setManFull(true);
    });
    return () => engine.setFillToggle(null);
  }, [exitAll]);
  // 鋪滿中換成純音檔或關掉播放：自動退出鋪滿。
  useEffect(() => {
    if (manRef.current && (!t || t.mode === "audio")) exitAll();
  }, [t, exitAll]);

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

  // 橫放自動真正全螢幕：獨立元件 rotate-fullscreen.web.ts（杜杜龍 2026-12-05，唯一來源，不要寫回這裡）。
  useRotateFullscreen({ boxRef, fullRef, realFs, dismissed, exitRef, setPFull, setFsHint });

  // 每個畫面更新時對齊位置：內嵌＝貼齊課程頁的播放區塊；浮動＝使用者拖曳過的位置；縮小＝小圓圖。
  useEffect(() => {
    let raf = 0;
    let last = "";
    let wasPlaying = false;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const box = boxRef.current;
      if (!box) return;
      const sn = engine.getSnapshot();
      const tr = sn.track;
      const startNow = sn.playing && !wasPlaying; // 這一刻剛按下播放（或開始播放）
      wasPlaying = sn.playing;
      const pz = pageZoom(); // 整頁 CSS zoom 時，量到的座標是放大後的像素，要除回來才是 fixed 定位用的值（杜杜龍 2026-12-07：電腦版迷你播放器錯位）
      // 共用迷你小視窗（ui/mini-window.tsx）畫好的那一格：影片疊在它上面。MiniWindow 沒顯示時 slotRef 是空的。
      const miniRect = () => {
        const el = slotRef.current as unknown as HTMLElement | null;
        const m = el && el.isConnected ? el.getBoundingClientRect() : null;
        return m && m.width > 0 ? m : null;
      };
      // fl：0＝內嵌／全螢幕（無邊框）、3＝縮小途中（自帶流光邊框）、4＝在迷你小視窗的畫面格裡、5＝小圓圖（影片藏起來，畫面由 MiniWindow 畫封面）
      let css = "none";
      let clip = "none";
      let nextMini: "off" | "fade" | "on" = "off";
      if (tr) {
        const slot = sn.slotKey === tr.key ? engine.slotElement() : null;
        if ((fullRef.current || manRef.current) && tr.mode !== "audio") {
          css = `0|0|${window.innerWidth / pz}|${window.innerHeight / pz}|0`; // 橫放全螢幕：鋪滿整個視窗
        } else if (tr.mode !== "audio" && slot && slot.isConnected) {
          const r = slot.getBoundingClientRect();
          // 跟著頁面捲動：影片只露出「頁面捲動區」裡看得到的部分（不蓋到上方工具列與下方選單）。
          const sc = slot.closest("[data-stable-gutter]") as HTMLElement | null;
          if (sc) {
            const sr = sc.getBoundingClientRect();
            const cutT = Math.max(0, sr.top - r.top);
            const cutB = Math.max(0, r.bottom - sr.bottom);
            clip = cutT + cutB >= r.height ? "inset(100%)" : cutT || cutB ? `inset(${cutT / pz}px 0 ${cutB / pz}px 0)` : "none";
            // 按下播放時，影片上緣被上方工具列蓋住一部分（頁面往下捲了一點點）：自動把頁面往上捲到影片完整露出（杜杜龍 2026-12-10「影片必須完整顯示，不可裁切」）。
            // 舞台一定在頁面最上方，捲過頭會自動停在頂端；整個影片都捲出畫面（正在看下面的內容）就不動。
            if (startNow && cutT > 1 && cutT < r.height) sc.scrollTo({ top: Math.max(0, sc.scrollTop - cutT), behavior: "smooth" });
          }
          if (sn.collapsed) engine.setCollapsed(false); // 回到課程頁：小圓圖還原
          prefApplied.current = false;
          if (r.width > 0) css = `${r.left / pz}|${r.top / pz}|${r.width / pz}|${r.height / pz}|0`;
        } else if (tr.mode === "audio" && sn.slotKey === tr.key) {
          // 純音檔在課程頁：控制列在頁面上，沒有迷你小視窗（離開頁面才有）。
          prefApplied.current = false;
          if (sn.collapsed) engine.setCollapsed(false);
        } else if (sn.slotKey !== tr.key && !engine.isPip()) {
          // 影片已經浮到手機桌面（系統浮動視窗）時，頁面內的迷你播放器不顯示，避免出現兩個小視窗。
          nextMini = "on";
          if (tr.mode === "audio" && audioInit.current !== tr.key) {
            audioInit.current = tr.key;
            const want = getMiniPref("audio") ?? true; // 純音檔預設小圓圖（杜杜龍 2026-12-05）
            if (want !== sn.collapsed) engine.setCollapsed(want);
          }
          const m = miniRect();
          if (m && tr.mode !== "audio") css = `${m.left / pz}|${m.top / pz}|${m.width / pz}|${m.height / pz}|${sn.collapsed ? 5 : 4}`; // 純音檔沒有影片畫面，小視窗自己放封面
        }
      }
      if (sn.switching && nextMini === "on") nextMini = "fade"; // 換章節的空檔：小視窗不顯示（聲音照常播）
      setMini((v) => (v === nextMini ? v : nextMini));
      const flNow = css.split("|")[4];
      const live = flNow === "5" && bubbleShow(tr).kind === "live"; // 小圓圖三個順位（杜杜龍 2026-12-11，features/player/bubble.ts）：分享者大頭照＞教材封面＞影片本身的畫面；只有第三順位才露出影片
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
      // 迷你時觸摸交給 MiniWindow（拖曳、按鈕、點一下暫停）。
      // 內嵌在頁面裡（非全螢幕）也不收觸控（杜杜龍 2026-12-17「影片播放後，在影片上滑不動整個網頁」）：這個播放框是釘在視窗上的獨立一層（position: fixed、掛在 body），
      // 不在頁面捲動區裡面，手指落在它上面時瀏覽器找不到可以捲的東西，頁面就不動。改成讓觸控穿過去、落在頁面上的播放區佔位格，瀏覽器就照常捲動頁面；
      // 控制列、特大播放鈕、「不再提醒」鈕自己另外設成可以按。全螢幕才由播放框自己收觸控。
      const fullNow = fullRef.current || manRef.current || document.fullscreenElement === box;
      box.style.pointerEvents = sn.switching || flNow === "3" || flNow === "4" || flNow === "5" || flNow === "6" || !fullNow ? "none" : "auto";
      {
        const hNow = Math.round(Number(css.split("|")[3]) || 0);
        setBoxH((v) => (v === hNow ? v : hNow));
        const wNow = Math.round(Number(css.split("|")[2]) || 0);
        setBoxW((v) => (v === wNow ? v : wNow));
        // 控制列的高度每台裝置不一樣（平板的按鈕比較大），用量的，不寫死。
        const bNow = barRef.current?.offsetHeight ?? 0;
        setBarH((v) => (v === bNow ? v : bNow));
      }
      box.style.clipPath = clip;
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
    setStayMini(false); // 最大化＝回到整頁播放
    if (t) router.push(trackHref(t) as never);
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
      engine.loadYoutube(ytNow.videoId, ytNow.resumeAt ?? ytNow.start ?? 0, ytNow.end || undefined); // YouTube 播放介面接受小數秒，開始可以精準到「格」
    }
  }, [ytKeyNow, ytNow?.videoId]); // eslint-disable-line react-hooks/exhaustive-deps
  // YouTube 自己的介面（標題、頻道頭像、大播放鈕、YouTube 標誌、連結鈕、更多影片）一律不讓它露出來（杜杜龍 2026-12-10）：
  // 嵌入的 YouTube 沒有任何設定能關掉它們，所以「還沒開始播放」（載入中、還沒按播放）與「播完」時在影片上蓋一張這支影片的靜止畫面；
  // 開始播放後靜止畫面馬上淡出（YT_COVER_HOLD），只在影片最上面一條（標題列的位置）霧化 YT_TOP_HOLD 毫秒（杜杜龍 2026-12-10 第二次調整）。
  // 暫停「不」蓋靜止畫面（杜杜龍 2026-12-10 第三次調整：「按暫停時影片變成縮圖不正確，應該停在當前影片的畫面」）：
  // 2026-12-10 用 Cloudflare 雲端瀏覽器實測，用我們的控制列暫停（pauseVideo，controls=0）後 0.4 秒、2.5 秒、6 秒的 YouTube 畫面都是乾淨的影片畫面，
  // 沒有標題列、更多影片、標誌（那些只在還沒開始、剛開始播放、滑鼠移到影片上、播完時出現；影片上的點擊有擋板 canBlock 擋掉）。
  // 播放中拉時間軸、快轉倒退時 YouTube 會緩衝一下：緩衝也不蓋靜止畫面。
  const ytPlaying = !!ytNow && s.playing;
  // 這一次載入（換一堂才重算）是不是已經真的播放過：播放過＝YouTube 播放框裡有當下的畫面，暫停時直接露出來。
  const [ytPlayedKey, setYtPlayedKey] = useState<string | null>(null);
  if (ytPlaying && ytPlayedKey !== ytKeyNow) setYtPlayedKey(ytKeyNow);
  const ytNeedCover = !!ytNow && (ytPlayedKey !== ytKeyNow || s.segmentEnded);
  const [ytCover, setYtCover] = useState(true);
  const [ytTop, setYtTop] = useState(false);
  useEffect(() => {
    if (ytNeedCover) return void setYtCover(true);
    const a = setTimeout(() => setYtCover(false), YT_COVER_HOLD);
    return () => clearTimeout(a);
  }, [ytNeedCover]);
  useEffect(() => {
    if (!ytPlaying) return void setYtTop(false);
    setYtTop(true);
    const b = setTimeout(() => setYtTop(false), YT_TOP_HOLD);
    return () => clearTimeout(b);
  }, [ytPlaying]);
  // 直式拍攝的 YouTube（杜杜龍 2026-12-20）：全螢幕或鋪滿時嵌入框改成整個播放框，直式畫面才會鋪滿直向螢幕（iPhone 的鋪滿、iPad、安卓都一樣）；
  // 平常仍是 16:9 置中（兩側露出模糊背景）。比例用縮圖判斷（ui/soft-backdrop 的 ytAspect），換片時先算好，按全螢幕當下就能鎖直向。
  const [ytTall, setYtTall] = useState(false);
  const ytVid = t?.mode === "youtube" && t.playback.kind === "youtube" ? t.playback.videoId : "";
  useEffect(() => {
    let alive = true;
    setYtTall((ytVid && (ytAspectNow(ytVid) ?? 2) < 1) || false);
    if (ytVid) void ytAspect(ytVid).then((a) => alive && setYtTall(a < 1));
    return () => {
      alive = false;
    };
  }, [ytVid]);
  const yt = t?.mode === "youtube" && t.playback.kind === "youtube" ? t.playback : null;
  const ytFill = ytTall && (filled || fsOn);
  const ytBox = ytFill ? { position: "absolute" as const, inset: 0, width: "100%", height: "100%", border: 0 } : { position: "absolute" as const, top: 0, bottom: 0, left: "50%", height: "100%", maxWidth: "100%", aspectRatio: "16 / 9", transform: "translateX(-50%)", border: 0 };
  // 影片黑邊的背景＝同一支影片的固定縮圖，超級模糊（杜杜龍 2026-12-05，Mux 與 YouTube 統一）：有存好的固定縮圖（開始時間那一秒，杜杜龍 2026-12-10）優先；YouTube＝YouTube 縮圖；Mux＝指定秒數（預設起點）的截圖；都沒有就用這一堂的封面。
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
  const videoBg = t?.frame && t.mode !== "audio" ? t.frame : yt ? `https://i.ytimg.com/vi/${encodeURIComponent(yt.videoId)}/mqdefault.jpg` : muxBg && muxBg.key === bgKey ? muxBg.url : t && t.mode !== "audio" ? (s.artworkUrl ?? null) : null;
  // 起點：有續播記憶（resumeAt）就從那一秒接著播，否則從這一堂的起點（YouTube 只接受整數秒）。
  const ytBegin = yt ? Math.floor(yt.resumeAt ?? yt.start ?? 0) : 0;
  const range = yt ? `${ytBegin ? `&start=${ytBegin}` : ""}${yt.end ? `&end=${Math.ceil(yt.end)}` : ""}` : "";
  if (!yt) ytSrc.current = null;
  else if (!ytSrc.current) ytSrc.current = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt.videoId)}?controls=0&disablekb=1&fs=0&iv_load_policy=3&cc_load_policy=0&rel=0&modestbranding=1&autoplay=${engine.restoring() ? 0 : 1}&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}${range}`;
  const art = s.artworkUrl ? (/^(https?:|blob:|data:)/.test(s.artworkUrl) ? s.artworkUrl : s.artworkUrl) : "/icon-512.png?v=2";
  const capStyle = useCaptionStyle();
  const capText = t && t.mode !== "audio" && cap.enabled && cap.on && cap.has ? cueAt(cap.cues, s.position) : "";
  if (typeof document === "undefined") return null;
  return createPortal(
    <>
    <div ref={boxRef} onPointerDownCapture={barDown} onPointerUpCapture={barUp} onPointerCancelCapture={() => { barHold.current = false; tap.current = null; wakeBar(); }} style={{ position: "fixed", left: 0, top: 0, display: "none", zIndex: 1000, overflow: "hidden", background: "#000" }}>
      <style>{`@keyframes hg-spin{to{transform:rotate(360deg)}}${FRAME_KEYFRAMES}`}</style>
      {filled || fsOn ? (
        // 縮小鈕（杜杜龍 2026-12-17）：放右上角、有 X 圖案、比較大；data-fs-exit 讓「點一下升級真正全螢幕」不會搶走這一下。
        <button type="button" data-fs-exit="1" aria-label="縮小回原本大小" onClick={exitAll} style={{ position: "absolute", top: 12, right: 12, zIndex: 6, opacity: barOn ? 1 : 0, pointerEvents: barOn ? "auto" : "none", transition: "opacity 0.25s", display: "flex", alignItems: "center", gap: 8, minHeight: 56, padding: "0 22px 0 16px", borderRadius: 28, border: "2px solid rgba(255,255,255,0.85)", background: "rgba(0,0,0,0.6)", color: "#fff", font: "700 19px system-ui, sans-serif", cursor: "pointer" }}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          縮小
        </button>
      ) : null}
      {capText && (filled || fsOn || (inlineSlot && mini === "off" && !s.collapsed)) ? (
        // CC 字幕（杜杜龍 2026-12-16）：疊在影片下緣、控制列上方（控制列收起時往下靠），不擋操作。
        <div aria-live="off" style={{ position: "absolute", left: 0, right: 0, ...(capStyle.pos === "top" ? { top: (filled || fsOn) && barOn ? 78 : 12 } : { bottom: barOn ? Math.max(66, barH + 10) : 10 }), zIndex: 5, display: "flex", justifyContent: "center", padding: "0 10px", pointerEvents: "none", transition: "bottom 0.25s, top 0.25s" }}>
          <CaptionText text={capText} adminSize={cap.size} boxWidth={boxW} boxHeight={boxH} />
        </div>
      ) : null}
      {filled || fsOn || (inlineSlot && mini === "off" && !s.collapsed && !!t && t.mode !== "audio") ? (
        // 正中間的播放／暫停鈕（杜杜龍 2026-12-17 第二次調整）：放在「整個畫面」的正中間（和 YouTube 自己那顆同一個位置，實心黑色把它整顆蓋住）；外層不收觸控（上下滑照常捲動頁面），只有按鈕本身可以按。
        // 讀取中（瓢蟲）與「轉橫式會自動全螢幕」提示出現時先不顯示，免得疊在一起。
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 5, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
          <div ref={bigRef} style={{ display: "flex" }}>
            <CenterPlayButton
              playing={s.playing}
              visible={barOn && !s.loading && !rotateHint && (bigOn || !s.playing)}
              size={Math.max(56, Math.min(CENTER_PLAY_SIZE, (boxH || 999) - 12))}
              onPress={() => (engine.toggle(), setBig(true), wakeBar())}
            />
          </div>
        </div>
      ) : null}
      {filled || fsOn || (inlineSlot && mini === "off" && !s.collapsed && !!t && t.mode !== "audio") ? (
        // 控制列一律疊在影片下緣（杜杜龍 2026-12-16：和 YouTube 一樣半透明疊在影片上，不再放在影片外面下方，播放區高度回到原本設定的舞台高度）。
        // 全螢幕裡看不到頁面下方的播放控制列，所以在播放框內放同一個控制列（時間軸、播放／暫停、倍速…；杜杜龍 2026-11-24 回報時間軸不見了）
        <div ref={barRef} style={{ position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 6, paddingBottom: "env(safe-area-inset-bottom, 0px)", opacity: barOn ? 1 : 0, pointerEvents: barOn ? "auto" : "none", transition: "opacity 0.25s" }}>
          <PlayerControls />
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
            style={ytBox} // 影片原始比例置中（左右露出模糊背景）；iframe 自己不再留黑邊
          />
        ) : null}
        {yt && !circleLive ? (
          // 還沒開始播放、播完時蓋住 YouTube 自己的介面（見上面 ytCover 的說明；暫停不蓋）：模糊背景＋這支影片的靜止畫面（固定縮圖優先，沒有用 YouTube 的高畫質縮圖）。出現時立刻蓋上、消失時淡出。
          <div aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: ytCover ? 1 : 0, transition: ytCover ? "none" : "opacity 0.25s", background: "#000" }}>
            {videoBg ? <img src={videoBg} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "blur(28px)", transform: "scale(1.3)" }} /> : null}
            <img
              src={t?.frame || `https://i.ytimg.com/vi/${encodeURIComponent(yt.videoId)}/hq720.jpg`}
              alt=""
              draggable={false}
              onError={(e) => {
                const el = e.currentTarget;
                if (el.dataset.fb) return;
                el.dataset.fb = "1";
                el.src = `https://i.ytimg.com/vi/${encodeURIComponent(yt.videoId)}/mqdefault.jpg`;
              }}
              style={{ ...ytBox, objectFit: "contain" }}
            />
          </div>
        ) : null}
        {yt && !circleLive ? (
          // 開始播放後的頭 2.5 秒，影片最上面一條（YouTube 標題列、頻道頭像的位置）霧化＋淡淡變暗，標題字看不清楚；其餘畫面照常播放。
          <div aria-hidden style={{ position: "absolute", left: 0, right: 0, top: 0, height: "clamp(36px, 30%, 96px)", pointerEvents: "none", opacity: ytTop ? 1 : 0, transition: ytTop ? "none" : "opacity 0.5s", background: "linear-gradient(rgba(0,0,0,0.5), rgba(0,0,0,0))", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", maskImage: "linear-gradient(#000 60%, transparent)", WebkitMaskImage: "linear-gradient(#000 60%, transparent)" }} />
        ) : null}
      </div>
      {/* 影片上的點擊一律擋掉（不讓人點到 YouTube 自己的按鈕與連結）。全螢幕＝這片擋板收觸控（不必捲頁面）；
          非全螢幕＝整個播放框都不收觸控（pointer-events 跟著外框是 none，YouTube 的 iframe 也一樣點不到），上下滑由頁面自己捲動（杜杜龍 2026-12-17）。 */}
      {canBlock ? <div data-no-pull-refresh="" style={{ position: "absolute", inset: 0, touchAction: "pan-y", pointerEvents: filled || fsOn ? "auto" : "none" }} aria-hidden /> : null}
      {fsHint && pFull ? (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 18, display: "flex", justifyContent: "center", pointerEvents: "none" }} role="status">
          <div style={{ color: "#fff", font: "800 18px/1.3 sans-serif", background: "rgba(0,0,0,0.6)", borderRadius: 999, padding: "8px 18px" }}>點一下畫面，隱藏網址列</div>
        </div>
      ) : null}
      {rotateHint && mini === "off" && !filled ? (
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
    {manFull ? <FillBack onClose={exitAll} /> : null}
    {/* 迷你小視窗＝全站同一個元件（ui/mini-window.tsx，封面迷你小視窗也用它）：按鈕列、拖曳、位置記憶、小圓圖都由它負責；這裡只提供畫面格（影片疊在上面）與動作 */}
    <div style={{ position: "fixed", inset: 0, zIndex: 999, pointerEvents: "none" }}>
      <MiniWindow
        prefKind={isAudio ? "audio" : "other"}
        visible={mini !== "off" && !filled && !fsOn}
        opacity={mini === "on" ? 1 : 0}
        windowContent={isAudio ? (
          <div style={{ position: "relative", width: "100%", height: "100%", background: "#000" }}>
            <img src={art} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            {!s.playing ? <div style={{ position: "absolute", left: "50%", top: "50%", width: 52, height: 52, transform: "translate(-50%,-50%)", borderRadius: 999, background: "rgba(0,0,0,0.6)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", font: "700 20px sans-serif", pointerEvents: "none" }}>{s.loading && !s.error ? <LoadingLadybug size={30} /> : "▶"}</div> : null}
          </div>
        ) : <div style={{ width: "100%", height: "100%", background: "#000" }} />}
        circleContent={
          <div style={{ position: "relative", width: "100%", height: "100%", background: "#000" }}>
            {circleLive ? null : ((b) => {
              const spin = { width: "100%", height: "100%", animation: "hg-spin 8s linear infinite", animationPlayState: s.playing ? "running" : "paused" } as const;
              // 小圓圖三個順位（杜杜龍 2026-12-11）：①分享者大頭照輪播 ②教材封面 ③影片畫面（上面的 circleLive）；純音檔沒有畫面＝原本的圖片
              if (b.kind === "faces") return <div style={spin}><PersonAvatar url={b.uris[0]!} urls={b.uris} size={MINI_CIRCLE} name="分享者" /></div>;
              return <img src={b.kind === "cover" ? resolveUrl(b.uri) : art} alt="" draggable={false} style={{ ...spin, objectFit: "cover" }} />;
            })(bubbleShow(s.track))}
            {!s.playing ? <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.35)", color: "#fff", font: "700 20px sans-serif" }}>{s.loading && !s.error ? <LoadingLadybug size={30} /> : "▶"}</div> : null}
          </div>
        }
        label={s.playing ? "暫停（按住可拖曳移動）" : "播放（按住可拖曳移動）"}
        maximizeLabel="最大化（回到播放頁）"
        onMaximize={() => !justSwitched() && maximize()}
        onClose={() => !justSwitched() && engine.close()}
        onTap={() => !justSwitched() && engine.toggle()}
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

/** 鋪滿畫面時，瀏覽器上一頁／手機返回手勢＝縮小回原本大小（不離開這一頁）。 */
function FillBack({ onClose }: { onClose: () => void }) {
  useBackToClose(onClose);
  return null;
}
