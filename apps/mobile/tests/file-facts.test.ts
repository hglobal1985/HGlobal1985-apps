import assert from "node:assert/strict";
import { test } from "node:test";
import { factRows, formatName, originRows, ratioText, sizeDetail, videoQuality } from "../src/features/locker/file-facts.ts";

// 杜杜龍 2026-12-22：檔案頁「資訊」分頁依檔案類型顯示常見資訊；讀得到才顯示那一列。
const size = (n: number) => (n ? `${Math.max(0.1, Math.round(n / 1024 / 1024 / 0.1) / 10).toFixed(1)}MB` : "");
const item = { kind: "file" as const, name: "a", mime: "", bytes: 0, width: 0, height: 0, url: "" };
const o = { audio: false, slide: false, sec: 0, size };

test("比例與畫質：直式、橫式、正方形都講得清楚", () => {
  assert.deepEqual([ratioText(1920, 1080), ratioText(1080, 1920), ratioText(960, 1705), ratioText(800, 800), ratioText(1000, 777)], ["橫式 16:9", "直式 9:16", "直式 9:16", "正方形 1:1", "橫式"]);
  assert.deepEqual([videoQuality(3840, 2160), videoQuality(1080, 1920), videoQuality(1280, 720), videoQuality(1024, 576)], ["2160p（4K 超高畫質）", "1080p（全高畫質）", "720p（高畫質）", "576p（標準畫質）"]);
});

test("格式與大小：照片看實際格式；不到 1MB 補上 KB", () => {
  assert.equal(formatName({ kind: "image", name: "照片.jpg", mime: "image/avif" }), "AVIF");
  assert.equal(formatName({ kind: "file", name: "簡報.pptx", mime: "application/zip" }), "PPTX");
  assert.equal(formatName({ kind: "file", name: "沒有副檔名", mime: "application/pdf" }), "PDF");
  assert.deepEqual([sizeDetail(60_000, size), sizeDetail(300, size), sizeDetail(5 * 1024 * 1024, size), sizeDetail(0, size)], ["0.1MB（59KB）", "0.1MB（300 位元組）", "5.0MB", ""]);
});

test("每種檔案各自的欄位；沒讀到的不留空白列", () => {
  const video = factRows({ ...item, kind: "video", bytes: 5_300_000, width: 1024, height: 576, takenAt: "2026-12-11" }, { fps: 29.97, video: "H.264", audio: "AAC", channels: 2, sampleRate: 44100, via: "upload" }, { ...o, sec: 93 });
  assert.deepEqual(video, [["像素尺寸", "1024 × 576"], ["畫面比例", "橫式 16:9"], ["畫質", "576p（標準畫質）"], ["流暢度", "每秒 30 張"], ["位元率", "每秒 0.5Mb"], ["影像編碼", "H.264"], ["聲音", "AAC・立體聲・44.1kHz"], ["拍攝日期", "2026/12/11"], ["存入方式", "在行動大學新增"]]);
  assert.deepEqual(factRows({ ...item, kind: "image", width: 960, height: 1705 }, null, o), [["像素尺寸", "960 × 1705"], ["畫面比例", "直式 9:16"], ["畫素", "約 164 萬畫素"]], "還沒讀到詳細資料時先顯示已經有的");
  assert.deepEqual(factRows(item, { pages: 41, pageCm: [33.9, 19.1], chars: 12345, savedAt: "2026-12-02" }, { ...o, slide: true, has: ["頁數"] }), [["版面大小", "橫式 16:9（33.9 × 19.1 公分）"], ["字數", "12,345 字"], ["最後修改", "2026/12/02"]]);
  assert.deepEqual(factRows(item, { pageCm: [21, 29.7] }, o), [["版面大小", "A4 直式（21 × 29.7 公分）"]]);
  assert.deepEqual(factRows({ ...item, bytes: 100 }, {}, o), [], "讀不到＝不留空白列");
});

test("視頻號帶進來的資料：說明、主題標籤、來源、作者、發布時間、互動數、其他欄位", () => {
  assert.deepEqual(originRows(undefined), []);
  assert.deepEqual(originRows({ from: "微信視頻號", url: "https://weixin.qq.com/sph/a", caption: "第一行\n第二行", author: "安利", publishedAt: "2026-12-11 07:00:04", tags: ["安利", "原料溯源"], counts: [["讚", "3069"], ["留言", "146"]], extra: [["廣告", "否"]] }), [
    ["說明", "第一行\n第二行"],
    ["主題標籤", "#安利 #原料溯源"],
    ["來源", "微信視頻號"],
    ["原始連結", "https://weixin.qq.com/sph/a"],
    ["原作者", "安利"],
    ["原發布時間", "2026/12/11 07:00"],
    ["互動數", "讚 3069・留言 146（存入時）"],
    ["廣告", "否"],
  ]);
});
