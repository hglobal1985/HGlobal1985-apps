import type { D1Database } from "../d1.ts";
import { CHAT_SECRETARY_NAME, CHAT_TEXT_MAX, type ChatBroadcastFilter, type ChatBroadcastInfo, type ChatBroadcastRow } from "../contract/chat.ts";
import { fail, iso } from "./base.ts";
import { newCode, openConv, secretaryMe, sendMsg } from "./chat.ts";

/**
 * 秘書群發（杜杜龍 2026-12-18）：秘書一鍵把同一則訊息，以「寰宇總部祕書」的身分發給全體會員，或依獎銜、中心篩選的會員。
 * 收件人＝**所有已註冊的會員**（在行動大學登入過的會員，名冊是主資料庫的 member_profiles；不論有沒有打開過聊天），符合篩選身分的一律收到。
 * 獎銜、中心、培訓系統、加入年份每次向中央讀（members/lookup，記憶體快取 10 分鐘，不寫資料庫）。
 * 每位收件人收到的是他和秘書那個對話裡的一則訊息（會員可以直接回覆秘書），**並且一律推播到手機**（杜杜龍 2026-12-18：強制推播）。
 * 背景分批送（佇列 learn-jobs；本機沒有佇列就先送一段，排程接著送），送到哪一位記在 cursor，重跑不會重複發。
 */
export type Attrs = { rank: string; center: string; system?: string; year?: string };
export type BcPerson = { sub: string; name: string; avatar: string };
export type BcDeps = {
  /** 聊天資料庫。 */
  chat: D1Database;
  /** 已註冊會員名冊：sub 大於 after 的前 limit 位（依 sub 排序）。 */
  members: (after: string, limit: number) => Promise<BcPerson[]>;
  /** 一批會員（最多 100）的獎銜名稱與中心；中央這次讀不到回 undefined。 */
  classify: (subs: string[]) => Promise<Map<string, Attrs> | undefined>;
  /** 推播給這位會員的所有裝置。 */
  push: (sub: string, msg: { title: string; body: string; link: string }) => Promise<void>;
  /** 用自己身分群發時不發給的人（寰宇創辦人：只有鑽石以上能主動加他好友，群發也不可繞過；杜杜龍 2026-12-18）。 */
  skip?: () => Promise<Set<string>>;
};

const clean = (a: unknown): string[] => (Array.isArray(a) ? [...new Set(a.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 40)))].slice(0, 50) : []);
export const broadcastFilter = (b: { ranks?: unknown; centers?: unknown; systems?: unknown; years?: unknown }): ChatBroadcastFilter => ({ ranks: clean(b.ranks), centers: clean(b.centers), systems: clean(b.systems), years: clean(b.years) });
const any = (f: ChatBroadcastFilter) => !!(f.ranks.length || f.centers.length || f.systems.length || f.years.length);
const hit = (list: string[], v: string | undefined) => !list.length || (!!v && list.includes(v));
const match = (f: ChatBroadcastFilter, v: Attrs | undefined) => hit(f.ranks, v?.rank) && hit(f.centers, v?.center) && hit(f.systems, v?.system) && hit(f.years, v?.year);

const PAGE = 100;
/** 掃過全部會員：每位的獎銜、中心（讀不到的那批當作空白）。 */
async function everyone(d: BcDeps): Promise<{ p: BcPerson; v: Attrs | undefined }[]> {
  const out: { p: BcPerson; v: Attrs | undefined }[] = [];
  let after = "";
  for (;;) {
    const page = await d.members(after, PAGE);
    if (!page.length) break;
    const cls = await d.classify(page.map((p) => p.sub));
    for (const p of page) out.push({ p, v: cls?.get(p.sub) });
    after = page[page.length - 1]!.sub;
    if (page.length < PAGE) break;
  }
  return out;
}

/** 符合條件的人數。 */
export async function broadcastCount(d: BcDeps, f: ChatBroadcastFilter): Promise<number> {
  if (!any(f)) {
    let n = 0;
    let after = "";
    for (;;) {
      const page = await d.members(after, 1000);
      n += page.length;
      if (page.length < 1000) return n;
      after = page[page.length - 1]!.sub;
    }
  }
  return (await everyone(d)).filter((x) => match(f, x.v)).length;
}

type Row = { id: number; body: string; ranks: string; centers: string; systems: string; years: string; total: number; sent: number; status: string; created_at: string; by_name: string };
const toRow = (r: Row): ChatBroadcastRow => ({ id: r.id, body: r.body, ranks: JSON.parse(r.ranks || "[]") as string[], centers: JSON.parse(r.centers || "[]") as string[], systems: JSON.parse(r.systems || "[]") as string[], years: JSON.parse(r.years || "[]") as string[], total: r.total, sent: r.sent, status: r.status === "done" ? "done" : "running", createdAt: r.created_at, byName: r.by_name });

/** sender＝空字串：秘書群發的紀錄；會員 sub：這位夥伴自己發的紀錄（各看各的）。 */
export async function broadcastInfo(d: BcDeps, sender = ""): Promise<ChatBroadcastInfo> {
  const [all, list] = await Promise.all([everyone(d), d.chat.prepare("SELECT id, body, ranks, centers, systems, years, total, sent, status, created_at, by_name FROM chat_broadcasts WHERE sender = ? ORDER BY id DESC LIMIT 20").bind(sender).all<Row>()]);
  const ranks: Record<string, number> = {};
  const centers: Record<string, number> = {};
  const systems: Record<string, number> = {};
  const years: Record<string, number> = {};
  const add = (m: Record<string, number>, k: string | undefined) => void (k && (m[k] = (m[k] ?? 0) + 1));
  for (const { v } of all) add(ranks, v?.rank), add(centers, v?.center), add(systems, v?.system), add(years, v?.year);
  return { total: all.length, ranks, centers, systems, years, list: list.results.map(toRow) };
}

/** 建立一次群發（還沒送）。回傳編號與人數。 */
export async function startBroadcast(d: BcDeps, by: { sub: string; name: string }, body: string, f: ChatBroadcastFilter, /** 空字串＝用秘書身分；by.sub＝用自己的身分。 */ sender = ""): Promise<{ id: number; total: number }> {
  const text = body.replace(/\r/g, "").trim();
  if (!text) fail(400, "bad_request", "請輸入要群發的訊息");
  if (text.length > CHAT_TEXT_MAX) fail(400, "bad_request", `訊息太長了（最多 ${CHAT_TEXT_MAX} 字）`);
  const total = await broadcastCount(d, f);
  if (!total) fail(400, "no_one", "沒有符合條件的會員");
  const r = await d.chat.prepare("INSERT INTO chat_broadcasts (by_sub, by_name, body, ranks, centers, systems, years, total, created_at, sender) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id").bind(by.sub, by.name, text, JSON.stringify(f.ranks), JSON.stringify(f.centers), JSON.stringify(f.systems), JSON.stringify(f.years), total, iso(), sender).first<{ id: number }>();
  return { id: r!.id, total };
}

/** 接著送某一次群發，最多跑 budgetMs。回傳是否全部送完。 */
export async function runBroadcast(d: BcDeps, id: number, budgetMs: number): Promise<boolean> {
  const t0 = Date.now();
  const db = d.chat;
  const b = await db.prepare("SELECT id, body, ranks, centers, systems, years, cursor, status, by_sub, by_name, sender FROM chat_broadcasts WHERE id = ?").bind(id).first<{ id: number; body: string; ranks: string; centers: string; systems: string; years: string; cursor: string; status: string; by_sub: string; by_name: string; sender: string }>();
  if (!b || b.status === "done") return true;
  const f: ChatBroadcastFilter = { ranks: JSON.parse(b.ranks) as string[], centers: JSON.parse(b.centers) as string[], systems: JSON.parse(b.systems || "[]") as string[], years: JSON.parse(b.years || "[]") as string[] };
  // 秘書群發用「寰宇總部祕書」；有中心職務的夥伴用自己的身分（對方回覆就是回給他本人）。
  const self = b.sender ? await db.prepare("SELECT name, avatar, center_key, center_label, rank_label FROM chat_people WHERE sub = ?").bind(b.sender).first<{ name: string; avatar: string; center_key: string; center_label: string; rank_label: string }>() : null;
  const sec = b.sender ? { sub: b.sender, name: self?.name || b.by_name, avatar: self?.avatar ?? "", centerKey: self?.center_key ?? "", centerLabel: self?.center_label ?? "", rankLabel: self?.rank_label ?? "" } : secretaryMe();
  const skip = b.sender ? ((await d.skip?.()) ?? new Set<string>()) : new Set<string>();
  const meta = JSON.stringify({ by: b.by_sub, name: b.by_name, bc: b.id });
  let cursor = b.cursor;
  while (Date.now() - t0 < budgetMs) {
    const page = (await d.members(cursor, PAGE)).filter((p) => !p.sub.startsWith("@"));
    if (!page.length) {
      await db.prepare("UPDATE chat_broadcasts SET status = 'done', cursor = ?, done_at = ? WHERE id = ?").bind(cursor, iso(), id).run();
      return true;
    }
    const filtered = any(f);
    const cls = filtered ? await d.classify(page.map((p) => p.sub)) : undefined;
    if (filtered && !cls) return false; // 中央這次讀不到：這一批稍後再試（不跳過任何人）
    let n = 0;
    for (const p of page) {
      if (Date.now() - t0 >= budgetMs) break;
      // 先「認領」這一位再送（杜杜龍 2026-12-22 回報同一篇廣播變成兩篇）：佇列、排程補送、網址三個地方可能同時在送同一次群發，
      // 以前各自從同一個進度往下送，同一個人就收到兩次。現在把進度從上一位推到這一位，推不動＝別的程序已經送過，這裡就停。
      const won = await db.prepare("UPDATE chat_broadcasts SET cursor = ? WHERE id = ? AND cursor = ?").bind(p.sub, id, cursor).run();
      if (!won.meta?.changes) {
        if (n) await db.prepare("UPDATE chat_broadcasts SET sent = sent + ? WHERE id = ?").bind(n, id).run();
        return false;
      }
      cursor = p.sub;
      const v = cls?.get(p.sub);
      if (match(f, v) && p.sub !== sec.sub && p.sub !== b.by_sub && !skip.has(p.sub)) { // 不寄給按群發的人自己（杜杜龍 2026-12-22）
        try {
          // 還沒打開過聊天的會員：先放進聊天名錄（才能建立和秘書的對話）。中央讀來的獎銜、中心只放記憶體，不寫進名錄（他自己開 App 時會用自己的登入資料更新）。
          await db.prepare("INSERT OR IGNORE INTO chat_people (sub, name, avatar, code, seen_at) VALUES (?, ?, ?, ?, '')").bind(p.sub, p.name, p.avatar, newCode()).run();
          const conv = await openConv(db, sec, p.sub, undefined, true);
          await sendMsg(db, sec, conv, { body: b.body, meta });
          n++;
          await d.push(p.sub, { title: b.sender ? sec.name : CHAT_SECRETARY_NAME, body: b.body.slice(0, 120), link: `/chat/${conv}` }).catch(() => undefined);
        } catch (e) {
          console.error("chat broadcast", p.sub.slice(0, 8), e instanceof Error ? e.message : "error"); // 一位失敗不影響其他人
        }
      }
    }
    await db.prepare("UPDATE chat_broadcasts SET sent = sent + ? WHERE id = ?").bind(n, id).run();
  }
  return false;
}

/** 排程補救：送到一半停住（佇列沒接著跑）的群發，接著送一段。 */
export async function tickBroadcasts(d: BcDeps, budgetMs: number): Promise<void> {
  const r = await d.chat.prepare("SELECT id FROM chat_broadcasts WHERE status = 'running' ORDER BY id LIMIT 1").first<{ id: number }>();
  if (r) await runBroadcast(d, r.id, budgetMs);
}
