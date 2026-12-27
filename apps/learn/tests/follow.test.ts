/** 跟上會員中心（接真的會員中心程式）：合併、拆回、刪除、中心合併，和會員中心發的通知。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { renameUnits, SYSTEM, U1, U2 } from "../../id/dev/seed.ts";
import { as } from "../../id/tests/world.ts";
import { follow } from "../src/domains/members/follow.ts";
import { allDomains, knowDomains } from "../src/kernel/domain.ts";
import { central, LEARN } from "./central.ts";

const AT = "2026-12-01T00:00:00.000Z";
async function start() {
  const z = await central();
  const { w, id } = z;
  renameUnits(id.roster.raw, { [SYSTEM]: "sys1", [U1]: "u1", [U2]: "u2" });
  z.newer();
  /** 用這位會員的身分打行動大學的網址。 */
  const who = async (member: string) => {
    const { token } = await as(id, member);
    return async <T = any>(path: string, body?: unknown): Promise<T> => {
      const res = await w.app.fetch(
        new Request(`${LEARN}/api/v3${path}`, { method: body === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }),
        w.env, w.exec,
      );
      assert.equal(res.status, 200, `${path} ${await res.clone().text()}`);
      await w.drain();
      return (await res.json()) as T;
    };
  };
  return {
    ...z, who,
    /** 每分鐘那一次。 */
    minute: () => follow(z.ctx("/")),
    /** 通知過了十秒（這段時間可以按復原），會員中心才會給。 */
    later: () => id.roster.raw.exec(`UPDATE notices SET at = '${AT}'`),
    told: (member: string) => w.all("SELECT type, title, body, link FROM notices WHERE member_id = ? ORDER BY created_at, id", member),
  };
}
const likes = (z: Awaited<ReturnType<typeof start>>) => z.w.all("SELECT target_id, member_id FROM likes ORDER BY 1, 2").map((x) => `${x.target_id}:${x.member_id}`);

test("在後台按合併：馬上搬過去、讚重新數；拆回也馬上回來；兩邊各收到通知，再跑幾次都不會重複", async () => {
  const z = await start();
  const { w } = z;
  w.env.DB.raw.exec(`
    INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play','l-n1','outsider','${AT}'), ('play','l-n1','consumer','${AT}'), ('play','l-n2','outsider','${AT}');
    INSERT INTO counts (kind, target_id, likes, comments) VALUES ('play','l-n1',2,0), ('play','l-n2',1,0);
    INSERT INTO follows (member_id, kind, target_id, at) VALUES ('outsider','channel','consumer','${AT}');`);
  const boss = await z.who("super");
  const did = await boss<{ merge: string }>("/id/merge/do", { kept: "consumer", dropped: "outsider", ok: "ok" });
  assert.deepEqual(likes(z), ["l-n1:consumer", "l-n2:consumer"], "不用等下一分鐘");
  assert.deepEqual(w.all("SELECT target_id, likes FROM counts WHERE likes > 0 ORDER BY 1"), [{ target_id: "l-n1", likes: 1 }, { target_id: "l-n2", likes: 1 }]);
  assert.deepEqual(w.all("SELECT * FROM follows"), [], "不可以變成訂閱自己");
  assert.deepEqual(z.told("consumer"), [], "還在可以復原的十秒內");
  z.later();
  assert.ok((await z.minute()).told > 0);
  assert.deepEqual(z.told("consumer").map((n) => [n.type, n.link]), [["merged", "/me/settings/account"]]);
  assert.deepEqual(await z.minute(), { done: 0, told: 0 });

  await boss("/id/merge/undo", { id: did.merge });
  assert.deepEqual(likes(z), ["l-n1:consumer", "l-n1:outsider", "l-n2:outsider"]);
  assert.deepEqual(w.all("SELECT target_id, likes FROM counts WHERE likes > 0 ORDER BY 1"), [{ target_id: "l-n1", likes: 2 }, { target_id: "l-n2", likes: 1 }]);
  z.later();
  await w.drain(true);
  await z.minute();
  await z.minute();
  assert.deepEqual([z.told("consumer").length, z.told("outsider").length], [2, 1]);
});
test("做到一半壞掉：下一次從沒做完的那一件再來，不漏也不多；通知照樣送到", async () => {
  const z = await start();
  const { w } = z;
  w.env.DB.raw.exec(`INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play','l-n1','outsider','${AT}'); INSERT INTO counts (kind, target_id, likes, comments) VALUES ('play','l-n1',1,0);`);
  w.env.WATCH.raw.exec(`INSERT INTO watch_days (member_id, day, unit_id, seconds) VALUES ('outsider','2026-12-01','',60), ('consumer','2026-12-01','',40)`);
  const boss = await as(z.id, "super");
  await boss.ok("merge/do", { kept: "consumer", dropped: "outsider", ok: "ok" });
  z.later();
  const real = allDomains();
  let broken = true;
  knowDomains([{ name: "壞掉的", tables: {}, routes: [], merged: async () => { if (broken) throw new Error("剛好斷線"); } }, ...real]);
  try {
    await assert.rejects(z.minute(), /剛好斷線/);
    assert.equal(z.told("consumer").length, 1, "搬資料壞掉，通知照樣要到");
    broken = false;
    assert.deepEqual(await z.minute(), { done: 1, told: 0 });
  } finally {
    knowDomains(real);
  }
  assert.deepEqual(likes(z), ["l-n1:consumer"]);
  assert.deepEqual({ ...w.env.WATCH.raw.prepare("SELECT member_id, seconds FROM watch_days").get() }, { member_id: "consumer", seconds: 100 }, "時數不可以加兩次");
  assert.equal(z.told("consumer").length, 1);
});
test("同時跑兩個：只有一個會做；上一個中斷了，五分鐘後換人接手", async () => {
  const z = await start();
  const boss = await as(z.id, "super");
  await boss.ok("merge/do", { kept: "consumer", dropped: "outsider", ok: "ok" });
  z.w.env.DB.raw.exec(`INSERT INTO follow (id, locked_until) VALUES (1, '${new Date(Date.now() + 60_000).toISOString()}')`);
  assert.deepEqual(await z.minute(), { done: 0, told: 0 });
  z.w.env.DB.raw.exec("UPDATE follow SET locked_until = '2026-12-01T00:00:00.000Z'");
  assert.equal((await z.minute()).done, 1);
});
test("永久刪除帳號：他的東西刪掉，讚的數字跟著少", async () => {
  const z = await start();
  const { w } = z;
  w.env.DB.raw.exec(`
    INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play','l-n1','outsider','${AT}'), ('play','l-n1','consumer','${AT}');
    INSERT INTO comments (id, kind, target_id, course_id, lesson_id, member_id, body, created_at) VALUES ('cm1','play','l-n1','c-night','l-n1','outsider','第一則','${AT}');
    INSERT INTO counts (kind, target_id, likes, comments) VALUES ('play','l-n1',2,1);`);
  const boss = await z.who("super");
  await boss("/id/people/delete", { id: "outsider", ok: "ok" });
  assert.deepEqual(likes(z), ["l-n1:consumer", "l-n1:outsider"], "還在可以回來的期限內，什麼都不刪");
  await boss("/id/people/purge", { id: "outsider", ok: "ok" });
  assert.deepEqual(likes(z), ["l-n1:consumer"]);
  assert.deepEqual(w.one("SELECT likes, comments FROM counts WHERE target_id = 'l-n1'"), { likes: 1, comments: 0 });
});
test("登出別的裝置、登出全部、帳號被停用：他開著的聊天馬上斷線，只斷該斷的那一台", async () => {
  const z = await start();
  const cut: string[] = [];
  z.w.env.CHAT_INBOX = { idFromName: (n: string) => n, get: (n: string) => ({ fetch: async (url: string, init: { body: string }) => (url.endsWith("/kick") && cut.push(`${n}:${JSON.parse(init.body).sid ?? "全部"}`), Response.json({ data: { looking: [] } })) }) } as never;
  const phone = await z.who("partner");
  const desk = await z.who("partner");
  const { devices } = await phone("/id/session/list");
  const other = devices.find((d: { current: boolean }) => !d.current)!;
  await phone("/id/session/end", { which: other.id });
  assert.deepEqual(cut, [`partner:${other.id}`]);
  await assert.rejects(desk("/id/session/list"));
  await phone("/id/session/end", { which: "all" });
  await (await z.who("super"))("/id/people/off", { id: "consumer", why: "測試" });
  assert.ok(cut.includes("partner:全部") && cut.some((x) => x.startsWith("consumer:")), cut.join());
});

test("審核：審的人收到待辦；按了以後待辦收掉、會員收到結果", async () => {
  const z = await start();
  const me = await as(z.id, "partner");
  await me.ok("me/save", { fields: { rank: "Emerald" } });
  z.later();
  await z.minute();
  assert.deepEqual(z.told("president").map((n) => n.type), ["task"]);
  const boss = await as(z.id, "president");
  const { list } = await boss.ok<{ list: { id: string; member: { id: string } }[] }>("review/list", {});
  await boss.ok("review/decide", { ids: list.filter((x) => x.member.id.startsWith("partner")).map((x) => x.id), ok: true });
  z.later();
  await z.minute();
  assert.deepEqual(z.told("president"), [], "處理好了，不用再看");
  const [n] = z.told("partner");
  assert.deepEqual([n.type, n.title, n.link], ["apply", "資料審核通過了", "/me/settings/profile"]);
});
test("改名字、換中心：以前寫的留言、個人頁馬上一起換，不用一處一處改", async () => {
  const z = await start();
  await (await z.who("partner"))("/comments", { kind: "course", id: "c-night", body: "很有收穫" });
  const other = await z.who("super");
  const seen = async () => {
    const [said] = (await other("/comments?kind=course&id=c-night")).items.filter((x: { body: string }) => x.body === "很有收穫");
    const { who: page } = await other("/people/partner");
    return [said.who, page].map((x) => `${x.name}・${x.center.name ?? x.center}`);
  };
  assert.deepEqual(await seen(), ["林示範・示範一中心", "林示範・示範一中心"]);
  await (await as(z.id, "partner")).ok("me/save", { fields: { legal_name: "林新名" } });
  z.id.roster.raw.exec("UPDATE persons SET unit = 'u2' WHERE id = 'partner'");
  z.newer();
  assert.deepEqual(await seen(), ["林新名・示範二中心", "林新名・示範二中心"]);
});
test("中心合在一起：課程的主辦、網址、報名都換過去，舊網址找得到；拆開又回到原來的中心", async () => {
  const z = await start();
  const { w } = z;
  const free = () => w.one("SELECT h.unit_id, c.url_name FROM course_hosts h JOIN courses c ON c.id = h.course_id WHERE c.id = 'c-free'");
  w.env.DB.raw.exec(`INSERT INTO settings (key, value_json, updated_at) VALUES ('test.units', '["u2","u3"]', '${AT}')`);
  const boss = await z.who("super");
  const did = await boss<{ batch: string }>("/id/units/merge", { from: "u2", to: "u1", ok: "ok" });
  z.newer();
  await z.minute();
  assert.deepEqual(free(), { unit_id: "u1", url_name: "1" });
  assert.equal(w.one("SELECT value_json AS v FROM settings WHERE key = 'test.units'").v, '["u1","u3"]');
  const at = async (path: string) => (await boss<{ kind: string; id: string; to: string | null }>(`/at?path=${encodeURIComponent(path)}`));
  assert.deepEqual(((x) => [x.id, x.to])(await at("/902/1")), ["c-free", "/901/1"], "以前分享出去的網址照樣打得開");
  assert.deepEqual(((x) => [x.kind, x.id])(await at("/center/u2")), ["center", "u1"]);
  assert.deepEqual(((x) => [x.kind, x.id])(await at("/902")), ["center", "u1"]);
  await boss("/id/changes/undo", { batch: did.batch });
  z.newer();
  await z.minute();
  assert.deepEqual(free(), { unit_id: "u2", url_name: "1" });
  assert.deepEqual(((x) => [x.id, x.to])(await at("/902/1")), ["c-free", null]);
  assert.equal(JSON.parse(w.one("SELECT units_json AS v FROM follow").v).u2, undefined);
});
test("待辦：要審核的一人一張、按得動、十分鐘內可以復原；別的中心、檢視別人身分的看不到", async () => {
  const z = await start();
  type Todos = { n: number; groups: { kind: string; n: number; items: { id: string; title: string; lines?: string[]; buttons?: { label: string; path: string; body?: Record<string, unknown> }[] }[] }[]; down: string[] };
  await (await as(z.id, "newbie")).ok("me/save", { fields: { rank: "Gold_Producer", education_center: { id: "u1", text: null } } });
  const boss = await z.who("super");
  const mine = async (ask: typeof boss) => {
    const t = await ask<Todos>("/todos");
    assert.deepEqual(t.down, []);
    return t.groups.filter((g) => ["review", "claim", "dup", "name", "legacy"].includes(g.kind));
  };
  const [g] = await mine(boss);
  assert.deepEqual(g!.items.map((x) => x.title).sort(), ["新人範例 送出中心、獎銜", "等待範例 送出中心"]);
  const card = g!.items.find((x) => x.id === "review:newbie")!;
  assert.ok(card.lines!.includes("中心：示範一中心（原本 示範二中心）") && card.lines!.includes("上手白金：林示範&陳示範"), card.lines!.join());
  assert.equal((await mine(await z.who("reviewer"))).length, 0, "u2 的審核員：獎銜跟著新的中心，不歸他");
  assert.deepEqual((await mine(await z.who("sound"))), []);
  assert.deepEqual((await mine(await z.who("partner"))), []);

  const b = card.buttons![0]!;
  const r = await boss<{ done: number; undo: { id: string; label: string } }>(b.path, b.body);
  assert.deepEqual([r.done, r.undo.label], [2, "已通過"]);
  assert.equal((await mine(boss))[0]!.items.length, 1);
  await boss(`/undo/${r.undo.id}`, {});
  assert.equal((await mine(boss))[0]!.items.length, 2, "按錯可以復原");
  assert.deepEqual(await z.w.app.domains.find((d) => d.name === "members")!.todos!.find((t) => t.kind === "review")!.waiting(z.ctx("/")).then((l) => l.map((x) => x.id).sort()), ["newbie", "waiting"]);
});
