import type { D1Database } from "../d1.ts";
import { iso } from "./base.ts";

/**
 * 聊天「LINE助理」分類（杜杜龍 2026-12-18）：記下會員和 LINE 官方帳號互傳的內容，App 裡用聊天室的樣子看。
 * 只記文字；照片、影片、檔案只記「[照片]」這類標示（檔案本身只在會員的 LINE雲頻道）。從開始記錄那天起才有，以前的沒有。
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

/** 一位會員（可能綁過不只一個 LINE）的紀錄，最近 300 則，舊的在前。 */
export async function lineLogOf(chat: D1Database, userIds: string[]): Promise<LineLogRow[]> {
  if (!userIds.length) return [];
  const { results } = await chat.prepare(`SELECT dir, body, at FROM chat_line_log WHERE line_user_id IN (${userIds.map(() => "?").join(", ")}) ORDER BY id DESC LIMIT 300`).bind(...userIds).all<LineLogRow>();
  return results.reverse();
}
