import assert from "node:assert/strict";
import { test } from "node:test";
import { changedWindow, parseTrTerms } from "../src/contract/tr-edits.ts";
import { clearGlossaryCache, listGlossary, saveGlossary } from "../src/core/glossary.ts";
import { transcriptOf } from "../src/core/locker-transcribe.ts";
import { analyzeEdit, applyPara, decideEdit, editOf, listEdits, recordEdit } from "../src/core/tr-edits.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

function setup(reply: string | (() => never)) {
  clearGlossaryCache();
  const db = createTestDb();
  const asked: string[] = [];
  const env = { DB: db, AI: { run: async (_m: string, o: { messages: { content: string }[] }) => (asked.push(o.messages[1]!.content), typeof reply === "function" ? reply() : { response: reply }) } } as unknown as Env;
  return { db, env, asked };
}
async function seed(db: ReturnType<typeof createTestDb>) {
  await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, created_by) VALUES ('f1', 'u1', 'video', '分享會.mp4', 'k/f1', 'video/mp4', 10, 'u1')").run();
  await db.prepare("INSERT INTO locker_transcripts (item_id, owner_sub, member_sub, enabled, status, parts_total) VALUES ('f1', 'u1', 'u1', 1, 'done', 1)").run();
  await db.prepare("INSERT INTO locker_transcript_parts (item_id, part, text, raw, minutes) VALUES ('f1', 0, '今天介紹牛翠萊的產品。\n王立凱老師說要多喝水。', '', 1)").run();
}

test("只留有改到的地方（前後一樣的去掉，各留一點上下文）；完全沒改＝空的", () => {
  const long = "一".repeat(200);
  const w = changedWindow(`${long}今天介紹牛翠萊的產品${long}`, `${long}今天介紹紐崔萊的產品${long}`, 4);
  assert.equal(w.before, "今天介紹牛翠萊的產品");
  assert.equal(w.after, "今天介紹紐崔萊的產品");
  assert.deepEqual(changedWindow("一樣", "一樣"), { before: "", after: "" });
});

test("讀 AI 回覆：對不上真正改動的、太短的、修改後還留著的錯字都不收", () => {
  const before = "今天介紹牛翠萊，王立凱說在試試看，在來一次";
  const after = "今天介紹紐崔萊，王儷凱說再試試看，再來一次。在家也可以";
  const got = parseTrTerms(
    `好的：[{"wrong":"牛翠萊","right":"紐崔萊","kind":"brand"},{"wrong":"王立凱","right":"王儷凱","kind":"person"},{"wrong":"在","right":"再","kind":"other"},{"wrong":"安麗","right":"安利","kind":"brand"},{"wrong":"在來","right":"再來","kind":"zzz"}]`,
    before,
    after,
  );
  assert.deepEqual(got, [
    { wrong: "牛翠萊", right: "紐崔萊", kind: "brand" },
    { wrong: "王立凱", right: "王儷凱", kind: "person" },
    { wrong: "在來", right: "再來", kind: "other" },
  ]);
  assert.deepEqual(parseTrTerms("沒有", before, after), []);
  assert.deepEqual(parseTrTerms(`[{"wrong":"紐崔","right":"紐崔萊","kind":"brand"}]`, "紐崔很好", "紐崔萊很好"), [{ wrong: "紐崔", right: "紐崔萊", kind: "brand" }], "包含關係（紐崔→紐崔萊）要收");
});

test("杜杜龍自己改：AI 找到的詞自動進詞庫；已經有的標準寫法只加錯字、原本的設定不動", async () => {
  const { db, env, asked } = setup(`[{"wrong":"牛翠萊","right":"紐崔萊","kind":"brand"},{"wrong":"王立凱","right":"王儷凱","kind":"person"}]`);
  await seed(db);
  await saveGlossary(db, "", { term: "紐崔萊", kind: "product", aliases: ["紐翠萊"], hint: true, note: "手動加的" }, "boss");
  const id = await recordEdit(db, { itemId: "f1", part: 0, kind: "auto", before: "今天介紹牛翠萊的產品。\n王立凱老師說要多喝水。", after: "今天介紹紐崔萊的產品。\n王儷凱老師說要多喝水。", by: "boss", byName: "杜杜龍" });
  await analyzeEdit(env, db, id);
  await analyzeEdit(env, db, id); // 重複叫不會再分析一次
  assert.equal(asked.length, 1);
  assert.ok(asked[0]!.includes("牛翠萊") && asked[0]!.includes("王儷凱"));
  const e = (await editOf(db, id))!;
  assert.equal(e.status, "auto");
  assert.equal(e.added.length, 2);
  const g = await listGlossary(db, true);
  const a = g.find((x) => x.term === "紐崔萊")!;
  assert.deepEqual(a.aliases, ["紐翠萊", "牛翠萊"]);
  assert.equal(a.kind, "product");
  assert.equal(a.hint, true);
  assert.equal(a.note, "手動加的");
  const b = g.find((x) => x.term === "王儷凱")!;
  assert.deepEqual(b.aliases, ["王立凱"]);
  assert.equal(b.hint, false, "自動加入的不勾提示 AI");
  // 自動進詞庫的紀錄出現在「已處理」
  assert.equal((await listEdits(db, "done")).edits.length, 1);
  assert.equal((await listEdits(db, "pending")).edits.length, 0);
});

test("會員幫忙改：不會馬上生效；杜杜龍採用才換上文字、勾選的詞才進詞庫，並通知那位會員", async () => {
  const { db, env } = setup(`[{"wrong":"王立凱","right":"王儷凱","kind":"person"}]`);
  await seed(db);
  const id = await recordEdit(db, { itemId: "f1", part: 0, kind: "member", before: "王立凱老師說要多喝水。", after: "王儷凱老師說要多喝水。", by: "m1", byName: "小明" });
  await analyzeEdit(env, db, id);
  assert.ok((await transcriptOf(db, "f1"))!.text.includes("王立凱"), "還沒審核，逐字稿不變");
  assert.equal((await listGlossary(db, true)).length, 0, "還沒審核，詞庫不變");
  const list = await listEdits(db, "pending");
  assert.equal(list.pending, 1);
  assert.equal(list.edits[0]!.itemName, "分享會.mp4");
  assert.deepEqual(list.edits[0]!.terms, [{ wrong: "王立凱", right: "王儷凱", kind: "person" }]);
  const done = await decideEdit(db, id, "boss", { ok: true, text: true, terms: list.edits[0]!.terms });
  assert.equal(done.status, "approved");
  assert.equal((await transcriptOf(db, "f1"))!.text, "今天介紹牛翠萊的產品。\n王儷凱老師說要多喝水。");
  assert.deepEqual((await listGlossary(db, true)).map((x) => x.term), ["王儷凱"]);
  assert.ok(await db.prepare("SELECT 1 AS x FROM notifications WHERE recipient_sub = 'm1' AND link = '/f/f1'").first());
  await assert.rejects(decideEdit(db, id, "boss", { ok: true, text: true, terms: [] }), /已經處理過/);
});

test("會員建議的那一段後來被改過：文字不能直接換，可以只加詞庫；不採用＝什麼都不變", async () => {
  const { db, env } = setup(`[]`);
  await seed(db);
  const id = await recordEdit(db, { itemId: "f1", part: 0, kind: "member", before: "王立凱老師說要多喝水。", after: "王儷凱老師說要多喝水。", by: "m1", byName: "小明" });
  await analyzeEdit(env, db, id);
  assert.ok(await applyPara(db, "f1", 0, "王立凱老師說要多喝水。", "王老師說要多喝水。"));
  await assert.rejects(decideEdit(db, id, "boss", { ok: true, text: true, terms: [] }), /已經被改過/);
  const only = await decideEdit(db, id, "boss", { ok: true, text: false, terms: [{ wrong: "王立凱", right: "王儷凱", kind: "person" }] });
  assert.equal(only.added.length, 1);
  assert.ok((await transcriptOf(db, "f1"))!.text.includes("王老師說"));
  const id2 = await recordEdit(db, { itemId: "f1", part: 0, kind: "member", before: "今天介紹牛翠萊的產品。", after: "亂改", by: "m1", byName: "小明" });
  assert.equal((await decideEdit(db, id2, "boss", { ok: false, text: true, terms: [] })).status, "rejected");
  assert.ok((await transcriptOf(db, "f1"))!.text.includes("今天介紹牛翠萊的產品。"));
});

test("上傳者改自己的：AI 沒找到詞就不留紀錄；AI 失敗＝標記起來可以再試", async () => {
  const a = setup(`[]`);
  await seed(a.db);
  const id = await recordEdit(a.db, { itemId: "f1", part: 0, kind: "owner", before: "今天介紹牛翠萊的產品，", after: "今天介紹牛翠萊的產品。", by: "u1", byName: "上傳者" });
  await analyzeEdit(a.env, a.db, id);
  assert.equal(await editOf(a.db, id), null);
  const b = setup(() => {
    throw new Error("AI 壞了");
  });
  await seed(b.db);
  const id2 = await recordEdit(b.db, { itemId: "f1", part: 0, kind: "member", before: "王立凱老師", after: "王儷凱老師", by: "m1", byName: "小明" });
  await analyzeEdit(b.env, b.db, id2);
  assert.equal((await editOf(b.db, id2))!.ai, "fail");
  assert.equal((await listEdits(b.db, "pending")).edits.length, 1, "AI 失敗的會員建議照樣可以審核");
});
