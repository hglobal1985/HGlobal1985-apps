/** 搜尋：字面、分享者全名、同音、打錯字、關聯詞、沒權限的寫原因、私密的不列；大家在找什麼。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FoundKind, type SearchDeep, type SearchMore, type SearchPage, cleanSearch, dropFillers, wordsOf } from "../src/shared.ts";
import { dayForms } from "../src/domains/find/docs.ts";
import { near, soundsOf } from "../src/domains/find/sound.ts";
import { type World, world } from "./world.ts";

const enc = encodeURIComponent;
const ask = async (w: World, q: string, who: Parameters<World["as"]>[0] = "partner", more = "") => (await w.as(who).get<SearchPage>(`/search?q=${enc(q)}${more}`)).body;
const ids = (p: SearchPage, kind: FoundKind) => p.groups.find((g) => g.kind === kind)?.items.map((x) => x.id) ?? [];

test("字面：名稱、日期、口頭語、檔名都找得到；空的不找", async () => {
  const w = await world();
  const p = await ask(w, "幫我找 團隊的力量 的影片");
  assert.equal(p.q, "團隊的力量");
  assert.equal(p.how, "exact");
  assert.equal(ids(p, "lesson")[0], "l-n2");
  assert.ok(ids(await ask(w, "11/7"), "lesson").includes("l-n3"));
  assert.equal((await ask(w, "十一月講義")).groups.find((g) => g.kind === "file")?.items[0]!.title, "十一月講義.pdf");
  assert.deepEqual((await ask(w, "  。 ")).groups, []);
  assert.ok((await ask(w, "成功")).terms.includes("成功之夜 2026"));
});

test("剛好是分享者全名：只列他的教材，主講排最前", async () => {
  const w = await world();
  const p = await ask(w, "林示範");
  assert.ok(p.person);
  const lessons = ids(p, "lesson");
  assert.ok(lessons.includes("l-n1"));
  const his = w.all<{ lesson_id: string }>("SELECT DISTINCT lesson_id FROM lesson_people WHERE person_id = 'p1'").map((r) => r.lesson_id);
  assert.ok(lessons.every((id) => his.includes(id)));
});

test("同音、打錯字、每個字都有、關聯詞", async () => {
  const w = await world();
  assert.deepEqual([(await ask(w, "尖持的理由")).how, ids(await ask(w, "尖持的理由"), "lesson")[0]], ["near", "l-n3"]);
  assert.equal(ids(await ask(w, "堅持理由"), "lesson")[0], "l-n3");
  await w.as("super").put("/admin/search-words", { groups: [["保健食品", "營養品", "健康"], ["只有一個"]] });
  assert.deepEqual((await w.as("super").get("/admin/search-words")).body, { groups: [["保健食品", "營養品", "健康"]] });
  assert.ok(ids(await ask(w, "保健食品", "super"), "course").includes("c-brand"));
  // 關聯詞打成同音的錯字也認得
  assert.ok(ids(await ask(w, "寶建食品", "super"), "course").includes("c-brand"));
  assert.equal((await w.as("partner").put("/admin/search-words", { groups: [] })).status, 403);
  const none = await ask(w, "zzzz");
  assert.deepEqual([none.how, none.groups], ["none", []]);
});

test("沒權限的列出來並寫原因；草稿、私密、下架的不列；後台可以改成不列", async () => {
  const w = await world();
  const hit = (await ask(w, "白金研討", "newbie")).groups.find((g) => g.kind === "lesson")!.items[0]!;
  assert.equal(hit.id, "l-rank1");
  assert.equal(hit.gate?.open, false);
  assert.ok(hit.gate!.text);
  for (const q of ["還沒上架", "內部討論", "已下架的舊課"]) assert.equal((await ask(w, q)).groups.some((g) => g.items.some((x) => ["c-draft", "l-k1", "c-old", "c-link"].includes(x.id))), false, q);
  assert.equal((await ask(w, "示範一中心", "consumer")).groups.some((g) => g.kind === "center"), false);
  assert.equal(ids(await ask(w, "示範一中心"), "center")[0], "u1");
  await w.as("super").put("/admin/settings/search", { change: { ...cleanSearch(null), showLocked: false } });
  w.env.MEMORY!.versionsAt = 0;
  await ask(w, "白金研討", "newbie");
  await w.drain();
  assert.equal(ids(await ask(w, "白金研討", "newbie"), "lesson").includes("l-rank1"), false);
});

test("大家在找什麼：停下來看的那一次才記，不記是誰；找不到的另外列", async () => {
  const w = await world();
  await ask(w, "團隊");
  const deep = async (q: string, n: number, who: "partner" | "guest") => (await w.as(who).get<SearchDeep>(`/search/deep?q=${enc(q)}&n=${n}`)).body;
  assert.deepEqual(await deep("團隊", 3, "partner"), { near: [], lines: [] });
  await deep("團隊", 0, "guest");
  await deep("完全沒有這種東西", 0, "guest");
  await w.drain();
  const log = (await w.as("super").get<{ top: { q: string; n: number }[]; missing: { q: string }[] }>("/admin/search-log")).body;
  assert.equal(log.top.find((x) => x.q === "團隊")?.n, 2);
  assert.equal(log.missing.length, 1);
});

test("只看一種時一頁一頁拿", async () => {
  const w = await world();
  const more = async (after = "") => (await w.as("partner").get<SearchMore>(`/search/more?q=${enc("一分鐘")}&kind=lesson${after}`)).body;
  const all = await more();
  assert.equal(all.items.length, all.total);
  assert.equal(all.next, null);
  assert.equal((await more("&after=2")).items.length, all.total - 2);
  assert.equal((await w.as("partner").get("/search/more?q=a&kind=xx")).status, 400);
});

test("讀音和整理文字的小工具", () => {
  assert.ok(near(soundsOf("益之源淨水器"), soundsOf("一支援"), 0));
  assert.ok(!near(soundsOf("團隊"), soundsOf("淨水"), 0));
  assert.ok(near("堅持的理由", [..."堅持理由"], 1));
  assert.equal(dropFillers("請問有沒有睡眠的課程"), "睡眠");
  assert.deepEqual(wordsOf("線上，白金 溝通"), ["線上", "白金", "溝通"]);
  assert.ok(dayForms("2026-11-03").includes("11/3"));
});
