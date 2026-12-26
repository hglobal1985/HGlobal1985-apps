/** 邀請連結：每點一次記一筆（哪一頁、點的人當時的身分；不記是誰、也不記裝置），和「邀請註冊」那一頁的統計。 */
import type { Invitees, InviteInfo } from "../../../../../packages/shared/src/id-api.ts";
import { type ClickKind, cleanInvitePath, INVITE_CODE, type InviteStats } from "../../../../../packages/shared/src/invite.ts";
import type { CardHook } from "../../kernel/at.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, run, st } from "../../kernel/db.ts";
import { get, post, type Routes } from "../../kernel/router.ts";
import { BLANK_NAME, clip, iso } from "../../shared.ts";
import { ROBOT } from "../stats/track.ts";

/** 同一個來源一分鐘最多記幾次：再多就不是人在點了。 */
const MOST = 20;

async function click(c: Ctx): Promise<{ ok: true }> {
  const b = await c.body<{ ref?: unknown; path?: unknown; title?: unknown }>();
  if (typeof b.ref !== "string" || !INVITE_CODE.test(b.ref) || c.viewing || ROBOT.test(c.req.headers.get("user-agent") ?? "")) return { ok: true };
  const key = `invite:${c.who ?? c.ip}`;
  const n = c.mem.note<number>(key) ?? 0;
  if (n >= MOST) return { ok: true };
  c.mem.keep(key, n + 1, 60_000);
  // 夫妻共用、沒寫 -1／-2 的，分不出是誰邀請的
  const by = (await c.roster.byCode(b.ref)).members;
  if (by.length !== 1 || by[0] === c.viewer?.id) return { ok: true };
  const kind: ClickKind = c.unknown ? "" : (c.viewer?.kind ?? "guest");
  await run(c.db, "INSERT INTO invite_clicks (by_id, path, title, kind, at) VALUES (?, ?, ?, ?, ?)", by[0]!, cleanInvitePath(b.path), clip(typeof b.title === "string" ? b.title.trim() : "", 120), kind, c.now);
  return { ok: true };
}

async function mine(c: Ctx): Promise<InviteStats> {
  const me = c.self.id;
  type Group = { path: string; kind: ClickKind; title: string; n: number; at: string };
  const [[got, [sum], recent], people] = await Promise.all([
    many<[Group, { n: number; m: number }, InviteStats["recent"][number]]>(
      c.db,
      st(c.db, "SELECT path, kind, MAX(title) AS title, COUNT(*) AS n, MAX(at) AS at FROM invite_clicks WHERE by_id = ? GROUP BY path, kind", me),
      st(c.db, "SELECT COUNT(*) AS n, COALESCE(SUM(at >= ?2), 0) AS m FROM invite_clicks WHERE by_id = ?1", me, iso(c.ms - 30 * 86_400_000)),
      st(c.db, "SELECT path, title, kind, at FROM invite_clicks WHERE by_id = ? ORDER BY at DESC, id DESC LIMIT 200", me),
    ),
    c.id.call<Invitees>("me/invitees", {}, c.token).catch(() => null),
  ]);
  const links = new Map<string, InviteStats["links"][number]>();
  for (const g of got) {
    const x = links.get(g.path) ?? { path: g.path, title: "", clicks: 0, kinds: {}, at: "" };
    links.set(g.path, { ...x, title: x.title || g.title, clicks: x.clicks + g.n, kinds: { ...x.kinds, [g.kind]: g.n }, at: g.at > x.at ? g.at : x.at });
  }
  return { clicks: sum?.n ?? 0, clicks30: sum?.m ?? 0, links: [...links.values()].sort((a, b) => b.clicks - a.clicks || b.at.localeCompare(a.at)).slice(0, 100), recent, people };
}
/** 打開邀請連結的歡迎頁：是誰邀請的。/join/ 後面是邀請碼（TW1234567）或邀請卡的編號。 */
const from = (c: Ctx, code: string): Promise<InviteInfo> => c.id.call<InviteInfo>("card/invite", INVITE_CODE.test(code) ? { code } : { card: code });
/** 分享到 LINE 看到的預覽卡寫明是誰邀請的。 */
export const inviteCard: CardHook = async (c, { parts }) => {
  if (parts[0] !== "join" || !parts[1]) return null;
  const by = (await from(c, parts[1]).catch(() => null))?.by?.name;
  return { name: by && by !== BLANK_NAME ? `${by} 邀請你加入` : "邀請你加入", description: "課程影片、資料和活動都在這裡，用 LINE、Google 或 Apple 就能登入。" };
};
export const inviteRoutes: Routes = [post("/invite/click", "guest", click, { calm: true }), get("/invite/mine", "member", mine), get("/invite/from/:code", "open", (c) => from(c, c.params.code!))];
