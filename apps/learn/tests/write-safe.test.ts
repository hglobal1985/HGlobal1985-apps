/** 寫入的護欄：復原、兩個人同時審核、邀請碼次數、別人傳上來的檔案怎麼打開。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type StudioCourse, type StudioDoc, blankLesson, diff, studioId } from "../../../packages/shared/src/index.ts";
import { domains } from "../src/domains/index.ts";
import { type Client, type World, world } from "./world.ts";

type Up = { key: string; hash: string; name: string; mime: string };
const upload = async (as: Client, name: string, text: string, mime: string): Promise<Up> =>
  (await as.raw(`/api/v3/files/upload?name=${encodeURIComponent(name)}`, { method: "POST", body: new TextEncoder().encode(text), headers: { "content-type": mime } })).json() as Promise<Up>;
async function publish(as: Client, id: string, change: (d: StudioDoc) => void): Promise<void> {
  const was = (await as.get<StudioCourse>(`/studio/courses/${id}`)).body;
  const doc = structuredClone(was.doc);
  change(doc);
  const r = await as.post(`/studio/courses/${id}/publish`, { edits: diff(was.doc, doc) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

/** 每一趟資料庫都晚一點才回來（跟真的雲端一樣），同時送來的請求才會真的交錯。 */
function slow(w: World): void {
  const db = w.env.DB as unknown as { prepare: (sql: string) => any; batch: (list: any[]) => Promise<any> };
  const [prepare, batch] = [db.prepare.bind(db), db.batch.bind(db)];
  const wait = () => new Promise((r) => setTimeout(r, 3));
  const later = (s: any): any => ({ ...s, bind: (...v: unknown[]) => later(s.bind(...v)), first: async () => (await wait(), s.first()), all: async () => (await wait(), s.all()), run: async () => (await wait(), s.run()) });
  db.prepare = (sql) => later(prepare(sql));
  db.batch = async (list) => (await wait(), batch(list));
}

test("復原：只認自己剛剛留下的那一筆", async () => {
  const w = await world();
  const before = w.all("SELECT key, ver, value_json FROM settings ORDER BY key");
  const kinds = domains.flatMap((d) => Object.keys(d.undos ?? {}));
  assert.ok(kinds.length > 30 && kinds.includes("id.batch"));
  for (const kind of kinds.filter((k) => k !== "id.batch")) for (const who of ["consumer", "super"]) assert.equal((await w.as(who).post(`/undo/${kind}:x`)).status, 404, `${who} ${kind}`);
  assert.deepEqual(w.all("SELECT key, ver, value_json FROM settings ORDER BY key"), before);
});

test("復原沒有成功的可以再按一次；別人的不能按", async () => {
  const w = await world();
  w.env.DB.raw.exec("INSERT INTO undo (id, by_id, at, until, kind, label, data_json) VALUES ('un_a', 'partner', '2026-12-01', '2099-01-01', 'orders.review', '', '{\"was\":[],\"events\":[]}')");
  assert.equal((await w.as("newbie").post("/undo/un_a")).status, 404);
  for (const n of [1, 2]) assert.equal((await w.as("partner").post("/undo/un_a")).status, 409, `第 ${n} 次`);
});

test("兩個人同時審同一筆：只有一個算數，資格、紀錄、復原都跟著贏的那一個", async () => {
  for (const order of [["president", "secretary"], ["secretary", "president"]] as const) {
    const w = await world();
    const id = (await w.as("partner").post("/orders", { course: "c-class" })).body.order.id;
    for (const who of order) await w.as(who).get("/orders");
    slow(w);
    const [a, b] = await Promise.all([w.as(order[0]).post("/orders/review", { ids: [id], ok: true }), w.as(order[1]).post("/orders/review", { ids: [id], ok: false, why: "示範原因" })]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409], JSON.stringify([a.body, b.body]));
    const o = w.one("SELECT state, by_id FROM orders WHERE id = ?", id);
    assert.deepEqual([o.state, o.by_id], a.status === 200 ? ["ok", order[0]] : ["back", order[1]]);
    assert.deepEqual(w.all("SELECT state FROM enrollments WHERE member_id = 'partner' AND course_id = 'c-class'").map((x) => x.state), o.state === "ok" ? ["ok"] : []);
    assert.deepEqual(w.all("SELECT what FROM order_events WHERE order_id = ? AND what <> 'send'", id).map((x) => x.what), [o.state]);
  }
});

test("審核的復原：後來別人又處理過、或他已經重新報名的，不會被蓋回去", async () => {
  const w = await world();
  const join = async (): Promise<string> => (await w.as("partner").post("/orders", { course: "c-class" })).body.order.id;
  const first = await join();
  const back = await w.as("president").post("/orders/review", { ids: [first], ok: false, why: "示範原因" });
  const again = await join();
  assert.equal((await w.as("president").post(`/undo/${back.body.undo.id}`)).status, 409);
  assert.deepEqual(w.all("SELECT id, state FROM orders ORDER BY at, id").filter((x) => x.state === "pending").map((x) => x.id), [again], "不會變成兩筆都在等審核");
  // 一次兩筆，其中一筆後來被總部移除：復原只動自己那一筆
  const other = (await w.as("partner2").post("/orders", { course: "c-class" })).body.order.id;
  const ok = await w.as("president").post("/orders/review", { ids: [again, other], ok: true });
  assert.equal(ok.body.done, 2);
  assert.equal((await w.as("super").post(`/orders/${other}/out`, { why: "示範" })).status, 200);
  assert.equal((await w.as("president").post(`/undo/${ok.body.undo.id}`)).status, 200);
  assert.deepEqual([again, other].map((id) => w.one("SELECT state FROM orders WHERE id = ?", id).state), ["pending", "out"]);
  assert.deepEqual(w.all("SELECT member_id, state FROM enrollments WHERE course_id = 'c-class' AND member_id LIKE 'partner%'"), [{ member_id: "partner", state: "pending" }]);
});

test("邀請碼：同時送很多個也一樣只有五次；停十分鐘；對的那一次照樣開通", async () => {
  const w = await world();
  const join = (code: string) => w.as("newbie").post("/orders", { course: "c-invite", code });
  await w.as("newbie").get("/orders");
  slow(w);
  const got = (await Promise.all(Array.from({ length: 12 }, (_, i) => join(`WRONG${i}`)))).map((r) => r.status);
  assert.equal(got.filter((s) => s === 403).length, 4);
  assert.equal(got.filter((s) => s === 429).length, 8);
  assert.equal((await join("DEMO5678")).status, 429, "停著的時候，對的也先不收");
  w.env.DB.raw.exec("UPDATE code_tries SET until = '2020-01-01T00:00:00.000Z'");
  assert.equal((await join("還是不對")).body.error.message, "邀請碼不對，還可以再試 4 次");
  const ok = await join("demo5678");
  assert.deepEqual([ok.status, ok.body.order.state], [200, "ok"], JSON.stringify(ok.body));
  assert.deepEqual(w.all("SELECT * FROM code_tries"), []);
});

test("別人傳上來的網頁檔只能下載；向量圖裡面的程式不會跑；PDF 和照片照樣直接看", async () => {
  const w = await world({ env: { MEDIA_URL_SECRET: "示範" } });
  const p = w.as("president");
  const open = async (name: string, mime: string): Promise<Response> => {
    const f = await upload(p, name, `示範內容 ${name}`, mime);
    const id = studioId("f");
    await publish(p, "c-class", (d) => void d.lessons["l-class1"]!.files.push({ id, main: false, name: f.name, kind: "file", type: "file", key: f.key, hash: f.hash, url: null, size: 1, mime: f.mime }));
    const t = await p.post(`/materials/${id}/open`, { play: true });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    return p.raw(t.body.url);
  };
  for (const [name, mime] of [["說明.html", "text/html"], ["資料.xml", "application/xml"], ["頁面.xhtml", "application/xhtml+xml"]] as const) {
    const r = await open(name, mime);
    assert.match(r.headers.get("content-disposition") ?? "", /^attachment/, name);
    assert.doesNotMatch(r.headers.get("content-type") ?? "", /html|xml/, name);
    assert.match(r.headers.get("content-security-policy") ?? "", /sandbox/, name);
  }
  assert.match((await open("圖.svg", "image/svg+xml")).headers.get("content-security-policy") ?? "", /sandbox/);
  for (const [name, mime] of [["講義.pdf", "application/pdf"], ["照片.png", "image/png"]] as const) {
    const r = await open(name, mime);
    assert.deepEqual([r.headers.get("content-type"), (r.headers.get("content-disposition") ?? "").split(";")[0]], [mime, "inline"], name);
    if (mime === "application/pdf") assert.equal(r.headers.get("content-security-policy"), null, "瀏覽器的 PDF 閱讀器遇到這個會打不開");
  }
});

test("新上傳的聲音檔放進課程以後播得出來，也能存到手機", async () => {
  const w = await world({ env: { MEDIA_URL_SECRET: "示範" } });
  const p = w.as("president");
  const f = await upload(p, "錄音.mp3", "ID3 示範", "audio/mpeg");
  const probe = await p.post("/studio/probe", { audio: { key: f.key, seconds: 65, name: f.name } });
  const id = studioId("l");
  await publish(p, "c-class", (d) => {
    d.lessons[id] = blankLesson(id, { title: "錄音", media: probe.body.media.id, minutes: 2 });
    d.order.push(id);
  });
  const play = await p.get(`/lessons/${id}/play`);
  assert.equal(play.status, 200, JSON.stringify(play.body));
  const sound = await p.get(`/lessons/${id}/sound`);
  const r = await p.raw(sound.body.url);
  assert.deepEqual([r.status, r.headers.get("content-type"), await r.text()], [200, "audio/mpeg", "ID3 示範"]);
  assert.equal((await w.as("newbie").get(`/lessons/${id}/play`)).status, 403, "沒有報名的人拿不到");
});
