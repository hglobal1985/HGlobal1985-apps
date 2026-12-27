/** 刪除帳號（接真的會員中心程式）：名字留著、對話封存、別人看不到他的東西；期限內回來全部恢復；永久清除以後只剩名字和對話。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { appLogin, as, partner } from "../../id/tests/world.ts";
import { hideMember, returnMember } from "../src/domains/members/apply.ts";
import { follow } from "../src/domains/members/follow.ts";
import { sinceThen } from "../src/domains/ops/backup/gone.ts";
import { pushTo } from "../src/domains/notices/push.ts";
import { central, LEARN } from "./central.ts";

const AT = "2026-12-01T00:00:00.000Z";
async function start() {
  const z = await central();
  const { w, id } = z;
  partner(id);
  z.newer();
  const ask = (token: string) => async <T = any>(path: string, body?: unknown): Promise<{ status: number; body: T }> => {
    const res = await w.app.fetch(new Request(`${LEARN}/api/v3${path}`, { method: body === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), w.env, w.exec);
    await w.drain();
    return { status: res.status, body: (await res.json()) as T };
  };
  const who = async (member: string) => ask((await as(id, member)).token);
  /** 林示範用他的 LINE 登入（刪除以後再來也是這一個）。 */
  const line = async () => {
    const s = await appLogin(id, id.browser());
    return { id: s.answer.card.id, name: s.answer.card.name, ask: ask(s.token) };
  };
  const me = await line();
  const boss = await who("super");
  const conv = (await me.ask("/chat/open", { to: "super" })).body.id as number;
  await me.ask(`/chat/${conv}/send`, { items: [{ text: "示範：明天見" }] });
  w.env.DB.raw.exec(`
    INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play','l-n1','partner','${AT}');
    INSERT INTO comments (id, kind, target_id, course_id, lesson_id, member_id, body, created_at) VALUES ('cm1','play','l-n1','c-night','l-n1','partner','很有收穫','${AT}');
    INSERT INTO counts (kind, target_id, likes, comments) VALUES ('play','l-n1',1,1);
    INSERT INTO lists (id, member_id, title, slug, created_at, updated_at) VALUES ('l-him', 'partner', '示範清單', 'demo', '${AT}', '${AT}');
    INSERT INTO push_devices (endpoint, id, member_id, p256dh, auth, ua, created_at) VALUES ('https://push.example/x', 'd1', 'partner', '', '', '', '${AT}');`);
  /** 過了一分鐘：名片的舊抄本過期、跟上會員中心。 */
  const minute = async () => {
    z.newer();
    await follow(z.ctx("/"));
    await w.drain();
    z.newer();
  };
  const row = async () => (await boss("/chat")).body.items.find((x: any) => x.id === conv);
  const talk = async () => (await boss("/comments?kind=play&id=l-n1")).body.items.length;
  return { ...z, who, line, me, boss, conv, minute, row, talk };
}

test("他自己刪除：名字留著、標「已刪除」、只能看；留言、清單、個人頁、推播對外都沒有他；資料一筆都沒少", async () => {
  const z = await start();
  const { w, boss, conv, me } = z;
  assert.equal(await z.talk(), 1);
  assert.equal((await me.ask("/id/me/delete", { ok: "ok" })).status, 200);
  await z.minute();
  const r = await z.row();
  assert.deepEqual([r.peer.name, r.peer.gone, r.peer.avatar, r.peer.code, r.text], ["林示範", true, null, null, "示範：明天見"]);
  const page = (await boss(`/chat/${conv}?open`)).body;
  assert.deepEqual([page.peer.name, page.peer.gone, page.items.length], ["林示範", true, 1]);
  const no = await boss(`/chat/${conv}/send`, { items: [{ text: "在嗎" }] });
  assert.deepEqual([no.status, no.body.error.message], [409, "他已經刪除帳號，這份對話封存起來了，只能看"]);
  assert.deepEqual((await boss("/chat/share", { to: ["partner"], items: [{ text: "示範" }] })).body.sent, 0);
  assert.equal((await boss("/chat/friends", { id: "partner" })).body.error.message, "這位會員已經刪除帳號");
  assert.equal((await boss("/chat/tag", { id: "partner", tab: "up", on: true })).status, 409);
  const found = (await boss(`/chat/search?q=${encodeURIComponent("林示")}`)).body;
  assert.deepEqual([found.people.filter((x: any) => x.peer.id === "partner").map((x: any) => [x.peer.name, x.peer.gone]), found.members ?? []], [[["林示範", true]], []]);
  assert.equal((await boss(`/chat/search?q=${encodeURIComponent("明天見")}&msgs=1`)).body.msgs[0].peer.name, "林示範");

  assert.equal(await z.talk(), 0);
  assert.deepEqual(w.one("SELECT likes, comments FROM counts WHERE target_id = 'l-n1'"), { likes: 1, comments: 0 });
  assert.equal((await boss("/lists/l-him")).status, 404);
  assert.equal((await boss("/locker/of/partner")).body.error.message, "這位會員已經刪除帳號");
  const stage = (await boss("/people/partner")).body;
  assert.deepEqual([stage.who.name, stage.joined], ["林示範", false], "他上過台：教材上寫的講師介紹照舊，會員那一半沒有了");
  await boss("/id/people/delete", { id: "consumer", ok: "ok" });
  z.newer();
  const gone = await boss("/people/consumer");
  assert.deepEqual([gone.status, gone.body.error.message], [410, "這位會員已經刪除帳號"]);
  assert.equal((await boss("/likers?kind=play&id=l-n1")).body.items.length, 0);
  assert.equal((await pushTo(z.ctx("/"), "partner", { title: "示範", body: "", link: "/" } as never, { kind: "test" })).devices, 0);
  assert.equal(w.all("SELECT 1 FROM push_devices WHERE member_id = 'partner'").length, 1);
  assert.equal(w.all("SELECT 1 FROM lists WHERE member_id = 'partner'").length, 1);

  // 同一個 LINE 再來：同一個人、原本的東西都在，對話接著聊
  const again = await z.line();
  assert.deepEqual([again.id, again.name], ["partner", "林示範"]);
  await z.minute();
  assert.deepEqual([(await z.row()).peer.gone, await z.talk(), (await boss("/lists/l-him")).status], [undefined, 1, 200]);
  assert.deepEqual(w.one("SELECT likes, comments FROM counts WHERE target_id = 'l-n1'"), { likes: 1, comments: 1 });
  assert.equal((await boss(`/chat/${conv}/send`, { items: [{ text: "歡迎回來" }] })).status, 200);
  assert.deepEqual((await again.ask(`/chat/${conv}?open`)).body.items.map((x: any) => x.body), ["示範：明天見", "歡迎回來"]);
  assert.equal((await me.ask("/chat")).status, 401, "刪除以前的登入");
});

test("立刻永久刪除：資料真的清掉，只剩名字和對話；同一個 LINE 再來當新會員，以前的對話接得回來", async () => {
  const z = await start();
  const { w, conv } = z;
  assert.equal((await z.me.ask("/id/me/delete", { ok: "ok", now: true })).body.until, null);
  await z.minute();
  assert.deepEqual([w.all("SELECT 1 FROM comments").length, w.all("SELECT 1 FROM lists WHERE member_id = 'partner'").length, w.all("SELECT 1 FROM push_devices").length, w.all("SELECT 1 FROM away").length], [0, 0, 0, 0]);
  assert.deepEqual([(await z.row()).peer.name, (await z.boss(`/chat/${conv}/send`, { items: [{ text: "在嗎" }] })).status], ["林示範", 409]);
  assert.equal(w.env.CHAT.raw.prepare("SELECT avatar FROM chat_people WHERE sub = 'partner'").get()?.avatar, "");
  let past = await sinceThen(z.ctx("/"));
  assert.deepEqual([[...past.gone.keys()], [...past.again.keys()]], [["partner"], []]);

  const back = await z.line();
  assert.equal(back.id, "partner");
  await z.minute();
  assert.equal((await z.row()).peer.gone, undefined);
  assert.equal((await z.boss(`/chat/${conv}/send`, { items: [{ text: "歡迎回來" }] })).status, 200);
  past = await sinceThen(z.ctx("/"));
  assert.deepEqual([[...past.gone.keys()], [...past.again.keys()]], [[], ["partner"]], "還原備份時不可以再把他刪掉，清除以前的也不放回來");
  // 名冊的事件九十天就清掉：以後靠檔案桶的兩份名單，答案要一樣
  z.id.roster.raw.exec("DELETE FROM events");
  past = await sinceThen(z.ctx("/"));
  assert.deepEqual([[...past.gone.keys()], [...past.again.keys()]], [[], ["partner"]]);
});

test("管理員刪除、又回來：資料恢復，行動大學自己記的權限要重新給；後台按了永久清除就真的清掉", async () => {
  const z = await start();
  const { w, boss } = z;
  w.env.CHAT.raw.exec(`INSERT INTO chat_secretaries (sub, at) VALUES ('partner', '${AT}')`);
  assert.equal((await boss("/id/people/delete", { id: "partner", ok: "ok" })).status, 200);
  await z.minute();
  assert.equal(await z.talk(), 0);
  await z.line();
  await z.minute();
  assert.deepEqual([await z.talk(), w.env.CHAT.raw.prepare("SELECT 1 FROM chat_secretaries").all().length], [1, 0]);
  await boss("/id/people/delete", { id: "partner", ok: "ok" });
  assert.equal((await boss("/id/people/purge", { id: "partner", ok: "ok" })).status, 200);
  await z.minute();
  assert.deepEqual([w.all("SELECT 1 FROM comments").length, w.all("SELECT 1 FROM away").length], [0, 0]);
});

test("只是好友、沒有說過話的：刪除以後不再列，好友關係留著，回來就又出現", async () => {
  const z = await start();
  z.w.env.CHAT.raw.exec(`INSERT INTO chat_friends (sub, friend_sub, at) VALUES ('consumer','partner','${AT}'), ('partner','consumer','${AT}')`);
  const him = await z.who("consumer");
  const ids = async () => (await him("/chat")).body.items.map((x: any) => x.peer.id);
  assert.deepEqual(await ids(), ["partner"]);
  await z.me.ask("/id/me/delete", { ok: "ok" });
  await z.minute();
  assert.deepEqual([await ids(), (await him("/chat?tab=friend")).body.items.length], [[], 0]);
  await z.line();
  await z.minute();
  assert.deepEqual(await ids(), ["partner"]);
});

test("以前就刪除、名字也找不回來的：清單不列、未讀不算，之後也不會再出現", async () => {
  const z = await start();
  const { w, boss, conv } = z;
  assert.equal((await boss("/notices/pulse")).status, 200);
  z.id.roster.raw.exec("UPDATE persons SET state = 'gone', name = '已刪除的會員', legal_name = NULL WHERE id = 'partner'");
  z.newer();
  assert.deepEqual([(await boss("/chat")).body.items.length, (await boss("/chat")).body.unread.all], [0, 0]);
  assert.equal(w.env.CHAT.raw.prepare("SELECT hidden_at AS h FROM chat_members WHERE sub = 'super' AND conv_id = ?").get(conv)?.h, "lost");
  assert.equal((await boss("/chat")).body.hidden, 0, "也不算「已隱藏」");
});

test("同一件事重做幾次都一樣：藏起來、恢復", async () => {
  const z = await start();
  for (let i = 0; i < 2; i++) await hideMember(z.ctx("/"), "partner", AT);
  assert.equal(z.w.all("SELECT 1 FROM comments WHERE status = 'away'").length, 1);
  for (let i = 0; i < 2; i++) await returnMember(z.ctx("/"), "partner", false);
  assert.equal(z.w.all("SELECT 1 FROM comments WHERE status = 'ok'").length, 1);
});
