/** 斷線後再送一次、連按兩次：其實第一次已經存好了，第二次還是同一筆，不會變成兩筆、也不會再通知一次。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type CommentRow, type Published, type Speech, type SpeechFixed, type StudioDoc, blankDoc, blankLesson, diff, studioId } from "../../../packages/shared/src/index.ts";
import { start as chatWorld } from "./chat-world.ts";
import { mp3, speechWorld } from "./speech-world.ts";
import { type World, world } from "./world.ts";

const count = (w: World, sql: string): number => w.one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${sql}`).n;

test("新的一張卡：發布到一半斷線、再按一次，還是同一張；後來又改過的不會被蓋掉", async () => {
  const w = await world();
  const me = w.as("sound");
  const from = count(w, "courses");
  const blank = blankDoc();
  const lesson = blankLesson(studioId("l"), { title: "第一支" });
  const card = (title: string, first?: string): StudioDoc => ({ ...blank, course: { ...blank.course, title }, ...(first ? { lessons: { [lesson.id]: { ...lesson, title: first } }, order: [lesson.id] } : {}) });
  const send = (doc: StudioDoc, id?: string, who = me) => who.post<Published & { error?: { code: string } }>("/studio/courses", { edits: diff(blank, doc), keep: [], id });

  // 沒有教材的卡（報名課程）：靠前台先取好的編號認
  const tag = studioId("c");
  const a = await send(card("五月的課"), tag);
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const again = await send(card("五月的課"), tag);
  assert.deepEqual([again.status, again.body.course.id, again.body.course.ver, again.body.undo], [200, a.body.course.id, 1, null], "一模一樣：什麼都不用做");
  assert.deepEqual(again.body.course.doc, a.body.course.doc, "第一次自動補上的（主辦…）還在");
  assert.equal(count(w, "courses"), from + 1);

  // 有教材的卡：重新整理過網頁、編號換了，看教材的編號也認得；中間又改的字照樣存進去
  const b = await send(card("六月的課", "第一支"), studioId("c"));
  const more = await send(card("六月的課（改）", "第一支（改）"), studioId("c"));
  assert.deepEqual([more.status, more.body.course.id, more.body.course.doc.course.title, more.body.course.doc.lessons[lesson.id]!.title], [200, b.body.course.id, "六月的課（改）", "第一支（改）"]);
  assert.equal(count(w, "courses"), from + 2);
  assert.equal(count(w, `jobs WHERE payload_json LIKE '%${b.body.course.id}%' AND kind LIKE 'studio.%'`), 1, "有新課只通知一次");

  // 後來又有人改過：不蓋掉，請他去改那一張；別人拿到一樣的編號也動不到
  assert.deepEqual([(await send(card("六月的課", "第一支"), studioId("c"))).body.error?.code, (await send(card("別人的課"), tag, w.as("super"))).body.error?.code], ["made", "made"]);
  assert.equal(w.one("SELECT title FROM courses WHERE id = ?", a.body.course.id).title, "五月的課");

  // 同一瞬間送兩次：也只會有一張
  const id = studioId("c");
  const both = await Promise.all([send(card("七月的課"), id), send(card("七月的課"), id)]);
  assert.ok(both.some((r) => r.status === 200) && both.every((r) => r.status === 200 || r.body.error?.code === "made"), JSON.stringify(both.map((r) => r.status)));
  assert.equal(count(w, "courses"), from + 3);
});

test("留言：斷線後再送一次只有一則、只通知一次；別的時間點、別的話、回覆照樣各算各的", async () => {
  const w = await world();
  const send = (who: string, more: object = {}) => w.as(who).post<{ row: CommentRow; n: number }>("/comments", { kind: "play", id: "l-n1", lesson: "l-n1", body: "謝謝分享", sec: 10, ...more });
  const a = await send("newbie");
  await w.drain(true);
  const told = count(w, "notices");
  const again = await send("newbie");
  await w.drain(true);
  assert.deepEqual([again.status, again.body.row.id, again.body.n], [200, a.body.row.id, a.body.n]);
  assert.deepEqual([count(w, "comments WHERE member_id = 'newbie'"), count(w, "notices")], [1, told]);
  const ids = [a, await send("newbie", { sec: 95 }), await send("newbie", { body: "收穫很多" }), await send("newbie", { parent: a.body.row.id }), await send("partner")].map((r) => r.body.row.id);
  assert.equal(new Set(ids).size, 5, "這些都是不同的留言");
});

test("幫忙改逐字稿：同一句再送一次，等審核的還是一筆", async () => {
  const w = await speechWorld();
  const f = await w.add("partner", "錄音.mp3", { level: "public" }, mp3(120));
  const to = `/speech/file/${f.id}`;
  await w.as("partner").post(`${to}/start`);
  await w.settle();
  await w.as("super").put("/admin/speech-readers/newbie");
  const [from, end, before, part] = (await w.as("partner").get<Speech>(to)).body.lines[0]!;
  const fix = (after: string) => w.as("newbie").put<SpeechFixed>(`${to}/text`, { part, from, to: end, before, after });
  for (const text of ["這是改過的一句。", "這是改過的一句。", "這是另一種改法。"]) assert.equal((await fix(text)).body.how, "sent");
  assert.equal(count(w as unknown as World, "transcript_fixes WHERE state = 'wait'"), 2);
});

test("分享給好幾位：斷線後再按一次，每個人還是只收到一份；改了附的話、另外再分享一次的照樣送", async () => {
  const w = await chatWorld();
  const send = async (to: string[], tag: string, more: object = {}) => {
    const r = await w.as("partner").post("/chat/share", { to, items: [{ text: "這堂課很棒" }], note: "給你參考", tag, ...more });
    await w.drain(true);
    return r.body;
  };
  const got = async (who: string): Promise<number> => (await w.as(who).get(`/chat/${await w.open(who, "partner")}`)).body.last;
  assert.deepEqual(await send(["partner2"], "one"), { sent: 1, later: false });
  assert.deepEqual(await send(["partner2", "newbie"], "one"), { sent: 2, later: false }, "再按一次時多勾了一位");
  assert.deepEqual([await got("partner2"), await got("newbie")], [2, 2]);
  await send(["partner2"], "one", { note: "換一句話" });
  await send(["partner2"], "two");
  assert.equal(await got("partner2"), 6);
  // 人多、在背景送的也一樣
  const items = Array.from({ length: 20 }, (_, i) => ({ text: `第 ${i + 1} 段` }));
  for (let i = 0; i < 2; i++) assert.deepEqual(await send(["partner2", "newbie", "president"], "many", { items, note: "" }), { sent: 3, later: true });
  assert.deepEqual([await got("partner2"), await got("newbie"), await got("president")], [26, 22, 20]);
});
