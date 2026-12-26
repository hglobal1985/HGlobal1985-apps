/** 報名：當下開通或等審核、邀請碼、取消、審核、名單、誰可以審、這一堂的幫手、統計。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { JoinPage, JoinResult, MyOrder, RegStats, ReviewPage, RosterPage } from "../src/shared.ts";
import { type World, world } from "./world.ts";

type Post = { status: number; body: any };
const post = (w: World, who: string, path: string, body: unknown = {}): Promise<Post> => w.as(who).post(path, body) as Promise<Post>;
const join = async (w: World, who: string, course: string, code?: string) => (await post(w, who, "/orders", { course, ...(code === undefined ? {} : { code }) })) as { status: number; body: JoinResult & { error?: { code: string; message: string } } };
const mine = async (w: World, who: string) => (await w.as(who).get<{ items: MyOrder[] }>("/orders")).body.items;
const state = (w: World, who: string, course: string) => w.one<{ state: string }>(`SELECT state FROM enrollments WHERE member_id = '${who}' AND course_id = '${course}'`)?.state ?? null;
const notices = (w: World, who: string) => w.all<{ type: string; title: string; body: string }>(`SELECT type, title, body FROM notices WHERE member_id = '${who}' AND type IN ('task', 'order', 'enroll') ORDER BY created_at`).map((n) => `${n.type}:${n.title}`);
/** 把延後幾秒的通知現在就做。 */
const tell = async (w: World) => {
  w.env.DB.raw.exec("UPDATE jobs SET run_at = '2000-01-01T00:00:00.000Z' WHERE kind = 'orders.tell' AND status = 'wait'");
  await w.drain(true);
};
/** 這個人現在能不能審、有幾筆。 */
const wait = async (w: World, who: string) => ((await w.as(who).get<{ groups: { kind: string; n: number }[] }>("/todos")).body.groups.find((g) => g.kind === "order")?.n ?? 0);

test("沒有原價的課：按一次當下開通、順便訂閱、不吵任何人；連按兩下當作成功；按復原就取消", async () => {
  const w = await world();
  const p = (await w.as("partner").get<JoinPage>("/courses/c-free/join")).body;
  assert.deepEqual([p.can, p.review, p.code, p.text], [true, false, false, "按了就報名成功，不用等審核"]);
  const a = await join(w, "partner", "c-free");
  assert.deepEqual([a.status, a.body.order.state, a.body.already, a.body.undo?.label], [200, "ok", false, "已報名"]);
  assert.match(a.body.order.id, /^ORD-\d{8}-[A-Z0-9]{6}$/);
  assert.equal(a.body.order.card?.mine, "ok");
  assert.equal(state(w, "partner", "c-free"), "ok");
  assert.equal(w.one("SELECT 1 AS n FROM follows WHERE member_id = 'partner' AND kind = 'course' AND target_id = 'c-free'")?.n, 1);
  const b = await join(w, "partner", "c-free");
  assert.deepEqual([b.status, b.body.already, b.body.order.id], [200, true, a.body.order.id]);
  await tell(w);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM notices WHERE type IN ('task', 'order', 'enroll')")?.n, 0);
  assert.equal((await w.as("partner").get<JoinPage>("/courses/c-free/join")).body.text, "你已經報名了");
  await post(w, "partner", `/undo/${a.body.undo!.id}`);
  assert.equal(state(w, "partner", "c-free"), null);
  assert.deepEqual(await mine(w, "partner"), []);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM follows WHERE kind = 'course' AND target_id = 'c-free'")?.n, 0);
});

test("兩個請求同時送到：只會有一筆報名", async () => {
  const w = await world();
  const both = await Promise.all([join(w, "partner", "c-free"), join(w, "partner", "c-free")]);
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM orders")?.n, 1);
  assert.equal(new Set(both.map((r) => r.body.order.id)).size, 1);
});

test("有原價的課：等審核 → 通知會長和總部 → 通過才通知本人；復原會把結果收回", async () => {
  const w = await world();
  const page = (await w.as("partner").get<JoinPage>("/courses/c-class/join")).body;
  assert.equal(page.review, true);
  assert.match(page.text, /^送出後由.+審核，通過就會通知你$/);
  const a = await join(w, "partner", "c-class");
  assert.deepEqual([a.body.order.state, a.body.undo?.label, a.body.order.desk.length], ["pending", "已送出報名", 1]);
  const id = a.body.order.id;
  assert.deepEqual(notices(w, "president"), [], "幾秒內還可以復原，先不吵人");
  await tell(w);
  assert.deepEqual([notices(w, "president"), notices(w, "super"), notices(w, "partner")], [["task:有新的報名待審核"], ["task:有新的報名待審核"], []]);
  assert.deepEqual([await wait(w, "president"), await wait(w, "secretary"), await wait(w, "sound"), await wait(w, "reviewer"), await wait(w, "newbie")], [1, 1, 0, 0, 0]);
  assert.equal((await post(w, "newbie", "/orders/review", { ids: [id], ok: true })).status, 403);
  const ok = await post(w, "president", "/orders/review", { ids: [id], ok: true });
  assert.deepEqual([ok.status, ok.body.done, state(w, "partner", "c-class"), await wait(w, "super")], [200, 1, "ok", 0]);
  assert.equal((await post(w, "secretary", "/orders/review", { ids: [id], ok: true })).body.error.message, "這筆報名已經有人處理過了");
  await tell(w);
  assert.deepEqual([notices(w, "partner"), notices(w, "president")], [["order:報名通過了，可以上課了"], []], "處理完，別人的待審核就收掉");
  // 復原：回到等審核，結果通知也收回
  await post(w, "president", `/undo/${ok.body.undo.id}`);
  assert.deepEqual([state(w, "partner", "c-class"), notices(w, "partner"), await wait(w, "president")], ["pending", [], 1]);
  // 退回一定要寫原因
  assert.equal((await post(w, "president", "/orders/review", { ids: [id], ok: false })).body.error.message, "退回要寫原因，他會看到");
  await post(w, "president", "/orders/review", { ids: [id], ok: false, why: "獎銜不符合" });
  await tell(w);
  const [o] = await mine(w, "partner");
  assert.deepEqual([o!.state, o!.why, o!.cancel, state(w, "partner", "c-class")], ["back", "獎銜不符合", false, null]);
  assert.deepEqual(w.all("SELECT title, body FROM notices WHERE member_id = 'partner' AND type = 'order'").map((n: any) => ({ ...n })), [{ title: "報名被退回了", body: "「示範一中心 領導力課程」\n原因：獎銜不符合" }]);
  assert.equal(w.one("SELECT link FROM notices WHERE member_id = 'partner' AND type = 'order'")?.link, o!.card!.path, "結果一律連到課程頁");
  assert.equal((await w.as("partner").get(`/orders/${id}`)).status, 404, "一筆報名的明細頁已經永久移除");
  // 審過的：誰、什麼時候、通過或退回、原因，直接寫在那一列
  const [row] = (await w.as("president").get<ReviewPage>("/orders/review?state=done")).body.items;
  assert.deepEqual(row!.log.map((e) => [e.what, e.title, e.text, !!e.by, !!e.at]), [["back", "會長", "獎銜不符合", true, true]]);
  // 退回以後可以重新報名
  assert.equal((await join(w, "partner", "c-class")).body.order.state, "pending");
  assert.equal((await mine(w, "partner")).length, 2);
});

test("費用還沒公布的課先不收報名；已經報過的不受影響", async () => {
  const w = await world();
  await join(w, "partner", "c-class");
  w.env.DB.raw.exec("UPDATE courses SET price_tba = 1 WHERE id = 'c-class'; UPDATE versions SET n = n + 1");
  // 一般會員先拿舊的課程目錄、背後換新的，所以先打一次
  w.env.MEMORY!.versionsAt = 0;
  await w.as("newbie").get("/courses/c-class/join");
  await w.drain();
  const no = await post(w, "newbie", "/orders", { course: "c-class" });
  assert.deepEqual([no.status, no.body.error.code, no.body.error.message], [409, "price_tba", "費用還沒公布，公布後就可以報名"]);
  const page = (await w.as("newbie").get<JoinPage>("/courses/c-class/join")).body;
  assert.deepEqual([page.can, page.text], [false, "費用還沒公布，公布後就可以報名"]);
  assert.equal((await join(w, "partner", "c-class")).body.already, true);
});

test("馬上復原的審核不會有人收到通知；報名人自己取消，審核的人的待辦也一起不見", async () => {
  const w = await world();
  const id = (await join(w, "partner", "c-class")).body.order.id;
  await tell(w);
  const ok = await post(w, "president", "/orders/review", { ids: [id], ok: true });
  await post(w, "president", `/undo/${ok.body.undo.id}`);
  await tell(w);
  assert.deepEqual(notices(w, "partner"), []);
  const gone = await post(w, "partner", `/orders/${id}/cancel`);
  assert.deepEqual([gone.status, await wait(w, "president"), w.one("SELECT COUNT(*) AS n FROM orders")?.n, w.one("SELECT COUNT(*) AS n FROM order_events")?.n], [200, 0, 0, 0]);
  await post(w, "partner", `/undo/${gone.body.undo.id}`);
  assert.deepEqual([state(w, "partner", "c-class"), await wait(w, "president"), w.one("SELECT COUNT(*) AS n FROM order_events")?.n], ["pending", 1, 1]);
  assert.equal((await post(w, "newbie", `/orders/${id}/cancel`)).status, 404, "只能取消自己的");
});

test("指定邀請制：沒有邀請碼等審核、有邀請碼當下開通；連錯五次停十分鐘", async () => {
  const w = await world();
  const p = (await w.as("newbie").get<JoinPage>("/courses/c-invite/join")).body;
  assert.deepEqual([p.can, p.review, p.code], [true, true, true]);
  const ask = await join(w, "newbie", "c-invite");
  assert.deepEqual([ask.body.order.state, ask.body.order.via], ["pending", "ask"]);
  await tell(w);
  assert.equal(await wait(w, "super"), 1);
  const codes: string[] = [];
  for (let i = 0; i < 6; i++) codes.push((await join(w, "newbie", "c-invite", "xxx")).body.error!.message);
  assert.deepEqual([codes[0], codes[3], codes[4], codes[5]], ["邀請碼不對，還可以再試 4 次", "邀請碼不對，還可以再試 1 次", "邀請碼連續打錯 5 次，請 10 分鐘後再試", "邀請碼打錯太多次，請 10 分鐘後再試"]);
  assert.equal((await join(w, "newbie", "c-invite", "demo5678")).status, 429, "停的時候打對也不行");
  w.env.DB.raw.exec("UPDATE code_tries SET until = '2000-01-01T00:00:00.000Z'");
  const ok = await join(w, "newbie", "c-invite", " demo5678 ");
  assert.deepEqual([ok.body.order.state, ok.body.order.via, state(w, "newbie", "c-invite")], ["ok", "invite", "ok"]);
  assert.deepEqual([w.one("SELECT COUNT(*) AS n FROM orders")?.n, w.one("SELECT COUNT(*) AS n FROM code_tries")?.n, await wait(w, "super")], [1, 0, 0], "原本等審核的那一筆撤掉");
  await tell(w);
  assert.deepEqual([notices(w, "super"), notices(w, "newbie")], [["enroll:有人用邀請碼加入課程"], []]);
});

test("不能報名的：獎銜不夠、不用報名、沒上架、訪客、下架", async () => {
  const w = await world();
  w.env.DB.raw.exec("UPDATE courses SET min_rank = 'Platinum', president_ok = 1 WHERE id = 'c-free'; UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  const no = await join(w, "newbie", "c-free");
  assert.deepEqual([no.status, no.body.error?.code], [403, "rank"]);
  assert.match(no.body.error!.message, /以上（會長也可以）才能觀看$/);
  const p = (await w.as("newbie").get<JoinPage>("/courses/c-free/join")).body;
  assert.deepEqual([p.can, p.text], [false, no.body.error!.message]);
  assert.equal((await join(w, "president", "c-free")).body.order.state, "ok", "會長不看獎銜");
  assert.equal((await join(w, "partner", "c-good")).body.error?.message, "這門課不用報名，直接就能看");
  assert.equal((await join(w, "partner", "c-draft")).status, 409);
  assert.equal((await w.as("partner").get("/courses/c-draft/join")).status, 404);
  assert.equal((await w.as("guest").post("/orders", { course: "c-free" })).status, 401);
  const g = (await w.as("guest").get<JoinPage>("/courses/c-class/join")).body;
  assert.deepEqual([g.can, g.order], [false, null]);
  assert.equal((await join(w, "founder", "c-class")).body.error?.message, "這門課不用報名，直接就能看", "創辦人都直接看");
});

test("一次多勾、移除資格、名單和匯出、只看得到自己負責的", async () => {
  const w = await world();
  const ids: string[] = [];
  for (const who of ["partner", "newbie", "consumer"]) ids.push((await join(w, who, "c-invite")).body.order.id);
  const list = (await w.as("super").get<ReviewPage>("/orders/review")).body;
  assert.deepEqual([list.wait, list.items.map((r) => r.who.name).length, list.items[0]!.need], [3, 3, true]);
  assert.deepEqual((await w.as("president").get<ReviewPage>("/orders/review")).body.items.map((r) => r.who.id), ["partner"], "會長只看自己中心的學員");
  assert.equal((await w.as("newbie").get("/orders/review")).status, 403);
  assert.equal((await post(w, "president", "/orders/review", { ids, ok: true })).body.done, 1, "不是他負責的不會動到");
  const rest = await post(w, "secretary", "/orders/review", { ids, ok: true });
  assert.deepEqual([rest.body.done, rest.body.undo.label], [2, "已通過 2 筆"]);
  const roster = (await w.as("super").get<RosterPage>("/courses/c-invite/roster")).body;
  assert.deepEqual([roster.kind, roster.n, roster.remove], ["orders", { all: 3, ok: 3, pending: 0, invite: 0 }, true]);
  assert.equal((await w.as("newbie").get("/courses/c-invite/roster")).status, 403);
  const out = await post(w, "sound", `/orders/${ids[1]}/out`, { why: "重複報名" });
  assert.deepEqual([out.status, state(w, "newbie", "c-invite")], [200, null], "主辦中心的音控可以管這門課");
  await tell(w);
  assert.ok(notices(w, "newbie").includes("order:報名資格被移除了"));
  const res = await w.as("super").raw("/api/v3/courses/c-invite/roster.csv");
  const bytes = new Uint8Array(await res.arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], "開頭的記號，Excel 才認得中文");
  assert.match(res.headers.get("content-disposition")!, /filename\*=UTF-8''/);
  assert.deepEqual([text.startsWith("姓名,獎銜,中心,報名方式,狀態,報名時間,上手白金,上手鑽石"), text.split("\r\n").length, text.includes("已移除")], [true, 4, true]);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM audit WHERE action = 'roster.export'")?.n, 1);
  // 不用報名的：訂閱名單
  await post(w, "partner", "/follow", { kind: "course", id: "c-good", on: true });
  const subs = (await w.as("super").get<RosterPage>("/courses/c-good/roster")).body;
  assert.deepEqual([subs.kind, subs.items.map((r) => r.who.id), subs.remove], ["follows", ["partner"], false]);
});

test("審核和匯出看得到上手白金、上手鑽石；會員中心沒回答要寫暫時讀不到，不可以寫成沒有", async () => {
  const w = await world();
  await join(w, "partner", "c-class");
  assert.match((await w.as("super").get<ReviewPage>("/orders/review")).body.items[0]!.up, /^上手白金 .+/);
  const csv = async () => (await w.as("super").raw("/api/v3/orders/review.csv")).text();
  assert.match((await csv()).split("\r\n")[0]!, /^\uFEFF?報名編號,姓名,獎銜,中心,上手白金,上手鑽石,課程/);
  const real = w.roster.lines;
  w.roster.lines = () => Promise.reject(new Error("問不到"));
  assert.equal((await w.as("super").get<ReviewPage>("/orders/review")).body.items[0]!.up, "上手白金 暫時讀不到・上手鑽石 暫時讀不到");
  assert.ok((await csv()).includes("暫時讀不到,暫時讀不到"));
  w.roster.lines = real;
  assert.equal((await w.as("newbie").raw("/api/v3/orders/review.csv")).status, 403);
});

test("誰審核報名：指定中心、指定上手的團隊；可以拿掉、可以復原", async () => {
  const w = await world();
  const put = (body: unknown) => w.as("super").put("/admin/review-rules", body) as Promise<Post>;
  assert.equal((await w.as("president").put("/admin/review-rules", { kind: "center", target: "u1", member: "newbie", on: true })).status, 403);
  assert.equal((await put({ kind: "center", target: "u99", member: "newbie", on: true })).status, 400);
  const set = await put({ kind: "center", target: "u1", member: "newbie", on: true });
  assert.equal(set.status, 200);
  // 秘書也要找得到人來指定；沒有這一頁的人不行。
  assert.ok((await w.as("secretary").get<{ items: { id: string }[] }>("/admin/review-rules/people?q=" + encodeURIComponent("新人"))).body.items.some((x) => x.id === "newbie"));
  assert.equal((await w.as("president").get("/admin/review-rules/people?q=a")).status, 403);
  const rules = (await w.as("super").get("/admin/review-rules")).body.items;
  assert.deepEqual(rules.map((r: any) => [r.kind, r.target.name, r.people.map((p: any) => p.id)]), [["center", "示範一中心", ["newbie"]]]);
  const id = (await join(w, "partner", "c-class")).body.order.id;
  await tell(w);
  assert.deepEqual([notices(w, "newbie"), notices(w, "super")], [["task:有新的報名待審核"], []], "有專門指定的人，總部就不用再收");
  assert.equal(await wait(w, "newbie"), 1);
  await post(w, "super", `/undo/${set.body.undo.id}`);
  w.env.MEMORY!.versionsAt = 0;
  await wait(w, "newbie");
  await w.drain();
  assert.equal(await wait(w, "newbie"), 0);
  assert.equal((await post(w, "newbie", "/orders/review", { ids: [id], ok: true })).status, 403);
});

test("這一堂的幫手：邀請網址只能用一次、24 小時內有效，加入後只能審這一堂", async () => {
  const w = await world();
  assert.equal((await post(w, "partner", "/courses/c-class/helper-invites", { review: true })).status, 403);
  const inv = await post(w, "president", "/courses/c-class/helper-invites", { review: true });
  const token = /^\/review-invite\/([\w-]{24})$/.exec(inv.body.path)![1]!;
  const page = (await w.as("newbie").get(`/helper-invites/${token}`)).body;
  assert.deepEqual([page.state, page.title, page.review, page.edit], ["open", "示範一中心 領導力課程", true, false]);
  assert.equal((await post(w, "newbie", `/helper-invites/${token}/accept`)).body.state, "mine");
  assert.equal((await post(w, "newbie", `/helper-invites/${token}/accept`)).body.state, "mine", "再按一次也沒關係");
  assert.equal((await post(w, "consumer", `/helper-invites/${token}/accept`)).status, 410);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM notices WHERE member_id = 'president' AND type = 'role' AND title = '幫手已經加入'")?.n, 1);
  const a = (await join(w, "partner", "c-class")).body.order.id;
  const b = (await join(w, "partner", "c-invite")).body.order.id;
  w.env.MEMORY!.versionsAt = 0;
  assert.equal((await post(w, "newbie", "/orders/review", { ids: [a, b], ok: true })).body.done, 1);
  assert.deepEqual([state(w, "partner", "c-class"), state(w, "partner", "c-invite")], ["ok", "pending"]);
  w.env.DB.raw.exec("UPDATE helper_invites SET used_by = NULL, until = '2000-01-01T00:00:00.000Z'");
  assert.match((await post(w, "consumer", `/helper-invites/${token}/accept`)).body.error.message, /超過 24 小時/);
  assert.equal((await w.as("newbie").get("/helper-invites/nothing")).status, 404);
});

test("報名統計：月份補滿、依中心課程系列；可以只看一個中心", async () => {
  const w = await world();
  for (const who of ["partner", "newbie", "consumer"]) await join(w, who, "c-free");
  await join(w, "partner", "c-class");
  const s = (await w.as("super").get<RegStats>("/admin/reg-stats?months=6")).body;
  assert.deepEqual([s.total, s.months.length, s.months.at(-1)!.n], [{ orders: 4, people: 3, ok: 3, pending: 1, back: 0 }, 6, 4]);
  assert.deepEqual(s.courses.map((x) => [x.id, x.n, x.pending]), [["c-free", 3, 0], ["c-class", 1, 1]]);
  assert.equal(s.hours.reduce((a, b) => a + b, 0), 4);
  assert.deepEqual((await w.as("super").get<RegStats>("/admin/reg-stats?unit=u1")).body.courses.map((x) => x.n), [1, 1]);
  assert.equal((await w.as("president").get("/admin/reg-stats")).status, 403);
});
