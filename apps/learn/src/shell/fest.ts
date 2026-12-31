/**
 * 節日佈景：伺服器先畫的外框也要是那一款，不可以先綠再變紅。
 * 還沒結束、兩個禮拜內會開始的那幾檔寫在 <html data-fest="…">，要不要穿由開頭小程式決定（apps/app/stage/run/head.ts）：
 * 會員自己切回去的、手機裡存的舊頁已經過期的，都不穿。這些日子以外，一個字都不多送。
 */
import { runsAt } from "../domains/core/festivals.ts";
import type { Ctx } from "../kernel/ctx.ts";
import { lookMark, type Run, runNow, SETTINGS, type SkinId } from "../shared.ts";
import { esc } from "../../../app/stage/view/text.ts";
import { shellAssets } from "./files.ts";
import type { ShellAssets } from "./types.ts";

/** skin＝現在是哪一款（桌面圖示、預覽圖照它）；attr＝寫在 <html> 上的；css＝那一款的顏色；files＝那一款的程式檔（正在過節才先叫瀏覽器抓）；guide＝內建瀏覽器那一頁換成這一段程式。 */
export type Fest = { skin: SkinId; attr: string; css: string; files: string[]; guide: string };
export const NO_FEST: Fest = { skin: "classic", attr: "", css: "", files: [], guide: "" };
const SOON = 14 * 86_400_000;

const soon = (runs: readonly Run[], now: number): Run[] => runs.filter((r) => r.from < now + SOON);
export function festAttr(runs: readonly Run[], now: number): string {
  const near = soon(runs, now);
  return near.length ? ` data-fest="${esc(JSON.stringify(near.map(({ key, skin, from, to }) => ({ key, skin, from, to }))))}"` : "";
}

export function festOf(runs: readonly Run[], a: Pick<ShellAssets, "skins" | "app" | "look">, now: number, desk = ""): Fest {
  const look = desk + (a.look ? ` data-look="${esc(lookMark(a.look, runNow(runs, now)))}"` : "");
  const near = soon(runs, now).filter((r) => a.skins?.[r.skin]);
  if (!near.length) return { ...NO_FEST, attr: look };
  const skin = runNow(near, now)?.skin ?? "classic";
  return {
    skin,
    attr: look + festAttr(near, now),
    css: [...new Set(near.map((r) => r.skin))].map((x) => a.skins![x]!.css).join(""),
    files: a.app.skins?.[skin] ?? [],
    guide: a.skins?.[skin]?.guide ?? "",
  };
}
/** 現在的佈景記號。查不到、太慢就說不知道（空白），手機不會因此亂換。 */
export const lookNow = (c: Ctx): Promise<string> =>
  Promise.race([Promise.all([shellAssets(c), runsAt(c)]).then(([a, runs]) => lookMark(a.look ?? "", runNow(runs, c.ms))), new Promise<string>((ok) => setTimeout(() => ok(""), 400))]).catch(() => "");
/** 電腦的字要放大多少，後台改過才寫在 <html data-desk>；平常那個大小寫在程式裡（packages/kit/src/theme/fit.ts），一個字都不多送。 */
export const deskNow = (c: Ctx): Promise<string> => c.settings("screen").then((x) => (x.desk === SETTINGS.screen.def.desk ? "" : ` data-desk="${x.desk}"`)).catch(() => "");
/** 讀不到設定就照平常的畫，不可以讓整頁打不開。 */
export const festNow = (c: Ctx): Promise<Run[]> => runsAt(c).catch(() => []);
