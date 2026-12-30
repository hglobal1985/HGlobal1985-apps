/** 換影片連結、放大影格的尺。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { swapInto, swapSay } from "../src/features/studio/swap.ts";
import { fineClock, tenth, ticksOf } from "../src/features/studio/zoom-line.ts";
import type { Probe } from "@shared/studio-api.ts";
import { blankLesson, type MediaInfo } from "@shared/studio.ts";

const film = (id: string, seconds: number) => ({ media: { id, type: "youtube", ref: id, seconds } as MediaInfo, file: null, list: null, title: "新影片", on: "2026-12-01", minutes: Math.ceil(seconds / 60), people: [], same: [] }) as Probe;
const old = blankLesson("l1", { title: "表揚大會", media: "yt:old", start: 600.5, end: 1200, thumbSec: 700, minutes: 10 });

test("影片失效換新的連結：開始、結束、封面的秒數都留著，幾分鐘照留著的那一段算", () => {
  const next = swapInto(old, film("yt:new", 7200));
  assert.deepEqual([next.media, next.start, next.end, next.thumbSec, next.minutes], ["yt:new", 600.5, 1200, 700, 10]);
  assert.match(swapSay(old, next)!, /照舊/);
  assert.equal(next.title, undefined, "自己填的標題不動");
  // 還不知道新影片多長：先照舊
  assert.deepEqual([swapInto(old, film("yt:new", 0)).start, swapInto(old, film("yt:new", 0)).end], [600.5, 1200]);
});
test("新影片比較短：超出範圍的才拿掉，並且說一聲；沒設過秒數的不用說", () => {
  const next = swapInto(old, film("yt:short", 900));
  assert.deepEqual([next.start, next.end, next.thumbSec, next.minutes], [600.5, null, 700, 5]);
  assert.match(swapSay(old, next)!, /再對一次/);
  const plain = blankLesson("l2", { media: "yt:old", minutes: 3 });
  assert.deepEqual([swapInto(plain, film("yt:new", 7200)).minutes, swapSay(plain, swapInto(plain, film("yt:new", 7200)))], [120, null]);
  // 換成檔案：沒有影片就沒有秒數
  const file = swapInto(old, { ...film("x", 0), media: null });
  assert.deepEqual([file.media, file.start, file.end, file.thumbSec], [null, null, null, null]);
});
test("放大影格的尺：刻度剛好是好讀的數字，看不到的、影片以外的不畫", () => {
  assert.deepEqual([tenth(12.34), fineClock(725.3), fineClock(725)], [12.3, "12:05.3", "12:05"]);
  assert.deepEqual(ticksOf(30, 60, 3600).map((t) => t.sec), [0, 15, 30, 45, 60]);
  assert.deepEqual(ticksOf(0, 10, 3600).map((t) => t.sec), [0, 2, 4]);
  assert.deepEqual(ticksOf(58, 10, 60).map((t) => t.sec), [54, 56, 58, 60]);
  assert.equal(ticksOf(30, 60, 0).find((t) => t.sec === 30)!.at, 0.5, "中間那條線就是現在的位置");
});
