/** 檔案頁的純計算：資訊一列一列的字、正中間那一顆做什麼、分頁什麼時候灰色。 */
import assert from "node:assert/strict";
import test from "node:test";
import type { LockerFile, LockerFilePage } from "@shared/locker.ts";
import { factRows, formatOf, longText, paperText, placeText, ratioText } from "@/features/locker/facts.ts";
import { mainOf, tabsOf } from "@/features/locker/open.ts";

const file = (x: Partial<LockerFile>): LockerFile => ({ id: "f1", kind: "image", name: "a.jpg", folder: "", owner: "m1", code: "2026-k7m4x", thumb: null, bytes: 0, width: 0, height: 0, seconds: 0, level: "public", source: "upload", at: "2026-12-20T01:00:00.000Z", day: "2026-12-20", ...x });
const page = (x: Partial<LockerFile>, more: Partial<LockerFilePage> = {}): LockerFilePage => ({ file: file(x), who: { id: "m1", name: "林示範", avatar: null, code: null, rankName: null, badge: null, center: null, registered: true }, folder: "", edit: false, mine: false, captions: false, words: true, url: "/x", download: null, mime: "", play: null, views: 0, likes: 0, liked: false, comments: 0, tags: [], hash: null, ...more });
const at = (rows: readonly (readonly [string, string])[], label: string) => rows.find((r) => r[0] === label)?.[1];

test("比例、長度、紙張、格式的寫法", () => {
  assert.equal(ratioText(1920, 1080), "橫式 16:9");
  assert.equal(ratioText(1080, 1920), "直式 9:16");
  assert.equal(ratioText(1000, 1001), "正方形 1:1");
  assert.equal(ratioText(1000, 377), "橫式");
  assert.equal(longText(3725), "1 小時 2 分 5 秒");
  assert.equal(longText(60), "1 分");
  assert.equal(longText(0), "0 秒");
  assert.equal(paperText([21, 29.7], false), "A4 直式（21 × 29.7 公分）");
  assert.equal(paperText([33.87, 19.05], true), "橫式 16:9（33.87 × 19.05 公分）");
  assert.equal(formatOf("照片.jpg", "image/avif", true), "AVIF");
  assert.equal(formatOf("簡報.pptx", "application/octet-stream", false), "PPTX");
});

test("資訊：讀不到的不寫、照種類排", () => {
  const video = factRows(page({ kind: "video", name: "活動.mp4", bytes: 30_000_000, seconds: 60, width: 1920, height: 1080 }, { mime: "video/mp4" }), { fps: 29.97, audio: "AAC", channels: 2, via: "line" });
  assert.equal(at(video, "類型"), "影片檔（MP4）");
  assert.equal(at(video, "畫質"), "1080p（全高畫質）");
  assert.equal(at(video, "位元率"), "每秒 4.0 Mb");
  assert.equal(at(video, "聲音"), "AAC・立體聲");
  assert.equal(at(video, "存入方式"), "從 LINE 傳來");
  assert.equal(at(video, "影像編碼"), undefined);
  assert.equal(at(video, "頁數"), undefined);
  const link = factRows(page({ kind: "web", name: "網頁", link: "https://www.example.com/a?b=1" }, { url: null }));
  assert.equal(at(link, "網站"), "example.com");
  assert.equal(at(link, "類型"), "網頁");
  assert.equal(at(link, "大小"), undefined);
  assert.equal(placeText(page({}, { folder: "食譜" })), "林示範的頻道 › 食譜");
  assert.equal(placeText(page({ folder: "chat-m1" })), "林示範的頻道 › 聊天檔案");
});

test("正中間那一顆：每一種檔案做什麼", () => {
  assert.equal(mainOf(page({ kind: "image" }), true).key, "image");
  assert.deepEqual([mainOf(page({ kind: "audio" }, { play: { type: "file", url: "/a", sound: true } }), true)].map((m) => [m.key, m.label]), [["play", "播放聲音"]]);
  const nas = (nas: "on" | "rest") => mainOf(page({ kind: "video" }, { play: { type: "file", url: "/v", sound: false }, nas }), true);
  assert.deepEqual([nas("on").why, nas("rest").label, nas("rest").why], [undefined, "播放影片", "這支影片正在休息，晚一點再來看"], "NAS 斷線：灰色、寫原因，不是錯誤");
  assert.equal(mainOf(page({ kind: "youtube", link: null, ref: "abc" }, { url: null, play: { type: "yt", id: "abc" } }), true).key, "play");
  assert.equal(mainOf(page({ kind: "facebook", link: "https://facebook.com/x", embed: true }, { url: null, embed: "https://www.facebook.com/plugins/video.php" }), true).key, "embed");
  // 手機 App 版沒有官方播放器：照舊打開連結。
  assert.equal(mainOf(page({ kind: "facebook", link: "https://facebook.com/x", embed: true }, { url: null, embed: "https://www.facebook.com/plugins/video.php" }), false).key, "link");
  assert.equal(mainOf(page({ kind: "pdf", name: "a.pdf" }), true).label, "打開文件");
  assert.equal(mainOf(page({ kind: "text", name: "a.txt" }), true).label, "看全文");
  assert.match(mainOf(page({ kind: "zip", name: "a.zip" }), true).why ?? "", /下載/);
  assert.match(mainOf(page({ kind: "ganjing", link: null, ref: "g" }, { url: null }), true).why ?? "", /打不開/);
});

test("分頁：永遠四個，用不到的灰色有原因", () => {
  const off = (d: LockerFilePage) => tabsOf(d).filter((t) => t.off).map((t) => t.key);
  assert.deepEqual(off(page({ kind: "video" })), []);
  assert.deepEqual(off(page({ kind: "pdf", name: "a.pdf" })), ["sum"]);
  assert.deepEqual(off(page({ kind: "image" })), ["sum", "words"]);
  assert.deepEqual(off(page({ kind: "image" }, { text: "海報上的字" })), ["sum"]);
  assert.deepEqual(off(page({ kind: "web", link: "https://example.com" }, { url: null })), ["sum", "words"]);
  assert.deepEqual(off(page({ kind: "video" }, { caption: "原本的說明" })), []);
  assert.equal(tabsOf(page({ kind: "ganjing", link: null })).length, 4);
});
test("看不到逐字稿的人：檔案頁沒有那一個分頁", () => {
  assert.deepEqual(tabsOf(page({ kind: "video" }, { words: false })).map((t) => t.key), ["talk", "sum", "info"]);
  assert.deepEqual(tabsOf(page({ kind: "video" })).map((t) => t.key), ["talk", "sum", "words", "info"]);
});
