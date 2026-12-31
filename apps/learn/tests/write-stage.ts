/**
 * 寫入護欄用的場景：一整套網站，裡面有一位「本人」的各種東西，和各種身分的人。
 *   const s = await stage();
 *   s.id.list …                        每一樣東西的編號
 *   await s.once(() => 做一件事)        回「資料庫哪幾筆不一樣」，然後全部放回原樣（一次大約 5 毫秒）
 */
import type { DatabaseSync } from "node:sqlite";
import type { fakeKV, fakeR2 } from "../../../packages/devkit/src/index.ts";
import { FAKE_CARDS } from "../../../packages/member-kit/src/fake.ts";
import type { Card } from "../../../packages/member-kit/src/index.ts";
import { courseRows } from "../dev/seed.ts";
import { patience } from "../src/domains/chat/post.ts";
import { ticketOf } from "../src/domains/play/info.ts";
import { Memory } from "../src/kernel/memory.ts";
import { blankSync } from "../src/shared.ts";
import { pic, U } from "./line-world.ts";
import { start } from "./locker-world.ts";
import { mp3 } from "./speech-world.ts";

/** other＝不相干的白金（三中心）；helper＝一中心那堂課的幫手；editor＝一中心的小編；desk＝二中心的審核窗口；owner＝那些東西的主人；chief＝一中心會長；hq＝秘書；boss＝超級管理員。 */
export const PEOPLE = { guest: "guest", other: "other", helper: "helper", editor: "editor", desk: "reviewer", owner: "partner", chief: "president", hq: "secretary", boss: "super" } as const;
export type Who = keyof typeof PEOPLE;
export const WHO = Object.keys(PEOPLE) as Who[];
export const NOW = "2026-12-20T02:00:00.000Z";
const LIST = "https://www.youtube.com/playlist?list=PLdemoDemoDemo01";
const like = (id: string, from: string, unit: number): Card => ({
  ...structuredClone(FAKE_CARDS.find((c) => c.id === from)!), id, code: null, name: `${id} 範例`, roles: [], titles: [], spouse: null, center: { id: `u${unit}`, name: `示範${"一二三"[unit - 1]}中心` },
});
export type Change = { table: string; /** 原本有、現在不見或被改掉的。 */ lost: string[]; /** 多出來的（改過以後的樣子也在這裡）。 */ made: string[] };

export async function stage() {
  patience.look = 5;
  const w = await start({
    env: { YOUTUBE_API_KEY: "test-key", CATCHER_API_KEY: "test-key", AI: { run: async () => ({ response: "請從一個決定開始。", usage: { prompt_tokens: 10, completion_tokens: 10 } }) } } as never,
    roster: { cards: [...FAKE_CARDS.map((c) => structuredClone(c)), like("other", "partner", 3), like("helper", "newbie", 3), like("editor", "sound", 1)] },
    id: { "line/find": () => ({ ids: { other: [U(3)] } }) },
  });
  const media = w.env.MEDIA as ReturnType<typeof fakeR2>;
  // 傳到一半的檔案放不回去：取消只從資料庫拿掉，下一次同一個編號才傳得下去。
  const half = media.resumeMultipartUpload.bind(media);
  media.resumeMultipartUpload = (k, id) => ({ ...half(k, id), abort: async () => undefined });
  const shared = w.env.SHARED as ReturnType<typeof fakeKV>;
  w.o.on((c) => {
    if (c.url.pathname.endsWith("/playlistItems")) return Response.json({ items: [{ contentDetails: { videoId: "clip0000001" } }] });
    if (c.url.pathname.endsWith("/playlists")) return Response.json({ items: [{ snippet: { title: "每月會議" } }] });
    if (c.url.pathname.endsWith("/videos")) return Response.json({ items: [{ id: "clip0000001", snippet: { title: "一月會議", publishedAt: "2026-01-05T04:00:00Z" }, contentDetails: { duration: "PT600S" }, status: { embeddable: true } }] });
    return null;
  });
  const db = w.env.DB.raw;
  const add = (table: string, r: Record<string, string | number | null>) => db.prepare(`INSERT INTO ${table} (${Object.keys(r).join(", ")}) VALUES (${Object.keys(r).map(() => "?").join(", ")})`).run(...Object.values(r));
  const fresh = () => {
    db.exec("UPDATE versions SET n = n + 1");
    w.env.MEMORY = new Memory();
  };
  const [me, chief, boss] = [w.as("partner"), w.as("president"), w.as("super")];
  const must = async <T = any>(p: Promise<{ status: number; body: T }>): Promise<T> => {
    const r = await p;
    if (r.status >= 300) throw new Error(`場景搭不起來：${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  const send = async (who: string, method: string, path: string, data: Uint8Array) => {
    const r = await w.as(who).raw(`/api/v3${path}`, { method, body: data as BodyInit, headers: { "content-type": "image/png" } });
    return { status: r.status, body: (await r.json()) as any };
  };
  /** 剛剛做出來的那一筆在資料庫裡的編號。 */
  const key = (from: string, col = "id"): string => String(w.one(`SELECT ${col} AS id FROM ${from}`).id);

  // ── 一中心的課：c-class（要報名、有幫手）、c-two（清單，不用報名）；二中心的課：c-far（要報名） ──
  add("course_helpers", { course_id: "c-class", member_id: "helper", can_review: 1, can_edit: 1, by_id: "president", created_at: NOW });
  add("course_editors", { unit_id: "u1", member_id: "editor", can_create: 1, can_edit_others: 1, can_delete_others: 1, by_id: "president", created_at: NOW, updated_at: NOW });
  add("reviewer_rules", { kind: "center", target_id: "u2", member_id: "reviewer", by_id: "super", at: NOW });
  add("blocks", { id: "bk-class", course_id: "c-class", title: "第一段", pos: 0 });
  await w.env.DB.batch(courseRows(w.env.DB, {
    id: "c-two", no: 40, title: "一中心的清單", kind: "list", host: { unit: "u1", name: "示範一中心" }, series: "s-new", url: "40",
    blocks: [{ id: "bk-two", title: "第一章" }], lessons: [{ id: "l-two", block: "bk-two", title: "一中心的影片", media: "yt:demoVideo40", seconds: 600, who: ["p2"] }],
  }));
  await w.env.DB.batch(courseRows(w.env.DB, {
    id: "c-far", no: 41, title: "二中心的課", host: { unit: "u2", name: "示範二中心" }, url: "41", row: { price_twd: 500, starts_on: "2027-02-01", ends_on: "2027-02-01" },
    blocks: [{ id: "bk-far", title: "第一段" }], lessons: [{ id: "l-far", block: "bk-far", title: "二中心的影片", media: "yt:demoVideo41", seconds: 600 }],
  }));
  db.exec("UPDATE courses SET block_photos = 1 WHERE id IN ('c-class', 'c-far')");
  fresh();
  await must(boss.post("/studio/courses/c-two/publish", { edits: { "c.title": ["一中心的清單", "一中心的清單（新）"] } }));

  // ── 本人的東西 ──
  await must(me.post("/orders", { course: "c-class" }));
  await must(w.as("newbie").post("/orders", { course: "c-far" })); // 二中心的人報名二中心的課
  await must(me.post("/comments", { kind: "play", id: "l-two", lesson: "l-two", body: "很受用！" }));
  const comment = key("comments WHERE member_id = 'partner'");
  await must(w.as("newbie").post(`/comments/${comment}/report`, { why: "試" }));
  await must(w.as("newbie").post("/comments", { kind: "play", id: "l-n1", lesson: "l-n1", body: "我也要做決定" })); // 總部的課，分享人是「本人」
  await must(me.post("/lists", { title: "我的清單" }));
  const list = key("lists WHERE member_id = 'partner'");
  for (const id of ["l-n1", "l-new1"]) await must(me.put(`/lists/${list}/items`, { put: true, kind: "lesson", id }));
  const recipe = (await must(me.post("/recipes"))).id as string;
  const food = (await must(send("partner", "POST", `/recipes/${recipe}/photos`, pic("food")))).photo.id as string;
  await must(me.put(`/recipes/${recipe}`, { title: "番茄炒蛋", body: "先炒蛋", send: true }));
  await must(boss.post("/recipe-kinds", { name: "早餐" }));
  const file = (await w.photo("partner", 1, { level: "private" })).id;
  const open = (await w.photo("partner", 2, { level: "public" })).id;
  const gone = (await w.photo("partner", 3)).id;
  await must(me.post("/locker/delete", { files: [gone] }));
  await must(me.post("/locker/folders", { name: "我的資料夾" }));
  const sound = (await w.add("partner", "錄音.mp3", { level: "public" }, mp3(60))).id;
  await must(me.post(`/speech/file/${sound}/start`));
  const said = key("transcript_files", "src");
  const spare = await w.upload("partner", "備用.png", pic("spare")); // 傳好了，還沒放進儲存櫃
  await must(me.post("/locker/links", { url: "https://weixin.qq.com/sph/demo0001" }));
  await must(me.post("/files/uploads", { name: "傳完了.mp4", type: "video/mp4", size: 15 }));
  const full = key("uploads WHERE done_at IS NULL");
  await must(send("partner", "PUT", `/files/uploads/${full}/1`, new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 1, 2, 3])));
  await must(me.post("/files/uploads", { name: "影片.mp4", type: "video/mp4", size: 15 }));
  await must(me.post("/me/glossary", { term: "寰宇", wrongs: ["環宇"] }));
  const device = await w.o.device(1);
  await must(me.post("/push/devices", device));
  add("line_binds", { line_id: U(1), member_id: "partner", created_at: NOW });
  for (const [code, line_id] of [["partnercode1", U(1)], ["newlinecode1", U(2)]] as const) add("line_codes", { code, line_id, name: "LINE 名字", created_at: new Date().toISOString() });
  for (const k of ["a", "a-all", "b"]) await media.put(`lesson/p1/${k}.jpg`, pic(k));
  const face = (await must(me.put("/people/me/photos", { cover: "lesson/p1/a.jpg", whole: "lesson/p1/a-all.jpg", crop: { x: 0, y: 0, w: 1 } }))).photo.id as string;
  add("asks", { id: "ask1", kind: "person", target_id: "p1", member_id: "partner", question: "怎麼開始？", state: "done", answer: "從一個決定開始。", at: NOW, done_at: NOW });
  add("ask_bank", { id: "qa1", kind: "person", target_id: "p1", word: "怎麼開始", question: "怎麼開始？", answer: "從一個決定開始。", said: "x", first_id: "partner", at: NOW, updated_at: NOW });
  for (const [id, member_id] of [["note1", "partner"], ["note2", "newbie"]] as const) add("notices", { id, member_id, type: "comment", title: "有人回覆你", created_at: NOW });
  const room = (await must(me.post("/chat/open", { to: "president" }))).id as number;
  await must(me.post(`/chat/${room}/send`, { items: [{ text: "會長好" }] }));
  add("undo", { id: "undo-owner", by_id: "partner", at: new Date().toISOString(), until: new Date(Date.now() + 600_000).toISOString(), kind: "lists.new", label: "已新增清單", data_json: JSON.stringify({ id: list }) });

  // ── 別人自己的：拿「自己的清單、食譜、檔案」配「本人的編號」來試 ──
  const them = w.as("other");
  await must(them.post("/lists", { title: "別人的清單" }));
  const mine = { list: key("lists WHERE member_id = 'other'"), recipe: (await must(them.post("/recipes"))).id as string, file: (await w.photo("other", 7, { level: "private" })).id, chief: (await w.photo("president", 8)).id };

  // ── 課程、中心的東西 ──
  const invite = String((await must(chief.post("/courses/c-class/helper-invites", { review: true }))).path).split("/").at(-1)!;
  for (const [id, course_id] of [["sync1", "c-class"], ["sync2", "c-far"]] as const) {
    add("syncs", { id, kind: "list", ref: "PLdemoDemoDemo01", url: LIST, label: "會議", course_id, rule_json: JSON.stringify(blankSync()), by_id: "president", created_at: NOW, ver: "v1" });
    // 這一份加進來的一筆教材（整次拿掉用得到）。
    add("lessons", { id: `l-${id}`, course_id, pos: 90, title: "匯入的", play_id: `l-${id}`, created_at: NOW });
    add("sync_items", { course_id, ref: `yt:${id}`, sync_id: id, lesson_id: `l-${id}`, name: "匯入的", at: NOW });
  }
  const photo = (await must(send("president", "POST", "/centers/u1/photos/edm", pic("edm")))).photo.id as string;
  const flat = (await must(send("president", "POST", "/centers/u1/photos/cover", pic("cover")))).photo.id as string;
  for (const [ca, unit] of [["ca1", "u1"], ["ca2", "u2"]] as const) add("center_albums", { id: ca, unit_id: unit, title: "聚會", scope: "all", pos: 0, by_id: "president", created_at: NOW });
  // 中心自己的附件：一中心、二中心各一個。
  for (const [cf, unit] of [["cf1", "u1"], ["cf2", "u2"]] as const) add("center_files", { id: cf, unit_id: unit, name: "講義.pdf", kind: "file", type: "pdf", file_key: "blob/demo-center.pdf", hash: "0".repeat(64), bytes: 10, mime: "application/pdf", scope: "members", by_id: "president", created_at: NOW });
  await must(send("president", "PUT", "/centers/u1/schedules/2026-12", pic("schedule")));
  const shot = (await must(send("president", "POST", "/blocks/bk-class/photos", pic("block")))).photo.id as string;
  const farShot = (await must(send("super", "POST", "/blocks/bk-far/photos", pic("far")))).photo.id as string;
  for (const body of ["明天八點", "寫錯了"]) await must(chief.post("/chat/broadcast", { sender: "me", body, parts: [], filter: {} }));
  await must(boss.del("/studio/courses/c-invite"));
  for (const play_id of ["l-two", "l-n1"]) add("lesson_cards", { play_id, state: "done", points_json: JSON.stringify([{ title: "一", text: "二", sec: 1 }]), quiz_json: "[]", ver: 1, by_id: "partner", at: NOW });
  await must(boss.put("/admin/settings/music", { change: {} }));
  w.jobs.sent.length = 0; // 轉文字的工作不用真的做，直接放一份轉好的
  for (const src of ["yt:demoVideo40", "yt:demoVideo04", said]) {
    db.prepare("INSERT OR REPLACE INTO transcripts (src, state, parts, have_json, summary, created_at, updated_at) VALUES (?, 'done', 100, '[[0,99]]', '重點', ?, ?)").run(src, NOW, NOW);
    db.prepare("INSERT OR REPLACE INTO transcript_parts (src, part, lines_json, polished_at) VALUES (?, 0, ?, '-')").run(src, JSON.stringify([[1, 4, "這是逐字稿的第一句。"], [6, 10, "團隊合作才走得遠。"]]));
  }
  // 會長在預覽版先存著的一中心廣播（第 3 次）
  w.env.CHAT.raw.prepare("INSERT INTO chat_broadcasts (by_sub, sender, parts_json, state, total, created_at, send_at) VALUES ('president', '@center:u1', ?, 'hold', 1, ?, ?)").run(JSON.stringify([{ kind: "text", body: "中心大掃除", p: 0 }]), NOW, NOW);
  await w.drain(true);
  await must(chief.post("/chat/broadcast/2/erase", {}));
  await w.as("super").get("/depot"); // 檔案下載的標籤第一次打開時才編號，先編好
  // 每個人先登入好：不然第一次登入的紀錄會跟著放回去。
  for (const who of WHO) await w.as(PEOPLE[who]).get("/boot");
  await w.drain(true);
  fresh();
  const id = {
    order: key("orders WHERE member_id = 'partner'"), farOrder: key("orders WHERE member_id = 'newbie'"), comment, talk: key("comments WHERE member_id = 'newbie'"), list, tile: key("list_items WHERE pos = (SELECT MIN(pos) FROM list_items)"), tile2: key("list_items WHERE pos = (SELECT MAX(pos) FROM list_items)"), recipe, food, kind: key("recipe_kinds"), file, open, gone, sound,
    folder: key("locker_folders WHERE owner_id = 'partner' AND name = '我的資料夾'"), full, upload: key(`uploads WHERE done_at IS NULL AND id <> '${full}'`), spare, sph: key("locker_files WHERE url LIKE '%/sph/%'"), ticket: await ticketOf(w.env, "partner", "l-n1", Date.now() - 100_000), word: key("glossary WHERE owner_id = 'partner'"), phone: key("push_devices"),
    mine, face, room, invite, photo, flat, shot, farShot, device: device.endpoint, phone2: await w.o.device(2),
  };
  return Object.assign(w, { id, center: w.id, once: onceIn(w.env.MEDIA as ReturnType<typeof fakeR2>, shared, w, await copyOf(media)) });
}
export type Stage = Awaited<ReturnType<typeof stage>>;
type Copy = Map<string, { bytes: ArrayBuffer; type?: string }>;
async function copyOf(media: ReturnType<typeof fakeR2>): Promise<Copy> {
  const out: Copy = new Map();
  for (const k of media.keys()) {
    const x = (await media.get(k))!;
    out.set(k, { bytes: await x.arrayBuffer(), type: x.httpMetadata?.contentType });
  }
  return out;
}

/** 做一次、看哪幾筆不一樣、放回原樣：資料庫用「還沒確定的交易」包起來，檔案、記憶體、佇列也一起回去。 */
function onceIn(media: ReturnType<typeof fakeR2>, shared: ReturnType<typeof fakeKV>, w: Awaited<ReturnType<typeof start>>, files: Copy) {
  const dbs: [string, DatabaseSync][] = [["main", w.env.DB.raw], ["watch", w.env.WATCH.raw], ["events", w.env.EVENTS.raw], ["chat", w.env.CHAT.raw]];
  const rooms = () => [w.env.CHAT_ROOM, w.env.CHAT_INBOX].flatMap((d) => d.names().map((n) => d.raw(n)));
  const real = new Map<DatabaseSync, DatabaseSync["exec"]>();
  /** 程式自己開的交易改成「交易裡的交易」，外面那一層才放得回去。 */
  const nest = (d: DatabaseSync): void => {
    if (real.has(d)) return;
    const run = d.exec.bind(d);
    real.set(d, run);
    d.exec = (sql: string) => run(sql === "BEGIN" ? "SAVEPOINT inner_one" : sql === "COMMIT" ? "RELEASE inner_one" : sql === "ROLLBACK" ? "ROLLBACK TO inner_one; RELEASE inner_one" : sql);
  };
  /** 這一次才開的聊天室：清空，下一次同一個編號才是新的。 */
  const empty = (d: DatabaseSync) => {
    for (const { name } of d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name <> '_cf_KV'").all() as { name: string }[]) d.exec(`DROP TABLE "${name}"`);
    d.exec("DELETE FROM _cf_KV");
  };
  type Rows = Map<string, number>;
  const names = new Map(dbs.map(([, d]) => {
    const all = d.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all() as { name: string; sql: string | null }[];
    const find = all.filter((t) => /VIRTUAL/i.test(t.sql ?? "")).map((t) => t.name);
    return [d, all.map((t) => t.name).filter((n) => !n.startsWith("sqlite_") && n !== "d1_migrations" && !find.some((f) => n === f || n.startsWith(`${f}_`)))];
  }));
  const read = (d: DatabaseSync): Map<string, Rows> =>
    new Map(names.get(d)!.map((t) => {
      const m: Rows = new Map();
      for (const r of d.prepare(`SELECT * FROM "${t}"`).all()) m.set(JSON.stringify(r), (m.get(JSON.stringify(r)) ?? 0) + 1);
      return [t, m];
    }));
  const total = (d: DatabaseSync) => (d.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
  const base = new Map(dbs.map(([, d]) => [d, read(d)]));
  const kv = new Map(shared.map);
  const less = (x: Rows, y: Rows) => [...x].filter(([k, n]) => (y.get(k) ?? 0) < n).map(([k]) => k);
  const diff = (): Change[] =>
    dbs.flatMap(([name, d]) => {
      const now = read(d);
      return names.get(d)!.flatMap((t) => {
        const [a, b] = [base.get(d)!.get(t)!, now.get(t)!];
        const [lost, made] = [less(a, b), less(b, a)];
        return lost.length || made.length ? [{ table: name === "main" ? t : `${name}.${t}`, lost, made }] : [];
      });
    });
  return async <T,>(work: () => Promise<T>): Promise<{ out: T; changes: Change[]; lostFiles: string[] }> => {
    const list = [...dbs.map(([, d]) => d), ...rooms()];
    for (const d of list) {
      nest(d);
      real.get(d)!("BEGIN");
    }
    const from = dbs.map(([, d]) => total(d));
    try {
      const out = await work();
      await w.exec.drain();
      const now = new Set(media.keys());
      return { out, changes: dbs.some(([, d], i) => total(d) !== from[i]) ? diff() : [], lostFiles: [...files.keys()].filter((k) => !now.has(k)) };
    } finally {
      for (const d of list) real.get(d)!("ROLLBACK");
      for (const d of rooms()) if (!list.includes(d)) empty(d);
      w.env.CHAT_ROOM.sleep();
      w.env.CHAT_INBOX.sleep();
      w.jobs.sent.length = w.push.sent.length = 0;
      shared.map.clear();
      for (const [k, v] of kv) shared.map.set(k, v);
      const now = new Set(media.keys());
      for (const [k, x] of files) if (!now.has(k)) await media.put(k, new Uint8Array(x.bytes), { httpMetadata: { contentType: x.type } });
      w.env.MEMORY = new Memory();
    }
  };
}
