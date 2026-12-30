/** 後台「全部內容」：清單、篩選、照條件全選；勾很多個一次改，每一張都有舊版本，按一次復原全部回來。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AudienceDoc, LibDone, LibLook, LibPage, LibRow } from "../src/shared.ts";
import { type Client, type World, world as whole } from "./world.ts";

/** 這裡試的是一張一張自己的設定，先都不跟著系列（繼承的在 studio.test.ts）。 */
const world = async (): Promise<World> => {
  const w = await whole();
  w.env.DB.raw.exec("UPDATE courses SET inherit = 0");
  return w;
};

const URL = "/admin/content";
const list = async (me: Client, q = ""): Promise<LibRow[]> => (await me.get<LibPage>(`${URL}${q}`)).body.items;
const ids = async (me: Client, q: string): Promise<string[]> => (await me.get<{ ids: string[] }>(`${URL}/ids${q}`)).body.ids.sort();
/** 送出一次修改；沒輪到的接著送，回加起來的結果。 */
async function change(me: Client, what: object, pick: string[]): Promise<LibDone & { times: number }> {
  const out: LibDone & { times: number } = { done: 0, skip: [], rest: [], undo: [], times: 0 };
  for (let rest = pick; rest.length; out.times++) {
    const r = await me.post<LibDone>(URL, { ...what, ids: rest });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    out.done += r.body.done;
    out.skip.push(...r.body.skip);
    out.undo.unshift(...r.body.undo);
    rest = r.body.rest;
  }
  return out;
}
const undo = async (me: Client, r: LibDone) => {
  for (const u of r.undo) assert.equal((await me.post(`/undo/${u.id}`)).status, 200);
};
/** 會被改到的每一格。 */
const shot = (w: World) => ({
  courses: w.all("SELECT id, status, scope, min_rank, president_ok, series_id, head, cats_json FROM courses ORDER BY id"), brands: w.all("SELECT * FROM course_brands ORDER BY course_id, pos"),
  lessons: w.all("SELECT id, course_id, block_id, pos, title, play_id, is_short, short_manual FROM lessons ORDER BY course_id, pos, id"), audience: w.all("SELECT value_json FROM settings WHERE key = 'audience'"),
});

test("清單：種類、誰能看、狀態、搜尋、照條件全選；中心的人只看得到自己中心的", async () => {
  const w = await world();
  const me = w.as("super");
  const all = await list(me);
  const by = Object.fromEntries(all.map((x) => [x.id, x]));
  assert.deepEqual([by["l:l-s1"]!.kind, by["l:l-new2"]!.kind, by["l:l-n4"]!.kind, by["c:c-class"]!.kind, by["c:c-new"]!.kind], ["short", "audio", "file", "event", "course"]);
  assert.deepEqual([by["c:c-rank"]!.who, by["c:c-invite"]!.who, by["c:c-link"]!.who, by["c:c-draft"]!.who], ["白金以上", "指定邀請", "有連結的會員", "只有編輯的人"]);
  assert.equal(by["c:c-class"]!.sub, "1/10～1/11");
  assert.equal(by["l:l-n1"]!.edit, "/studio/c-night?lesson=l-n1");
  assert.deepEqual(await ids(me, "?who=rank"), ["c:c-rank", "l:l-rank1"]);
  assert.deepEqual(await ids(me, "?state=draft"), ["c:c-draft"]);
  assert.ok((await ids(me, "?kind=course")).includes("c:c-class"), "活動也是課程");
  assert.ok((await ids(me, "?kind=event")).every((x) => x.startsWith("c:")) && !(await ids(me, "?kind=event")).includes("c:c-night"));
  assert.deepEqual(await ids(me, `?kind=video&q=${encodeURIComponent("成功之夜 力量")}`), ["l:l-n2"], "課名和教材名都找得到");
  assert.equal((await ids(me, "")).length, all.length);
  assert.deepEqual((await list(me, "?sort=name")).map((x) => x.title), all.map((x) => x.title).sort((a, b) => a.localeCompare(b, "zh-Hant")));

  const mine = await list(w.as("president"));
  assert.ok(mine.length && mine.every((x) => ["c-class", "c-invite"].some((id) => x.edit.includes(id))), JSON.stringify(mine.map((x) => x.id)));
  assert.equal((await w.as("partner").get(URL)).status, 403);
  w.env.DB.raw.exec("INSERT INTO counts (kind, target_id, views) SELECT 'play', play_id, 7 FROM lessons WHERE id = 'l-n2'");
  assert.equal((await list(me, "?sort=views"))[0]!.n, 7);
});

test("誰能看、上下架：只改課程，影片跟著它的課；每一張留舊版本；復原全部回來", async () => {
  const w = await world();
  const me = w.as("super");
  const before = shot(w);
  const r = await change(me, { do: "who", scope: "members", minRank: "Platinum", presidentOk: true }, ["c:c-night", "c:c-new", "l:l-n1"]);
  assert.deepEqual([r.done, r.skip, r.undo.length], [2, [], 1]);
  assert.deepEqual(w.all("SELECT id, scope, min_rank, president_ok FROM courses WHERE id IN ('c-night', 'c-new') ORDER BY id"), [{ id: "c-new", scope: "members", min_rank: "Platinum", president_ok: 1 }, { id: "c-night", scope: "members", min_rank: "Platinum", president_ok: 1 }]);
  assert.equal(w.all("SELECT 1 FROM course_edits WHERE course_id IN ('c-night', 'c-new') AND note = '改誰能看'").length, 2, "兩張各有一版");
  assert.equal((await change(me, { do: "who", scope: "members" }, ["c:c-night"])).done, 0, "本來就是這樣");
  await undo(me, r);
  assert.deepEqual(shot(w), before);

  const s = await change(me, { do: "state", state: "archived" }, ["c:c-night", "c:c-new"]);
  assert.equal(s.done, 2);
  assert.deepEqual((await ids(me, "?state=archived")).filter((x) => x.startsWith("c:")), ["c:c-new", "c:c-night", "c:c-old"]);
  await undo(me, s);
  assert.deepEqual(shot(w), before);
  assert.equal((await me.post(URL, { do: "state", state: "亂寫", ids: ["c:c-new"] })).status, 400);
});

test("其中一張不能改：跳過那一張並說原因，其他照改", async () => {
  const w = await world();
  const me = w.as("president");
  const no = await change(me, { do: "series", series: "s-night" }, ["c:c-class", "c:c-invite"]);
  assert.deepEqual([no.done, no.skip.map((x) => x.title).sort()], [0, ["幹部培訓（指定邀請）", "示範一中心 領導力課程"]]);
  assert.match(no.skip[0]!.why, /超級管理員/);
  assert.equal((await me.post(URL, { do: "head", head: "amway", ids: ["c:c-class"] })).status, 403);
  // 別的中心的課不會被動到。
  assert.equal((await change(me, { do: "state", state: "draft" }, ["c:c-class", "c:c-free", "c:c-night"])).done, 1);
  assert.deepEqual(w.all("SELECT id FROM courses WHERE status = 'draft' ORDER BY id"), [{ id: "c-class" }, { id: "c-draft" }]);
});

test("標籤：課程的分類、品牌；影片的關鍵字；短影音記號", async () => {
  const w = await world();
  const me = w.as("super");
  const before = shot(w);
  const pick = ["c:c-night", "c:c-good", "l:l-n1", "l:l-n2"];
  const r = await change(me, { do: "tags", add: ["cat:測試分類", "brand:b-food"], drop: [] }, pick);
  assert.equal(r.done, 2, JSON.stringify(r));
  const look = (await me.post<LibLook>(`${URL}/look`, { ids: pick })).body;
  assert.deepEqual([look.courses, look.lessons, look.owner, look.tags.find((t) => t.key === "cat:測試分類")?.n], [2, 2, true, 2]);
  assert.deepEqual((await ids(me, `?cat=${encodeURIComponent("測試分類")}`)).filter((x) => x.startsWith("c:")), ["c:c-good", "c:c-night"]);
  await undo(me, r);
  assert.deepEqual(shot(w), before);

  const words = w.all("SELECT * FROM play_words ORDER BY play_id, word");
  const k = await change(me, { do: "words", add: ["葉黃素"], drop: [] }, pick);
  assert.equal(k.done, 2);
  assert.deepEqual((await me.post<LibLook>(`${URL}/look`, { ids: pick })).body.words.find((t) => t.label === "葉黃素")?.n, 2);
  assert.equal((await change(me, { do: "words", add: [], drop: ["葉黃素"] }, ["l:l-n1"])).done, 1);
  assert.equal(w.all("SELECT 1 FROM play_words WHERE word = '葉黃素'").length, 1);
  await undo(me, k);
  assert.deepEqual(w.all("SELECT play_id, word, src FROM play_words ORDER BY play_id, word"), words.map((x: any) => ({ play_id: x.play_id, word: x.word, src: x.src })));

  const s = await change(me, { do: "short", short: true }, ["l:l-n1", "l:l-n4", "c:c-night"]);
  assert.equal(s.done, 1, "只有影片可以標成短影音，檔案和課程不動");
  assert.equal(w.one<{ is_short: number }>("SELECT is_short FROM lessons WHERE id = 'l-n1'")!.is_short, 1);
});

test("搬到別張卡：從兩張卡一起搬，讚和留言的編號不變；拿掉；復原", async () => {
  const w = await world();
  const me = w.as("super");
  const before = shot(w);
  const r = await change(me, { do: "to", course: "c-good", block: "" }, ["l:l-n1", "l:l-s1", "l:l-g1"]);
  assert.deepEqual([r.done, r.skip], [2, [{ title: "送書到偏鄉", why: "已經在這張卡裡" }]]);
  assert.deepEqual(w.all("SELECT id, play_id FROM lessons WHERE course_id = 'c-good' ORDER BY id"), w.all("SELECT id, play_id FROM lessons WHERE id IN ('l-g1', 'l-n1', 'l-s1') ORDER BY id"));
  assert.equal(w.all("SELECT 1 FROM lessons WHERE course_id = 'c-good'").length, 3);
  await undo(me, r);
  assert.deepEqual(shot(w), before);

  const copy = await change(me, { do: "to", course: "c-good", block: "", copy: true }, ["l:l-n1"]);
  assert.equal(copy.done, 1);
  assert.equal(w.all("SELECT 1 FROM lessons WHERE play_id = (SELECT play_id FROM lessons WHERE id = 'l-n1')").length, 2, "兩張卡都有");
  await undo(me, copy);
  const gone = await change(me, { do: "drop" }, ["l:l-n1", "l:l-s1"]);
  assert.equal(gone.done, 2);
  assert.equal(w.all("SELECT 1 FROM lessons WHERE id IN ('l-n1', 'l-s1')").length, 0);
  await undo(me, gone);
  assert.deepEqual(shot(w), before);
});

test("三種身分：不給看、一定給看、照平常", async () => {
  const w = await world();
  const me = w.as("super");
  const rule = async () => (await me.get<AudienceDoc>("/admin/audience")).body.audience;
  const old = await rule();
  const r = await change(me, { do: "kinds", kinds: { consumer: "hide", outsider: "show" } }, ["c:c-night", "l:l-new1"]);
  assert.equal(r.done, 2);
  const now = await rule();
  assert.ok(["course:c-night", "lesson:l-new1"].every((k) => now.consumer.deny.includes(k) && now.outsider.extra.includes(k)));
  assert.deepEqual(now.partner, old.partner);
  assert.equal((await w.as("consumer").get("/courses/c-night")).body.gate?.see ?? false, false, "消費者看不到了");
  const plain = await change(me, { do: "kinds", kinds: { consumer: "plain", outsider: "plain" } }, ["c:c-night", "l:l-new1"]);
  assert.equal(JSON.stringify(await rule()).includes("lesson:l-new1"), false);
  await undo(me, plain);
  assert.deepEqual(await rule(), now);
  await undo(me, r);
  assert.deepEqual(await rule(), old);
});

test("超過一批（40 張卡）會分批，復原也全部回來", async () => {
  const w = await world();
  const me = w.as("super");
  const add = w.env.DB.raw.prepare("INSERT INTO courses (id, no, kind, head, title, series_id, inherit, created_at, updated_at) VALUES (?, ?, 'list', 'courses', ?, 's-new', 0, '2026-01-01', '2026-01-01')");
  for (let i = 0; i < 90; i++) add.run(`t${i}`, 900 + i, `大量測試 ${i}`);
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  const pick = await ids(me, `?q=${encodeURIComponent("大量測試")}`);
  assert.equal(pick.length, 90);
  const r = await change(me, { do: "who", scope: "hglobal" }, pick);
  assert.deepEqual([r.done, r.times, r.undo.length], [90, 3, 3]);
  // 同一批要新網址的卡，一張一個號碼，不會搶到同一個。
  assert.equal(new Set(w.all<{ name: string }>("SELECT name FROM course_slugs WHERE course_id LIKE 't%' AND moved = 0").map((x) => x.name)).size, 90);
  const s = await change(me, { do: "series", series: "s-good" }, pick.slice(0, 5));
  assert.equal(s.done, 5, JSON.stringify(s.skip));
  assert.equal(new Set(w.all<{ mat_url: string }>("SELECT mat_url FROM courses WHERE series_id = 's-good'").map((x) => x.mat_url)).size, 6);
  await undo(me, s);
  await undo(me, r);
  assert.equal(w.all("SELECT 1 FROM courses WHERE id LIKE 't%' AND scope = 'all'").length, 90);
});
