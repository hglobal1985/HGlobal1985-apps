/** 人物：個人頁、人物照（全站頭像輪流換）、後台「上台的人」。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PersonPage, PersonPhotos, SpeakerList } from "../../../packages/shared/src/index.ts";
import { renameUnits, SYSTEM, U1, U2 } from "../../id/dev/seed.ts";
import { as as inCenter } from "../../id/tests/world.ts";
import { follow } from "../src/domains/members/follow.ts";
import { checkAvatars, isPlain } from "../src/domains/people/plain.ts";
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import { central, LEARN } from "./central.ts";
import { type World, world } from "./world.ts";

const AT = "2026-12-01T00:00:00.000Z";
const url = (key: string, v = 1): string => `/api/v2/media/pub?k=${encodeURIComponent(key)}&v=${v}`;
const file = (w: World, ...keys: string[]) => Promise.all(keys.map((k) => w.env.MEDIA.put(k, new Uint8Array([1]))));
/** 人名簿上還沒加入的那一位（名冊編號 p-guest1）也上過台：人物編號和名冊一樣。 */
const guestOnStage = (w: World): void =>
  w.env.DB.raw.exec(`
    INSERT INTO people (id, name, created_at, updated_at) VALUES ('p-guest1', '外部老師', '${AT}', '${AT}');
    INSERT INTO person_names (key, person_id, name) VALUES ('外部老師', 'p-guest1', '外部老師');
    UPDATE lesson_people SET person_id = 'p-guest1', rank = 'Diamond', title = '總監、講師' WHERE lesson_id = 'l-n3';`);
const undo = async (w: World, id: string, who = "super") => assert.equal((await w.as(who).post(`/undo/${id}`)).status, 200);

test("個人頁：人物編號、會員編號、代碼都打得開同一頁；教材只列看得到的，最近的在前面", async () => {
  const w = await world();
  const me = w.as("newbie");
  const { body } = await me.get<PersonPage>("/people/p1");
  assert.deepEqual([body.who.name, body.who.rankName, body.person, body.joined, body.me, body.photos], ["林示範", "白金", "p1", true, false, false]);
  assert.ok(body.total > 0 && body.items.every((x, i) => i === 0 || (body.items[i - 1]!.on ?? "") >= (x.on ?? "")));
  assert.equal(body.path, `/${w.cards.find((c) => c.id === "partner")!.code}`);
  for (const id of ["partner", body.who.code!, "speaker001"]) assert.equal((await me.get<PersonPage>(`/people/${id}`)).body.who.id, "partner", id);
  assert.equal((await w.as("partner").get<PersonPage>("/people/p1")).body.me, true);
  // 沒有上過台的會員也有這一頁
  const plain = (await me.get<PersonPage>("/people/consumer")).body;
  assert.deepEqual([plain.person, plain.joined, plain.total, plain.items], [null, true, 0, []]);
  assert.match(plain.cloud.why!, /還沒有放檔案/);
  assert.equal((await me.get("/people/nobody")).status, 404);
  // 往下捲：從這一頁最後一筆的下一筆開始
  const from = (await me.get<PersonPage>(`/people/p1?from=${body.items[0]!.id}`)).body;
  assert.deepEqual([from.items.map((x) => x.id), from.next], [body.items.slice(1).map((x) => x.id), null]);
  // 訪客看得到的比較少，也不會壞
  const guest = (await w.as("guest").get<PersonPage>("/people/p1")).body;
  assert.deepEqual(guest.learn, (await w.as("partner").get<{ learn: object }>("/me")).body.learn, "學習數字每個人都看得到，沒登入也一樣");
  assert.ok(guest.total <= body.total);
});
test("個人頁：還沒加入的人，獎銜、傳統職業用他上台時寫的；聊天、訂閱、儲存櫃都還不能用", async () => {
  const w = await world();
  guestOnStage(w);
  const { body } = await w.as("super").get<PersonPage>("/people/p-guest1");
  assert.deepEqual([body.who.name, body.who.rankName, body.who.titles, body.joined, body.path], ["外部講師範例", "鑽石", ["營養師"], false, "/person/p-guest1"]);
  assert.deepEqual([body.follow, body.cloud.n], [{ on: false, n: 0 }, 0]);
  assert.match(body.cloud.why!, /還沒有加入/);
  // 名冊上完全沒有的人：照教材上寫的
  const w2 = await world();
  w2.env.DB.raw.exec("UPDATE lesson_people SET rank = 'Diamond', title = '總監、講師' WHERE person_id = 'p3'");
  const no = (await w2.as("super").get<PersonPage>("/people/p3")).body;
  assert.deepEqual([no.who.name, no.who.rankName, no.who.titles, no.who.registered], ["外部講師範例", "鑽石", ["總監", "講師"], false]);
});
test("人物清單：人名簿上寫明是寰宇的人，還沒加入也列得出來；不是寰宇的只有超級管理員看得到", async () => {
  const w = await world();
  guestOnStage(w);
  const names = async (who: string) => (await w.as(who).get<{ items: { name: string; outside: boolean }[] }>("/find/people")).body.items;
  assert.equal((await names("newbie")).some((x) => x.name === "外部講師範例"), false);
  assert.equal((await names("super")).find((x) => x.name === "外部講師範例")?.outside, true);
  w.cards.find((c) => c.id === "p-guest1")!.system = "寰宇";
  assert.equal((await names("newbie")).find((x) => x.name === "外部講師範例")?.outside, false);
});

test("人物照：本人和能編課程的人可以放；放好全站的頭像都換，好幾張給前台輪流換", async () => {
  const w = await world();
  const [me, boss] = [w.as("partner"), w.as("super")];
  await file(w, "lesson/p1/a.jpg", "lesson/p1/a-all.jpg", "lesson/p1/b.jpg", "lesson/p1/c.jpg");
  assert.deepEqual((await me.get<PersonPhotos>("/people/me/photos")).body, { person: { id: "p1", name: "林示範" }, items: [] });
  const one = await me.put("/people/me/photos", { cover: "lesson/p1/a.jpg", whole: "lesson/p1/a-all.jpg", crop: { x: 0.1, y: 0, w: 0.5 } });
  assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.deepEqual([one.body.photo.url, one.body.photo.whole, one.body.photo.crop], [url("lesson/p1/a.jpg"), url("lesson/p1/a-all.jpg"), { x: 0.1, y: 0, w: 0.5 }]);
  assert.equal((await boss.put("/people/p1/photos", { cover: "lesson/p1/b.jpg", crop: null })).status, 200);
  // 名冊給的每一張名片都換成第一張；點開是整張
  const page = (await w.as("newbie").get<PersonPage>("/people/p1")).body;
  assert.equal(page.who.avatar, url("lesson/p1/a.jpg"));
  assert.deepEqual(page.faces, [{ url: url("lesson/p1/a.jpg"), big: url("lesson/p1/a-all.jpg") }, { url: url("lesson/p1/b.jpg"), big: url("lesson/p1/b.jpg") }]);
  assert.equal((await me.get("/boot?path=/me")).body.viewer.avatar, url("lesson/p1/a.jpg"));
  assert.deepEqual((await w.as("guest").get("/faces")).body.list, [[url("lesson/p1/a.jpg"), url("lesson/p1/b.jpg")]]);
  // 自己換過的大頭照排最前面；登入帳號帶來的不用
  const card = w.cards.find((c) => c.id === "partner")!;
  Object.assign(card, { avatar: "https://x.test/google.jpg" });
  assert.equal((await w.as("guest").get("/faces")).body.list[0].length, 2);
  Object.assign(card, { own: true });
  assert.deepEqual((await w.as("guest").get("/faces")).body.list, [["https://x.test/google.jpg", url("lesson/p1/a.jpg"), url("lesson/p1/b.jpg")]]);
  // 後台換的那一張也在清單裡（杜杜龍 2026-12-31）：前台輪得到的，清單一定看得到；沒登入的人看得到全部的大張
  const list = (await boss.get<PersonPhotos>("/people/p1/photos")).body;
  assert.deepEqual([list.items.length, list.more], [2, [{ url: "https://x.test/google.jpg", from: "own" }]]);
  assert.deepEqual((await w.as("guest").get<PersonPage>("/people/p1")).body.faces.map((x) => x.big), ["https://x.test/google.jpg", url("lesson/p1/a-all.jpg"), url("lesson/p1/b.jpg")]);
});
test("人物照：重新裁切順序不變、舊檔收走；拿掉可以復原；別人不能動、檔案不存在不收", async () => {
  const w = await world();
  const [me, other] = [w.as("partner"), w.as("newbie")];
  await file(w, "lesson/p1/a.jpg", "lesson/p1/a-all.jpg", "lesson/p1/a2.jpg", "lesson/p1/b.jpg");
  const a = (await me.put("/people/me/photos", { cover: "lesson/p1/a.jpg", whole: "lesson/p1/a-all.jpg", crop: { x: 0, y: 0, w: 1 } })).body.photo.id;
  await me.put("/people/me/photos", { cover: "lesson/p1/b.jpg", crop: null });
  for (const [status, who, path, body] of [
    [403, other, "/people/p1/photos", { cover: "lesson/p1/b.jpg", crop: null }], [404, other, "/people/p9/photos", { cover: "lesson/p1/b.jpg", crop: null }],
    [400, me, "/people/me/photos", { cover: "lesson/p1/none.jpg", crop: null }], [400, me, "/people/me/photos", { cover: "locker/p1/secret.jpg", crop: null }],
  ] as const) assert.equal((await who.put(path, body)).status, status, `${path} ${body.cover}`);
  assert.equal((await other.get("/people/p1/photos")).status, 403);
  // 沒有上過台的人：清單是空的，放不上去
  assert.deepEqual((await other.get("/people/me/photos")).body, { person: null, items: [] });
  assert.equal((await other.put("/people/me/photos", { cover: "lesson/p1/b.jpg", crop: null })).status, 404);

  const again = await me.put("/people/me/photos", { id: a, cover: "lesson/p1/a2.jpg", crop: { x: 0.2, y: 0.2, w: 0.4 } });
  const list = async () => (await me.get<PersonPhotos>("/people/me/photos")).body.items.map((x) => x.url);
  assert.deepEqual(await list(), [url("lesson/p1/a2.jpg", 2), url("lesson/p1/b.jpg")]);
  assert.equal(again.body.photo.whole, url("lesson/p1/a-all.jpg", 2), "整張沿用原來的");
  await w.drain();
  const trash = () => w.all("SELECT key FROM file_trash ORDER BY key").map((x) => x.key);
  assert.deepEqual(trash(), ["lesson/p1/a.jpg"], "整張還在用，不可以一起收走");
  await undo(w, again.body.undo.id, "partner");
  await w.drain();
  assert.deepEqual((await list())[0]?.startsWith("/api/v2/media/pub?k=lesson%2Fp1%2Fa.jpg"), true);
  assert.deepEqual(trash(), ["lesson/p1/a2.jpg"]);

  const gone = await me.del(`/people/me/photos/${a}`);
  await w.drain();
  assert.equal((await list()).length, 1);
  await undo(w, gone.body.undo.id, "partner");
  assert.equal((await list()).length, 2);
  assert.deepEqual(trash().includes("lesson/p1/a-all.jpg"), false);
});

const match = (list: Record<string, string>) => ({
  "names/match": (b: unknown) => ({ list: (b as { names: string[] }).names.flatMap((name) => (list[name] ? [{ name, id: list[name], registered: true, coupled: false }] : [])) }),
});
test("後台：列出每一位、建議認成誰；按過「不是他」不再建議；只有超級管理員能用", async () => {
  const w = await world({ id: match({ 外部老師: "newbie" }) });
  guestOnStage(w);
  assert.equal((await w.as("president").get("/admin/speakers")).status, 403);
  const boss = w.as("super");
  const list = async () => (await boss.get<SpeakerList>("/admin/speakers")).body;
  const all = await list();
  const by = new Map(all.items.map((x) => [x.id, x]));
  assert.deepEqual([by.get("p1")!.member?.id, by.get("p1")!.book, by.get("p-guest1")!.member, by.get("p-guest1")!.book, by.get("p3")!.book], ["partner", false, null, true, false]);
  assert.deepEqual(all.hints.map((h) => [h.id, h.member.id]), [["p-guest1", "newbie"]]);
  await boss.post("/admin/speakers/p-guest1/skip", { member: "newbie" });
  await boss.post("/admin/speakers/p-guest1/skip", { member: "newbie" });
  assert.deepEqual([(await list()).hints, w.one("SELECT skip_json AS s FROM people WHERE id = 'p-guest1'")], [[], { s: '["newbie"]' }]);
  // 會員中心沒有回答：清單照樣出來
  const w2 = await world({ id: { "dups/list": () => { throw new Error("斷線"); } } });
  const b2 = (await w2.as("super").get<SpeakerList>("/admin/speakers")).body;
  assert.deepEqual([b2.items.length > 0, b2.hints, b2.unsure], [true, [], true]);
});
test("後台：改名字留著舊寫法、名字被別人用了會說是誰、可以復原", async () => {
  const w = await world();
  const boss = w.as("super");
  const one = async () => (await boss.get<SpeakerList>("/admin/speakers")).body.items.find((x) => x.id === "p3")!;
  const did = await boss.put("/admin/speakers/p3", { name: " 外部  新名字 ", rank: "Diamond", title: "營養師", askOff: true });
  assert.equal(did.status, 200, JSON.stringify(did.body));
  const now = await one();
  assert.deepEqual([now.name, now.others, now.rank, now.title, now.askOff], ["外部 新名字", ["外部講師範例"], "Diamond", "營養師", true]);
  const taken = await boss.put("/admin/speakers/p3", { name: "林示範" });
  assert.deepEqual([taken.status, taken.body.error.message], [409, "「林示範」已經是另一位上台的人"]);
  assert.equal((await boss.put("/admin/speakers/p3", { name: "  " })).status, 400);
  assert.equal((await boss.put("/admin/speakers/p3", { rank: "沒有這個" })).status, 400);
  await boss.put("/admin/speakers/p3", { others: ["Teacher Lin", ""] });
  assert.deepEqual((await one()).others, ["Teacher Lin"]);
  await undo(w, did.body.undo.id);
  const back = await one();
  assert.deepEqual([back.name, back.others, back.rank, back.title, back.askOff], ["外部講師範例", [], "", "", false]);
});
test("後台：兩種寫法合成一位，教材、照片、網址、最愛都過去；復原全部回來", async () => {
  const w = await world();
  const boss = w.as("super");
  w.env.DB.raw.exec(`
    INSERT INTO lesson_people (lesson_id, pos, person_id, role, rank) VALUES ('l-n1', 1, 'p3', 'host', 'Diamond');
    INSERT INTO person_photos (id, person_id, cover_key, updated_at) VALUES ('pp1', 'p3', 'lesson/p1/a.jpg', '${AT}');
    INSERT INTO lists (id, member_id, title, slug, created_at, updated_at) VALUES ('li1', 'newbie', '最愛', 'a', '${AT}', '${AT}'), ('li2', 'newbie', '最愛二', 'b', '${AT}', '${AT}');
    INSERT INTO list_items (id, list_id, kind, ref, at) VALUES ('i1', 'li1', 'person', 'p3', '${AT}'), ('i2', 'li2', 'person', 'p3', '${AT}'), ('i3', 'li2', 'person', 'p1', '${AT}');
    INSERT INTO counts (kind, target_id, views) VALUES ('person', 'p3', 5), ('person', 'p1', 2);`);
  const look = () => ({
    lessons: w.all("SELECT lesson_id, pos, person_id, role, rank FROM lesson_people ORDER BY 1, 2"), names: w.all("SELECT * FROM person_names ORDER BY key"), photos: w.all("SELECT id, person_id FROM person_photos"),
    slugs: w.all("SELECT slug, target_id, moved FROM slugs WHERE kind = 'person' ORDER BY slug"), items: w.all("SELECT id, ref FROM list_items ORDER BY id"), views: w.all("SELECT target_id, views FROM counts WHERE kind = 'person' ORDER BY 1"),
    people: w.all("SELECT id, name, code, member_id FROM people ORDER BY id"),
  });
  const before = look();
  const did = await boss.post("/admin/speakers/p3/merge", { into: "p1" });
  assert.equal(did.status, 200, JSON.stringify(did.body));
  const after = look();
  assert.deepEqual(after.people.map((x) => x.id), ["p1", "p2"]);
  assert.equal(after.lessons.filter((x) => x.lesson_id === "l-n1" && x.person_id === "p1").length, 1, "同一筆教材只掛一次");
  assert.deepEqual(after.lessons.some((x) => x.person_id === "p3"), false);
  assert.deepEqual([after.photos, after.items], [[{ id: "pp1", person_id: "p1" }], [{ id: "i1", ref: "p1" }, { id: "i2", ref: "p3" }, { id: "i3", ref: "p1" }]]);
  assert.equal(after.views.find((x) => x.target_id === "p1")!.views, 7);
  // 舊網址、舊編號都到合併後的那一位
  for (const path of ["/speaker003", "/person/p3"]) assert.equal((await boss.get(`/at?path=${path}`)).body.id, "p1", path);
  await undo(w, did.body.undo.id);
  assert.deepEqual({ ...look(), views: look().views.find((x) => x.target_id === "p1") }, { ...before, views: { target_id: "p1", views: 2 } });
  assert.equal((await boss.post("/admin/speakers/p1/merge", { into: "p1" })).status, 400);
  assert.deepEqual((await boss.post("/admin/speakers/p1/merge", { into: "p2" })).body.error.code, "two_members");
});

test("認成會員：人名簿上的那一筆在會員中心也合起來，馬上跟上、不打擾本人；復原兩邊都拆開", async () => {
  const z = await central();
  renameUnits(z.id.roster.raw, { [SYSTEM]: "sys1", [U1]: "u1", [U2]: "u2" });
  z.newer();
  guestOnStage(z.w);
  const { token } = await inCenter(z.id, "super");
  const ask = async <T = any>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await z.w.app.fetch(
      new Request(`${LEARN}/api/v3${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), z.w.env, z.w.exec,
    );
    assert.equal(res.status, 200, `${path} ${await res.clone().text()}`);
    await z.w.drain();
    z.newer();
    return (await res.json()) as T;
  };
  const state = () => z.id.roster.raw.prepare("SELECT state FROM persons WHERE id = 'p-guest1'").get()?.state;
  const link = () => z.w.one("SELECT member_id AS m FROM people WHERE id = 'p-guest1'")!.m;
  const had = state();
  const did = await ask("PUT", "/admin/speakers/p-guest1/member", { member: "newbie" });
  assert.equal(link(), "newbie");
  assert.notEqual(state(), had, "人名簿那一筆已經合進會員");
  const page = await ask<PersonPage>("GET", "/people/p-guest1");
  assert.deepEqual([page.who.id, page.joined, page.person], ["newbie", true, "p-guest1"]);
  z.id.roster.raw.exec(`UPDATE notices SET at = '${AT}'`);
  await follow(z.ctx("/"));
  assert.deepEqual(z.w.all("SELECT type FROM notices WHERE member_id = 'newbie' AND type = 'merged'"), []);

  await ask("POST", `/undo/${did.undo.id}`, {});
  assert.deepEqual([link(), state()], [null, had]);

  // 他自己把人名簿那一筆接回來（或在人名簿那一頁合併）：上台的那一位自動跟著認
  const boss = await inCenter(z.id, "super");
  const { merge } = await boss.ok<{ merge: string }>("merge/do", { kept: "newbie", dropped: "p-guest1", ok: "ok" });
  await follow(z.ctx("/"));
  assert.equal(link(), "newbie");
  await boss.ok("merge/undo", { id: merge });
  await follow(z.ctx("/"));
  assert.equal(link(), null);
});

test("「今天」：名字和會員一模一樣的合成一張卡；認過、按過「不是他」就不見。檢視別人身分時不列", async () => {
  const w = await world({ id: { "names/match": (b) => ({ list: (b as { names: string[] }).names.includes("外部講師範例") ? [{ name: "外部講師範例", id: "newbie", registered: true, coupled: false }] : [] }), "dups/list": () => ({ list: [] }) } });
  const todo = async () => (await w.as("super").get<{ groups: { kind: string; n: number; items: { title: string; link: string }[] }[] }>("/todos")).body.groups?.find((g) => g.kind === "speaker");
  const card = await todo();
  assert.deepEqual([card?.n, card?.items[0]?.link], [1, "/admin/speakers"]);
  assert.match(card!.items[0]!.title, /有 1 位/);
  assert.equal((await w.as("super").post("/admin/speakers/p3/skip", { member: "newbie" })).status, 200);
  assert.equal(await todo(), undefined);
});
test("會員中心直接回的名單：上過台的人換成人物照；自己的資料頁照會員中心存的", async () => {
  const w = await world({ id: { "people/list": () => ({ items: [{ id: "partner", avatar: "https://id.test/login.jpg" }, { id: "newbie", avatar: null }] }), "me/profile": () => ({ id: "partner", avatar: "https://id.test/login.jpg" }) } });
  w.env.DB.raw.exec(`INSERT INTO person_photos (id, person_id, cover_key, updated_at) VALUES ('pp1', 'p1', 'lesson/p1/a.jpg', '${AT}')`);
  const { items } = (await w.as("super").get<{ items: { id: string; avatar: string | null }[] }>("/id/people/list")).body;
  assert.match(items[0]!.avatar!, /lesson%2Fp1%2Fa\.jpg/);
  assert.equal(items[1]!.avatar, null);
  assert.equal((await w.as("partner").get<{ avatar: string }>("/id/me/profile")).body.avatar, "https://id.test/login.jpg");
});

test("Google 自動產生的「底色加名字」不算大頭照：看過以後全站不用它，寰宇明星排最後面；自己上傳的不管", async () => {
  const png = (bytes: number) => Uint8Array.from({ length: bytes }, (_, i) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 96, 0, 0, 0, 96][i] ?? 1);
  assert.deepEqual([isPlain(png(3386)), isPlain(png(21263)), isPlain(new Uint8Array(4000)), isPlain(new Uint8Array(3))], [true, false, false, false]);
  const w = await world();
  const card = w.cards.find((c) => c.id === "partner")!;
  const at = "https://id.hglobal1985.com/avatar/partner?v=1";
  Object.assign(card, { avatar: at, own: undefined });
  const job = () => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
  const seen: string[] = [];
  const real = net.fetch;
  net.fetch = (u) => (seen.push(u), Promise.resolve(new Response(png(3386))));
  try {
    assert.match((await checkAvatars(job())).note, /1 張是自動產生的/);
    assert.deepEqual(seen, [at]);
    await checkAvatars(job());
    assert.equal(seen.length, 1, "看過的不再看");
  } finally {
    net.fetch = real;
  }
  const stars = (await w.as("super").get<{ items: { id: string; pic: unknown; outside: boolean }[] }>("/find/people")).body.items.filter((x) => !x.outside);
  assert.equal(stars.find((x) => x.id === "p1")!.pic, null);
  assert.deepEqual(stars.map((x) => !!x.pic), stars.map((x) => !!x.pic).sort((a, b) => Number(b) - Number(a)));
  assert.equal((await w.as("newbie").get<PersonPage>("/people/p1")).body.who.avatar, null);
  Object.assign(card, { own: true });
  assert.equal((await w.as("newbie").get<PersonPage>("/people/p1")).body.who.avatar, at, "自己上傳的照樣用");
});
test("人物照單張不公開：前台全部不出現、舊網址打不開；管理照片的人看得到、可以再打開", async () => {
  const w = await world();
  const [me, boss, guest] = [w.as("partner"), w.as("super"), w.as("guest")];
  await file(w, "lesson/p1/a.jpg", "lesson/p1/a-all.jpg", "lesson/p1/b.jpg", "lesson/p1/c.jpg");
  const a = (await me.put("/people/me/photos", { cover: "lesson/p1/a.jpg", whole: "lesson/p1/a-all.jpg", crop: { x: 0, y: 0, w: 1 } })).body.photo.id as string;
  await me.put("/people/me/photos", { cover: "lesson/p1/b.jpg", crop: null });
  const at = `/people/p1/photos/${a}`;
  // 別人的畫面最多慢一次：先回手上那一份、背景換新的。
  const seen = async () => {
    w.env.MEMORY!.versionsAt = 0;
    await guest.get("/people/p1");
    await w.drain();
    return (await guest.get<PersonPage>("/people/p1")).body;
  };
  assert.equal((await seen()).faces.length, 2);
  assert.deepEqual([(await w.as("newbie").put(at, { hidden: true })).status, (await guest.put(at, { hidden: true })).status, (await me.put(at, {})).status], [403, 401, 400]);

  const hid = await boss.put(at, { hidden: true });
  assert.equal(hid.status, 200, JSON.stringify(hid.body));
  await w.drain();
  const page = await seen();
  assert.deepEqual([page.faces.map((x) => x.big), page.who.avatar], [[url("lesson/p1/b.jpg")], url("lesson/p1/b.jpg")]);
  assert.deepEqual((await guest.get("/faces")).body.list, [], "只剩一張，不用輪流換");
  assert.ok(!JSON.stringify((await boss.get("/admin/covers?kind=person")).body).includes("hide/"));
  assert.deepEqual(await Promise.all(["lesson/p1/a.jpg", "lesson/p1/a-all.jpg"].map((k) => w.env.MEDIA.head(k))), [null, null], "舊網址要馬上失效");
  // 管理的人：清單還在，圖從有檢查身分的網址拿
  const list = async () => (await me.get<PersonPhotos>("/people/me/photos")).body.items;
  const [x] = await list();
  assert.deepEqual([x!.id, x!.hidden, (await list()).length], [a, true, 2]);
  const pic = x!.url.replace("/api/v3", "");
  const got = async (who: string, p: string) => (await w.as(who).raw(`/api/v3${p}`)).status;
  assert.deepEqual([await got("partner", pic), await got("super", x!.whole!.replace("/api/v3", "")), await got("newbie", pic), await got("guest", pic)], [200, 200, 403, 401]);
  const key = w.all(`SELECT cover_key FROM person_photos WHERE id = '${a}'`)[0]!.cover_key as string;
  assert.equal((await guest.raw(`/api/v2/media/pub?k=${encodeURIComponent(key)}`)).status, 404);
  // 重新裁切還是不公開，剛傳的那一份也不留在公開的地方；拿掉、復原都一樣
  assert.equal((await me.put("/people/me/photos", { id: a, cover: "lesson/p1/c.jpg", crop: { x: 0.1, y: 0.1, w: 0.5 } })).body.photo.hidden, true);
  await w.drain();
  assert.equal(await w.env.MEDIA.head("lesson/p1/c.jpg"), null);
  const gone = await me.del(at);
  await undo(w, gone.body.undo.id, "partner");
  assert.deepEqual([(await list()).find((p) => p.id === a)?.hidden, (await seen()).faces.length], [true, 1]);
  // 再打開：前台又看得到，整張也在
  const open = await me.put(at, { hidden: false });
  assert.deepEqual([open.body.photo.hidden, open.body.photo.url.startsWith("/api/v2/media/pub")], [undefined, true]);
  await w.drain();
  assert.equal((await seen()).faces.length, 2);
  assert.equal((await guest.raw((await seen()).faces.find((f) => f.big !== f.url)!.big)).status, 200);
});
