/**
 * 訂閱和點閱：中心、系列、課程、品牌、檔案標籤（課程的分類）、會員頻道共用這一份，數字一律是真的。
 * 訂閱的人在表 follows（不另外存人數，要顯示時現數）；點閱在 counts.views，每打開一次加一。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, many, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { unitById } from "../../kernel/org.ts";
import { type Routes, get, post } from "../../kernel/router.ts";
import type { Followers } from "../../shared.ts";
import { track } from "../achieve/uses.ts";
import { allTags } from "../depot/tags.ts";
import { fileSpot } from "../locker/spot.ts";
import { type FollowKind, announceFollow } from "../notices/subs.ts";

export const FOLLOWS: readonly FollowKind[] = ["center", "series", "course", "brand", "channel", "tag"];
const VIEWS = ["center", "series", "course", "brand", "tag", "list", "recipe", "channel", "person", "photo", "file"] as const;
export type ViewKind = (typeof VIEWS)[number];
export type FollowState = { /** 我有沒有訂閱。 */ on: boolean; n: number };

/** 這個對象有幾個人訂閱、我有沒有、被打開過幾次。me＝目前這個人（沒登入是 null）。 */
export async function followOf(b: Base, me: string | null, kind: FollowKind & ViewKind, id: string): Promise<{ follow: FollowState; views: number }> {
  const [f, v] = await many<[{ n: number; mine: number }, { views: number }]>(
    b.db,
    st(b.db, "SELECT (SELECT COUNT(*) FROM follows WHERE kind = ?1 AND target_id = ?2) AS n, EXISTS (SELECT 1 FROM follows WHERE member_id = ?3 AND kind = ?1 AND target_id = ?2) AS mine", kind, id, me ?? ""),
    st(b.db, "SELECT views FROM counts WHERE kind = ? AND target_id = ?", kind, id),
  );
  return { follow: { on: f[0]?.mine === 1, n: f[0]?.n ?? 0 }, views: v[0]?.views ?? 0 };
}
/** 訂閱這個對象的人（發通知用）。 */
export const followersOf = async (b: Base, kind: FollowKind, id: string): Promise<string[]> => (await many<[{ m: string }]>(b.db, st(b.db, "SELECT member_id AS m FROM follows WHERE kind = ? AND target_id = ?", kind, id)))[0].map((r) => r.m);
/** 改訂閱：放在別的 batch 裡一起做（報名成功＝順便訂閱那門課）。 */
export const followStmt = (b: Base, member: string, kind: FollowKind, id: string, on: boolean): Stmt =>
  on ? st(b.db, "INSERT OR IGNORE INTO follows (member_id, kind, target_id, at) VALUES (?, ?, ?, ?)", member, kind, id, b.now) : st(b.db, "DELETE FROM follows WHERE member_id = ? AND kind = ? AND target_id = ?", member, kind, id);

async function exists(c: Ctx, kind: string, id: string): Promise<boolean> {
  const cat = await c.catalog();
  if (kind === "center") return !!(await unitById(c, id))?.active;
  if (kind === "series") return cat.series.has(id);
  if (kind === "brand") return cat.brands.has(id);
  if (kind === "course") {
    // 還沒上架的當作沒有這一張卡，和打開它的網址一樣。
    const x = cat.courses.get(id);
    return !!x && (await c.gate()).course(x, true).why !== "draft";
  }
  if (kind === "tag") return !!(await allTags(c)).at(Number(id));
  if (kind === "channel") return ((await c.roster.card(id))?.state ?? "gone") !== "gone";
  if (kind === "file") return !!(await fileSpot(c, id))?.open;
  return true;
}
/** { kind, id, on }＝訂閱或取消。按了就生效。 */
async function follow(c: Ctx): Promise<FollowState> {
  const { kind, id, on } = await c.body<{ kind?: FollowKind; id?: string; on?: boolean }>();
  if (!kind || !FOLLOWS.includes(kind) || typeof id !== "string" || !id) return fail(400, "bad_follow", "這個不能訂閱");
  if (on !== false && !(await exists(c, kind, id))) return notFound("要訂閱的內容");
  const [did, list] = await c.db.batch<{ n: number }>([followStmt(c, c.me.id, kind, id, on !== false), st(c.db, "SELECT COUNT(*) AS n FROM follows WHERE kind = ? AND target_id = ?", kind, id)]);
  if (on !== false && did!.meta.changes) {
    c.after(announceFollow(c, kind, id), "通知訂閱");
    track(c, "subscribe");
  }
  return { on: on !== false, n: list!.results[0]?.n ?? 0 };
}
/** 打開一次就加一（同一頁重新整理也算，和以前一樣）。 */
async function view(c: Ctx): Promise<{ ok: true }> {
  const { kind, id } = await c.body<{ kind?: ViewKind; id?: string }>();
  if (!kind || !VIEWS.includes(kind) || typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) return fail(400, "bad_view", "少了編號");
  if (!(await exists(c, kind, id))) return { ok: true };
  c.after(write(c.db, [st(c.db, "INSERT INTO counts (kind, target_id, views) VALUES (?, ?, 1) ON CONFLICT(kind, target_id) DO UPDATE SET views = views + 1", kind, id)]), "點閱加一");
  if (kind === "center" || kind === "series") track(c, `${kind}_page`);
  return { ok: true };
}
/** 名單誰看得到：會員的頻道大家都可以；課程是可以改那張卡的人；其他的（中心、系列、品牌、標籤）是總部。人數本來就公開。 */
async function mayList(c: Ctx, kind: FollowKind, id: string): Promise<boolean> {
  if (kind === "channel") return true;
  const [cat, reach] = await Promise.all([c.catalog(), c.reach()]);
  const x = kind === "course" ? cat.courses.get(id) : undefined;
  return x ? reach.course(x).edit : reach.all;
}
/** 訂閱的人：最新的在前面，最多 100 位（人數照實寫全部的）。 */
async function followers(c: Ctx): Promise<Followers> {
  const kind = c.q("kind") as FollowKind;
  const id = c.q("id") ?? "";
  if (!FOLLOWS.includes(kind) || !id) return fail(400, "bad_follow", "少了編號");
  if (!(await mayList(c, kind, id))) return fail(403, "forbidden", "只有管理的人看得到誰訂閱了");
  const [all, some] = await many<[{ n: number }, { m: string }]>(
    c.db,
    st(c.db, "SELECT COUNT(*) AS n FROM follows WHERE kind = ? AND target_id = ?", kind, id),
    st(c.db, "SELECT member_id AS m FROM follows WHERE kind = ? AND target_id = ? ORDER BY at DESC LIMIT 100", kind, id),
  );
  const cards = await c.roster.cards(some.map((x) => x.m));
  return {
    n: all[0]?.n ?? 0,
    items: some.flatMap(({ m }) => {
      const x = cards.get(m);
      return x && x.state !== "gone" ? [{ id: x.id, code: x.code, name: x.name, avatar: x.avatar, rankName: x.rankName, badge: x.badge, center: x.center }] : [];
    }),
  };
}
export const followRoutes: Routes = [get("/followers", "guest", followers), post("/follow", "member", follow, { calm: true }), post("/view", "guest", view, { calm: true })];
