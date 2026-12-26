/**
 * 和官方 LINE 帳號的往來紀錄，在聊天裡是「AI助理(LINE)」：只能看，要說話請到 LINE。
 * 畫面只顯示存好的網址（杜杜龍 2026-12-18）：我打的字、機器人的說明、卡片一律不顯示，但紀錄照樣留著。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, run, st, write } from "../../kernel/db.ts";
import { type ChatHelper, HELPER_NAME, iso } from "../../shared.ts";
import { lineIdsOf } from "../line/binds.ts";
import { LIST } from "./people.ts";

const IN_LABEL: Record<string, string> = { image: "[照片]", video: "[影片]", audio: "[聲音]", file: "[檔案]", sticker: "[貼圖]", location: "[位置]" };
/** 會員傳來的一則要記成什麼字。 */
export function lineInText(m: { type?: string; text?: string; fileName?: string }): string {
  if (m.type === "text") return (m.text ?? "").slice(0, 2000);
  const label = IN_LABEL[m.type ?? ""] ?? "[訊息]";
  return m.type === "file" && m.fileName ? `${label} ${m.fileName.slice(0, 100)}` : label;
}
/** 官方帳號回的一則要記成什麼字（卡片用它的替代文字）。 */
export function lineOutText(m: Record<string, unknown>): string {
  if (m.type === "text" && typeof m.text === "string") return m.text.slice(0, 2000);
  if (typeof m.altText === "string" && m.altText) return m.altText.slice(0, 400);
  return m.type === "image" ? "[照片]" : m.type === "video" ? "[影片]" : "[訊息]";
}
export async function logLine(b: Base, lineUser: string, dir: "in" | "out", texts: string[]): Promise<void> {
  await write(b.chat, texts.filter((t) => t.trim()).map((t) => st(b.chat, "INSERT INTO chat_line_log (line_user_id, dir, body, at) VALUES (?, ?, ?, ?)", lineUser, dir, t, iso())));
}

const URLS = /https?:\/\/[^\s<>"'）】」』，。！？]+/g;
const SHOWN = "dir = 'out' AND body LIKE '%http%'";
type Item = { id: number; body: string; at: string };
/** 這幾個 LINE 帳號（幾乎都只有一個）最近存好的，新的在前。一個一個查才用得到索引，不會把他的紀錄整份翻過。 */
async function recent(b: Base, ids: string[], n: number): Promise<Item[]> {
  const got = await b.chat.batch<Item>(ids.map((id) => st(b.chat, `SELECT id, body, at FROM chat_line_log WHERE line_user_id = ? AND ${SHOWN} ORDER BY id DESC LIMIT ${n}`, id)));
  return got.flatMap((r) => r.results).sort((x, y) => y.id - x.id).slice(0, n);
}
/** 存好的網址，舊的在前、新的在後；最多 300 則。打開＝全部看過。 */
export async function lineTalk(c: Ctx): Promise<{ bound: boolean; items: { id: number; text: string; at: string }[]; next: null }> {
  const me = c.self.id;
  const ids = await lineIdsOf(c, me);
  if (!ids.length) return { bound: false, items: [], next: null };
  const list = await recent(c, ids, 300);
  if (list[0]) c.after(run(c.chat, "INSERT INTO chat_line_read (sub, last_id) VALUES (?1, ?2) ON CONFLICT(sub) DO UPDATE SET last_id = excluded.last_id WHERE excluded.last_id > last_id", me, list[0].id), "LINE 已讀");
  return { bound: true, items: list.reverse().map((r) => ({ id: r.id, text: [...new Set(r.body.match(URLS) ?? [])].join("\n"), at: r.at })).filter((r) => r.text), next: null };
}
const READ = "(SELECT last_id FROM chat_line_read WHERE sub = ?1)";
/** 還沒看過的有幾則。從來沒打開過的人從最近七天開始算（記下從哪一則起），才不會一次跳出一大堆舊的。 */
export async function lineUnread(b: Base, me: string): Promise<number> {
  const ids = await lineIdsOf(b, me);
  if (!ids.length) return 0;
  const list = JSON.stringify(ids);
  const count = () =>
    row<{ since: number | null; n: number }>(b.chat, `SELECT ${READ} AS since, (SELECT COUNT(*) FROM (SELECT 1 FROM chat_line_log WHERE line_user_id IN (SELECT value FROM json_each(?2)) AND id > COALESCE(${READ}, 9e15) AND ${SHOWN} LIMIT 99)) AS n`, me, list);
  let r = await count();
  if (r && r.since === null) {
    const from = (await row<{ id: number | null }>(b.chat, `SELECT MAX(id) AS id FROM chat_line_log WHERE line_user_id IN ${LIST} AND at <= ?`, list, iso(b.ms - 7 * 86_400_000)))?.id ?? 0;
    await run(b.chat, "INSERT OR IGNORE INTO chat_line_read (sub, last_id) VALUES (?, ?)", me, from);
    r = await count();
  }
  return r?.n ?? 0;
}
/** 聊天首頁那一列。 */
export async function lineHelper(b: Base, me: string): Promise<ChatHelper> {
  const base = { key: "line" as const, name: HELPER_NAME.line };
  const ids = await lineIdsOf(b, me);
  if (!ids.length) return { ...base, text: "把照片、影片、連結傳到官方 LINE，會自動存進雲端檔案", at: "", unread: 0 };
  const [last, unread] = await Promise.all([recent(b, ids, 1), lineUnread(b, me)]);
  return { ...base, text: (last[0]?.body.match(URLS) ?? [])[0] ?? "", at: last[0]?.at ?? "", unread };
}
