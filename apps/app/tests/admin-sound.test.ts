/** 「YouTube 聲音」和「逐字稿」兩頁的說法：還要多久、為什麼停、次數用完不可以看起來像壞掉。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { YT_WAYS, type YtPull, type YtWayState } from "../../../packages/shared/src/speech.ts";
import { idleText, keptText, missText, nowText, paceText, spanText, waySay } from "../src/features/admin/yt-audio/say.ts";

const pull = (o: Partial<YtPull> = {}): YtPull => ({ have: 199, all: 1041, now: null, left: 4, perDay: 5, days: 169, held: "", later: 0, bad: 0, ...o });
const way = (o: Partial<YtWayState> = {}): YtWayState => ({ way: "gapi", on: true, today: 3, dayCap: 10, month: 40, monthCap: 150, restUntil: "", why: "", missing: "", ...o });

test("還要多久：說得出幾天、幾個星期、幾個月", () => {
  assert.deepEqual([1, 9, 20, 59, 75, 169, 365, 560].map(spanText), ["1 天", "9 天", "3 個星期", "8 個星期", "2 個月半", "5 個月半", "1 年", "1 年半"].map((x) => x.replace(/(\d+) 個月半/, "$1 個半月")));
});
test("進度：正在拿哪一支、停下來的原因、全部拿完了", () => {
  assert.equal(paceText(pull()), "今天還能拿 4 次；照現在的次數一天大約 5 支，全部拿完大約還要 5 個半月");
  assert.equal(paceText(pull({ left: null, days: 0 })), "");
  assert.equal(paceText(pull({ have: 1000, bad: 41 })), "", "剩下的都拿不到，就不說還要多久");
  assert.equal(nowText(pull({ now: { title: "示範課", stage: "下載聲音檔" }, held: "關著" })), "正在拿「示範課」：下載聲音檔");
  assert.equal(nowText(pull({ held: "今天的次數用完了" })), "今天的次數用完了");
  assert.match(nowText(pull()), /自動接著拿/);
  assert.match(nowText(pull({ have: 1041 })), /都有聲音了/);
  assert.equal(missText(pull({ later: 2, bad: 3 })), "2 支剛剛沒拿到，時間到會自己再試；3 支試了幾次都拿不到，要你看一下");
});
test("一款服務：次數用完是正常的，只有金鑰的事才寫「要處理」", () => {
  assert.deepEqual(waySay(way()), { tone: "success", label: "可以用", note: "今天用了 3 次，上限 10；這個月用了 40 次，上限 150" });
  const full = waySay(way({ today: 12, restUntil: "2026-12-27T16:00:00.000Z", why: "今天的次數用完了" }));
  assert.deepEqual([full.tone, full.label], ["muted", "今天用完了"]);
  assert.match(full.note, /今天的 10 次用完了；.*12 月 28 日 00:00 自動恢復/);
  assert.equal(waySay(way({ way: "mp36", month: 312, dayCap: 0, monthCap: 300, restUntil: "2026-12-31T16:00:00.000Z", why: "免費的次數用完了" })).label, "這個月用完了");
  assert.match(waySay(way({ month: 2, dayCap: 0, restUntil: "2026-12-31T16:00:00.000Z", why: "免費的次數用完了" })).note, /^對方說免費的用完了（這裡算到 2 次）；/);
  assert.equal(waySay(way({ restUntil: "2026-12-27T16:00:00.000Z", why: "金鑰無效，或還沒訂閱這款服務" })).tone, "danger");
  assert.equal(waySay(way({ restUntil: "2026-12-27T16:00:00.000Z", why: "對方的服務連續三次有問題" })).tone, "warning");
  assert.equal(waySay(way({ missing: "還沒設定金鑰" })).tone, "danger");
  assert.equal(idleText(way({ way: "mp36", month: 0 })), YT_WAYS.mp36);
});
test("存了多大、一個月多少錢：用網站本來的價目", () => {
  const gb = 1024 ** 3;
  assert.equal(keptText({ n: 0, bytes: 0, allBytes: 0 }), "還沒有存過。");
  assert.match(keptText({ n: 199, bytes: 7.1 * gb, allBytes: 37.1 * gb }), /^現在一個月約 \d+ 元；全部拿完大約 37\.1 GB，一個月約 \d+ 元。$/);
});
