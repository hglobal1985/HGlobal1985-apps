/**
 * 短影音播放核心的封存（杜杜龍 2026-12-27：「担心多次修改、多轮修补之后，会不会导致好不容易测试出来最完美的演算法被参数跑掉」）。
 * 不用瀏覽器就能檢查：每次總檢查、每次部署都會看。記錄在 seal.json：
 *   封存＝CORE 這幾個檔的指紋，加上那一次在真的手機、平板上滑的結果。內容差一個字就不給過。
 *   考過＝整個舞台（AROUND）現在這個樣子考過順不順了沒。改按鈕、改版面也會影響，所以也要考，但不用真機。
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { Score } from "./limits.ts";

export type Seal = { 日期: string; 真機: string; 成績: Score; 檔案: Record<string, string> };
export type Book = { 封存: Seal[]; 考過: { 日期: string; 樣子: string; 成績: Score } };

export const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
export const BOOK = "apps/app/stage/smooth/seal.json";
/** 決定順不順的檔案：什麼時候準備哪一支、怎麼叫 YouTube 播、等多久算卡住、從第幾秒開始播。考試本身也鎖住，才不會把題目改簡單。 */
export const CORE = [
  "apps/app/stage/run/order.ts",
  "apps/app/stage/run/player/curtain.ts",
  "apps/app/stage/run/player/near.ts",
  "apps/app/stage/run/player/pool.ts",
  "apps/app/stage/run/player/types.ts",
  "apps/app/stage/run/player/video.ts",
  "apps/app/stage/run/player/watch.ts",
  "apps/app/stage/run/player/yt.ts",
  "apps/app/stage/smooth/exam.mjs",
  "apps/app/stage/smooth/fake.js",
  "apps/app/stage/smooth/limits.ts",
  "apps/app/stage/smooth/rhythm.json",
  "apps/learn/src/domains/reels/pass.ts",
  "packages/shared/src/watch/yt-poke.ts",
];
const AROUND = ["apps/app/stage/run", "apps/app/stage/view", "apps/app/stage/build.mjs", "packages/shared/src/stage.ts", "packages/shared/src/watch/yt-poke.ts"];

const read = (f: string): string => readFileSync(join(ROOT, f), "utf8").replaceAll("\r\n", "\n");
const print = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 16);
const under = (f: string): string[] => {
  const at = join(ROOT, f);
  return statSync(at).isDirectory() ? readdirSync(at, { recursive: true }).map((x) => relative(ROOT, join(at, String(x)))).filter((x) => /\.(ts|mjs|css)$/.test(x)).sort() : [f];
};
export const book = (): Book => JSON.parse(read(BOOK)) as Book;
export const prints = (): Record<string, string> => Object.fromEntries(CORE.map((f) => [f, print(read(f))]));
export const around = (): string => print(AROUND.flatMap(under).map((f) => `${f}\n${read(f)}`).join("\n"));

/** 和最近一次封存不一樣的檔案。 */
export function changed(b: Book = book(), now: Record<string, string> = prints()): string[] {
  const was = b.封存[0]?.檔案 ?? {};
  return CORE.filter((f) => was[f] !== now[f]);
}
/** 可不可以上線：可以就回 null，不行就回一段給人看的話。 */
export function whyNot(b: Book = book(), now: Record<string, string> = prints(), all: string = around()): string | null {
  const bad = changed(b, now);
  if (bad.length)
    return [
      `短影音的播放核心被改過了（${b.封存[0]?.日期 ?? ""} 封存的，杜杜龍用真的 iPad 滑過才定下來）：`,
      ...bad.map((f) => `  ${f}`),
      "不是故意要改的：node apps/app/stage/smooth/smooth.mjs --restore（只換回這幾個檔，其他新功能都還在）",
      "真的要改：先跑 node apps/app/stage/smooth/smooth.mjs 考過，放測試頁請杜杜龍用真的 iPad 滑過說可以，再用 --seal 重新封存。",
    ].join("\n");
  if (b.考過.樣子 !== all) return "短影音的畫面改過，還沒考過順不順。跑 node apps/app/stage/smooth/smooth.mjs（大約一分半），過了它會自己記下來，再一起提交。";
  return null;
}
