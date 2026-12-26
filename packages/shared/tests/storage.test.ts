/** 儲存空間、圖片畫質：分類、長大的速度、三種選擇和說法。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CLOUD_LEVELS, levelOf, photoBytes, PIC_PARTS, picturesText, type PictureRules, VIDEO_LEVELS, videoLevel } from "../src/pictures.ts";
import { grewOf, typeOfFile, yearLater } from "../src/storage.ts";
import { addDays } from "../src/time.ts";

test("看副檔名分照片、影片、聲音、檔案", () => {
  assert.deepEqual(["a/b.JPG", "blob/up/x.mov", "yt-audio/1.m4a", "file/1/x.pptx", "blob/up/noext"].map((k) => typeOfFile(k)), ["photo", "video", "sound", "file", "file"]);
  assert.equal(typeOfFile("blob/up/noext", "video/mp4"), "video");
});

test("長大的速度：和 30 天前比；紀錄不到一星期、變小、沒什麼變都不亂猜", () => {
  const GB = 1024 ** 3;
  const days = Array.from({ length: 41 }, (_, i) => ({ day: addDays("2026-11-01", i), bytes: (10 + i * 0.1) * GB }));
  const g = grewOf(days)!;
  assert.equal(g.days, 30);
  assert.equal(Math.round((g.bytes / GB) * 10), 30);
  assert.equal(Math.round(yearLater(14 * GB, g)! / GB), 51);
  assert.equal(grewOf(days.slice(0, 5)), null);
  assert.equal(grewOf([]), null);
  assert.equal(yearLater(GB, { days: 30, bytes: -GB }), null);
  assert.equal(yearLater(GB, { days: 30, bytes: 1000 }), null);
});

test("圖片畫質：認得出是哪一種；越清楚越大；改了什麼說得出來", () => {
  const good: PictureRules = {
    course: { imageMaxSide: 1024, imageQuality: 88, centerMaxSide: 2048, centerQuality: 95, edmMaxSide: 2048, edmQuality: 90, videoMaxHeight: 720, videoKbps: 2500, videoFps: 30, storeFormat: "jpeg" },
    cloud: { format: "avif", quality: 60, maxSide: 4096 },
  };
  // 網站的預設值就是「剛剛好」。
  for (const p of PIC_PARTS) assert.equal(levelOf(p.levels, [good.course[p.side], good.course[p.quality]]), "good", p.title);
  assert.equal(levelOf(CLOUD_LEVELS, [good.cloud.maxSide, good.cloud.quality]), "good");
  assert.equal(videoLevel(good.course), "good");
  assert.equal(levelOf(PIC_PARTS[0]!.levels, [1024, 87]), null);
  for (const p of PIC_PARTS) assert.ok(photoBytes("jpeg", ...p.levels.small) < photoBytes("jpeg", ...p.levels.good) && photoBytes("jpeg", ...p.levels.good) < photoBytes("jpeg", ...p.levels.best), p.title);
  assert.ok(photoBytes("avif", 2048, 80) < photoBytes("webp", 2048, 80) && photoBytes("webp", 2048, 80) < photoBytes("jpeg", 2048, 80));
  assert.equal(picturesText(good, good), "");
  assert.equal(picturesText(good, { course: { ...good.course, ...VIDEO_LEVELS.best, edmQuality: 91 }, cloud: { ...good.cloud, format: "jpeg" } }), "活動海報：長邊 2048、畫質 91%；雲端檔案的照片：JPEG、長邊 4096、畫質 60%；短影片：最清楚");
});
