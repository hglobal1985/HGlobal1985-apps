/**
 * 舞台的入口。兩種用法，同一支程式：
 *   ① 伺服器先畫的短影音頁：#stage 已經在網頁裡，直接接手。
 *   ② App 先開在別的分頁：第一次進短影音時才載入這個檔，`__mountStage(資料)` 自己把舞台畫出來。
 */
import "../../../../scripts/ipad/meter.ts";
import type { ReelStage } from "../../../../packages/shared/src/stage.ts";
import { stageHtml } from "../view/stage.ts";
import type { StageBoot } from "./boot.ts";
import { IOS } from "./env.ts";
import { take } from "./memory.ts";
import { runStage } from "./stage.ts";

/** 打包時填入：單獨的檔案才帶樣式，網頁裡的那一份樣式已經在 <style> 了。 */
declare const __STAGE_CSS__: string;
/** 舊手機（iOS 15 以前）沒有容器單位：把「百分之一寬、高」換成點數。 */
function units(root: HTMLElement) {
  if (CSS.supports("width", "1cqw")) return;
  const fit = () => {
    const a = root.querySelector<HTMLElement>(".ar")!;
    root.style.setProperty("--cw", `${a.clientWidth / 100}px`);
    root.style.setProperty("--ch", `${a.clientHeight / 100}px`);
  };
  fit();
  addEventListener("resize", fit);
}
/** hidden＝先畫好藏著，等 App 說 show() 才開始播。 */
function mount(boot: StageBoot, hidden = false): ReelStage {
  if (window.__stage) return window.__stage;
  let root = document.getElementById("stage");
  const drawn = !!root;
  if (!root) {
    if (__STAGE_CSS__ && !document.getElementById("sg-css")) {
      const s = document.createElement("style");
      s.id = "sg-css";
      s.textContent = __STAGE_CSS__;
      document.head.append(s);
    }
    const box = document.createElement("template");
    box.innerHTML = stageHtml({ feed: boot.feed ?? { items: [], cursor: null, tab: "for" }, origin: location.origin, ios: IOS, unread: boot.unread, still: hidden, guest: boot.who === "guest" });
    root = box.content.firstElementChild as HTMLElement;
    root.hidden = hidden;
    document.body.append(root);
  }
  units(root);
  window.__HG = boot;
  const spot = take(boot.me?.id ?? "-");
  const tabs = boot.feed?.tabs;
  // 後台關掉了他剛剛在看的那一類：不接著看，給推薦。
  if (spot && !boot.feed?.lost && (!tabs || tabs.includes(spot.tab))) {
    boot.feed = { tabs, items: spot.items, cursor: spot.cursor, tab: spot.tab, loops: spot.loops };
    boot.spot = { i: spot.i, sec: spot.sec };
  }
  return (window.__stage = runStage(root, boot, drawn));
}
window.__mountStage = mount;
// 伺服器先畫的頁面：資料放在網頁的 #hg-data（舞台的一份、App 的一份）。
const data = document.getElementById("hg-data")?.textContent;
if (data && !window.__HG) {
  const { hg, boot } = JSON.parse(data) as { hg: StageBoot; boot: unknown };
  // 舊版網站的登入正要換成新的（html.o，見 head.ts）：是「還不知道是誰」，不是訪客。
  if (hg.who === "guest" && document.documentElement.classList.contains("o")) hg.who = "unknown";
  window.__HG = hg;
  (window as { __BOOT__?: unknown }).__BOOT__ = boot;
}
if (document.getElementById("stage") && window.__HG) mount(window.__HG);
