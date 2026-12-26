/**
 * 讚：影片（同一支影片放在好幾門課是同一個讚）、開場短影音、留言、相簿的照片、雲端檔案，共用這一份。
 * 會員一個人一個，隨時可以收回；訪客只加總數，「我按過了」記在他自己的手機。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row, st } from "../../kernel/db.ts";
import { busy, fail, notFound } from "../../kernel/http.ts";
import { type Routes, post } from "../../kernel/router.ts";
import { shotExists } from "../albums/view.ts";
import { fileSpot } from "../locker/spot.ts";
import { clipsOf } from "../reels/index.ts";

export const LIKES = ["play", "clip", "comment", "photo", "file"] as const;
export type LikeKind = (typeof LIKES)[number];
export type LikeState = { /** 我有沒有按讚。 */ on: boolean; n: number };

async function exists(c: Ctx, kind: LikeKind, id: string): Promise<boolean> {
  if (kind === "play") return (await c.catalog()).plays.has(id);
  if (kind === "clip") return (await clipsOf(c)).some((x) => x.id === id);
  if (kind === "photo") return shotExists(c, id);
  if (kind === "file") return !!(await fileSpot(c, id))?.open;
  return !!(await row(c.db, "SELECT 1 AS y FROM comments WHERE id = ? AND status = 'ok'", id));
}
/** { kind, id, on }＝按讚或收回。按了就生效。 */
async function like(c: Ctx): Promise<LikeState> {
  const { kind, id, on } = await c.body<{ kind?: LikeKind; id?: string; on?: boolean }>();
  if (!kind || !LIKES.includes(kind) || typeof id !== "string" || id.length > 80) return fail(400, "bad_like", "這個不能按讚");
  const want = on !== false;
  if (want && !(await exists(c, kind, id))) return notFound("要按讚的內容");
  if (c.unknown) return busy(); // 查不到是誰（會員中心沒回答），不可以當成訪客
  const me = c.viewer?.id;
  const done = await c.db.batch<{ n: number }>(me ? mine(c, me, kind, id, want) : [guests(c, kind, id, want)]);
  return { on: want, n: done.at(-1)!.results[0]?.n ?? 0 };
}
const mine = (c: Ctx, me: string, kind: LikeKind, id: string, want: boolean) => [
  want ? st(c.db, "INSERT OR IGNORE INTO likes (kind, target_id, member_id, at) VALUES (?, ?, ?, ?)", kind, id, me, c.now) : st(c.db, "DELETE FROM likes WHERE kind = ? AND target_id = ? AND member_id = ?", kind, id, me),
  // 每次都重新數一遍，數字永遠和名單對得起來。
  st(
    c.db,
    `INSERT INTO counts (kind, target_id, likes) SELECT ?1, ?2, (SELECT COUNT(*) FROM likes WHERE kind = ?1 AND target_id = ?2) WHERE true
     ON CONFLICT(kind, target_id) DO UPDATE SET likes = excluded.likes RETURNING likes + guest_likes AS n`,
    kind, id,
  ),
];
const guests = (c: Ctx, kind: LikeKind, id: string, want: boolean) =>
  st(
    c.db,
    `INSERT INTO counts (kind, target_id, guest_likes) VALUES (?1, ?2, MAX(0, ?3))
     ON CONFLICT(kind, target_id) DO UPDATE SET guest_likes = MAX(0, guest_likes + ?3) RETURNING likes + guest_likes AS n`,
    kind, id, want ? 1 : -1,
  );
export const likeRoutes: Routes = [post("/like", "guest", like, { calm: true })];
