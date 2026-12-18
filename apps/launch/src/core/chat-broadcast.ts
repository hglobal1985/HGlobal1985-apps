import type { D1Database } from "../d1.ts";
import { CHAT_TEXT_MAX, type ChatBroadcastFilter, type ChatBroadcastInfo, type ChatBroadcastRow } from "../contract/chat.ts";
import { fail, iso } from "./base.ts";
import { openConv, secretaryMe, sendMsg } from "./chat.ts";

/**
 * 秘書群發（杜杜龍 2026-12-18）：秘書一鍵把同一則訊息，以「寰宇總部秘書」的身分發給全體會員，或依獎銜、中心篩選的會員。
 * 收件人＝聊天名錄（chat_people）裡的會員：開過新版行動大學的會員，以及白金以上的團隊名單；不含 @ 開頭的角色。
 * 每位收件人收到的是他和秘書那個對話裡的一則訊息（和秘書一對一回覆的是同一個聊天室，會員可以直接回覆秘書）。
 * 背景分批送（佇列 learn-jobs；本機沒有佇列就直接送），一次送不完就記下送到哪一位、再排一次接著送。群發不推播（一次上萬則推播太吵也太重）。
 */
const clean = (a: unknown): string[] => (Array.isArray(a) ? [...new Set(a.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 40)))].slice(0, 50) : []);
export const broadcastFilter = (b: { ranks?: unknown; centers?: unknown }): ChatBroadcastFilter => ({ ranks: clean(b.ranks), centers: clean(b.centers) });

const where = (f: ChatBroadcastFilter): { sql: string; args: string[] } => {
  const parts = ["sub NOT LIKE '@%'"];
  const args: string[] = [];
  if (f.ranks.length) (parts.push(`rank_label IN (${f.ranks.map(() => "?").join(",")})`), args.push(...f.ranks));
  if (f.centers.length) (parts.push(`center_label IN (${f.centers.map(() => "?").join(",")})`), args.push(...f.centers));
  return { sql: parts.join(" AND "), args };
};

/** 符合條件的人數。 */
export async function broadcastCount(db: D1Database, f: ChatBroadcastFilter): Promise<number> {
  const w = where(f);
  return (await db.prepare(`SELECT COUNT(*) AS n FROM chat_people WHERE ${w.sql}`).bind(...w.args).first<{ n: number }>())?.n ?? 0;
}

type Row = { id: number; body: string; ranks: string; centers: string; total: number; sent: number; status: string; created_at: string; by_name: string };
const toRow = (r: Row): ChatBroadcastRow => ({ id: r.id, body: r.body, ranks: JSON.parse(r.ranks || "[]") as string[], centers: JSON.parse(r.centers || "[]") as string[], total: r.total, sent: r.sent, status: r.status === "done" ? "done" : "running", createdAt: r.created_at, byName: r.by_name });

export async function broadcastInfo(db: D1Database): Promise<ChatBroadcastInfo> {
  const [total, ranks, centers, list] = await Promise.all([
    broadcastCount(db, { ranks: [], centers: [] }),
    db.prepare("SELECT rank_label AS k, COUNT(*) AS n FROM chat_people WHERE sub NOT LIKE '@%' AND rank_label <> '' GROUP BY rank_label").all<{ k: string; n: number }>(),
    db.prepare("SELECT center_label AS k, COUNT(*) AS n FROM chat_people WHERE sub NOT LIKE '@%' AND center_label <> '' GROUP BY center_label").all<{ k: string; n: number }>(),
    db.prepare("SELECT id, body, ranks, centers, total, sent, status, created_at, by_name FROM chat_broadcasts ORDER BY id DESC LIMIT 20").all<Row>(),
  ]);
  return { total, ranks: Object.fromEntries(ranks.results.map((r) => [r.k, r.n])), centers: Object.fromEntries(centers.results.map((r) => [r.k, r.n])), list: list.results.map(toRow) };
}

/** 建立一次群發（還沒送）。回傳編號與人數。 */
export async function startBroadcast(db: D1Database, by: { sub: string; name: string }, body: string, f: ChatBroadcastFilter): Promise<{ id: number; total: number }> {
  const text = body.replace(/\r/g, "").trim();
  if (!text) fail(400, "bad_request", "請輸入要群發的訊息");
  if (text.length > CHAT_TEXT_MAX) fail(400, "bad_request", `訊息太長了（最多 ${CHAT_TEXT_MAX} 字）`);
  const total = await broadcastCount(db, f);
  if (!total) fail(400, "no_one", "沒有符合條件的會員");
  const r = await db.prepare("INSERT INTO chat_broadcasts (by_sub, by_name, body, ranks, centers, total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id").bind(by.sub, by.name, text, JSON.stringify(f.ranks), JSON.stringify(f.centers), total, iso()).first<{ id: number }>();
  return { id: r!.id, total };
}

/** 接著送某一次群發，最多跑 budgetMs。回傳是否全部送完。 */
export async function runBroadcast(db: D1Database, id: number, budgetMs: number): Promise<boolean> {
  const t0 = Date.now();
  const b = await db.prepare("SELECT id, body, ranks, centers, cursor, status, by_sub, by_name FROM chat_broadcasts WHERE id = ?").bind(id).first<{ id: number; body: string; ranks: string; centers: string; cursor: string; status: string; by_sub: string; by_name: string }>();
  if (!b || b.status === "done") return true;
  const w = where({ ranks: JSON.parse(b.ranks) as string[], centers: JSON.parse(b.centers) as string[] });
  const sec = secretaryMe();
  const meta = JSON.stringify({ by: b.by_sub, name: b.by_name, bc: b.id });
  let cursor = b.cursor;
  while (Date.now() - t0 < budgetMs) {
    const rows = (await db.prepare(`SELECT sub FROM chat_people WHERE ${w.sql} AND sub > ? ORDER BY sub LIMIT 50`).bind(...w.args, cursor).all<{ sub: string }>()).results;
    if (!rows.length) {
      await db.prepare("UPDATE chat_broadcasts SET status = 'done', cursor = ?, done_at = ? WHERE id = ?").bind(cursor, iso(), id).run();
      return true;
    }
    let n = 0;
    for (const r of rows) {
      try {
        const conv = await openConv(db, sec, r.sub);
        await sendMsg(db, sec, conv, { body: b.body, meta });
      } catch (e) {
        console.error("chat broadcast", r.sub.slice(0, 8), e instanceof Error ? e.message : "error"); // 一位失敗不影響其他人
      }
      cursor = r.sub;
      n++;
      if (Date.now() - t0 >= budgetMs) break;
    }
    await db.prepare("UPDATE chat_broadcasts SET sent = sent + ?, cursor = ? WHERE id = ?").bind(n, cursor, id).run();
  }
  return false;
}

/** 排程補救：送到一半停住（佇列沒接著跑）的群發，接著送一段。 */
export async function tickBroadcasts(db: D1Database, budgetMs: number): Promise<void> {
  const r = await db.prepare("SELECT id FROM chat_broadcasts WHERE status = 'running' ORDER BY id LIMIT 1").first<{ id: number }>();
  if (r) await runBroadcast(db, r.id, budgetMs);
}
