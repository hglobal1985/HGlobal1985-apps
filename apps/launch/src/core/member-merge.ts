/**
 * 會員帳號合併：把被併掉那位（dropped）在行動大學的資料搬到保留的那位（kept）。
 * 中央串接指令 2026-12-20.1～.3（三、30，檢查清單 89）；杜杜龍 2026-12-20。
 *
 * 做法（不必每加一張資料表就回來改這裡）：
 * - 執行時掃過資料庫每一張表，凡是「存會員編號」的欄位（名稱以 sub 結尾、以 _by 結尾，或下面 EXTRA 列的）都把 dropped 換成 kept。
 *   會員編號是一長串獨一無二的代碼，欄位裡不是它就不會被改到，所以多掃幾個欄位不會誤傷。
 * - 兩邊都有的資料（例如兩個帳號都收藏了同一堂課）：保留 kept 那一筆，dropped 那一筆刪掉；
 *   只有觀看進度取比較多的那一邊，雲頻道檔案全部留下（分享編號撞號的，被併掉那邊的編號清掉）。
 * - 可以重複執行：做過再做一次不會多改任何東西（同一則事件可能重送；每小時也會對最近 3 天的合併再做一次，
 *   把「合併後 15 分鐘內用舊憑證又寫進去」的資料補搬）。
 * - 只留一筆「誰併進誰」的紀錄（member_merges），不存個人資料。
 */
import type { D1Database, Env } from "../d1.ts";
import { APP_ID, CENTRAL, centralFetch } from "../central-base.ts";
import { serviceToken } from "../central-lookups.ts";
import { forgetMember } from "../central.ts";
import { mergeChats } from "./chat-merge.ts";
import { doRooms, type ChatRooms } from "./chat-rooms.ts";

const ID = /^[0-9a-zA-Z_-]{8,80}$/;
/** 名稱不符合規則、但也存會員編號的欄位。 */
const EXTRA = new Set(["owner_key", "target_owner"]);
/** 不搬的表：合併紀錄本身、事件去重、操作紀錄（歷史照當時的編號保留）、資料庫內部表。 */
const SKIP = /^(chat_convs$|member_merges|member_merge_state|central_events|audit_log|d1_migrations|sqlite_|_cf_)|_fts/;
const isMemberCol = (name: string) => /(^|_)sub$/.test(name) || /_by$/.test(name) || EXTRA.has(name);

type Col = { t: string; c: string; pk: number };
async function memberCols(db: D1Database): Promise<Col[]> {
  // 「_cf_」開頭的是 Cloudflare 內部表：連讀欄位都會被拒絕（not authorized），一定要在查詢裡就排除（2026-12-22 起每小時的合併補做因此全部失敗，12-23 找到）
  const { results } = await db.prepare("SELECT m.name AS t, p.name AS c, p.pk AS pk FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = 'table' AND m.name NOT GLOB '_cf_*'").all<Col>();
  return results.filter((r) => !SKIP.test(r.t) && isMemberCol(r.c) && /^[A-Za-z0-9_]+$/.test(r.t) && /^[A-Za-z0-9_]+$/.test(r.c));
}

/** 把一個資料庫裡 dropped 的資料全部換成 kept；回傳改了幾筆。 */
export async function moveMemberData(db: D1Database, kept: string, dropped: string): Promise<number> {
  if (!ID.test(kept) || !ID.test(dropped) || kept === dropped) return 0;
  const cols = await memberCols(db);
  const has = (t: string, c: string) => cols.some((x) => x.t === t && x.c === c);
  const pre = [];
  // 觀看進度：兩邊都看過同一堂，留看得比較多的
  if (has("lesson_watch", "member_sub"))
    pre.push(db.prepare("UPDATE lesson_watch SET ratio = d.ratio, position_sec = d.position_sec, updated_at = d.updated_at FROM (SELECT lesson_id, ratio, position_sec, updated_at FROM lesson_watch WHERE member_sub = ?2) AS d WHERE lesson_watch.member_sub = ?1 AND lesson_watch.lesson_id = d.lesson_id AND d.ratio > lesson_watch.ratio").bind(kept, dropped));
  // 雲頻道檔案：全部留下；分享編號／分享代碼和保留帳號撞號的，被併掉那邊的清掉（不然搬不過去）
  if (has("locker_items", "owner_sub")) {
    pre.push(db.prepare("UPDATE locker_items SET share_no = NULL WHERE owner_sub = ?2 AND share_no IS NOT NULL AND share_no IN (SELECT share_no FROM locker_items WHERE owner_sub = ?1 AND share_no IS NOT NULL)").bind(kept, dropped));
    pre.push(db.prepare("UPDATE locker_items SET share_code = NULL WHERE owner_sub = ?2 AND share_code IS NOT NULL AND share_code IN (SELECT share_code FROM locker_items WHERE owner_sub = ?1 AND share_code IS NOT NULL)").bind(kept, dropped));
  }
  if (pre.length) await db.batch(pre);
  let moved = 0;
  const stmts = [];
  for (const { t, c, pk } of cols) {
    stmts.push(db.prepare(`UPDATE OR IGNORE "${t}" SET "${c}" = ?1 WHERE "${c}" = ?2`).bind(kept, dropped));
    // 主鍵欄位換不過去＝保留帳號已經有同一筆：被併掉那一筆刪掉
    if (pk > 0) stmts.push(db.prepare(`DELETE FROM "${t}" WHERE "${c}" = ?1`).bind(dropped));
  }
  // 兩個會員欄位都在主鍵裡的表（好友、訂閱、封鎖…）：搬完變成「自己對自己」的刪掉
  const byTable = new Map<string, string[]>();
  for (const x of cols) if (x.pk > 0) byTable.set(x.t, [...(byTable.get(x.t) ?? []), x.c]);
  for (const [t, cs] of byTable) if (cs.length >= 2) stmts.push(db.prepare(`DELETE FROM "${t}" WHERE "${cs[0]}" = ?1 AND "${cs[1]}" = ?1`).bind(kept));
  for (let i = 0; i < stmts.length; i += 40) {
    const out = await db.batch(stmts.slice(i, i + 40));
    for (const r of out) moved += Number((r as { meta?: { changes?: number } }).meta?.changes ?? 0);
  }
  return moved;
}

/** 一次合併：主資料庫＋聊天資料庫都搬，記一筆紀錄，清掉兩位的快取。 */
export async function applyMerge(env: Pick<Env, "DB" | "CHAT" | "CHAT_ROOM" | "CHAT_INBOX"> & { rooms?: ChatRooms }, kept: string, dropped: string, mergedAt?: string): Promise<number> {
  if (!ID.test(kept) || !ID.test(dropped) || kept === dropped) return 0;
  let moved = await moveMemberData(env.DB, kept, dropped);
  if (env.CHAT) {
    // 聊天：同一個人的兩段對話先併成一個（依時間排），再做通用搬家
    const rooms = env.rooms ?? (env.CHAT_ROOM && env.CHAT_INBOX ? doRooms(env.CHAT_ROOM, env.CHAT_INBOX) : undefined);
    let chatOk = true;
    if (rooms) moved += await mergeChats(env.CHAT, rooms, kept, dropped).catch((e) => ((chatOk = false), console.error("merge chat rooms", e instanceof Error ? e.message : "error"), 0));
    // 房間沒併成功就先不動聊天資料庫（不然會變成兩個對話），下一輪每小時補做時再試
    if (chatOk) moved += await moveMemberData(env.CHAT, kept, dropped).catch((e) => (console.error("merge chat", e instanceof Error ? e.message : "error"), 0));
  }
  await env.DB.prepare("INSERT INTO member_merges (dropped, kept, merged_at, moved) VALUES (?1, ?2, COALESCE(?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), ?4) ON CONFLICT(dropped) DO UPDATE SET kept = excluded.kept, applied_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), moved = member_merges.moved + excluded.moved")
    .bind(dropped, kept, mergedAt ?? null, moved)
    .run();
  // 之前併進 dropped 的人，現在也跟著指到 kept
  await env.DB.prepare("UPDATE member_merges SET kept = ?1 WHERE kept = ?2").bind(kept, dropped).run();
  forgetMember(kept);
  forgetMember(dropped);
  return moved;
}

/**
 * 每小時補做一次（排程每 10 分鐘叫一次，只有每小時的第一輪真的做）：
 * 1. 用服務 Token 向中央補抓漏接的合併（GET /v1/apps/learn/members/merged?since=），記住 next_since；
 * 2. 最近 3 天的合併再搬一次（合併後舊憑證最多還能用 15 分鐘，那段時間寫進來的資料補搬）。
 */
export async function catchUpMerges(env: Pick<Env, "DB" | "CHAT" | "CHAT_ROOM" | "CHAT_INBOX" | "CENTRAL_SERVICE_SECRET">, opts: { force?: boolean; now?: Date } = {}): Promise<number> {
  const now = opts.now ?? new Date();
  if (!opts.force && now.getUTCMinutes() >= 10) return 0;
  let done = 0;
  const token = env.CENTRAL_SERVICE_SECRET ? await serviceToken(env.CENTRAL_SERVICE_SECRET) : null;
  if (token) {
    const st = await env.DB.prepare("SELECT next_since FROM member_merge_state WHERE id = 1").first<{ next_since: number }>();
    let since = st?.next_since ?? 0;
    for (let page = 0; page < 5; page++) {
      const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/merged?since=${since}&limit=100`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (!res?.ok) break;
      const data = (await res.json().catch(() => null)) as { merges?: { kept?: unknown; dropped?: unknown; merged_at?: unknown }[]; next_since?: unknown } | null;
      const list = Array.isArray(data?.merges) ? data.merges : [];
      for (const m of list) {
        if (typeof m.kept !== "string" || typeof m.dropped !== "string") continue;
        await applyMerge(env, m.kept, m.dropped, typeof m.merged_at === "string" ? m.merged_at : undefined);
        done++;
      }
      const next = typeof data?.next_since === "number" ? data.next_since : since;
      await env.DB.prepare("UPDATE member_merge_state SET next_since = ?1, checked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = 1").bind(next).run();
      if (list.length < 100 || next === since) break;
      since = next;
    }
  }
  const { results } = await env.DB.prepare("SELECT dropped, kept FROM member_merges WHERE applied_at > datetime('now', '-3 days') OR merged_at > datetime('now', '-3 days') ORDER BY merged_at DESC LIMIT 20").all<{ dropped: string; kept: string }>();
  for (const r of results) await applyMerge(env, r.kept, r.dropped);
  return done;
}
