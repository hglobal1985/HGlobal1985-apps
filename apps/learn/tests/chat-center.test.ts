/** 中心廣播系統、寰宇總部的兩個開關：誰看得到、誰能發、會員看到的是中心不是人、預覽版只先存著。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { RoleCode } from "../src/shared.ts";
import { start as begin } from "./chat-world.ts";
import type { WorldOptions } from "./world.ts";

const AT = "2026-01-01T00:00:00.000Z";
async function start(more: WorldOptions = {}) {
  const w = await begin(more);
  const editor = (unit: string, member: string) => w.env.DB.raw.prepare("INSERT INTO course_editors (unit_id, member_id, by_id, created_at, updated_at) VALUES (?, ?, 'super', ?, ?)").run(unit, member, AT, AT);
  const post = (member: string, roles: { role: RoleCode; unit: string | null }[]) => void (w.cards.find((x) => x.id === member)!.roles = roles);
  const cast = async (who: string, d: object) => {
    const r = await w.as(who).post("/chat/broadcast", { sender: "c-u1", body: "", parts: [], filter: {}, ...d });
    await w.drain(true);
    return r;
  };
  /** 這位打開 App，回他和某個角色的對話編號（沒有就是 0）。 */
  const conv = async (who: string, peer = "@center:u1"): Promise<number> => {
    w.env.MEMORY!.notes.clear();
    await w.as(who).get("/notices/pulse");
    await w.drain();
    return Number((w.env.CHAT.raw.prepare("SELECT conv_id FROM chat_members WHERE sub = ? AND peer_sub = ?").get(who, peer) as { conv_id: number } | undefined)?.conv_id ?? 0);
  };
  const desk = async (who: string) => (await w.list(who, "?tab=center")).desk;
  return Object.assign(w, { editor, post, cast, conv, desk });
}

test("看得到「中心廣播系統」的人：超級管理員和秘書全部中心、六種職務自己的中心、那個中心的小編；別人都沒有", async () => {
  const w = await start();
  w.editor("u1", "partner2");
  w.editor("u2", "partner"); // 不是他的中心：不算
  const units = async (who: string) => ((await w.desk(who))?.units ?? []).map((x: any) => x.id);
  for (const who of ["super", "secretary"]) assert.ok((await units(who)).length > 2, who);
  assert.deepEqual([await units("president"), await units("sound"), await units("reviewer"), await units("partner2")], [["u1"], ["u1"], ["u2"], ["u1"]]);
  for (const role of ["course", "ticket", "activity"] as const) {
    w.post("newbie", [{ role, unit: "u2" }]);
    assert.equal((await w.as("newbie").get("/chat?as=c-u2")).status, 200, role);
    assert.equal((await w.as("newbie").get("/chat?as=c-u1")).status, 403, role);
  }
  for (const who of ["partner", "founder", "consumer"]) {
    assert.equal(await w.desk(who), null, who);
    assert.equal((await w.as(who).get("/chat?as=c-u1")).status, 403, who);
    assert.equal((await w.cast(who, { body: "假冒" })).status, 403, who);
  }
  assert.equal((await w.as("president").get("/chat?as=c-沒有這個")).status, 403);
});

test("中心廣播：只有那個中心的會員收到，看到的是中心、不知道是哪一位；回覆進那個中心的信箱，別的中心看不到", async () => {
  const w = await start();
  await w.phone("president");
  const n = (await w.as("sound").post("/chat/broadcast/count", { sender: "c-u1", filter: {} })).body.n;
  assert.equal((await w.cast("sound", { body: "想發到別的中心", filter: { units: ["u2"] } })).status, 400, "挑別的中心也發不過去");
  const r = await w.cast("sound", { body: "週六大掃除" });
  assert.deepEqual([r.status, r.body.item.total, r.body.item.to, r.body.item.sender], [200, n, "示範一中心的全部會員", "c-u1"]);
  const top = await w.desk("president");
  assert.deepEqual([top.text, top.at > AT], ["週六大掃除", true], "還沒有人打開，那一列就先顯示剛發的");
  const id = await w.conv("partner");
  assert.ok(id);
  assert.equal(await w.conv("newbie"), 0, "二中心的會員收不到");
  const seen = (await w.as("partner").get(`/chat/${id}?open=1`)).body;
  assert.deepEqual([seen.peer.name, seen.items.map((m: any) => m.body), JSON.stringify(seen).includes("音控範例")], ["示範一中心", ["週六大掃除"], false]);
  assert.ok((await w.list("partner", "?tab=center")).items.some((x: any) => x.peer.id === "@center:u1"));
  const before = w.o.pushes.length;
  await w.say("partner", id, "我會到");
  assert.equal(w.o.pushes.length, before + 1, "會長的手機響一次");
  assert.deepEqual([(await w.desk("sound")).units[0].unread, (await w.desk("president")).text, (await w.desk("reviewer")).unread], [1, "我會到", 0]);
  const dots = (await w.as("president").get("/notices/pulse")).body;
  assert.equal(dots.chat - dots.mine - dots.box, 1, "底部的紅點也算到自己中心的");
  const mails = await w.list("president", "?as=c-u1");
  assert.deepEqual([mails.self, mails.items[0].peer.id, mails.items[0].unread], ["示範一中心", "partner", 1]);
  assert.equal((await w.as("reviewer").get(`/chat/${id}?as=c-u1`)).status, 403);
  assert.equal((await w.as("reviewer").get(`/chat/${id}?as=c-u2`)).status, 404, "用自己的中心也打不開別的中心的對話");
  assert.equal((await w.as("reviewer").get("/chat/search?q=我會到&msgs=1&as=c-u1")).status, 403);
  const back = await w.say("president", id, "謝謝", { as: "c-u1" });
  assert.equal(back.body.items[0].by, "會長範例");
  const after = (await w.as("partner").get(`/chat/${id}`)).body;
  assert.deepEqual([after.items.at(-1).body, JSON.stringify(after).includes("會長範例")], ["謝謝", false]);
  // 群發紀錄：同一個中心的人都管得到，別的中心、發的人以外的一般會員不行
  const bc = r.body.item.id;
  assert.equal((await w.as("president").get("/chat/broadcast?sender=c-u1")).body.items[0].by, "音控範例");
  assert.deepEqual([(await w.as("reviewer").post(`/chat/broadcast/${bc}/erase`, {})).status, (await w.as("reviewer").get(`/chat/broadcast/${bc}/readers`)).status, (await w.as("reviewer").get("/chat/broadcast?sender=c-u1")).status], [404, 404, 403]);
  assert.equal((await w.as("president").post(`/chat/broadcast/${bc}/erase`, {})).status, 200);
  await w.drain(true);
  assert.ok(!(await w.as("partner").get(`/chat/${id}`)).body.items.some((m: any) => m.body === "週六大掃除"));
});

test("職務或小編拿掉的當下就看不到；換中心的會員舊對話留著，不再收到舊中心的新廣播", async () => {
  const w = await start();
  w.editor("u1", "partner2");
  await w.cast("president", { body: "第一次" });
  const id = await w.conv("partner");
  assert.equal((await w.as("sound").get("/chat?as=c-u1")).status, 200);
  w.post("sound", []);
  assert.deepEqual([(await w.as("sound").get("/chat?as=c-u1")).status, (await w.as("sound").post(`/chat/${id}/send`, { items: [{ text: "還在" }], as: "c-u1" })).status, await w.desk("sound")], [403, 403, null]);
  assert.equal((await w.as("partner2").get("/chat?as=c-u1")).status, 200);
  const me = w.cards.find((x) => x.id === "partner")!;
  me.center = { id: "u2", name: "示範二中心" };
  await w.cast("president", { body: "第二次" });
  assert.equal(await w.conv("partner"), id);
  assert.deepEqual((await w.as("partner").get(`/chat/${id}?open=1`)).body.items.map((m: any) => m.body), ["第一次"]);
});

test("寰宇總部兩個開關：看和回覆、群發分開擋；超級管理員固定都可以；舊畫面送來的名單照原本的開關；可以復原", async () => {
  const w = await start();
  const set = (people: object[]) => w.as("super").put("/admin/chat/secretaries", { people });
  const can = async (who: string) => {
    const hq = (await w.as(who).get("/chat/broadcast/access")).body.hq;
    return [(await w.as(who).get("/chat?as=sec")).status, !!(await w.list(who)).top.box, hq, (await w.as(who).post("/chat/broadcast/count", { sender: "hq", filter: {} })).status];
  };
  assert.deepEqual([await can("super"), await can("secretary"), await can("partner")], [[200, true, true, 200], [200, true, true, 200], [403, false, false, 403]]);
  const r = await set([{ id: "partner", read: true, send: false }, { id: "sound", read: false, send: true }]);
  assert.deepEqual(r.body.secretaries.map((x: any) => [x.id, x.read, x.send]), [["partner", true, false], ["sound", false, true]]);
  assert.deepEqual(r.body.supers.map((x: any) => x.id), ["super"]);
  assert.deepEqual([await can("partner"), await can("sound"), await can("secretary"), await can("super")], [[200, true, false, 403], [403, false, true, 200], [403, false, false, 403], [200, true, true, 200]]);
  const id = await w.open("consumer", "@secretary");
  await w.say("consumer", id, "請問");
  assert.equal((await w.as("sound").post(`/chat/${id}/send`, { items: [{ text: "不行" }], as: "sec" })).status, 403);
  assert.equal((await w.as("sound").post(`/chat/${id}/read`, { seq: 1, as: "sec" })).status, 403);
  assert.equal((await w.say("partner", id, "可以", { as: "sec" })).status, 200);
  assert.equal((await w.cast("partner", { sender: "hq", body: "不行" })).status, 403);
  assert.equal((await w.cast("sound", { sender: "hq", body: "可以" })).status, 200);
  const old = await w.as("super").put("/admin/chat/secretaries", { ids: ["partner", "sound", "reviewer"] });
  assert.deepEqual(old.body.secretaries.map((x: any) => [x.id, x.read, x.send]), [["partner", true, false], ["sound", false, true], ["reviewer", true, true]]);
  assert.equal((await w.as("super").post(`/undo/${old.body.undo.id}`)).status, 200);
  assert.deepEqual((await w.as("super").get("/admin/chat")).body.secretaries.map((x: any) => [x.id, x.read, x.send]), [["partner", true, false], ["sound", false, true]]);
});

test("預覽版：中心廣播只先存著、不排工作、會員收不到；正式版上按「發出」才送，名單重算；沒按的不會自己發", async () => {
  const w = await start({ env: { PREVIEW: "1" } });
  const r = await w.cast("president", { body: "先存著" });
  const id = r.body.item.id;
  assert.equal(r.body.item.state, "hold");
  const raw = () => w.env.CHAT.raw.prepare("SELECT state, everyone, rev FROM chat_broadcasts WHERE id = ?").get(id) as object;
  assert.deepEqual({ ...raw() }, { state: "hold", everyone: 0, rev: 0 });
  assert.equal(await w.conv("partner"), 0);
  assert.equal((await w.as("partner").post("/chat/open", { to: "@center:u1" })).status, 409);
  assert.equal((await w.as("president").post(`/chat/broadcast/${id}/go`, {})).status, 409);
  w.env.PREVIEW = undefined as never;
  await w.drain(true);
  assert.equal(await w.conv("partner"), 0, "上線了也不會自己發");
  w.cards.find((x) => x.id === "partner2")!.center = { id: "u2", name: "示範二中心" };
  assert.equal((await w.as("reviewer").post(`/chat/broadcast/${id}/go`, {})).status, 404);
  const go = await w.as("president").post(`/chat/broadcast/${id}/go`, {});
  await w.drain(true);
  assert.deepEqual([go.status, go.body.item.state, go.body.item.total], [200, "live", r.body.item.total - 1]);
  assert.ok(await w.conv("partner"));
  assert.equal(await w.conv("partner2"), 0);
  assert.equal((await w.as("president").post(`/chat/broadcast/${id}/go`, {})).status, 400, "按第二次不會再發一次");
});
