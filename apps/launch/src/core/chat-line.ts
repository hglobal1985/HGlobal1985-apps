import type { D1Database } from "../d1.ts";
import { iso } from "./base.ts";

/**
 * 聊天「LINE助理」分類（杜杜龍 2026-12-18）：記下會員和 LINE 官方帳號互傳的內容，App 裡用聊天室的樣子看。
 * 只記文字；照片、影片、檔案只記「[照片]」這類標示（檔案本身只在會員的 Line雲端頻道）。從開始記錄那天起才有，以前的沒有。
 */
export type LineLogRow = { dir: "in" | "out"; body: string; at: string };

const IN_LABEL: Record<string, string> = { image: "[照片]", video: "[影片]", audio: "[聲音]", file: "[檔案]", sticker: "[貼圖]", location: "[位置]" };

/** 會員傳來的一則訊息要記成什麼字。 */
export function lineInText(m: { type?: string; text?: string; fileName?: string }): string {
  if (m.type === "text") return (m.text ?? "").slice(0, 2000);
  const label = IN_LABEL[m.type ?? ""] ?? "[訊息]";
  return m.type === "file" && m.fileName ? `${label} ${m.fileName.slice(0, 100)}` : label;
}
/** 官方帳號回覆的一則訊息要記成什麼字（卡片用它的替代文字）。 */
export function lineOutText(m: Record<string, unknown>): string {
  if (m.type === "text" && typeof m.text === "string") return m.text.slice(0, 2000);
  if (typeof m.altText === "string" && m.altText) return m.altText.slice(0, 400);
  return m.type === "image" ? "[照片]" : m.type === "video" ? "[影片]" : "[訊息]";
}

export async function logLine(chat: D1Database | undefined, userId: string, dir: "in" | "out", bodies: string[]): Promise<void> {
  const list = bodies.filter((b) => b.trim());
  if (!chat || !userId || !list.length) return;
  const at = iso();
  await chat.batch(list.map((b) => chat.prepare("INSERT INTO chat_line_log (line_user_id, dir, body, at) VALUES (?, ?, ?, ?)").bind(userId, dir, b, at))).catch((e) => console.error("line log", e instanceof Error ? e.message : "error"));
}

/**
 * 一位會員（可能綁過不只一個 LINE）的紀錄，舊的在前。
 * 杜杜龍 2026-12-18：App 的「LINE助理」**只顯示上傳成功的每一筆網址**，其他（我打的字、機器人的說明、[照片] 標示、卡片）一律不顯示；
 * 所以只挑 LINE助理回覆裡含網址的那幾則，內容只留網址本身（一則有多個網址就一行一個）。
 */
const LINK_RE = /https?:\/\/[^\s<>"'）】」』，。！？]+/g;
export function lineLinksOnly(rows: LineLogRow[]): LineLogRow[] {
  const out: LineLogRow[] = [];
  for (const r of rows) {
    if (r.dir !== "out") continue;
    const urls = [...new Set(r.body.match(LINK_RE) ?? [])];
    if (urls.length) out.push({ dir: "out", body: urls.join("\n"), at: r.at });
  }
  return out;
}
export async function lineLogOf(chat: D1Database, userIds: string[]): Promise<LineLogRow[]> {
  if (!userIds.length) return [];
  const { results } = await chat.prepare(`SELECT dir, body, at FROM chat_line_log WHERE line_user_id IN (${userIds.map(() => "?").join(", ")}) AND dir = 'out' AND body LIKE '%http%' ORDER BY id DESC LIMIT 300`).bind(...userIds).all<LineLogRow>();
  return lineLinksOnly(results.reverse());
}

/**
 * AI助理(LINE) 的未讀數（杜杜龍 2026-12-20「沒有讀過的訊息也要顯示紅色泡泡」）：畫面上每一則網址泡泡＝一則，
 * 比上次打開 LINE助理時看到的那一筆新的才算。從來沒打開過的人只算最近 7 天的（不會一次跳出一大堆舊的）。
 */
const LINE_FILTER = "dir = 'out' AND body LIKE '%http%'";
export async function lineUnread(chat: D1Database, userIds: string[], sub: string): Promise<number> {
  if (!userIds.length) return 0;
  const read = await chat.prepare("SELECT last_id FROM chat_line_read WHERE sub = ?").bind(sub).first<{ last_id: number }>().catch(() => null);
  const ph = userIds.map(() => "?").join(", ");
  const r = read
    ? await chat.prepare(`SELECT COUNT(*) AS n FROM chat_line_log WHERE line_user_id IN (${ph}) AND ${LINE_FILTER} AND id > ?`).bind(...userIds, read.last_id).first<{ n: number }>()
    : await chat.prepare(`SELECT COUNT(*) AS n FROM chat_line_log WHERE line_user_id IN (${ph}) AND ${LINE_FILTER} AND at > ?`).bind(...userIds, new Date(Date.now() - 7 * 86_400_000).toISOString()).first<{ n: number }>();
  return Math.min(99, r?.n ?? 0);
}
/** 打開 AI助理(LINE)＝全部已讀。 */
export async function markLineRead(chat: D1Database, userIds: string[], sub: string): Promise<void> {
  if (!userIds.length) return;
  const top = await chat.prepare(`SELECT MAX(id) AS id FROM chat_line_log WHERE line_user_id IN (${userIds.map(() => "?").join(", ")})`).bind(...userIds).first<{ id: number | null }>();
  await chat.prepare("INSERT INTO chat_line_read (sub, last_id) VALUES (?1, ?2) ON CONFLICT(sub) DO UPDATE SET last_id = MAX(last_id, excluded.last_id)").bind(sub, top?.id ?? 0).run();
}
/** 這位會員綁定的 LINE 帳號（主資料庫）。 */
export async function lineIdsOf(db: D1Database, sub: string): Promise<string[]> {
  const { results } = await db.prepare("SELECT line_user_id FROM line_binds WHERE member_sub = ?").bind(sub).all<{ line_user_id: string }>();
  return results.map((r) => r.line_user_id);
}
