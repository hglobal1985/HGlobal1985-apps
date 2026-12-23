import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { inAppBrowser, openInSystemBrowser } from "@/lib/in-app-browser";
import { useTheme } from "@/theme/theme";
import { BrandTitle } from "@/ui/brand-title";
import { DOOR_DELAY, DOOR_TIME, doorProgress, doorSvg } from "./door";
import { GARDENS, pickGarden } from "./gardens";
import { sceneSvg } from "./scene";

/**
 * 「花園大門」引導頁（杜杜龍 2026-12-23）：在 LINE 等 App 的內建瀏覽器打開行動大學任何網址，都只看到這一頁；
 * 上面是共用的 BrandTitle，中間校門慢慢打開，下面一顆「走進校園」。畫面上不放標題與任何小字（杜杜龍指定）。
 * 按下去：鏡頭走進門裡 → 用手機自己的瀏覽器打開同一個網址（lib/in-app-browser.ts）。
 * 只有「按了卻沒有跳出去」（例如微信會擋）才出現複製網址的說明，避免使用者卡住。
 */
const WALK_MS = 750; // 走進門的動畫
const STUCK_MS = 2600; // 過這麼久還停在這一頁＝沒有成功打開
const TRY_KEY = "hg:open-guide:try";
const LAST_KEY = "hg:open-guide:garden";

const CSS = `.og{position:fixed;inset:0;overflow:hidden;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto auto;justify-items:center;font-family:-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;-webkit-user-select:none;user-select:none}
.og svg{display:block;overflow:visible}.og-bt{position:relative;z-index:3;padding-top:calc(16px + env(safe-area-inset-top,0px));min-height:76px}
.og-sc{position:relative;z-index:1;width:100%;height:100%;min-height:0;transform-origin:50% 66%}
.og-go{position:relative;z-index:3;width:calc(100% - 44px);max-width:460px;margin:14px 0 26px;border:0;border-radius:22px;min-height:76px;padding:0 20px;font-family:inherit;font-weight:800;font-size:28px;line-height:1.2;letter-spacing:2px;color:#fff;background:#0C603C;box-shadow:0 8px 20px rgba(12,96,60,.3);cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;animation:og-br 2.4s ease-in-out infinite}
.og-dk .og-go{background:#F5C842;color:#1F1A00;box-shadow:0 6px 26px rgba(245,200,66,.34)}
.og-go:before{content:"";position:absolute;inset:0;border-radius:22px;border:3px solid #2F8A5B;animation:og-ri 2.4s ease-out infinite;pointer-events:none}.og-dk .og-go:before{border-color:#F5C842}
.og-hd{position:absolute;width:46px;height:46px;right:16px;bottom:-14px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4));animation:og-tp 2.4s ease-in-out infinite;pointer-events:none}
.og-st{position:relative;z-index:2;width:100%;height:calc(92px + env(safe-area-inset-bottom,0px));pointer-events:none}
.og:after{content:"";position:absolute;inset:0;background:#FFF9E2;opacity:0;pointer-events:none;z-index:9}
.og-in .og-sc{transition:transform ${WALK_MS}ms cubic-bezier(.6,0,.9,.6);transform:scale(5)}.og-in:after{opacity:1;transition:opacity 380ms ${WALK_MS - 380}ms}
.og-help{position:absolute;z-index:8;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));max-width:460px;margin:0 auto;border-radius:20px;padding:18px;background:#fff;color:#1D2A22;font-size:18px;line-height:1.55;box-shadow:0 10px 30px rgba(0,0,0,.28)}.og-dk .og-help{background:#1C2020;color:#EEEFEB}
.og-help b{display:block;font-size:20px;margin-bottom:4px}.og-help button{margin-top:12px;width:100%;min-height:56px;border:0;border-radius:16px;font-family:inherit;font-weight:800;font-size:19px;line-height:1.2;color:#fff;background:#0C603C}
@keyframes og-br{50%{transform:scale(1.03)}}@keyframes og-ri{0%{opacity:.8}70%,100%{opacity:0;transform:scale(1.07,1.3)}}@keyframes og-tp{0%,100%{transform:translate(8px,12px)}45%{transform:none}55%{transform:scale(.88)}65%{transform:none}}
.og-gr{animation:og-gr .9s cubic-bezier(.3,1.5,.5,1) both}@keyframes og-gr{from{transform:scale(0)}}.og-sw{animation:og-sw 4.4s ease-in-out infinite}@keyframes og-sw{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(4deg)}}
.og-ray{animation:og-ry 12s ease-in-out infinite}@keyframes og-ry{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}.og-cl{animation:og-cl 14s ease-in-out infinite}@keyframes og-cl{50%{transform:translateX(26px)}}
.og-tw{animation:og-tw 3.6s ease-in-out infinite}@keyframes og-tw{50%{opacity:.25}}.og-spr{animation:og-spr 1.6s 1.7s cubic-bezier(.3,1.4,.5,1) both}@keyframes og-spr{from{transform:scale(0)}}.og-spill{animation:og-spill 1.8s 1.2s ease-out both}@keyframes og-spill{from{opacity:0}}
.og-ff{animation:og-ff 5s ease-in-out infinite}@keyframes og-ff{0%,100%{opacity:0;transform:translate(0,8px)}50%{opacity:1;transform:translate(8px,-14px)}}.og-fl{animation:og-fl .6s ease-in-out infinite}@keyframes og-fl{0%,100%{transform:scale(1.25)}50%{transform:scale(.5,1.25)}}
.og-pt{opacity:0;animation:og-pt 10s linear infinite}@keyframes og-pt{0%{transform:none;opacity:0}10%{opacity:.95}85%{opacity:.9}100%{transform:translate(-50px,350px) rotate(260deg);opacity:0}}
@media (orientation:landscape) and (max-height:560px){.og{grid-template:auto 1fr auto/56% 44%;align-items:center}.og-sc{grid-column:1;grid-row:1/4;height:calc(100% - 46px);align-self:start}.og-bt{grid-column:2;grid-row:1;padding-right:12px}.og-go{grid-column:2;grid-row:2;align-self:center;width:calc(100% - 48px);margin:0}.og-st{grid-column:1/3;grid-row:3;height:64px}}
@media (min-width:700px) and (min-height:700px){.og-bt{padding-top:36px;min-height:130px}.og-go{max-width:560px;min-height:92px;font-size:34px;margin-bottom:40px}.og-st{transform:scale(1.35);transform-origin:50% 100%}}
@media (prefers-reduced-motion:reduce){.og *,.og-go:before{animation:none!important}}`;

const HAND = "M18.84 15.87l-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6c0-.83-.67-1.5-1.5-1.5S10 6.67 10 7.5v10.74l-3.43-.72c-.08-.01-.15-.03-.24-.03-.31 0-.59.13-.79.33l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.91-1.38z";
const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 剛剛按過「走進校園」（內建瀏覽器有時會自己把網頁重新載入，畫面重來也要記得）。 */
const tries = {
  mark: () => {
    try {
      sessionStorage.setItem(TRY_KEY, String(Date.now()));
    } catch {
      /* 存不了就只看這一次 */
    }
  },
  recent: () => {
    try {
      return Date.now() - Number(sessionStorage.getItem(TRY_KEY) ?? 0) < 12_000;
    } catch {
      return false;
    }
  },
  clear: () => {
    try {
      sessionStorage.removeItem(TRY_KEY);
    } catch {
      /* 同上 */
    }
  },
};

/** 隨機抽花園並記住（下次換別的）。剛按過「走進校園」就被重新載入時，維持同一種，畫面才不會突然換掉。 */
function drawGarden(): string {
  try {
    const last = localStorage.getItem(LAST_KEY);
    if (last && tries.recent()) return last;
    const key = pickGarden(last, Math.random());
    localStorage.setItem(LAST_KEY, key);
    return key;
  } catch {
    return pickGarden(null, Math.random());
  }
}

async function copyUrl(): Promise<boolean> {
  const url = window.location.href;
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    // 有些內建瀏覽器不開放剪貼簿：改用舊的選取複製。
    const box = document.createElement("textarea");
    box.value = url;
    box.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

/** garden＝指定花園（不給就每次隨機）。demo＝後台「LINE 引導頁」用：按了只播動畫、不真的打開。look＝強制淺色或深色（不給就跟著手機）。 */
export function OpenGuide({ garden, look, demo = false }: { garden?: string; look?: "light" | "dark"; demo?: boolean }) {
  const { scheme } = useTheme();
  const dark = (look ?? scheme) === "dark";
  const [lucky] = useState(() => garden ?? drawGarden());
  const g = GARDENS.find((x) => x.key === (garden ?? lucky)) ?? GARDENS[0]!;
  const art = useMemo(() => sceneSvg(g, dark), [g, dark]);
  const scene = useRef<SVGSVGElement>(null);
  const [walking, setWalking] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [copied, setCopied] = useState<boolean | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((f: () => void, ms: number) => void timers.current.push(setTimeout(f, ms)), []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // 開門：只在開門那 1.7 秒逐格重畫，開好就停。
  useEffect(() => {
    const box = scene.current?.querySelector("[data-doors]");
    if (!box) return;
    const draw = (open: number) => (box.innerHTML = doorSvg(open, ...art.door));
    if (calm()) return void draw(1);
    draw(0);
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const sec = Math.max(0, now - t0) / 1000;
      draw(doorProgress(sec));
      if (sec < DOOR_DELAY + DOOR_TIME) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [art]);

  // 真的離開去瀏覽器了（畫面被切到背景）＝成功：回到 LINE 時看到的還是原本的引導頁。
  const left = useRef(false);
  const watchStuck = useCallback(() => {
    timers.current.forEach(clearTimeout);
    left.current = document.hidden;
    later(() => {
      if (!left.current && !document.hidden) setStuck(true);
      tries.clear();
      setWalking(false);
    }, STUCK_MS);
  }, [later]);
  useEffect(() => {
    if (demo) return;
    // 內建瀏覽器自己重新載入網頁時也會先變成「看不見」，那不算成功離開。
    let reloading = false;
    const onHide = () => (reloading = true);
    const onVis = () => {
      if (!document.hidden || reloading) return;
      left.current = true;
      tries.clear();
      setWalking(false);
      setStuck(false);
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    if (tries.recent()) watchStuck();
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [demo, watchStuck]);

  const enter = () => {
    if (walking) return;
    setStuck(false);
    setCopied(null);
    setWalking(true);
    const wait = calm() ? 0 : WALK_MS;
    if (demo) return later(() => setWalking(false), wait + 700);
    later(() => {
      const info = inAppBrowser();
      if (!info) return setWalking(false);
      tries.mark();
      watchStuck();
      openInSystemBrowser(info);
    }, wait);
  };

  const night = dark ? g.night : g.sky;
  const wide = typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) >= 700;
  return (
    <div className={`og${dark ? " og-dk" : ""}${walking ? " og-in" : ""}`} style={{ background: `linear-gradient(${night[0]},${night[1]} 45%,${art.ground} 60%)` }}>
      <style>{CSS}</style>
      <div className="og-bt">
        <BrandTitle dark={dark} light={!dark} scale={wide ? 1.7 : 1} />
      </div>
      <svg ref={scene} className="og-sc" viewBox="0 0 360 380" preserveAspectRatio="xMidYMax meet" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art.scene }} />
      <button type="button" className="og-go" onClick={enter} aria-label={`走進校園，用${inAppBrowser()?.browser ?? "手機的瀏覽器"}打開寰宇行動大學`}>
        走進校園
        <svg className="og-hd" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#fff" stroke="#0C603C" strokeWidth=".7" d={HAND} />
        </svg>
      </button>
      <svg className="og-st" viewBox="0 0 390 92" preserveAspectRatio="xMidYMax meet" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art.strip }} />
      {stuck ? (
        <div className="og-help" role="alert">
          <b>沒有自動打開嗎？</b>
          {copied === null ? "先複製網址，再到手機的瀏覽器貼上。" : copied ? `已複製。請打開手機的 ${inAppBrowser()?.browser ?? "瀏覽器"}，在網址列貼上。` : "請按畫面右上角的選單，選「用瀏覽器開啟」。"}
          <button type="button" onClick={() => void copyUrl().then(setCopied)}>{copied ? "再複製一次" : "複製網址"}</button>
        </div>
      ) : null}
    </div>
  );
}
