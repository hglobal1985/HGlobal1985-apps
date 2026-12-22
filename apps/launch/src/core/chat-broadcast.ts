import type { D1Database } from "../d1.ts";
import { CHAT_BC_ALL, CHAT_BC_PARTS_MAX, CHAT_SECRETARY, CHAT_SECRETARY_NAME, CHAT_TEXT_MAX, chatPreview, type ChatBroadcastFilter, type ChatBroadcastInfo, type ChatBroadcastPart, type ChatBroadcastRow, type ChatMsgKind } from "../contract/chat.ts";
import { fail, iso } from "./base.ts";
import { bumpChat, convBetween, deliverBroadcast, eraseMsgs, newCode, openConv, secretaryMe, sendMsg, type ChatMe } from "./chat.ts";

/**
 * 群發（杜杜龍 2026-12-18 開始；2026-12-22 改成新架構）。
 *
 * 舊做法是「一位一位把訊息複製進每個人的對話」：135 人要 5 分鐘，2 萬人要好幾個小時。新做法：
 * 1. **按下發送只記一筆**（chat_broadcasts），不到 1 秒，135 人和 2 萬人一樣快。
 * 2. **會員打開 App 的那一刻**（底部未讀數、聊天首頁都會經過 bcCatchUp），才把他還沒拿到的群發放進他和送的人的對話、未讀數加上去。
 *    每位會員記自己處理到第幾號（chat_people.bc_rev）；發出、修改、收回都會拿到新的流水號（rev）。
 *    **收回例外：一定要主動、立刻從每一位會員的聊天室刪掉**（dispatchErase，杜杜龍 2026-12-22：舊訊息留在對方聊天室洗版面很不禮貌），「打開時才處理」只是最後一道保險。
 * 3. **手機推播另外同時發**：只發給有開通知的裝置，一頁 100 位丟進背景佇列同時處理（沒有佇列＝測試、本機就當場發）。
 * 4. 全體群發（沒有篩選、用秘書身分）之後才註冊的新會員也看得到（最多補最近 50 則）；有篩選條件或夥伴用自己身分發的，名單在發出當下就固定（chat_bc_to）。
 *
 * 收件人＝所有已註冊的會員（主資料庫 member_profiles；不論有沒有打開過聊天）。獎銜、中心、培訓系統、加入年份、身份每次向中央讀
 * （members/lookup，記憶體快取 10 分鐘，不寫資料庫）；職務名單用發送者本人的登入向中央讀（只有超級管理員讀得到）。
 */
export type Attrs = { rank: string; center: string; system?: string; year?: string; /** 三種身份：business／consumer／non_amway。 */ ident?: string };
export type BcPerson = { sub: string; name: string; avatar: string };
/** 收回：把一頁對話（編號 after 之後到 upto）裡的這次群發刪掉。run＝哪一輪；n＝第幾次重試。 */
export type BcEraseJob = { type: "chat-bc-erase"; id: number; after: number; upto: number; run: string; n: number };
export type BcPushJob = { type: "chat-bc-push"; id: number; after: string; upto: string };
export type BcDeps = {
  /** 聊天資料庫。 */
  chat: D1Database;
  /** 已註冊會員名冊：sub 大於 after 的前 limit 位（依 sub 排序）。 */
  members: (after: string, limit: number) => Promise<BcPerson[]>;
  /** 一批會員（最多 100）的獎銜名稱與中心；中央這次讀不到回 undefined。 */
  classify: (subs: string[]) => Promise<Map<string, Attrs> | undefined>;
  /** 每位會員的 App 管理員職務代碼；讀不到（發送者不是超級管理員、中央忙）回 null。沒給＝沒有職務篩選。 */
  duties?: () => Promise<Map<string, string[]> | null>;
  /** 推播給這位會員的所有裝置；回傳送到幾台。 */
  push: (sub: string, msg: { title: string; body: string; link: string }) => Promise<number | void>;
  /** 有推播裝置的會員：sub 大於 after 的前 limit 位（依 sub 排序）。沒給＝用全部會員名冊。 */
  pushable?: (after: string, limit: number) => Promise<string[]>;
  /** 用自己身分群發時不發給的人（寰宇創辦人：只有鑽石以上能主動加他好友，群發也不可繞過；杜杜龍 2026-12-18）。 */
  skip?: () => Promise<Set<string>>;
  /** 把一頁推播丟進背景佇列（同時處理）；沒給＝當場發。 */
  enqueue?: (job: BcPushJob | BcEraseJob | { type: "chat-bc"; id: number }, delaySec?: number) => Promise<void>;
};

const clean = (a: unknown): string[] => (Array.isArray(a) ? [...new Set(a.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 40)))].slice(0, 50) : []);
export const broadcastFilter = (b: { ranks?: unknown; centers?: unknown; systems?: unknown; years?: unknown; duties?: unknown; idents?: unknown }): ChatBroadcastFilter => ({ ranks: clean(b.ranks), centers: clean(b.centers), systems: clean(b.systems), years: clean(b.years), duties: clean(b.duties), idents: clean(b.idents) });
const KEYS = ["ranks", "centers", "systems", "years", "duties", "idents"] as const;
const any = (f: ChatBroadcastFilter) => KEYS.some((k) => f[k].length > 0);
/** 這一類沒選＝不限；選了「全部」＝這一類有任何一個值的人；其他＝值在選的清單裡。 */
const hit = (list: string[], v: string | undefined) => !list.length || (list.includes(CHAT_BC_ALL) ? !!v : !!v && list.includes(v));
const hitMany = (list: string[], vs: string[] | undefined) => !list.length || (list.includes(CHAT_BC_ALL) ? !!vs?.length : !!vs?.some((v) => list.includes(v)));
const match = (f: ChatBroadcastFilter, v: Attrs | undefined, duties: string[] | undefined) => hit(f.ranks, v?.rank) && hit(f.centers, v?.center) && hit(f.systems, v?.system) && hit(f.years, v?.year) && hit(f.idents, v?.ident) && hitMany(f.duties, duties);

const PAGE = 100;
type One = { p: BcPerson; v: Attrs | undefined; duties: string[] };
/** 掃過全部會員：每位的獎銜、中心、身份、職務。ok＝false 表示有一批中央讀不到（那批當作空白）；dutiesOk＝職務名單讀得到。 */
async function everyone(d: BcDeps, needDuties = true): Promise<{ list: One[]; ok: boolean; dutiesOk: boolean }> {
  const dm = needDuties && d.duties ? await d.duties().catch(() => null) : null;
  const list: One[] = [];
  let ok = true;
  let after = "";
  for (;;) {
    const page = await d.members(after, PAGE);
    if (!page.length) break;
    const cls = await d.classify(page.map((p) => p.sub));
    if (!cls) ok = false;
    for (const p of page) list.push({ p, v: cls?.get(p.sub), duties: dm?.get(p.sub) ?? [] });
    after = page[page.length - 1]!.sub;
    if (page.length < PAGE) break;
  }
  return { list, ok, dutiesOk: !!dm };
}
async function countAll(d: BcDeps): Promise<number> {
  let n = 0;
  let after = "";
  for (;;) {
    const page = await d.members(after, 1000);
    n += page.length;
    if (page.length < 1000) return n;
    after = page[page.length - 1]!.sub;
  }
}

/** 符合條件的人數。 */
export async function broadcastCount(d: BcDeps, f: ChatBroadcastFilter): Promise<number> {
  if (!any(f)) return countAll(d);
  const all = await everyone(d, f.duties.length > 0);
  if (f.duties.length && !all.dutiesOk) fail(403, "forbidden", "職務名單只有超級管理員讀得到，所以不能用「職務」篩選");
  return all.list.filter((x) => match(f, x.v, x.duties)).length;
}

type Row = { id: number; body: string; ranks: string; centers: string; systems: string; years: string; duties: string; idents: string; total: number; sent: number; status: string; created_at: string; by_name: string; by_sub: string; sender: string; v: number; state: string; rev: number; parts: string; send_at: string; live_at: string; edited_at: string; read_n: number; push_n: number; all_members: number; sweep_left: number };
const COLS = "id, body, ranks, centers, systems, years, duties, idents, total, sent, status, created_at, by_name, by_sub, sender, v, state, rev, parts, send_at, live_at, edited_at, read_n, push_n, all_members, sweep_left";
const arr = (s: string | null | undefined): string[] => {
  try {
    const v = JSON.parse(s || "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const partsOf = (s: string | null | undefined): ChatBroadcastPart[] => {
  try {
    const v = JSON.parse(s || "[]") as unknown;
    return Array.isArray(v) ? (v as ChatBroadcastPart[]).filter((x) => x && typeof x.kind === "string" && typeof x.body === "string") : [];
  } catch {
    return [];
  }
};
const toRow = (r: Row): ChatBroadcastRow => ({ id: r.id, body: r.body, ranks: arr(r.ranks), centers: arr(r.centers), systems: arr(r.systems), years: arr(r.years), duties: arr(r.duties), idents: arr(r.idents), total: r.total, sent: r.sent, status: r.status === "done" ? "done" : "running", createdAt: r.created_at, byName: r.by_name, v: r.v, state: r.state === "sched" || r.state === "erased" ? r.state : "live", sendAt: r.send_at, liveAt: r.live_at, editedAt: r.edited_at, readN: r.read_n, pushN: r.push_n, parts: partsOf(r.parts), sweeping: r.state === "erased" && r.sweep_left !== 0 });

/** sender＝空字串：秘書群發的紀錄；會員 sub：這位夥伴自己發的紀錄（各看各的）。已收回的也列（畫面標「已收回」），按「刪除」後才不列（hidden）。 */
export async function broadcastInfo(d: BcDeps, sender = ""): Promise<ChatBroadcastInfo> {
  const [all, list] = await Promise.all([everyone(d), d.chat.prepare(`SELECT ${COLS} FROM chat_broadcasts WHERE sender = ? AND hidden = 0 ORDER BY id DESC LIMIT 20`).bind(sender).all<Row>()]);
  const ranks: Record<string, number> = {};
  const centers: Record<string, number> = {};
  const systems: Record<string, number> = {};
  const years: Record<string, number> = {};
  const idents: Record<string, number> = {};
  const duties: Record<string, number> = {};
  const add = (m: Record<string, number>, k: string | undefined) => void (k && (m[k] = (m[k] ?? 0) + 1));
  for (const x of all.list) {
    add(ranks, x.v?.rank), add(centers, x.v?.center), add(systems, x.v?.system), add(years, x.v?.year), add(idents, x.v?.ident);
    for (const k of x.duties) add(duties, k);
  }
  return { total: all.list.length, ranks, centers, systems, years, idents, duties: all.dutiesOk ? duties : null, list: list.results.map(toRow) };
}

const NEXT_REV = "(SELECT COALESCE(MAX(rev), 0) + 1 FROM chat_broadcasts)";
/** 檢查並整理要發的內容：文字（可以空白，但要有附件）、附件最多 10 個。 */
function contentOf(body: string, parts: ChatBroadcastPart[]): { text: string; parts: ChatBroadcastPart[] } {
  const text = body.replace(/\r/g, "").trim();
  const list = parts.slice(0, CHAT_BC_PARTS_MAX).map((p) => ({ kind: p.kind, body: String(p.body ?? "").slice(0, CHAT_TEXT_MAX), ...(p.ref ? { ref: p.ref } : {}) }));
  if (!text && !list.length) fail(400, "bad_request", "請輸入要群發的訊息");
  if (text.length > CHAT_TEXT_MAX) fail(400, "bad_request", `訊息太長了（最多 ${CHAT_TEXT_MAX} 字）`);
  return { text, parts: list };
}
/** 一次群發在對話裡是哪幾則訊息：p 0＝文字那一則（修改時只換它），1 以後＝附件。 */
const msgsOf = (b: { body: string; parts: string }) => [...(b.body ? [{ kind: "text" as ChatMsgKind, body: b.body, ref: null, p: 0 }] : []), ...partsOf(b.parts).map((x, i) => ({ kind: x.kind, body: x.body, ref: x.ref ?? null, p: i + 1 }))];

/**
 * 建立一次群發。馬上發＝立刻生效（會員下次打開 App 就看得到）並開始推播；sendAt 是未來的時間＝預約，到時間才生效。
 * 有篩選條件、或夥伴用自己的身分發：符合條件的名單在這時候就固定下來。回傳編號與人數。
 */
export async function startBroadcast(d: BcDeps, by: { sub: string; name: string }, body: string, f: ChatBroadcastFilter, /** 空字串＝用秘書身分；by.sub＝用自己的身分。 */ sender = "", o: { parts?: ChatBroadcastPart[]; sendAt?: string } = {}): Promise<{ id: number; total: number }> {
  const c = contentOf(body, o.parts ?? []);
  const at = iso();
  const sendAt = o.sendAt && Date.parse(o.sendAt) > Date.now() + 30_000 ? new Date(o.sendAt).toISOString() : "";
  if (o.sendAt && !sendAt && !Number.isFinite(Date.parse(o.sendAt))) fail(400, "bad_request", "預約時間的格式不對");
  if (sendAt && Date.parse(sendAt) > Date.now() + 366 * 86_400_000) fail(400, "bad_request", "預約時間最遠只能一年內");
  const allMembers = !any(f) && !sender;
  let subs: string[] = [];
  let total: number;
  if (allMembers) total = Math.max(0, (await countAll(d)) - 1); // 不寄給按群發的人自己（杜杜龍 2026-12-22）
  else {
    const all = await everyone(d, f.duties.length > 0);
    if (any(f) && !all.ok) fail(503, "central_busy", "會員中心暫時讀不到會員資料，沒辦法確定要發給誰，請稍後再試一次");
    if (f.duties.length && !all.dutiesOk) fail(403, "forbidden", "職務名單只有超級管理員讀得到，所以不能用「職務」篩選");
    const skip = sender ? ((await d.skip?.()) ?? new Set<string>()) : new Set<string>();
    subs = all.list.filter((x) => match(f, x.v, x.duties) && x.p.sub !== by.sub && x.p.sub !== sender && !skip.has(x.p.sub) && !x.p.sub.startsWith("@")).map((x) => x.p.sub);
    total = subs.length;
  }
  if (!total) fail(400, "no_one", "沒有符合條件的會員");
  const r = await d.chat
    .prepare(`INSERT INTO chat_broadcasts (by_sub, by_name, body, ranks, centers, systems, years, duties, idents, total, sent, status, created_at, sender, v, state, rev, parts, send_at, live_at, all_members) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'done', ?, ?, 2, ?, ${sendAt ? "0" : NEXT_REV}, ?, ?, ?, ?) RETURNING id`)
    .bind(by.sub, by.name, c.text, JSON.stringify(f.ranks), JSON.stringify(f.centers), JSON.stringify(f.systems), JSON.stringify(f.years), JSON.stringify(f.duties), JSON.stringify(f.idents), total, at, sender, sendAt ? "sched" : "live", JSON.stringify(c.parts), sendAt, sendAt ? "" : at, allMembers ? 1 : 0)
    .first<{ id: number }>();
  const id = r!.id;
  // 名單一次存 500 位（一句 SQL），2 萬人也只要幾十句。
  for (let i = 0; i < subs.length; i += 500) await d.chat.prepare("INSERT OR IGNORE INTO chat_bc_to (bc, sub) SELECT ?1, value FROM json_each(?2)").bind(id, JSON.stringify(subs.slice(i, i + 500))).run();
  clearBcMemo();
  if (!sendAt) await dispatchPush(d, id);
  else {
    // 12 小時內的預約：直接排一個「到時間再叫我」；更久以後的由排程（每 10 分鐘）在快到的時候排。
    const wait = Math.ceil((Date.parse(sendAt) - Date.now()) / 1000);
    if (d.enqueue && wait <= 12 * 3600) await d.enqueue({ type: "chat-bc", id }, wait).catch(() => undefined);
  }
  return { id, total };
}

/** 預約的時間到了：讓它生效（只會成功一次），並開始推播。回傳這次有沒有真的生效。 */
export async function goLive(d: BcDeps, id: number): Promise<boolean> {
  const at = iso();
  const r = await d.chat.prepare(`UPDATE chat_broadcasts SET state = 'live', rev = ${NEXT_REV}, live_at = ? WHERE id = ? AND state = 'sched' AND send_at <= ?`).bind(at, id, at).run();
  if (!r.meta?.changes) return false;
  clearBcMemo();
  await dispatchPush(d, id);
  return true;
}

/** 這次群發的推播對象（依 sub 排序的一頁）：全體＝有推播裝置的會員；其他＝發出當下的名單。 */
async function pushSubs(d: BcDeps, b: { id: number; all_members: number }, after: string, limit: number): Promise<string[]> {
  if (!b.all_members) return (await d.chat.prepare("SELECT sub FROM chat_bc_to WHERE bc = ? AND sub > ? ORDER BY sub LIMIT ?").bind(b.id, after, limit).all<{ sub: string }>()).results.map((x) => x.sub);
  return d.pushable ? d.pushable(after, limit) : (await d.members(after, limit)).map((p) => p.sub);
}
/** 開始推播：把對象切成一頁 100 位，每頁丟進背景佇列同時處理（沒有佇列就當場一頁一頁發）。 */
export async function dispatchPush(d: BcDeps, id: number): Promise<void> {
  const b = await d.chat.prepare("SELECT id, all_members FROM chat_broadcasts WHERE id = ? AND state = 'live'").bind(id).first<{ id: number; all_members: number }>();
  if (!b) return;
  let after = "";
  const jobs: BcPushJob[] = [];
  for (;;) {
    const page = await pushSubs(d, b, after, 1000);
    for (let i = 0; i < page.length; i += PAGE) {
      const part = page.slice(i, i + PAGE);
      jobs.push({ type: "chat-bc-push", id, after: i ? page[i - 1]! : after, upto: part[part.length - 1]! });
    }
    if (page.length < 1000) break;
    after = page[page.length - 1]!;
  }
  if (d.enqueue) {
    for (let i = 0; i < jobs.length; i += 20) await Promise.all(jobs.slice(i, i + 20).map((j) => d.enqueue!(j).catch((e) => console.error("chat bc enqueue", e instanceof Error ? e.message : "error"))));
  } else for (const j of jobs) await pushPage(d, j);
}
/** 推播一頁（最多 100 位）：一次同時發 6 位（伺服器同時對外連線的上限），發完把「送到幾台」加上去。 */
export async function pushPage(d: BcDeps, j: BcPushJob): Promise<number> {
  const b = await d.chat.prepare("SELECT id, body, parts, by_sub, by_name, sender, all_members FROM chat_broadcasts WHERE id = ? AND state = 'live'").bind(j.id).first<{ id: number; body: string; parts: string; by_sub: string; by_name: string; sender: string; all_members: number }>();
  if (!b) return 0; // 已經收回：不推
  const subs = (await pushSubs(d, b, j.after, PAGE)).filter((s) => s <= j.upto && s !== b.by_sub && s !== b.sender && !s.startsWith("@"));
  const first = msgsOf(b)[0];
  if (!first || !subs.length) return 0;
  const title = b.sender ? ((await d.chat.prepare("SELECT name FROM chat_people WHERE sub = ?").bind(b.sender).first<{ name: string }>())?.name || b.by_name) : CHAT_SECRETARY_NAME;
  const msg = { title, body: chatPreview(first.kind, first.body).slice(0, 120), link: `/chat/to?sub=${encodeURIComponent(b.sender || CHAT_SECRETARY)}` };
  let n = 0;
  for (let i = 0; i < subs.length; i += 6) n += (await Promise.all(subs.slice(i, i + 6).map((s) => d.push(s, msg).then((x) => (typeof x === "number" ? x : 1), () => 0)))).reduce((a, x) => a + x, 0);
  if (n) await d.chat.prepare("UPDATE chat_broadcasts SET push_n = push_n + ? WHERE id = ?").bind(n, j.id).run();
  return n;
}

// ---------- 會員打開 App 時：把還沒拿到的群發放進他的對話（含修改、收回） ----------
/** 同一台伺服器 10 秒內不重查「目前最大號、最近一個預約的時間」；每位會員處理到第幾號也記在記憶體（沒有新的就完全不碰資料庫）。 */
let head: { rev: number; due: string; at: number } | null = null;
const ptr = new Map<string, number>();
/** 上次有一則放失敗的會員：1 分鐘後才再試（不要每次詢問都重試）。 */
const retryAt = new Map<string, number>();
export const clearBcMemo = () => ((head = null), ptr.clear(), retryAt.clear());
async function headOf(db: D1Database): Promise<{ rev: number; due: string }> {
  if (head && Date.now() - head.at < 10_000) return head;
  const r = await db.prepare("SELECT COALESCE(MAX(rev), 0) AS rev, COALESCE(MIN(CASE WHEN state = 'sched' THEN send_at END), '') AS due FROM chat_broadcasts").first<{ rev: number; due: string }>();
  head = { rev: r?.rev ?? 0, due: r?.due ?? "", at: Date.now() };
  return head;
}
/** 新會員第一次進來最多補最近幾則全體群發（杜杜龍 2026-12-22：舊訊息累積久了會很多）。 */
export const BC_BACKFILL = 50;

/**
 * 這位會員還沒處理的群發（發出、修改、收回）現在處理：放進（或改、或刪）他和送的人的對話。回傳有沒有任何變化。
 * 每個要算未讀數、列聊天清單的地方都要先呼叫（底部未讀數、聊天首頁、打開對話）；沒有新的群發時只讀記憶體。
 * 同時來兩個請求也不會重複：房間裡同一次群發只放一次，未讀數只在「真的放進去」時才加。
 */
export async function bcCatchUp(d: BcDeps, sub: string): Promise<boolean> {
  if (!sub || sub.startsWith("@")) return false;
  const db = d.chat;
  let h = await headOf(db);
  if (h.due && h.due <= iso()) {
    // 有預約的時間到了：先讓它生效（誰先碰到誰做，只會成功一次）。
    const due = await db.prepare("SELECT id FROM chat_broadcasts WHERE state = 'sched' AND send_at <= ? ORDER BY send_at LIMIT 5").bind(iso()).all<{ id: number }>();
    for (const x of due.results) await goLive(d, x.id).catch((e) => console.error("chat bc live", e instanceof Error ? e.message : "error"));
    head = null;
    h = await headOf(db);
  }
  const known = ptr.get(sub);
  if (known != null && known >= h.rev) return false;
  if ((retryAt.get(sub) ?? 0) > Date.now()) return false;
  const me = await db.prepare("SELECT bc_rev FROM chat_people WHERE sub = ?").bind(sub).first<{ bc_rev: number }>();
  if (!me) return false; // 還沒進聊天名錄（登入後第一次問未讀數就會登記）
  if (me.bc_rev >= h.rev) return ptr.set(sub, me.bc_rev), false;
  const rows = (await db.prepare(`SELECT ${COLS} FROM chat_broadcasts WHERE rev > ? AND state <> 'sched' ORDER BY rev DESC LIMIT ${BC_BACKFILL}`).bind(me.bc_rev).all<Row>()).results.reverse();
  let changed = false;
  let top = me.bc_rev;
  let failed = 0; // 最早一則失敗的流水號：進度只記到它前面，下次會再補（不可以跳過，否則收回的訊息會永遠留著）
  for (const b of rows) {
    top = Math.max(top, b.rev);
    if (b.by_sub === sub || b.sender === sub) continue; // 發的人自己不收
    try {
      const sender: ChatMe = b.sender ? { sub: b.sender, name: b.by_name, avatar: "", centerKey: "", centerLabel: "", rankLabel: "" } : secretaryMe();
      if (b.state === "erased") {
        const conv = await convBetween(db, sender.sub, sub);
        if (conv && (await eraseMsgs(db, sender, conv, { bc: b.id })) > 0) changed = true;
        continue;
      }
      // 舊做法（v1）發的：已經複製進對話了，這裡只處理「修改」；新做法才在這裡放進對話。
      const mine = b.v >= 2 && (b.all_members ? true : !!(await db.prepare("SELECT 1 AS x FROM chat_bc_to WHERE bc = ? AND sub = ?").bind(b.id, sub).first()));
      if (b.v >= 2 && !mine) continue;
      if (await deliverBroadcast(db, sender, sub, { bc: b.id, msgs: msgsOf(b), at: b.live_at || b.created_at, by: b.by_sub, name: b.by_name, editOnly: b.v < 2 })) changed = true;
      // 放進去的同時剛好被收回：馬上再刪掉，不留在會員的聊天室。
      if ((await db.prepare("SELECT state FROM chat_broadcasts WHERE id = ?").bind(b.id).first<{ state: string }>())?.state === "erased") {
        const conv = await convBetween(db, sender.sub, sub);
        if (conv) await eraseMsgs(db, sender, conv, { bc: b.id });
      }
    } catch (e) {
failed ||= b.rev; // 一則失敗不影響其他則
      console.error("chat bc catch-up", b.id, e instanceof Error ? e.message : "error");
    }
  }
  if (failed) (top = failed - 1), retryAt.set(sub, Date.now() + 60_000);
  await db.prepare("UPDATE chat_people SET bc_rev = ? WHERE sub = ? AND bc_rev < ?").bind(top, sub, top).run();
  ptr.set(sub, top);
  if (changed) await bumpChat(db, [sub]);
  return changed;
}

// ---------- 修改、收回、先傳給自己 ----------
async function ownRow(d: BcDeps, id: number, sender: string): Promise<Row> {
  const b = await d.chat.prepare(`SELECT ${COLS} FROM chat_broadcasts WHERE id = ?`).bind(id).first<Row>();
  if (!b || b.sender !== sender || b.state === "erased") fail(404, "not_found", "找不到這次群發（可能已經收回了）");
  return b!;
}
/** 修改已發出（或預約中）的群發文字：只記一筆，所以改一次，所有人下次打開 App 看到的就是新內容（已經放進對話的那一則也會換掉）。不重新推播。 */
export async function editBroadcast(d: BcDeps, id: number, sender: string, body: string): Promise<void> {
  const b = await ownRow(d, id, sender);
  const text = body.replace(/\r/g, "").trim();
  if (!b.body) fail(400, "bad_request", "這次群發沒有文字（只有附件），不能修改");
  if (!text) fail(400, "bad_request", "請輸入要群發的訊息");
  if (text.length > CHAT_TEXT_MAX) fail(400, "bad_request", `訊息太長了（最多 ${CHAT_TEXT_MAX} 字）`);
  if (text === b.body) return;
  await d.chat.prepare(`UPDATE chat_broadcasts SET body = ?, edited_at = ?, rev = ${b.state === "sched" ? "rev" : NEXT_REV} WHERE id = ?`).bind(text, iso(), id).run();
  clearBcMemo();
}
/**
 * 收回群發（預約中的＝取消預約）。已經放進會員聊天室的，**馬上在背景主動從每一個對話刪掉**，不用等會員打開 App；還沒拿到的人就不會再拿到。
 * 已經收回過的再按一次＝再清一遍（萬一還有殘留），不會出現「找不到」（杜杜龍 2026-12-22 回報：按了刪不掉，還留在對方聊天室）。
 */
export async function eraseBroadcast(d: BcDeps, id: number, sender: string): Promise<void> {
  const b = await d.chat.prepare("SELECT sender, state, live_at, v FROM chat_broadcasts WHERE id = ?").bind(id).first<{ sender: string; state: string; live_at: string; v: number }>();
  if (!b || b.sender !== sender) fail(404, "not_found", "找不到這次群發");
  if (b!.state !== "erased") await d.chat.prepare(`UPDATE chat_broadcasts SET sweep_left = CASE WHEN state = 'sched' THEN 0 ELSE -1 END, state = 'erased', rev = ${NEXT_REV} WHERE id = ? AND state <> 'erased'`).bind(id).run();
  clearBcMemo();
  if (b!.state === "sched" || (b!.v >= 2 && !b!.live_at)) return; // 預約取消：根本還沒發出去
  await dispatchErase(d, id);
}
/** 開始清理：把發送者的所有對話切成一頁 100 個，每頁丟進背景佇列同時刪（沒有佇列就當場一頁一頁刪）。 */
export async function dispatchErase(d: BcDeps, id: number): Promise<void> {
  const b = await d.chat.prepare("SELECT sender FROM chat_broadcasts WHERE id = ? AND state = 'erased'").bind(id).first<{ sender: string }>();
  if (!b) return;
  const run = iso();
  const jobs: BcEraseJob[] = [];
  let after = 0;
  for (;;) {
    const page = (await d.chat.prepare("SELECT conv_id AS c FROM chat_members WHERE sub = ? AND conv_id > ? ORDER BY conv_id LIMIT 1000").bind(b.sender || CHAT_SECRETARY, after).all<{ c: number }>()).results.map((x) => x.c);
    for (let i = 0; i < page.length; i += PAGE) {
      const upto = page[Math.min(i + PAGE, page.length) - 1]!;
      jobs.push({ type: "chat-bc-erase", id, after, upto, run, n: 0 });
      after = upto;
    }
    if (page.length < 1000) break;
  }
  await d.chat.prepare("UPDATE chat_broadcasts SET sweep_left = ?, sweep_at = ? WHERE id = ?").bind(jobs.length, run, id).run();
  if (d.enqueue) {
    for (let i = 0; i < jobs.length; i += 20) await Promise.all(jobs.slice(i, i + 20).map((j) => d.enqueue!(j).catch((e) => console.error("chat bc erase enqueue", e instanceof Error ? e.message : "error"))));
  } else for (const j of jobs) await erasePage(d, j);
}
/** 清一頁對話。有失敗的 30 秒後重試（最多 3 次），還不行就由排程（每 10 分鐘）整輪重做，直到全部清完。回傳刪了幾則。 */
export async function erasePage(d: BcDeps, j: BcEraseJob): Promise<number> {
  const b = await d.chat.prepare("SELECT sender, by_name FROM chat_broadcasts WHERE id = ? AND state = 'erased'").bind(j.id).first<{ sender: string; by_name: string }>();
  if (!b) return 0;
  const me: ChatMe = b.sender ? { sub: b.sender, name: b.by_name, avatar: "", centerKey: "", centerLabel: "", rankLabel: "" } : secretaryMe();
  const convs = (await d.chat.prepare("SELECT conv_id AS c FROM chat_members WHERE sub = ? AND conv_id > ? AND conv_id <= ? ORDER BY conv_id").bind(me.sub, j.after, j.upto).all<{ c: number }>()).results.map((x) => x.c);
  let n = 0;
  let bad = 0;
  for (let i = 0; i < convs.length; i += 6)
    await Promise.all(
      convs.slice(i, i + 6).map((c) =>
        eraseMsgs(d.chat, me, c, { bc: j.id }).then((x) => void (n += x), (e) => {
          bad++;
          console.error("chat bc erase", j.id, c, e instanceof Error ? e.message : "error");
        }),
      ),
    );
  if (!bad) await d.chat.prepare("UPDATE chat_broadcasts SET sweep_left = sweep_left - 1 WHERE id = ? AND sweep_at = ? AND sweep_left > 0").bind(j.id, j.run).run();
  else if (d.enqueue && j.n < 3) await d.enqueue({ ...j, n: j.n + 1 }, 30).catch(() => undefined);
  return n;
}
/**
 * 把已收回（或已取消預約）的群發從「最近的群發」刪掉（杜杜龍 2026-12-22：已收回後才能刪除）。只是不再列出來，那一筆仍留在資料庫：
 * 還沒打開 App 的會員要靠它收回已經拿到的訊息，真的刪掉就收不回了。
 */
export async function hideBroadcast(d: BcDeps, id: number, sender: string): Promise<void> {
  const b = await d.chat.prepare("SELECT sender, state FROM chat_broadcasts WHERE id = ?").bind(id).first<{ sender: string; state: string }>();
  if (!b || b.sender !== sender) fail(404, "not_found", "找不到這次群發");
  if (b!.state !== "erased") fail(400, "not_erased", "要先收回，才能從紀錄刪除");
  await d.chat.prepare("UPDATE chat_broadcasts SET hidden = 1 WHERE id = ?").bind(id).run();
}
/**
 * 先傳給自己看（杜杜龍 2026-12-22；只有用秘書身分發的才有）：把同樣的內容用「寰宇總部」的身分傳進發送者本人和總部的對話，
 * 順便推播到自己的手機。回傳那個對話的編號（畫面直接打開它，看到的就是會員會看到的樣子）。
 */
export async function testBroadcast(d: BcDeps, me: { sub: string; name: string; avatar: string }, body: string, parts: ChatBroadcastPart[]): Promise<number> {
  const c = contentOf(body, parts);
  const db = d.chat;
  await db.prepare("INSERT OR IGNORE INTO chat_people (sub, name, avatar, code, seen_at) VALUES (?, ?, ?, ?, '')").bind(me.sub, me.name, me.avatar, newCode()).run();
  const sec = secretaryMe();
  const conv = await openConv(db, sec, me.sub, undefined, true);
  const list = msgsOf({ body: c.text, parts: JSON.stringify(c.parts) });
  for (const m of list) await sendMsg(db, sec, conv, { kind: m.kind, body: m.body, ref: m.ref, meta: JSON.stringify({ by: me.sub, name: me.name, test: 1 }) });
  await Promise.resolve(d.push(me.sub, { title: `${CHAT_SECRETARY_NAME}（試傳）`, body: chatPreview(list[0]!.kind, list[0]!.body).slice(0, 120), link: `/chat/${conv}` })).catch(() => undefined);
  return conv;
}

/** 排程（每 10 分鐘）：時間到的預約讓它生效；接下來 11 分鐘內要發的，排一個「到時間再叫我」（準時發，不用等下一次排程）。 */
export async function tickBroadcasts(d: BcDeps): Promise<void> {
  const now = Date.now();
  const rows = await d.chat.prepare("SELECT id, send_at FROM chat_broadcasts WHERE state = 'sched' AND send_at <= ? ORDER BY send_at LIMIT 20").bind(new Date(now + 11 * 60_000).toISOString()).all<{ id: number; send_at: string }>();
  for (const r of rows.results) {
    const wait = Math.ceil((Date.parse(r.send_at) - now) / 1000);
    if (wait <= 0) await goLive(d, r.id).catch((e) => console.error("chat bc live", e instanceof Error ? e.message : "error"));
    else if (d.enqueue) await d.enqueue({ type: "chat-bc", id: r.id }, wait).catch(() => undefined);
  }
  // 收回了但 10 分鐘後還沒清完的：整輪再清一次。
  const left = await d.chat.prepare("SELECT id FROM chat_broadcasts WHERE state = 'erased' AND sweep_left <> 0 AND sweep_at < ? LIMIT 5").bind(new Date(now - 10 * 60_000).toISOString()).all<{ id: number }>();
  for (const x of left.results) await dispatchErase(d, x.id).catch((e) => console.error("chat bc sweep", e instanceof Error ? e.message : "error"));
}
