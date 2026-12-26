/**
 * 節日佈景：伺服器先畫的外框也要是那一款，不可以先綠再變紅。
 * 還沒結束、兩個禮拜內會開始的那幾檔寫在 <html data-fest="…">，要不要穿由開頭小程式決定（apps/app/stage/run/head.ts）：
 * 會員自己切回去的、手機裡存的舊頁已經過期的，都不穿。這些日子以外，一個字都不多送。
 */
import { runsAt } from "../domains/core/festivals.ts";
import type { Ctx } from "../kernel/ctx.ts";
import { type Run, runNow } from "../shared.ts";
import { esc } from "../../../app/stage/view/text.ts";
import type { ShellAssets } from "./types.ts";

/** attr＝寫在 <html> 上的；css＝那一款的顏色；files＝那一款的程式檔（正在過節才先叫瀏覽器抓）；guide＝內建瀏覽器那一頁換成這一段程式。 */
export type Fest = { attr: string; css: string; files: string[]; guide: string };
export const NO_FEST: Fest = { attr: "", css: "", files: [], guide: "" };
const SOON = 14 * 86_400_000;

export function festOf(runs: readonly Run[], a: Pick<ShellAssets, "skins" | "app">, now: number): Fest {
  const near = runs.filter((r) => r.from < now + SOON && a.skins?.[r.skin]);
  if (!near.length) return NO_FEST;
  const skin = runNow(near, now)?.skin ?? "";
  return {
    attr: ` data-fest="${esc(JSON.stringify(near.map(({ key, skin, from, to }) => ({ key, skin, from, to }))))}"`,
    css: [...new Set(near.map((r) => r.skin))].map((x) => a.skins![x]!.css).join(""),
    files: a.app.skins?.[skin] ?? [],
    guide: a.skins?.[skin]?.guide ?? "",
  };
}
/** 讀不到設定就照平常的畫，不可以讓整頁打不開。 */
export const festNow = (c: Ctx): Promise<Run[]> => runsAt(c).catch(() => []);
