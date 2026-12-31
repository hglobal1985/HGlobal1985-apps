/** 誰可以下載檔案（gate-download.ts）、每一門課自己的三種身分（gate.ts 的 pointKinds、kindStates）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { DOWNLOAD_FIRST, type DownloadWho, downloadLabel, downloadPicks, downloadRule, gateDownload, gateLook, isDownloadWho, LOOK_ALL, lookLabel, lookRule } from "../src/gate-download.ts";
import { pointKinds } from "../src/gate.ts";
import { SETTINGS } from "../src/index.ts";

const RANKS = [{ code: "Silver", name: "銀章", level: 5 }, { code: "Platinum", name: "白金", level: 10 }, { code: "Ruby", name: "紅寶石", level: 12 }];
const who = (x: object = {}) => ({ kind: "partner", rankLevel: 5, rankName: "銀章", roles: [], founder: false, ...x }) as unknown as NonNullable<Parameters<typeof gateDownload>[0]>;
const rule = (own: DownloadWho, enrolled = false) => downloadRule(own, DOWNLOAD_FIRST, RANKS, enrolled);

test("沒有另外設的照全站預設：白金以上；差一級的說明他現在的獎銜", () => {
  assert.equal(downloadLabel(rule("")), "白金以上");
  assert.equal(gateDownload(who({ rankLevel: 10 }), rule(""), {}).open, true);
  const no = gateDownload(who(), rule(""), {}, "這門課的附件");
  assert.deepEqual([no.open, no.why, no.title], [false, "rank", "這門課的附件，白金以上才能下載"]);
  assert.equal(no.note, "你現在的獎銜是銀章。不下載也可以直接在這裡打開來看。");
  assert.match(gateDownload(who({ rankLevel: 0, rankName: null }), rule(""), {}).note, /還沒有獎銜/);
});
test("每一門課可以自己改：沒登入的也可以、登入的、寰宇夥伴、別的獎銜、不開放", () => {
  assert.equal(gateDownload(null, rule("guest"), {}).open, true);
  assert.equal(gateDownload(null, rule("member"), {}).why, "login");
  assert.equal(gateDownload(who({ kind: "outsider", rankLevel: 0 }), rule("member"), {}).open, true);
  assert.equal(gateDownload(who({ kind: "consumer" }), rule("partner"), {}).why, "partner");
  assert.equal(gateDownload(who({ rankLevel: 10 }), rule("rank:Ruby"), {}).open, false);
  assert.equal(gateDownload(who({ rankLevel: 99 }), rule("none"), {}).why, "none");
  assert.equal(gateDownload(who({ rankLevel: 99 }), rule("rank:已經沒有的"), {}).open, false, "找不到的獎銜寧可擋住");
});
test("報名通過的人要那一門課打開才可以；管理的人一律可以；不知道他是誰的時候不說他資格不夠", () => {
  assert.equal(gateDownload(who(), rule(""), { enrolled: true }).open, false);
  assert.equal(gateDownload(who(), rule("", true), { enrolled: true }).open, true);
  assert.equal(gateDownload(who(), rule("none"), { manages: true }).open, true);
  assert.equal(gateDownload(who({ unsure: true }), rule(""), {}).why, "busy");
});
test("選單、存進來的字、全站預設都照同一份", () => {
  assert.deepEqual(downloadPicks(RANKS).map((x) => x.key), ["guest", "member", "partner", "rank:Silver", "rank:Platinum", "rank:Ruby", "none"]);
  assert.ok(downloadPicks(RANKS).every((x) => isDownloadWho(x.key)));
  assert.ok(!isDownloadWho("rank:") && !isDownloadWho("everyone") && !isDownloadWho(null));
  assert.equal(SETTINGS.downloads.clean({ who: "亂寫" }).who, DOWNLOAD_FIRST);
  assert.equal(SETTINGS.downloads.clean({ who: "member", dailyCount: 5 }).who, "member");
});
test("三種身分：在課程裡改的和後台是同一份；改回平常就不留紀錄", () => {
  const a = SETTINGS.audience.clean(undefined);
  const key = "course:88";
  const shut = pointKinds(a, [key], { consumer: "hide", partner: "show" });
  assert.ok(shut.consumer.deny.includes(key) && shut.partner.extra.includes(key));
  assert.deepEqual(shut.outsider, a.outsider, "沒說到的身分不動");
  const back = pointKinds(pointKinds(shut, [key], { consumer: "show" }), [key], { consumer: "plain", partner: "plain" });
  assert.deepEqual(back, a);
});
test("預覽和下載分開：預覽平常看得到課就可以；單一檔案設的先算；能下載的一定能預覽", () => {
  const no = gateDownload(who(), rule(""), {});
  const look = (own: DownloadWho, course: DownloadWho = "") => lookRule(own, course, RANKS);
  assert.equal(lookLabel(look("")), LOOK_ALL);
  assert.equal(gateLook(null, look(""), {}, no).open, true, "沒有設的，沒登入也看得到課就能看");
  assert.equal(gateLook(who(), look("", "rank:Platinum"), {}, no).why, "rank", "照課程的");
  assert.equal(gateLook(who(), look("member", "rank:Platinum"), {}, no).open, true, "檔案自己的先算");
  assert.equal(gateLook(who({ rankLevel: 10 }), look("none"), {}, gateDownload(who({ rankLevel: 10 }), rule(""), {})).open, true);
  assert.equal(gateLook(who(), look("none"), {}, no).open, false);
});
