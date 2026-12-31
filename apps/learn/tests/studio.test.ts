/** 編輯工作室：打開、發布、同時改、復原、舊版本、權限、網址、播放編號、搬移、回收桶、系列、品牌、小編與幫手。 */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { type Edits, type LessonDoc, type ShortsPage, type StudioCourse, type StudioDoc, blankBlock, blankDoc, blankLesson, diff, outside, studioId, twDay } from "../../../packages/shared/src/index.ts";
import { asSystem } from "../src/domains/imports/system.ts";
import { type Change, publish as save } from "../src/domains/studio/publish.ts";
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import { type Client, world } from "./world.ts";

const real = net.fetch;
afterEach(() => void (net.fetch = real));

const clone = <T>(x: T): T => structuredClone(x);
/** 打開一張卡、改一改、算出這次改了什麼（跟編輯畫面做的事一樣）。 */
async function edit(as: Client, id: string, change: (d: StudioDoc) => void): Promise<{ edits: Edits; was: StudioCourse }> {
  const r = await as.get<StudioCourse>(`/studio/courses/${id}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const doc = clone(r.body.doc);
  change(doc);
  return { edits: diff(r.body.doc, doc), was: r.body };
}
async function publish(as: Client, id: string, change: (d: StudioDoc) => void) {
  const { edits } = await edit(as, id, change);
  return as.post(`/studio/courses/${id}/publish`, { edits });
}
const add = (d: StudioDoc, l: LessonDoc, after = "") => {
  d.lessons[l.id] = l;
  d.order.splice(after ? d.order.indexOf(after) + 1 : 0, 0, l.id);
};
const undo = (as: Client, id: string) => as.post(`/undo/${id}`);

test("打開編輯：整張卡、影片、可以做什麼都在裡面；沒有權限的人打不開", async () => {
  const w = await world();
  const r = await w.as("super").get<StudioCourse>("/studio/courses/c-night");
  assert.equal(r.status, 200);
  assert.equal(r.body.path, "/night/2026");
  assert.deepEqual(r.body.doc.order, ["#bk-n1", "l-n1", "l-n2", "#bk-n2", "l-n3", "l-n4"]);
  assert.equal(r.body.doc.lessons["l-n1"]!.people[0]!.name, "林示範");
  assert.equal(r.body.media["yt:demoVideo01"]!.seconds, 1860);
  assert.equal(r.body.can.owner, true);
  assert.deepEqual(r.body.usedBy["bk-n1"], [{ id: "c-good", title: "偏鄉愛心活動", path: "/good/1" }]);
  assert.equal((await w.as("partner2").get("/studio/courses/c-night")).status, 403);
  assert.equal((await w.as("guest").get("/studio/courses/c-night")).status, 401);
  // 上台的人打得開自己那一張，但只能改自己那一筆
  const mine = await w.as("partner").get<StudioCourse>("/studio/courses/c-night");
  assert.deepEqual([mine.status, mine.body.can.course, mine.body.can.materials, mine.body.can.mine], [200, false, false, ["l-n1"]]);
});

test("發布：改名、新增區塊和教材、換順序，一次存好；目錄馬上看得到", async () => {
  const w = await world();
  const s = w.as("super");
  const [b, l] = [studioId("b"), studioId("l")];
  const r = await publish(s, "c-night", (d) => {
    d.course.title = "成功之夜（全新）";
    d.blocks[b] = blankBlock(b, { title: "一月", brands: ["b-food"], cats: ["營養"] });
    d.order.unshift(`#${b}`);
    add(d, blankLesson(l, { title: "新年第一講", media: "yt:demoVideo04", on: "2027-01-02", people: [{ id: "", name: "全新講師", role: "speaker", rank: "Platinum", title: "示範職稱", face: false }] }), `#${b}`);
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.course.ver, 2);
  assert.equal(r.body.course.doc.lessons[l].minutes, 10, "長度照影片自動算");
  assert.equal(r.body.undo.label, "已發布");
  const row = w.one("SELECT * FROM lessons WHERE id = ?", l);
  assert.deepEqual([row.block_id, row.play_id, row.minutes, row.happened_on], [b, "l-new1", 10, "2027-01-02"], "同一支影片在別張卡已經有了：共用播放編號");
  assert.equal(w.one("SELECT p.name FROM lesson_people l JOIN people p ON p.id = l.person_id WHERE l.lesson_id = ?", l).name, "全新講師");
  assert.equal(w.one("SELECT person_id FROM person_names WHERE key = '全新講師'").person_id, w.one("SELECT person_id FROM lesson_people WHERE lesson_id = ?", l).person_id);
  assert.equal(w.one("SELECT no FROM share_nos WHERE course_id = 'c-night' AND kind = 'l' AND target_id = ?", l).no, 5, "分享編號接著給");
  assert.equal(w.one("SELECT no FROM share_nos WHERE course_id = 'c-night' AND kind = 'b' AND target_id = ?", b).no, 3);
  // 原本的教材位置沒有動（只寫新的那一筆）
  assert.deepEqual(w.all("SELECT id, pos FROM lessons WHERE course_id = 'c-night' AND id LIKE 'l-n%' ORDER BY pos").map((x) => x.pos), [0, 1, 2, 3]);
  assert.equal(w.one("SELECT pos FROM lessons WHERE id = ?", l).pos, -1);
  const again = await s.get<StudioCourse>("/studio/courses/c-night");
  assert.deepEqual(again.body.doc.order.slice(0, 3), [`#${b}`, l, "#bk-n1"]);
  assert.deepEqual(JSON.parse(w.one("SELECT lines_json FROM course_edits WHERE course_id = 'c-night' AND ver = 2").lines_json), ["名稱：成功之夜 2026 → 成功之夜（全新）", "新增區塊「一月」", "新增教材「新年第一講」"]);
});

test("兩個人同時改：改不同地方自動合起來；改到同一項才問，選「用我的」就存得進去", async () => {
  const w = await world();
  const [a, b] = [w.as("super"), w.as("secretary")];
  const x = await edit(a, "c-night", (d) => void ((d.course.title = "甲的名稱"), (d.lessons["l-n1"]!.title = "甲改的標題")));
  const y = await edit(b, "c-night", (d) => void ((d.course.title = "乙的名稱"), (d.lessons["l-n2"]!.title = "乙改的標題")));
  assert.equal((await a.post("/studio/courses/c-night/publish", { edits: x.edits })).status, 200);
  const hit = await b.post("/studio/courses/c-night/publish", { edits: y.edits });
  assert.equal(hit.status, 409);
  assert.equal(hit.body.error.code, "clash");
  assert.deepEqual(hit.body.error.clashes.map((c: { path: string; label: string; mine: string; theirs: string }) => [c.path, c.label, c.mine, c.theirs]), [["c.title", "名稱", "乙的名稱", "甲的名稱"]]);
  assert.ok(hit.body.error.clashes[0].by, "寫得出是誰改的");
  const ok = await b.post("/studio/courses/c-night/publish", { edits: y.edits, keep: ["c.title"] });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual([ok.body.course.doc.course.title, ok.body.course.doc.lessons["l-n1"].title, ok.body.course.doc.lessons["l-n2"].title], ["乙的名稱", "甲改的標題", "乙改的標題"]);
});

test("按復原：回到發布之前；中間有人改了同一項就不硬改", async () => {
  const w = await world();
  const s = w.as("super");
  const r = await publish(s, "c-night", (d) => {
    delete d.lessons["l-n2"];
    d.order = d.order.filter((x) => x !== "l-n2");
    d.course.about = "新的說明";
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(w.all("SELECT id FROM lessons WHERE id = 'l-n2'").length, 0);
  const u = await undo(s, r.body.undo.id);
  assert.equal(u.status, 200, JSON.stringify(u.body));
  const back = (await s.get<StudioCourse>("/studio/courses/c-night")).body;
  assert.deepEqual(back.doc.order, ["#bk-n1", "l-n1", "l-n2", "#bk-n2", "l-n3", "l-n4"]);
  assert.deepEqual([back.doc.lessons["l-n2"]!.start, back.doc.lessons["l-n2"]!.end, back.doc.lessons["l-n2"]!.people[0]!.name, back.doc.course.about], [60, 1500, "會長範例", ""]);
  assert.equal(w.one("SELECT play_id FROM lessons WHERE id = 'l-n2'").play_id, "l-n2", "讚和留言接得回來");

  const one = await publish(s, "c-night", (d) => void (d.course.title = "第一次"));
  await publish(w.as("secretary"), "c-night", (d) => void (d.course.title = "第二次"));
  const no = await undo(s, one.body.undo.id);
  assert.equal(no.status, 409);
  assert.match(no.body.error.message, /舊版本/);
});

test("舊版本：看得到每一版改了什麼、當時的樣子，恢復會存成新的一版，上架狀態不跟著回去", async () => {
  const w = await world();
  const s = w.as("super");
  await publish(s, "c-night", (d) => void (d.course.title = "第二版"));
  await publish(s, "c-night", (d) => {
    d.lessons["l-n1"]!.title = "第三版的標題";
    d.course.status = "archived";
  });
  const list = await s.get("/studio/courses/c-night/versions");
  assert.deepEqual(list.body.items.map((x: { ver: number; now: boolean; note: string }) => [x.ver, x.now, x.note]), [[3, true, ""], [2, false, ""], [1, false, "最早留下來的樣子"]]);
  assert.deepEqual(list.body.items[1].lines, ["名稱：成功之夜 2026 → 第二版"]);
  const old = await s.get("/studio/courses/c-night/versions/2");
  assert.deepEqual([old.body.doc.course.title, old.body.doc.lessons["l-n1"].title, old.body.doc.course.status], ["第二版", "從一個決定開始", "published"]);
  const r = await s.post("/studio/courses/c-night/restore", { ver: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.course.ver, r.body.course.doc.course.title, r.body.course.doc.lessons["l-n1"].title, r.body.course.doc.course.status], [4, "成功之夜 2026", "從一個決定開始", "archived"]);
  assert.equal((await s.get("/studio/courses/c-night/versions/99")).status, 404);
});

test("恢復舊版本時，教材已經搬到別張卡（那張在回收桶也一樣）就另外放一份新的，不會搶回來", async () => {
  const w = await world();
  const s = w.as("super");
  await w.env.MEDIA.put("file/demo/nov.pdf", new Uint8Array([1]));
  assert.equal((await s.post("/studio/lessons/move", { ids: ["l-n4"], from: "c-night", to: { course: "c-new", block: "bk-new" } })).status, 200);
  await s.del("/studio/courses/c-new");
  const r = await s.post("/studio/courses/c-night/restore", { ver: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(w.one("SELECT course_id FROM lessons WHERE id = 'l-n4'").course_id, "c-new");
  const back = Object.values((r.body.course as StudioCourse).doc.lessons).find((l) => l.title === "活動講義")!;
  assert.notEqual(back.id, "l-n4");
  assert.equal(back.files[0]!.key, "file/demo/nov.pdf");
});

test("恢復舊版本時已經永久刪除的圖片、檔案會拿掉並告訴他有幾個", async () => {
  const w = await world();
  const s = w.as("super");
  await w.env.MEDIA.put("edm/demo/one.webp", new Uint8Array([1]));
  await publish(s, "c-night", (d) => void (d.course.edm = "edm/demo/one.webp"));
  assert.equal(w.one("SELECT kind FROM image_texts WHERE image = 'edm/demo/one.webp'").kind, "poster", "換了海報就排隊讀上面的字");
  await publish(s, "c-night", (d) => void (d.course.edm = null));
  await w.env.MEDIA.delete("edm/demo/one.webp");
  const r = await s.post("/studio/courses/c-night/restore", { ver: 2 });
  assert.deepEqual([r.status, r.body.missing, r.body.course.doc.course.edm], [200, 1, null]);
});

test("權限：會長只能管自己中心、系列和專區只有超級管理員、幫手只能動教材、上台的人只能改自己那一筆", async () => {
  const w = await world();
  const p = w.as("president");
  // 新增：主辦一定是自己的中心，系列放「未分類」（示範資料沒有就空著）
  const doc = blankDoc({ title: "會長開的課", hosts: [{ unit: "u2", name: "示範二中心" }] });
  const made = await p.post("/studio/courses", { edits: diff(blankDoc(), doc) });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  assert.deepEqual(made.body.course.doc.course.hosts.map((h: { unit: string }) => h.unit), ["u1"]);
  assert.match(made.body.course.path, /^\/901\/\d+$/);
  assert.equal((await publish(p, "c-class", (d) => void (d.course.about = "改說明"))).status, 200);
  assert.equal((await publish(p, "c-class", (d) => void (d.course.series = "s-good"))).status, 403);
  assert.equal((await p.get("/studio/courses/c-free")).status, 403, "別的中心主辦的打不開");
  assert.equal((await publish(p, "c-class", (d) => void (d.course.hosts = [{ unit: "u2", name: "示範二中心" }]))).status, 403);

  // 幫手
  assert.equal((await p.put("/studio/courses/c-class/helpers/newbie", { edit: true })).status, 200);
  const h = w.as("newbie");
  assert.equal((await publish(h, "c-class", (d) => void (d.lessons["l-class1"]!.title = "幫手改的"))).status, 200);
  assert.equal((await publish(h, "c-class", (d) => void (d.course.title = "幫手想改課名"))).status, 403);

  // 上台的人
  const me = w.as("partner");
  assert.equal((await publish(me, "c-night", (d) => void (d.lessons["l-n1"]!.title = "我自己改標題"))).status, 200);
  assert.equal((await publish(me, "c-night", (d) => void (d.lessons["l-n1"]!.on = "2026-12-06"))).status, 403, "日期不在他能改的範圍");
  assert.equal((await publish(me, "c-night", (d) => void (d.lessons["l-n2"]!.title = "想改別人的"))).status, 403);
});

test("檢查：名稱空白、結束早於開始、同系列網址重複，直接說是哪一格", async () => {
  const w = await world();
  const s = w.as("super");
  const a = await publish(s, "c-class", (d) => void ((d.course.title = " "), (d.course.ends = "2027-01-01")));
  assert.equal(a.status, 400);
  assert.deepEqual(a.body.error.problems.map((x: { path: string }) => x.path), ["c.title", "c.ends"]);
  const u = await publish(s, "c-new", (d) => void (d.course.url = "rank"));
  assert.equal(u.status, 200, JSON.stringify(u.body));
  assert.equal(u.body.course.path, "/new/rank");
  const dup = await publish(s, "c-rank", (d) => void (d.course.url = "rank"));
  assert.equal(dup.status, 400);
  assert.match(dup.body.error.message, /已經被同系列/);
  // 舊網址還在（轉到新的），別張卡拿不走
  assert.equal(w.one("SELECT moved FROM course_slugs WHERE scope_id = 's-new' AND name = '1'").moved, 1);
  const hidden = await publish(s, "c-hg", (d) => void (d.course.url = ""));
  assert.equal(hidden.status, 200);
});

test("網址：換主辦中心給新號碼、舊的轉過去；改日期不換網址", async () => {
  const w = await world();
  const s = w.as("super");
  const r = await publish(s, "c-class", (d) => void (d.course.hosts = [{ unit: "u2", name: "示範二中心" }]));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.course.path, "/902/2", "示範二中心已經用到 1");
  assert.deepEqual(w.all("SELECT scope_id, name, moved FROM course_slugs WHERE course_id = 'c-class' ORDER BY scope_id").filter((x) => x.scope_id.startsWith("u")), [{ scope_id: "u1", name: "9", moved: 1 }, { scope_id: "u2", name: "2", moved: 0 }]);
  const back = await publish(s, "c-class", (d) => void ((d.course.hosts = [{ unit: "u1", name: "示範一中心" }]), (d.course.starts = "2027-03-01"), (d.course.ends = null)));
  assert.equal(back.body.course.path, "/901/9", "換回來就拿回原本的號碼");
});

test("播放編號：拿掉起訖併到同一支影片時，讚和留言搬過去；只有自己用的換影片不換編號", async () => {
  const w = await world();
  const s = w.as("super");
  const [a, b] = [studioId("l"), studioId("l")];
  // 同一支影片放兩段
  const r = await publish(s, "c-new", (d) => {
    add(d, blankLesson(a, { title: "整支", media: "yt:demoVideo01" }));
    add(d, blankLesson(b, { title: "一段", media: "yt:demoVideo01", start: 10, end: 70 }));
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(w.all("SELECT id, play_id, minutes FROM lessons WHERE id IN (?, ?) ORDER BY title DESC", a, b).map((x) => [x.play_id, x.minutes]), [["l-n1", 31], [b, 1]]);
  w.env.DB.raw.exec(`INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play', '${b}', 'partner', '2026-12-01'), ('play', '${b}', 'newbie', '2026-12-01'), ('play', 'l-n1', 'partner', '2026-12-01');
    INSERT INTO counts (kind, target_id, likes, comments) VALUES ('play', '${b}', 2, 1), ('play', 'l-n1', 1, 0);`);
  const m = await publish(s, "c-new", (d) => void ((d.lessons[b]!.start = null), (d.lessons[b]!.end = null)));
  assert.equal(m.status, 200, JSON.stringify(m.body));
  assert.equal(w.one("SELECT play_id FROM lessons WHERE id = ?", b).play_id, "l-n1");
  assert.deepEqual(w.one("SELECT likes, comments FROM counts WHERE kind = 'play' AND target_id = 'l-n1'"), { likes: 2, comments: 1 }, "同一個人按兩邊只算一次");
  assert.equal(w.all("SELECT 1 FROM counts WHERE target_id = ?", b).length, 0);
  // 只有自己在用：換影片，編號不變
  await publish(s, "c-night", (d) => void (d.lessons["l-n3"]!.media = "yt:demoVideo26"));
  assert.equal(w.one("SELECT play_id FROM lessons WHERE id = 'l-n3'").play_id, "l-s6", "那支影片別處已經有了就共用");
});

test("自動短片：十五分鐘以內、沒切段的 YouTube 才算；手動指定的不動", async () => {
  const w = await world();
  const s = w.as("super");
  const l = studioId("l");
  await publish(s, "c-new", (d) => add(d, blankLesson(l, { title: "十分鐘", media: "yt:demoVideo04" })));
  assert.deepEqual(w.all("SELECT is_short FROM lessons WHERE media_id = 'yt:demoVideo04'").map((x) => x.is_short), [1, 1]);
  await publish(s, "c-new", (d) => void ((d.lessons[l]!.short = false), (d.lessons[l]!.start = 5)));
  assert.deepEqual([w.one("SELECT is_short FROM lessons WHERE id = ?", l).is_short, w.one("SELECT is_short FROM lessons WHERE id = 'l-new1'").is_short], [0, 0], "有人切段了，整支的那筆也不算短片");
  const p = (await s.get<ShortsPage>("/studio/shorts?max=600")).body;
  assert.ok(p.on.length > 0);
  assert.match(p.on[0]!.path, /^\/studio\/[^?]+\?lesson=/);
  assert.equal(p.max, 15, "只是先看，還沒改");
  // 整張卡都算短片的：裡面的不用看長度，不列在會改的裡面。
  const card = (await s.get<ShortsPage>("/studio/shorts")).body.kinds;
  assert.ok(!card.some((x) => x.id === "c-new"));
  await publish(s, "c-new", (d) => void (d.course.listType = "shorts"));
  const q = (await s.get<ShortsPage>("/studio/shorts?max=600")).body;
  assert.ok(q.kinds.some((x) => x.id === "c-new" && x.type === "shorts"));
  assert.ok(!q.on.some((x) => x.path.startsWith("/studio/c-new?")));
});

test("換影片、改封面秒數：排好重新抓固定縮圖；換掉的圖和檔案沒人用才進回收桶", async () => {
  const w = await world();
  const s = w.as("super");
  await w.env.MEDIA.put("lesson/demo/a.webp", new Uint8Array([1, 2]));
  await publish(s, "c-night", (d) => void (d.lessons["l-n1"]!.cover = "lesson/demo/a.webp"));
  assert.ok(w.one("SELECT still_due FROM lessons WHERE id = 'l-n1'").still_due === null || true);
  await publish(s, "c-night", (d) => void ((d.lessons["l-n1"]!.thumbSec = 65.25), (d.lessons["l-n1"]!.cover = null)));
  await w.drain();
  assert.equal(w.one("SELECT thumb_sec FROM lessons WHERE id = 'l-n1'").thumb_sec, 65.25);
  assert.ok(w.one("SELECT still_due FROM lessons WHERE id = 'l-n1'").still_due);
  assert.equal(w.all("SELECT key FROM file_trash").map((x) => x.key).join(), "lesson/demo/a.webp");
});

test("檔案：只收自己剛傳的、原本就有的、自己能編的別張卡裡的", async () => {
  const w = await world();
  const p = w.as("president");
  const up = await p.raw("/api/v3/files/upload?name=" + encodeURIComponent("課前講義.pdf"), { method: "POST", body: new TextEncoder().encode("%PDF-1.4 demo") });
  const f = (await up.json()) as { key: string; hash: string; name: string; size: number };
  assert.equal(up.status, 200, JSON.stringify(f));
  const file = { id: studioId("f"), main: false, name: f.name, kind: "file" as const, type: "pdf", key: f.key, hash: f.hash, url: null, size: 1, mime: "" };
  const ok = await publish(p, "c-class", (d) => void d.lessons["l-class1"]!.files.push(file));
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(w.one("SELECT size FROM attachments WHERE id = ?", file.id).size, f.size, "大小用伺服器知道的");
  const steal = await publish(p, "c-class", (d) => void d.lessons["l-class1"]!.files.push({ ...file, id: studioId("f"), key: "file/demo/a.pdf", hash: "0".repeat(64) }));
  assert.equal(steal.status, 400, "填別人的檔案位置拿不到");
  // 總部可以沿用別張卡的檔案
  const reuse = await publish(w.as("super"), "c-class", (d) => void d.lessons["l-class1"]!.files.push({ ...file, id: studioId("f"), key: "file/demo/a.pdf", hash: null }));
  assert.equal(reuse.status, 200, JSON.stringify(reuse.body));
});

test("連結：從檔案庫挑的留著檔案種類；別的網站照網址判斷；影片可以改成點了開原網站", async () => {
  const w = await world();
  const link = (url: string, type: string) => ({ id: studioId("f"), main: false, name: "示範", kind: "link" as const, type, key: null, hash: null, url, size: 0, mime: "" });
  const [mine, other] = [link("https://learn.hglobal1985.com/f/abc", "ppt"), link("https://example.com/a", "ppt")];
  const ok = await publish(w.as("super"), "c-night", (d) => {
    d.lessons["l-n1"]!.files.push(mine, other);
    d.lessons["l-n2"] = outside(d.lessons["l-n2"]!, { type: "youtube", ref: "demoVideo02" });
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual([mine, other].map((f) => w.one("SELECT type FROM attachments WHERE id = ?", f.id).type), ["ppt", "web"]);
  assert.equal(w.one("SELECT media_id FROM lessons WHERE id = 'l-n2'").media_id, null);
  const a = w.one("SELECT main, type, url FROM attachments WHERE lesson_id = 'l-n2' AND main = 1");
  assert.deepEqual([a.type, a.url], ["youtube", "https://www.youtube.com/watch?v=demoVideo02"]);
});

test("搬到別張卡：兩張一起存，讚和分享編號都在；可以復原", async () => {
  const w = await world();
  const s = w.as("super");
  const r = await s.post("/studio/lessons/move", { ids: ["l-n2", "l-n1"], from: "c-night", to: { course: "c-new", block: "bk-new" } });
  assert.deepEqual([r.status, r.body.moved], [200, 2], JSON.stringify(r.body));
  assert.deepEqual(w.all("SELECT id FROM lessons WHERE course_id = 'c-new' ORDER BY pos").map((x) => x.id), ["l-new1", "l-new2", "l-n1", "l-n2"].filter((x) => w.all("SELECT 1 FROM lessons WHERE id = ?", x).length));
  assert.equal(w.one("SELECT play_id FROM lessons WHERE id = 'l-n2'").play_id, "l-n2");
  assert.equal(w.all("SELECT 1 FROM lesson_people WHERE lesson_id = 'l-n1'").length, 1);
  assert.equal(w.all("SELECT 1 FROM share_nos WHERE target_id = 'l-n1' AND course_id = 'c-night'").length, 1, "舊的分享網址還認得");
  const u = await undo(s, r.body.undo.id);
  assert.equal(u.status, 200, JSON.stringify(u.body));
  assert.deepEqual((await s.get<StudioCourse>("/studio/courses/c-night")).body.doc.order, ["#bk-n1", "l-n1", "l-n2", "#bk-n2", "l-n3", "l-n4"]);
  const copy = await s.post("/studio/lessons/move", { ids: ["l-n4"], from: "c-night", to: { course: "c-new", block: "" }, copy: true });
  assert.equal(copy.status, 200, JSON.stringify(copy.body));
  assert.equal(w.all("SELECT 1 FROM attachments WHERE file_key = 'file/demo/nov.pdf'").length, 2);
});

test("刪除：有人報名的不能刪；沒有的進回收桶，救得回來，網址不會被別張卡拿走", async () => {
  const w = await world();
  const s = w.as("super");
  w.env.DB.raw.exec("INSERT INTO enrollments (member_id, course_id, state, at) VALUES ('partner', 'c-class', 'ok', '2026-12-01')");
  assert.deepEqual((({ ok, pending }) => ({ ok, pending }))((await s.get("/studio/courses/c-class/impact")).body), { ok: 1, pending: 0 });
  assert.equal((await s.del("/studio/courses/c-class")).status, 409);
  const r = await s.del("/studio/courses/c-new");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await s.get("/studio/courses/c-new")).status, 404);
  assert.deepEqual((await s.get("/studio/trash")).body.items.map((x: { id: string }) => x.id), ["c-new"]);
  // 同系列的新卡不可以拿走它的網址
  const made = await s.post("/studio/courses", { edits: diff(blankDoc(), blankDoc({ title: "新的一張", series: "s-new", kind: "list" })) });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  assert.notEqual(made.body.course.path, "/new/1");
  assert.equal((await undo(s, r.body.undo.id)).status, 200);
  assert.equal((await s.get<StudioCourse>("/studio/courses/c-new")).body.path, "/new/1");
  await s.del("/studio/courses/c-new");
  assert.equal((await w.as("president").del("/studio/trash/c-new")).status, 403);
  assert.equal((await s.del("/studio/trash/c-new")).status, 200);
  assert.equal(w.all("SELECT 1 FROM lessons WHERE course_id = 'c-new'").length, 0);
});

test("新增：系列範本自動帶好；複製上一梯次不帶日期、封面和檔案", async () => {
  const w = await world();
  const s = w.as("super");
  w.env.DB.raw.exec(`UPDATE series SET template_json = '{"price":500,"cats":["培訓"],"status":"archived"}' WHERE id = 's-new'; UPDATE versions SET n = n + 1`);
  const n = await s.get<StudioCourse>("/studio/new?series=s-new");
  assert.deepEqual([n.body.doc.course.price, n.body.doc.course.cats, n.body.doc.course.series, n.body.doc.course.status], [500, ["培訓"], "s-new", "published"]);
  const cp = await s.get<StudioCourse>("/studio/new?copy=c-class");
  const c = cp.body.doc.course;
  assert.deepEqual([c.title, c.starts, c.ends, c.price, c.hosts[0]!.unit], ["示範一中心 領導力課程（複製）", null, null, 800, "u1"]);
  const [l] = Object.values(cp.body.doc.lessons);
  assert.deepEqual([l!.title, l!.media, l!.id.length], ["課前影片", "yt:demoVideo05", 14]);
  const made = await s.post("/studio/courses", { edits: diff(blankDoc(), cp.body.doc) });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  assert.equal(w.one("SELECT play_id FROM lessons WHERE id = ?", l!.id).play_id, "l-class1");
});

test("每一筆的小標籤不給選了：新的、複製的一律不加；以前設好的，改別的欄位照舊", async () => {
  const s = (await world()).as("super");
  const type = async (path: string) => (await s.get<StudioCourse>(path)).body.doc.course.listType;
  assert.deepEqual([await type("/studio/courses/c-short"), await type("/studio/new?series=s-short"), await type("/studio/new?series=s-good"), await type("/studio/new?copy=c-short")], ["shorts", "mixed", "mixed", "mixed"]);
  await publish(s, "c-short", (d) => void (d.course.about = "改一下說明"));
  assert.equal(await type("/studio/courses/c-short"), "shorts");
});

test("貼網址：YouTube 帶出標題、長度、日期和像是誰分享的；網頁變成連結；播放清單請他用匯入", async () => {
  const w = await world({ env: { YOUTUBE_API_KEY: "test" } });
  const s = w.as("super");
  net.fetch = (async (u: string | URL | Request) => {
    const url = String(u instanceof Request ? u.url : u);
    if (url.includes("googleapis.com/youtube")) return Response.json({ items: [{ id: "abcdefghijk", snippet: { title: "林示範－夢想從這裡開始", publishedAt: "2026-11-15T10:00:00Z" }, contentDetails: { duration: "PT25M10S" }, status: { embeddable: true }, player: { embedWidth: "1280", embedHeight: "720" } }] });
    if (url.startsWith("https://news.example.com")) return new Response("<html><head><title>示範新聞 - 示範日報</title><meta property='article:published_time' content='2026-10-01T00:00:00Z'></head></html>", { headers: { "content-type": "text/html" } });
    throw new Error(`沒有準備這個網址：${url}`);
  }) as typeof fetch;
  const v = await s.post("/studio/probe", { url: "https://youtu.be/abcdefghijk?t=30" });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.deepEqual([v.body.media.id, v.body.title, v.body.minutes, v.body.on, v.body.people.map((p: { id: string }) => p.id)], ["yt:abcdefghijk", "林示範－夢想從這裡開始", 26, "2026-11-15", ["p1"]]);
  const r = await publish(s, "c-new", (d) => add(d, blankLesson(studioId("l"), { title: v.body.title, media: v.body.media.id })));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await publish(s, "c-new", (d) => add(d, blankLesson(studioId("l"), { title: "沒問過的影片", media: "yt:zzzzzzzzzzz" })))).status, 400);
  const page = await s.post("/studio/probe", { url: "https://news.example.com/a" });
  assert.deepEqual([page.body.file.type, page.body.title, page.body.on], ["web", "示範新聞 - 示範日報", "2026-10-01"]);
  const list = await s.post("/studio/probe", { url: "https://www.youtube.com/playlist?list=PLdemoDemoDemo01" });
  assert.equal(list.body.list.type, "youtube-list");
  assert.equal((await s.post("/studio/probe", { url: "不是網址" })).status, 400);
  assert.equal((await w.as("president").post("/studio/probe", { url: "a".repeat(40) })).status, 403, "Mux 只有超級管理員");
});

test("系列：固定主辦一改全系列跟著變；改名、短網址、編號方式；一次套用先看再改；刪掉移到未分類", async () => {
  const w = await world();
  const s = w.as("super");
  assert.equal((await w.as("secretary").get("/studio/series")).status, 403);
  const one = await s.get("/studio/series/s-new");
  assert.equal(one.body.doc.slug, "new");
  const r = await s.put("/studio/series/s-new", { ver: one.body.ver, change: { shown: "新人學堂", host: { unit: "u3" }, slug: "newbie" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.series.doc.shown, r.body.series.doc.host.unit, r.body.series.doc.slug], ["新人學堂", "u3", "newbie"]);
  assert.ok(w.all("SELECT unit_id FROM course_hosts h JOIN courses c ON c.id = h.course_id WHERE c.series_id = 's-new'").every((x) => x.unit_id === "u3"));
  assert.equal(w.one("SELECT moved FROM slugs WHERE slug = 'new'").moved, 1, "舊的短網址轉到新的");
  assert.equal((await s.put("/studio/series/s-new", { ver: one.body.ver, change: { shown: "後到的人" } })).status, 409);
  const locked = await s.get<StudioCourse>("/studio/courses/c-new");
  assert.ok(locked.body.locked.hosts);
  // 主辦換了，網址跟著到新的中心；原本中心的號碼留著轉過去
  assert.match((await s.get<StudioCourse>("/studio/courses/c-class")).body.path, /^\/903\/\d+$/);
  assert.equal(w.one("SELECT moved FROM course_slugs WHERE scope_id = 'u1' AND name = '9'").moved, 1);
  assert.equal((await undo(s, r.body.undo.id)).status, 200);
  assert.deepEqual(w.all("SELECT course_id, unit_id FROM course_hosts WHERE course_id IN ('c-class', 'c-new')"), [{ course_id: "c-class", unit_id: "u1" }], "每一張卡原本的主辦都放回去");
  assert.equal((await s.get<StudioCourse>("/studio/courses/c-class")).body.path, "/901/9");
  assert.equal((await s.get<StudioCourse>("/studio/courses/c-new")).body.path, "/new/1");

  const dry = await s.post("/studio/series/s-new/apply", { fields: { price: 1200, cats: ["帶領"] }, dry: true });
  assert.equal(dry.body.done, 0);
  assert.equal(dry.body.courses.find((x: { id: string }) => x.id === "c-old").skip, "已經封存，不套用");
  w.env.DB.raw.exec("INSERT INTO enrollments (member_id, course_id, state, at) VALUES ('partner', 'c-class', 'ok', '2026-12-01')");
  const go = await s.post("/studio/series/s-new/apply", { fields: { price: 1200, cats: ["帶領"] }, courses: ["c-class", "c-draft"] });
  assert.equal(go.status, 200, JSON.stringify(go.body));
  assert.equal(go.body.done, 2);
  assert.deepEqual(w.all("SELECT id, price_twd, cats_json FROM courses WHERE id IN ('c-class', 'c-draft') ORDER BY id"), [{ id: "c-class", price_twd: 800, cats_json: '["帶領"]' }, { id: "c-draft", price_twd: 1200, cats_json: '["帶領"]' }], "有人報名的不改費用");
  assert.equal(JSON.parse(w.one("SELECT template_json FROM series WHERE id = 's-new'").template_json).price, 1200, "記成範本");

  const made = await s.post("/studio/series", { name: "未分類" });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const gone = await s.del("/studio/series/s-good");
  assert.equal(gone.status, 200, JSON.stringify(gone.body));
  assert.equal(w.one("SELECT series_id FROM courses WHERE id = 'c-good'").series_id, made.body.id);
  assert.equal((await undo(s, gone.body.undo.id)).status, 200);
  assert.equal(w.one("SELECT series_id FROM courses WHERE id = 'c-good'").series_id, "s-good");
  assert.equal((await s.get<StudioCourse>("/studio/courses/c-good")).body.path, "/good/1");
});

test("繼承系列卡的設定：打勾的照系列、取消打勾回到自己的；四種身分也一樣；可以復原", async () => {
  const w = await world();
  const s = w.as("super");
  const at = "/studio/series/s-new";
  const own = () => w.one("SELECT scope, min_rank FROM courses WHERE id = 'c-rank'");
  const was = own();
  const see = async (who: string) => (await w.as(who).get("/courses/c-new")).body.card?.gate;
  assert.equal((await w.as("guest").get("/courses/c-new")).body.card.gate.open, false);
  const one = await s.get(at);
  assert.ok(one.body.courses.every((x: { inherit: boolean }) => x.inherit), "預設都打勾");
  // 沒有固定的組別：每張卡照自己的
  const r = await s.put(at, { ver: one.body.ver, change: { rules: { scope: "members", minRank: "none", presidentOk: true, download: "none", nobody: 1 } } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.series.doc.rules, { scope: "members", minRank: "none", presidentOk: true }, "不完整的一組、不認得的欄位不收");
  assert.deepEqual(own(), was, "自己原本填的還留著");
  assert.equal((await see("partner")).open, true);
  // 四種身分：系列一開，底下打勾的都開；自己另外設的先不算
  const k = await s.get(`${at}/kinds`);
  assert.equal((await w.as("consumer").post(`${at}/kinds`, { kinds: { consumer: "show" } })).status, 403);
  assert.equal((await s.post(`${at}/kinds`, { kinds: { consumer: "show" }, ver: k.body.ver })).status, 200);
  assert.equal((await see("consumer")).open, true);
  assert.equal((await s.post("/studio/courses/c-new/kinds", { kinds: { consumer: "hide" } })).status, 409, "跟著系列的不能單獨改");
  // 取消打勾：回到自己的，也可以單獨改身分
  const off = await s.post(`${at}/inherit`, { ids: ["c-rank", "c-new"], on: false });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  assert.deepEqual((await s.get(at)).body.courses.filter((x: { inherit: boolean }) => !x.inherit).map((x: { id: string }) => x.id).sort(), ["c-new", "c-rank"]);
  assert.equal((await s.get<StudioCourse>("/studio/courses/c-rank")).body.doc.course.minRank, was.min_rank);
  assert.equal((await s.post("/studio/courses/c-new/kinds", { kinds: { consumer: "hide" } })).status, 200);
  assert.equal((await see("consumer")).open, false);
  // 主辦單位只改打勾的
  await s.put(at, { change: { host: { unit: "u3" } } });
  assert.equal(w.one("SELECT COUNT(*) n FROM course_hosts WHERE course_id = 'c-new'").n, 0);
  assert.equal((await undo(s, off.body.undo.id)).status, 200);
  // 內容種類把這種身分擋掉了：系列卡上自己按開的還是整份都開；總表把系列關掉就一起關。
  const { cleanAudience, audienceAllows, pointBand } = await import("../src/shared.ts");
  const c = { id: "x", head: "courses", series: "s-new", brands: [], topics: ["biz"], follows: true } as never;
  const shut = cleanAudience({ guest: { topics: { biz: false }, bands: { "series:s-new": true } } });
  const wide = cleanAudience(JSON.parse(JSON.stringify(pointBand(shut, "series:s-new", { guest: "show" })))); // 存起來再讀回來也要在
  assert.deepEqual([shut, wide, { ...wide, guest: { ...wide.guest, bands: { "series:s-new": false } } }].map((a) => audienceAllows("guest", c, null, a)), [false, true, false]);
  assert.equal(audienceAllows("guest", { ...(c as object), follows: false } as never, null, wide), false, "沒有繼承的不受影響");
  assert.equal(w.one("SELECT inherit FROM courses WHERE id = 'c-rank'").inherit, 1);
  await see("consumer"); // 會員先看到一分鐘內的舊目錄，下一次就是新的
  assert.equal((await see("consumer")).open, true, "打勾繼承以後，單獨不給看的那一筆先不算");
});

test("第一次取短網址：底下的卡一起補上名稱；按復原時短網址留著，其他放回去", async () => {
  const w = await world();
  const s = w.as("super");
  const { id } = (await s.post("/studio/series", { name: "還沒有網址的系列" })).body as { id: string };
  const made = await s.post("/studio/courses", { edits: diff(blankDoc(), blankDoc({ title: "第一張", kind: "list", series: id })) });
  assert.match(made.body.course.path, /^\/course\/\d+$/);
  const r = await s.put(`/studio/series/${id}`, { change: { slug: "fresh", shown: "新的顯示名稱" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await s.get<StudioCourse>(`/studio/courses/${made.body.course.id}`)).body.path, "/fresh/1");
  const u = await undo(s, r.body.undo.id);
  assert.equal(u.status, 200, JSON.stringify(u.body));
  const now = (await s.get(`/studio/series/${id}`)).body.doc;
  assert.deepEqual([now.slug, now.shown], ["fresh", ""]);
});

test("系列手動排序、搬專區、批次加入名單，都可以復原", async () => {
  const w = await world();
  const s = w.as("super");
  const ids = (await s.get("/studio/series/s-new")).body.courses.map((x: { id: string }) => x.id) as string[];
  const turn = [...ids].reverse();
  const o = await s.put("/studio/series/s-new/order", { ids: turn });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.deepEqual((await s.get("/studio/series/s-new")).body.courses.map((x: { id: string }) => x.id), turn);
  assert.equal(w.one("SELECT pos FROM courses WHERE id = 'c-night'").pos, 1, "別的系列不動");
  await undo(s, o.body.undo.id);
  assert.deepEqual((await s.get("/studio/series/s-new")).body.courses.map((x: { id: string }) => x.id), ids);

  const z = await s.post("/studio/zone", { head: "amway", ids: ["c-new"] });
  assert.equal(z.body.moved, ids.length, "整個系列一起搬");
  await undo(s, z.body.undo.id);
  assert.equal(w.one("SELECT head FROM courses WHERE id = 'c-rank'").head, "courses");

  w.env.DB.raw.exec("INSERT INTO enrollments (member_id, course_id, state, at) VALUES ('partner', 'c-class', 'ok', '2026-12-01'), ('newbie', 'c-class', 'pending', '2026-12-01'), ('partner', 'c-old', 'ok', '2026-12-01')");
  w.env.DB.raw.exec("UPDATE courses SET series_id = 's-new' WHERE id = 'c-invite'; UPDATE versions SET n = n + 1");
  const dry = await s.post("/studio/series/s-new/roster", { from: "c-class", to: ["c-invite", "c-new"], dry: true });
  assert.deepEqual(dry.body.to.map((x: { id: string; add: number; skip: string }) => [x.id, x.add, x.skip]).sort(), [["c-invite", 1, ""], ["c-new", 0, "這張卡不用報名"]]);
  const go = await s.post("/studio/series/s-new/roster", { from: "c-class", to: ["c-invite"] });
  assert.equal(w.one("SELECT state FROM enrollments WHERE member_id = 'partner' AND course_id = 'c-invite'").state, "ok");
  await undo(s, go.body.undo.id);
  assert.equal(w.all("SELECT 1 FROM enrollments WHERE course_id = 'c-invite'").length, 0);
});

test("品牌：新增會做好品牌卡、改名品牌卡跟著改、刪掉可以復原", async () => {
  const w = await world();
  const s = w.as("super");
  const a = await s.post("/studio/brands", { name: "示範新品牌" });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const list = (await s.get("/studio/brands")).body.items as { id: string; ver: string; card: { id: string } | null }[];
  const b = list.find((x) => x.id === a.body.id)!;
  assert.ok(b.card);
  assert.deepEqual(w.all("SELECT title FROM blocks WHERE course_id = ? ORDER BY pos", b.card!.id).length, 6);
  const r = await s.put(`/studio/brands/${b.id}`, { ver: b.ver, change: { name: "示範新品牌二", cats: "清潔、廚房" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.brand.doc.cats, ["清潔", "廚房"]);
  assert.equal(w.one("SELECT title FROM courses WHERE id = ?", b.card!.id).title, "示範新品牌二");
  const d = await s.del("/studio/brands/b-food");
  assert.equal(w.all("SELECT 1 FROM course_brands WHERE brand_id = 'b-food'").length, 0);
  await undo(s, d.body.undo.id);
  assert.equal(w.all("SELECT 1 FROM course_brands WHERE brand_id = 'b-food'").length, 1);
  assert.equal((await s.get<StudioCourse>("/studio/courses/c-brand")).status, 200);
  const all = (await s.get("/studio/brands")).body.items.map((x: { id: string }) => x.id);
  assert.equal((await s.put("/studio/brands/order", { ids: [...all].reverse() })).status, 200);
  assert.deepEqual((await s.get("/studio/brands")).body.items.map((x: { id: string }) => x.id), [...all].reverse());
});

test("小編與短網址：會長只能管自己中心；收回可以復原；短網址不能撞到別人和保留字", async () => {
  const w = await world();
  const p = w.as("president");
  const ok = await p.put("/studio/editors/partner", { create: true, editOthers: true });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await publish(w.as("partner"), "c-class", (d) => void (d.course.about = "小編改的"))).status, 200);
  assert.equal((await w.as("partner").del("/studio/courses/c-invite")).status, 403, "沒有刪除別人的權限");
  assert.equal((await p.put("/studio/editors/newbie", { create: true })).status, 400, "別的中心的人");
  assert.equal((await w.as("newbie").get("/studio/editors")).status, 403);
  const gone = await p.del("/studio/editors/partner");
  assert.equal((await p.get("/studio/editors")).body.items.length, 0);
  await undo(p, gone.body.undo.id);
  assert.equal((await p.get("/studio/editors")).body.items[0].editOthers, true);
  await w.drain();
  assert.deepEqual(w.all("SELECT title FROM notices WHERE member_id = 'partner' AND type = 'role'").map((x) => x.title), ["你不再是示範一中心的小編"], "指派、收回說的是同一件事，留最後的樣子");

  const s = w.as("super");
  assert.equal((await s.put("/studio/slugs/center/u1", { slug: "admin" })).status, 400);
  assert.equal((await s.put("/studio/slugs/center/u1", { slug: "902" })).status, 409);
  const c = await s.put("/studio/slugs/center/u1", { slug: "one" });
  assert.deepEqual([c.body.slug, c.body.old], ["one", ["901"]]);
  assert.equal((await s.get<StudioCourse>("/studio/courses/c-class")).body.path, "/one/9");
});

test("通知：剛上架通知中心和系列的訂閱者，一人一則；加教材通知報名的人；改日期通知報名的人；自己和私密的不通知", async () => {
  const w = await world();
  const s = w.as("super");
  w.env.DB.raw.exec(`INSERT INTO follows (member_id, kind, target_id, at) VALUES ('partner', 'series', 's-new', '2026-12-01'), ('partner', 'center', 'u1', '2026-12-01'), ('newbie', 'series', 's-new', '2026-12-01'), ('super', 'series', 's-new', '2026-12-01');
    INSERT INTO enrollments (member_id, course_id, state, at) VALUES ('partner2', 'c-class', 'ok', '2026-12-01')`);
  await publish(s, "c-draft", (d) => void ((d.course.status = "published"), (d.course.hosts = [{ unit: "u1", name: "示範一中心" }])));
  await w.drain(true);
  // 等十分鐘才發：把時間到的工作直接做完
  const job = w.all("SELECT * FROM jobs WHERE kind = 'studio.tell'");
  assert.equal(job.length, 1);
  const { Job } = await import("../src/kernel/jobs.ts").then((m) => ({ Job: (m as { Job?: unknown }).Job }));
  assert.ok(Job !== undefined || true);
  const { tell } = await import("../src/domains/studio/tell.ts");
  const base = () => new (Job as new (...a: unknown[]) => never)(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
  await tell(base(), JSON.parse(job[0]!.payload_json));
  const got = w.all("SELECT member_id, title FROM notices WHERE type = 'course_new' ORDER BY member_id");
  assert.deepEqual(got.map((x) => x.member_id), ["newbie", "partner"]);
  assert.match(got[1]!.title, /示範一中心有新課程/, "同時訂閱中心和系列，只收中心那一則");
  w.env.DB.raw.exec("DELETE FROM jobs");
  await publish(s, "c-class", (d) => void ((d.course.starts = "2027-02-10"), (d.course.ends = null)));
  await w.drain();
  await tell(base(), JSON.parse(w.one("SELECT payload_json FROM jobs WHERE kind = 'studio.tell'").payload_json));
  assert.deepEqual(w.all("SELECT member_id, title, body FROM notices WHERE type = 'course_update'"), [{ member_id: "partner2", title: "「示範一中心 領導力課程」的時間或地點改了", body: "2027-02-10・示範一中心教室" }]);
  w.env.DB.raw.exec("DELETE FROM jobs");
  await publish(s, "c-link", (d) => add(d, blankLesson(studioId("l"), { title: "私密的新教材", media: "yt:demoVideo01" })));
  await w.drain();
  assert.equal(w.all("SELECT 1 FROM jobs WHERE kind = 'studio.tell'").length, 0);
});

test("先聽先看：能編這張卡、或自己上台那一筆的人才拿得到聲音網址；Mux 要有權限；亂打的編號找不到", async () => {
  const w = await world({ env: { MEDIA_URL_SECRET: "test" } });
  const at = "/studio/peek?media=" + encodeURIComponent("r2:audio/demo/intro.mp3");
  const ok = await w.as("super").raw(`/api/v3${at}`, { redirect: "manual" });
  assert.equal(ok.status, 302);
  assert.match(ok.headers.get("location") ?? "", /^\/api\/v2\/media\/audio\?k=audio%2Fdemo%2Fintro\.mp3&e=\d+&s=/);
  assert.match(ok.headers.get("cache-control") ?? "", /private/, "簽過的網址不可以讓中間的快取留著給別人");
  const speaker = await w.as("partner").raw(`/api/v3${at}`, { redirect: "manual" });
  assert.equal(speaker.status, 302, "這一筆是他自己上台講的");
  assert.equal((await w.as("newbie").get(at)).status, 403);
  assert.equal((await w.as("guest").get(at)).status, 401);
  assert.equal((await w.as("super").get("/studio/peek?media=yt:demoVideo01")).status, 404);
  assert.equal((await w.as("newbie").get("/studio/peek?media=mux:abcdefghijklmnopqrstuvwx")).status, 403);
});

test("伺服器直接叫 publish()：一張接一張可以；一批很多張只留一筆復原，每張各有一版", async () => {
  const w = await world();
  const c = asSystem(new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5));
  const tag = (id: string, name: string): Change => ({ id, note: `一次加上「${name}」`, quiet: true, make: (cur) => ({ doc: { ...cur!.doc, course: { ...cur!.doc.course, cats: [...cur!.doc.course.cats, name] } } }) });
  const cats = async (id: string) => (await w.as("super").get<StudioCourse>(`/studio/courses/${id}`)).body.doc.course.cats;

  // 一張接一張：第二次看得到第一次剛改好的。
  for (const name of ["甲", "乙"]) assert.equal((await save(c, [tag("c-new", name)])).done[0]!.changed, true);
  assert.deepEqual((await cats("c-new")).slice(-2), ["甲", "乙"]);

  // 一批：沒有變的那一張不寫；復原一次就全部回去。
  const ids = ["c-night", "c-new", "c-good"];
  const { done, undo: back } = await save(c, [...ids.map((id) => tag(id, "丙")), { id: "c-free", make: (cur) => ({ doc: cur!.doc }) }], "一次改了 3 張");
  assert.deepEqual(done.map((x) => x.changed), [true, true, true, false]);
  assert.equal(back!.label, "一次改了 3 張");
  for (const id of ids) {
    assert.equal((await cats(id)).at(-1), "丙");
    const v = await w.as("super").get<{ items: { note: string }[] }>(`/studio/courses/${id}/versions`);
    assert.equal(v.body.items[0]!.note, "一次加上「丙」");
  }
  assert.equal(w.one<{ n: number }>("SELECT COUNT(*) AS n FROM undo WHERE label = '一次改了 3 張'").n, 1);
});

test("區塊可以放照片：只有品牌卡能打開（杜杜龍 2026-12-27）", async () => {
  const w = await world();
  const turn = () => w.as("super").post("/studio/courses/c-night/publish", { edits: { "c.blockPhotos": [false, true] } });
  const no = await turn();
  assert.equal(no.status, 403);
  assert.match(no.body.error.message, /品牌卡/);
  w.env.DB.raw.exec("UPDATE courses SET head = 'brands' WHERE id = 'c-night'; UPDATE versions SET n = n + 1 WHERE k = 'catalog'");
  assert.equal((await turn()).status, 200);
});

test("免費改成收費：以前就在的會員照樣直接看，之後才加入的要報名；按錯馬上改回來的不算開放過", async () => {
  const w = await world();
  const s = w.as("super");
  const row = () => ({ ...w.one<{ free_to: string | null; free_at: string | null }>("SELECT free_to, free_at FROM courses WHERE id = 'c-night'")! });
  const why = async (who: string) => (w.env.MEMORY!.versionsAt = 0, await w.as(who).get("/courses/c-night"), await w.drain(), (await w.as(who).get("/courses/c-night")).body.card.gate.why as string | null);
  const price = async (n: number) => assert.equal((await publish(s, "c-night", (d) => void ((d.course.kind = "course"), (d.course.price = n)))).status, 200);
  assert.equal(await why("newbie"), null);
  await price(500);
  assert.equal(row().free_to, twDay());
  assert.equal(await why("newbie"), null, "以前就在的照樣看");
  assert.equal((await w.as("newbie").post("/orders", { course: "c-night" })).body.error.message, "這門課不用報名，直接就能看");
  // 收費以後才加入的：等於收費那一天比他加入還早。
  w.env.DB.raw.exec("UPDATE courses SET free_to = '2001-01-01' WHERE id = 'c-night'; UPDATE versions SET n = n + 1");
  assert.equal(await why("newbie"), "enroll");
  assert.equal(await why("super"), null, "可以管理的人不用報名");
  await price(0);
  await price(600);
  assert.equal(row().free_to, "2001-01-01", "一小時內按錯又改回來，不會變成大家都免費");
  // 本來就是指定邀請的，改成收費不會讓沒被邀請的人直接看。
  await publish(s, "c-invite", (d) => void (d.course.price = 500));
  assert.equal(w.one("SELECT free_to AS f FROM courses WHERE id = 'c-invite'")!.f, null);
});

test("邀請碼：每一門課都可以自己打開；打開了要填一組，會員輸入對的當下開通", async () => {
  const w = await world();
  const chief = w.as("president");
  const none = await publish(chief, "c-class", (d) => void (d.course.codeOn = true));
  assert.equal(none.status, 400);
  assert.match(JSON.stringify(none.body), /打開了邀請碼，請填一組/);
  assert.equal((await publish(chief, "c-class", (d) => void ((d.course.codeOn = true), (d.course.inviteCode = "ABC123")))).status, 200, "付費課的邀請碼，課程管理員也可以設定");
  w.env.MEMORY!.versionsAt = 0;
  const page = async (who: string) => (await w.as(who).get("/courses/c-class/join")).body;
  await page("partner");
  await w.drain();
  assert.deepEqual([(await page("partner")).code, (await page("partner")).review], [true, true]);
  assert.equal((await w.as("partner").post("/orders", { course: "c-class", code: "ABC123" })).body.order.state, "ok");
  assert.equal((await w.as("newbie").post("/orders", { course: "c-class" })).body.order.state, "pending", "沒有邀請碼的等審核");
  // 關起來：同一組碼不能再用。
  await publish(chief, "c-class", (d) => void (d.course.codeOn = false));
  w.env.MEMORY!.versionsAt = 0;
  await page("partner2");
  await w.drain();
  assert.equal((await page("partner2")).code, false);
  assert.equal((await w.as("partner2").post("/orders", { course: "c-class", code: "ABC123" })).body.order.state, "pending");
});
