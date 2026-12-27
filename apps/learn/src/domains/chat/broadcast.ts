/** 群發（廣播）：發送、預約、修改、收回、先傳給自己看、誰看過。會員怎麼拿到見 broadcast-in.ts。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, row, rows, run, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type Job, enqueue } from "../../kernel/jobs.ts";
import { BC_MAX, type BcDraft, type BcOptions, type BcPart, type BcReaders, type BcRow, CHAT_TEXT_MAX, HQ_ID, HQ_PEER, chatPreview, iso, unitOfRole } from "../../shared.ts";
import { pushOn } from "../notices/devices.ts";
import { pushTo } from "../notices/push.ts";
import { BC, type BcData, type BcMsg, NEXT_REV, boxNew, catchUp, eraseIn, goLive, msgsOf, newHead } from "./broadcast-in.ts";
import { kindOf, mine, mustLeft, senderOf } from "./broadcast-may.ts";
import { audience, cleanFilter, everyMember, isEmpty, options, whoLine } from "./broadcast-who.ts";
import { held } from "./center.ts";
import { keepInFolder } from "./files.ts";
import { LIST, peersOf } from "./people.ts";
import { type Voice, post } from "./post.ts";
import { draftOf, openConv, urlsIn } from "./talk.ts";

/** 內容：文字一則（p＝0）＋附件一個一則。 */
async function contentOf(c: Ctx, d: Partial<BcDraft>): Promise<{ msgs: BcMsg[]; files: string[]; urls: string[] }> {
  const body = String(d.body ?? "").replace(/\r/g, "").trim();
  const parts = (Array.isArray(d.parts) ? d.parts : []).filter((x) => x && typeof x === "object") as BcPart[];
  if (!body && !parts.length) return fail(400, "empty", "請輸入要群發的訊息");
  if (body.length > CHAT_TEXT_MAX) return fail(400, "too_long", `訊息太長了（最多 ${CHAT_TEXT_MAX} 字）`);
  if (parts.length > BC_MAX.parts) return fail(400, "too_many", `附件最多 ${BC_MAX.parts} 個`);
  const got = parts.length ? await draftOf(c, parts.map((x) => (x.kind === "contact" ? { person: x.id } : { file: x.id }))) : { msgs: [], files: [] };
  return { msgs: [...(body ? [{ kind: "text", body, p: 0 }] : []), ...got.msgs.map((m, i): BcMsg => ({ kind: m.kind, body: m.body, ...(m.ref ? { ref: m.ref } : {}), p: i + 1 }))], files: got.files, urls: urlsIn(body) };
}

export async function count(c: Ctx): Promise<{ n: number }> {
  const b = await c.body<{ filter?: unknown; sender?: unknown }>();
  const sender = await senderOf(c, b.sender);
  return { n: (await audience(c, cleanFilter(b.filter), sender, c.self)).length };
}
export const choices = async (c: Ctx): Promise<BcOptions> => options(c, await senderOf(c, c.q("sender")), c.self);


/** 名單一批五百位存起來。 */
const listOf = (b: Base, bc: string, to: string[]): Stmt[] =>
  Array.from({ length: Math.ceil(to.length / 500) }, (_, i) => st(b.chat, `INSERT OR IGNORE INTO chat_bc_to (bc, sub) SELECT ${bc}, value FROM json_each(?)`, JSON.stringify(to.slice(i * 500, i * 500 + 500))));
/** 時間到了就發出，還沒到就排好。 */
async function launch(c: Ctx, id: number, sender: string, send: string): Promise<void> {
  newHead(c);
  if (send > iso()) return void (await enqueue(c, { kind: "chat.bc.live", key: `bclive${id}`, payload: { id }, delay: (Date.parse(send) - c.ms) / 1000 }));
  await goLive(c, id);
  // 自己這一份馬上放進來，不用等下一次問紅點。
  if (sender !== c.self.id) c.after(catchUp(c, c.self.id), "群發");
}
/** 在預覽版先存著的，正式上線後由他自己按「發出」：名單照現在的重算一次。 */
export async function go(c: Ctx): Promise<{ item: BcRow }> {
  const x = await mine(c);
  if (x.state !== "hold") return fail(400, "not_held", "這次群發不用再按發出");
  if (held(c)) return fail(409, "preview_only", "這裡是預覽版，正式上線後才能發出");
  const to = await audience(c, cleanFilter(parse(x.filter_json, {})), x.sender, c.self, true);
  if (!to.length) return fail(400, "no_one", "沒有符合條件的會員");
  const send = x.send_at > c.now ? x.send_at : c.now;
  const n = await write(c.chat, [
    st(c.chat, "DELETE FROM chat_bc_to WHERE bc = ?", x.id),
    ...listOf(c, String(x.id), to),
    st(c.chat, "UPDATE chat_broadcasts SET state = 'sched', send_at = ?, total = ? WHERE id = ? AND state = 'hold'", send, to.length, x.id),
  ]);
  if (n.at(-1)) await launch(c, x.id, x.sender, send);
  return { item: await rowOf(c, x.id) };
}

/** 發送或預約。名單在按下去的這一刻就定好；「總部發給全體會員」不存名單，之後才加入的人也收得到。 */
export async function create(c: Ctx): Promise<{ item: BcRow }> {
  const d = await c.body<BcDraft>();
  const sender = await senderOf(c, d.sender);
  const filter = cleanFilter(d.filter);
  const { msgs, files, urls } = await contentOf(c, d);
  const at = d.sendAt ? Date.parse(d.sendAt) : c.ms;
  if (!Number.isFinite(at) || at > c.ms + BC_MAX.days * 86_400_000) return fail(400, "bad_time", "預約時間要在一年以內");
  const send = iso(at > c.ms + 30_000 ? at : c.ms);
  const everyone = sender === HQ_ID && isEmpty(filter);
  const to = everyone ? [] : await audience(c, filter, sender, c.self, true);
  const total = everyone ? (await everyMember(c)).length : to.length;
  if (!total) return fail(400, "no_one", "沒有符合條件的會員，請換一組條件");
  // 手機斷線、以為沒送出去又按一次：兩分鐘內一模一樣的，就是剛剛那一次，不可以讓大家收到兩則。
  const twin = await row<{ id: number }>(c.chat, "SELECT id FROM chat_broadcasts WHERE by_sub = ? AND sender = ? AND created_at > ? AND state IN ('sched', 'live', 'hold') AND parts_json = ? AND filter_json = ? AND CASE WHEN ? THEN send_at = ? ELSE send_at <= created_at END ORDER BY id DESC LIMIT 1", c.self.id, sender, iso(c.ms - 120_000), JSON.stringify(msgs), JSON.stringify(filter), send > c.now ? 1 : 0, send);
  if (twin) return { item: await rowOf(c, twin.id) };
  if (sender === c.self.id) await mustLeft(c);
  // 預覽版和正式版用同一份資料：正式版的舊程式不認得中心廣播，所以先存成 hold（舊程式完全不會碰），上線後再由他自己按「發出」。
  const hold = unitOfRole(sender) !== null && held(c);
  const [made] = await c.chat.batch<{ id: number }>([
    st(c.chat, "INSERT INTO chat_broadcasts (by_sub, sender, parts_json, filter_json, everyone, state, total, created_at, send_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id", c.self.id, sender, JSON.stringify(msgs), JSON.stringify(filter), everyone ? 1 : 0, hold ? "hold" : "sched", total, c.now, send),
    ...listOf(c, "(SELECT MAX(id) FROM chat_broadcasts)", to),
  ]);
  const id = made!.results[0]!.id;
  if (!hold) await launch(c, id, sender, send);
  if (files.length || urls.length) c.after(keepInFolder(c, c.self.id, files, urls), "聊天檔案");
  return { item: await rowOf(c, id) };
}

const NAMES: Record<string, string> = { image: "照片", video: "影片", file: "檔案", contact: "好友名片", link: "連結" };
async function shape(c: Ctx, list: BcData[]): Promise<BcRow[]> {
  const names = await peersOf(c, list.map((x) => x.by_sub));
  return Promise.all(
    list.map(async (x) => {
      const msgs = msgsOf(x);
      return {
        id: x.id, state: x.state, sender: kindOf(x.sender), by: names.get(x.by_sub)?.name ?? "", body: msgs.find((m) => !m.p)?.body ?? "",
        parts: msgs.filter((m) => m.p).map((m) => ({ kind: m.kind as BcPart["kind"], id: m.ref ?? "", name: m.body || (NAMES[m.kind] ?? "") })),
        to: x.everyone ? "全體會員" : await whoLine(c, cleanFilter(parse(x.filter_json, {})), x.sender),
        total: x.total, readN: x.read_n, putN: x.put_n, pushN: x.push_n, at: x.created_at, sendAt: x.send_at, liveAt: x.live_at, editedAt: x.edited_at, sweeping: x.sweep_left !== 0,
      };
    }),
  );
}
const rowOf = async (c: Ctx, id: number): Promise<BcRow> => (await shape(c, [(await row<BcData>(c.chat, `SELECT ${BC} FROM chat_broadcasts WHERE id = ?`, id))!]))[0]!;
/** 發過的紀錄，新的在前。同一個身分看同一份：總部、中心的紀錄，能用那個身分發的人都看得到、都能收回。 */
export async function history(c: Ctx): Promise<{ items: BcRow[]; next: string | null }> {
  // 自己發過的隨時都看得到、收得回來，不管現在還能不能發。
  const as = c.q("sender") ?? "me";
  const sender = as === "me" ? c.self.id : await senderOf(c, as);
  const list = await rows<BcData>(c.chat, `SELECT ${BC} FROM chat_broadcasts WHERE id < ? AND sender = ? AND hidden = 0 ORDER BY id DESC LIMIT 21`, Number(c.q("after")) || Number.MAX_SAFE_INTEGER, sender);
  return { items: await shape(c, list.slice(0, 20)), next: list.length > 20 ? String(list[19]!.id) : null };
}
/** 修改文字：每個人下次打開看到的就是新內容（已經放進對話的那一則也會換掉），不會再響一次手機。 */
export async function edit(c: Ctx): Promise<{ item: BcRow }> {
  const x = await mine(c);
  const body = String((await c.body<{ body?: unknown }>()).body ?? "").replace(/\r/g, "").trim();
  const msgs = msgsOf(x);
  const text = msgs.find((m) => !m.p);
  if (x.state === "erased" || x.state === "off") return fail(400, "erased", "這次群發已經收回了，不能修改");
  if (!text) return fail(400, "no_text", "這次群發沒有文字（只有附件），不能修改");
  if (!body) return fail(400, "empty", "請輸入要群發的訊息");
  if (body.length > CHAT_TEXT_MAX) return fail(400, "too_long", `訊息太長了（最多 ${CHAT_TEXT_MAX} 字）`);
  // 2026-12-22 以前發的沒有留名單，不知道該換誰的。
  if (x.state === "live" && !x.everyone && !(await row(c.chat, "SELECT 1 FROM chat_bc_to WHERE bc = ? LIMIT 1", x.id))) return fail(400, "too_old", "這次群發太久了，不能修改；可以收回後重新發送");
  if (body !== text.body) {
    text.body = body;
    await run(c.chat, `UPDATE chat_broadcasts SET parts_json = ?, edited_at = ?, rev = CASE WHEN state = 'live' THEN ${NEXT_REV} ELSE rev END WHERE id = ?`, JSON.stringify(msgs), c.now, x.id);
    newHead(c);
    c.after(boxNew(c, x.sender), "角色信箱");
  }
  return { item: await rowOf(c, x.id) };
}
/**
 * 收回：預約中的＝取消，不會發出。已經發出的，馬上在背景從每一個人的聊天室拿掉，不用等他打開。
 * 已經收回的再按一次＝再清一遍（萬一還有殘留），不會說「找不到」。
 */
export async function erase(c: Ctx): Promise<{ item: BcRow }> {
  const x = await mine(c);
  if ((x.state === "sched" || x.state === "hold") && (await run(c.chat, "UPDATE chat_broadcasts SET state = 'off' WHERE id = ? AND state IN ('sched', 'hold')", x.id))) newHead(c);
  else if (x.state !== "off") {
    await run(c.chat, `UPDATE chat_broadcasts SET state = 'erased', rev = CASE WHEN state = 'erased' THEN rev ELSE ${NEXT_REV} END, sweep_left = -1, sweep_at = ? WHERE id = ?`, c.now, x.id);
    newHead(c);
    c.after(boxNew(c, x.sender), "角色信箱");
    await enqueue(c, { kind: "chat.bc.sweep", key: `bcsweep${x.id}`, payload: { id: x.id } });
  }
  return { item: await rowOf(c, x.id) };
}
/** 從紀錄拿掉（已經收回或取消的才可以；只是不再列出來）。 */
export async function hide(c: Ctx): Promise<{ ok: true }> {
  const x = await mine(c);
  if (x.state !== "erased" && x.state !== "off") return fail(400, "not_erased", "請先收回，再從紀錄刪掉");
  await run(c.chat, "UPDATE chat_broadcasts SET hidden = 1 WHERE id = ?", x.id);
  return { ok: true };
}
/** 先傳給自己看：用寰宇總部的身分傳進自己和總部的對話，並響自己的手機。不算進任何統計。 */
export async function tryOut(c: Ctx): Promise<{ id: number }> {
  const d = await c.body<BcDraft>();
  await senderOf(c, d.sender);
  const { msgs } = await contentOf(c, d);
  const v: Voice = { id: HQ_ID, role: true, me: c.self, peer: HQ_PEER };
  const conv = await openConv(c, { id: HQ_ID, center: null }, c.self.id, true);
  await post(c, v, conv, c.self.id, msgs, { test: true, push: `（試傳）${chatPreview(msgs[0]!)}` });
  return { id: conv };
}
/** 誰看過、誰還沒看。全體會員的那一種沒有名單，還沒看的從會員名冊扣掉看過的。 */
export async function readers(c: Ctx): Promise<BcReaders> {
  const x = await mine(c);
  const seen = c.q("seen") !== "0";
  const after = c.q("after") ?? "";
  if (!seen && x.everyone) {
    const p = await c.roster.filter({ limit: 100, ...(after ? { after } : {}) });
    const ids = p.cards.filter((m) => m.registered && m.state === "ok").map((m) => m.id);
    const read = new Set((await rows<{ sub: string }>(c.chat, `SELECT sub FROM chat_bc_to WHERE bc = ? AND read_at IS NOT NULL AND sub IN ${LIST}`, x.id, JSON.stringify(ids))).map((r) => r.sub));
    const peers = await peersOf(c, ids);
    return { items: ids.filter((m) => !read.has(m)).map((m) => ({ peer: peers.get(m)!, at: null })), next: p.next };
  }
  const list = await rows<{ sub: string; read_at: string | null }>(c.chat, `SELECT sub, read_at FROM chat_bc_to WHERE bc = ? AND sub > ? AND read_at IS ${seen ? "NOT NULL" : "NULL"} ORDER BY sub LIMIT 51`, x.id, after);
  const peers = await peersOf(c, list.map((r) => r.sub));
  return { items: list.slice(0, 50).map((r) => ({ peer: peers.get(r.sub)!, at: r.read_at })), next: list.length > 50 ? list[49]!.sub : null };
}

// ── 背景工作 ─────────────────────────────────────────────────────
type Page = { id: number; after?: string };
const stateOf = async (b: Base, id: number): Promise<string | undefined> => (await row<{ state: string }>(b.chat, "SELECT state FROM chat_broadcasts WHERE id = ?", id))?.state;
/** 同時做幾件。 */
async function each<T>(list: T[], run: (x: T) => Promise<void>, many = 6): Promise<void> {
  const left = [...list];
  await Promise.all(Array.from({ length: many }, async () => {
    for (let x = left.shift(); x !== undefined; x = left.shift()) await run(x);
  }));
}
/** 響手機：只走「有開手機通知」的人，一次一百位；中途收回了就停。 */
export async function pushBroadcast(j: Job, p: Page): Promise<void> {
  const x = await row<BcData>(j.chat, `SELECT ${BC} FROM chat_broadcasts WHERE id = ? AND state = 'live'`, p.id);
  if (!x) return;
  const title = (await peersOf(j, [x.sender])).get(x.sender)!.name;
  const body = chatPreview(msgsOf(x)[0]!).slice(0, 120);
  for (let after = p.after ?? ""; ; ) {
    const page = x.everyone
      ? await rows<{ sub: string }>(j.db, "SELECT DISTINCT member_id AS sub FROM push_devices WHERE member_id > ? ORDER BY member_id LIMIT 100", after)
      : await rows<{ sub: string }>(j.chat, "SELECT sub FROM chat_bc_to WHERE bc = ? AND sub > ? ORDER BY sub LIMIT 100", x.id, after);
    if (!page.length || (await stateOf(j, x.id)) !== "live") return;
    const has = x.everyone ? null : await pushOn(j, page.map((r) => r.sub));
    let ok = 0;
    await each(page.map((r) => r.sub).filter((m) => m !== x.sender && (!has || has.has(m))), async (m) => {
      if ((await pushTo(j, m, { title, body, link: `/chat/${x.sender}`, id: `bc-${x.id}` }, { kind: "bc", light: true })).ok) ok++;
    });
    if (ok) await run(j.chat, "UPDATE chat_broadcasts SET push_n = push_n + ? WHERE id = ?", ok, x.id);
    after = page.at(-1)!.sub;
    if (page.length < 100) return;
    if (j.left() < 60_000) return void (await enqueue(j, { kind: "chat.bc.push", key: `bc${x.id}:${after}`, payload: { id: x.id, after } }));
  }
}
/** 收回後從每一個人的聊天室拿掉；做到哪裡記在工作裡，失敗會從那裡接著做，全部清完才算數。 */
export async function sweep(j: Job, p: Page): Promise<void> {
  const x = await row<BcData>(j.chat, `SELECT ${BC} FROM chat_broadcasts WHERE id = ? AND state = 'erased'`, p.id);
  if (!x) return;
  for (let after = Number(p.after ?? 0); ; ) {
    const page = await rows<{ conv_id: number; peer_sub: string }>(j.chat, "SELECT conv_id, peer_sub FROM chat_members WHERE sub = ? AND conv_id > ? ORDER BY conv_id LIMIT 100", x.sender, after);
    await each(page, async (r) => void (await eraseIn(j, x.sender, r.conv_id, r.peer_sub, x.id)));
    if (page.length < 100) break;
    after = page.at(-1)!.conv_id;
    if (j.left() < 60_000) return void (await enqueue(j, { kind: "chat.bc.sweep", key: `bcsweep${x.id}:${after}`, payload: { id: x.id, after: String(after) } }));
  }
  await run(j.chat, "UPDATE chat_broadcasts SET sweep_left = 0, sweep_at = ? WHERE id = ?", iso(), x.id);
}
/** 每十分鐘看一次：到時間還沒發出的預約、沒清完的收回，接著做。 */
export async function patrol(j: Job): Promise<void> {
  for (const x of await rows<{ id: number }>(j.chat, "SELECT id FROM chat_broadcasts WHERE state = 'sched' AND send_at <= ?", iso())) await goLive(j, x.id);
  const old = iso(Date.now() - 600_000);
  const left = await rows<{ id: number }>(j.chat, "SELECT id FROM chat_broadcasts WHERE sweep_left <> 0 AND sweep_at < ? LIMIT 20", old);
  for (const x of left) await enqueue(j, { kind: "chat.bc.sweep", key: `bcsweep${x.id}`, payload: { id: x.id } });
  if (left.length) await write(j.chat, [st(j.chat, `UPDATE chat_broadcasts SET sweep_at = ? WHERE id IN ${LIST}`, iso(), JSON.stringify(left.map((x) => x.id)))]);
}
