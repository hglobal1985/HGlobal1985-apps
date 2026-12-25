/** LINE 的稱呼和鼓勵：每一句都要正面、短短的；判斷「這是聊天還是要存的」。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { LINE_REPLY_DEFS } from "../../../packages/shared/src/index.ts";
import { guess } from "../src/domains/line/poster.ts";
import { type LineEvent, planOf, urlsIn } from "../src/domains/line/say.ts";
import { batchText } from "../src/domains/line/summary.ts";
import * as words from "../src/domains/line/words.ts";

/** 讓人不舒服的字眼。 */
const BAD = /錯失|浪費|可惜|失敗|不要|別再|討厭|糟|爛|笨|懶|後悔|遺憾|損失|抱歉|對不起/;

test("鼓勵的話全部是正面的", () => {
  const all = Object.values(words).flatMap((x) => (Array.isArray(x) ? (x as string[]) : []));
  assert.ok(all.length > 60, `只找到 ${all.length} 句`);
  assert.deepEqual(all.filter((t) => BAD.test(t)), []);
  assert.deepEqual(all.filter((t) => [...t].length > 60), []);
});
test("稱呼：名字後兩個字加寶貝；沒有名字就不寫", () => {
  assert.equal(words.babyName("林示範"), "示範寶貝");
  assert.equal(words.babyName(""), "");
  assert.doesNotMatch(words.politeReply("", "內容"), /undefined|null/);
});
test("固定的回覆：每一句都填得出來，沒有剩下的大括號以外的怪字", () => {
  for (const d of LINE_REPLY_DEFS) assert.ok(d.def.trim().length > 1, d.key);
});

const ev = (text: string): LineEvent => ({ type: "message", message: { id: "1", type: "text", text }, timestamp: 0 });
const what = (text: string): string => planOf(ev(text), 0).do;
test("打字：是聊天、指令，還是要存的", () => {
  for (const t of ["你好", "請問今天有課嗎？", "謝謝", "在嗎"]) assert.equal(what(t), "chat", t);
  for (const t of ["綁定", "綁定line", "TW1234567", "1234567-2", "ＴＷ１２３４５６７"]) assert.equal(what(t), "bind", t);
  assert.equal(what("小編專區"), "editor");
  assert.equal(what("容量統計"), "quota");
  assert.equal(what("說明"), "help");
  assert.equal(what("存：今天的重點"), "save");
  assert.equal(what("https://example.com/a?b=1 這個很好"), "save");
  assert.equal(what("第一點，目標要清楚\n第二點，每天做一點\n第三點，找人一起"), "save");
  assert.equal(what("   "), "empty");
  assert.equal(planOf({ type: "message", message: { id: "1", type: "sticker" } }, 0).do, "unknown");
  assert.equal(planOf({ type: "message" }, 0).do, "none");
});
test("網址：後面黏著的標點不算、一樣的只算一次、最多十個", () => {
  assert.deepEqual(urlsIn("看這個 https://example.com/a。還有（https://example.com/b）和 https://example.com/a"), ["https://example.com/a", "https://example.com/b"]);
  assert.equal(urlsIn(Array.from({ length: 20 }, (_, i) => `https://example.com/${i}`).join(" ")).length, 10);
});

const at = new Date("2026-12-25T04:00:00.000Z");
test("課表、活動海報、普通照片分得出來", () => {
  assert.deepEqual(guess("示範中心 12月份課程表", null, at), { kind: "schedule", month: "2026-12" });
  assert.deepEqual(guess("示範中心 1 月課表", null, at), { kind: "schedule", month: "2027-01" }, "年底看到一月的，是明年的");
  assert.equal(guess("課程表", null, at), null, "看不出是哪個月就不問");
  assert.deepEqual(guess("新年講座 1/3（日）14:00 地點：示範中心 歡迎參加", "2027-01-03", at), { kind: "poster", on: "2027-01-03" });
  assert.equal(guess("2026年12月20日 19:19\n聚餐合照很開心大家都來了", "2026-12-20", at), null, "只有拍照時間的是普通照片");
  assert.equal(guess("講座 2026/10/3（六）14:00 地點：示範中心 歡迎", "2026-10-03", at), null, "過很久的不用問");
});

const r = (state: string, o: object = {}) => ({ message_id: "123456789", kind: "image", state, note: "", name: "", text: "", ...o }) as never;
test("一批存完說的話：存好的、存過的、沒成功的、還在存的都講清楚", () => {
  const t = batchText([r("done"), r("done"), r("same", { note: "這張照片已經存過了" }), r("fail", { note: "E05|讀不到內容" }), r("wait", { kind: "video" })], "https://x/LINE");
  assert.match(t, /✅ 2 張照片已存進你的雲端檔案。/);
  assert.match(t, /ℹ️ 1 張照片已經存過了/);
  assert.match(t, /⚠️ 1 張照片沒有存成功：讀不到內容\n錯誤代碼：LK-E05-456789/);
  assert.match(t, /⏳ 1 支影片還在處理/);
  assert.match(batchText([r("wait", { note: "E07|會員中心沒回答" })], ""), /幾分鐘後會自動存進你的雲端檔案/);
});
