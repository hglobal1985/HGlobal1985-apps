/** 行動大學 API 路由：重複影片（設定 › 重複影片）、主動提醒（設定 › 主動提醒）。只有超級管理員；規則見 docs/rules/youtube-sync-import.md、notices.md。 */
import type { Handler } from "../api-core.ts";
import { audit, fail, readJson, requireSuperAdmin } from "../core/base.ts";
import { runWatch, setWatchOff, watchPage } from "../core/owner-watch.ts";
import { decideVideoDup, listVideoDups } from "../core/video-dups.ts";
import { scanVideoDups } from "../core/yt-dedupe.ts";

export const ownerWatchRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/admin\/video-dups$/, async (ctx) => (requireSuperAdmin(ctx), listVideoDups(ctx.db))],
  [
    "POST",
    /^\/admin\/video-dups\/scan$/,
    // 馬上找一次（平常每小時自動找）
    async (ctx) => {
      requireSuperAdmin(ctx);
      const r = await scanVideoDups(ctx.db, ctx.env.YOUTUBE_API_KEY, { budget: 40 });
      return { added: r.added, left: r.left, page: await listVideoDups(ctx.db) };
    },
  ],
  [
    "POST",
    /^\/admin\/video-dups\/decide$/,
    // 決定一對：keep＝a｜b（合併、保留那一邊）、both（兩支都保留）、undo（把「都保留」改回等決定）
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ id?: unknown; keep?: unknown }>(ctx.req);
      if (typeof b.id !== "string" || !b.id) return fail(400, "bad_request", "沒有指定是哪一對影片");
      const r = await decideVideoDup(ctx.env, ctx.db, s.sub, b.id, b.keep);
      await audit(ctx.db, s.sub, `video_dup.${String(b.keep)}`, "video_dup", b.id).run();
      return { ...r, page: await listVideoDups(ctx.db) };
    },
  ],
  ["GET", /^\/admin\/owner-watch$/, async (ctx) => (requireSuperAdmin(ctx), watchPage(ctx.db))],
  [
    "PUT",
    /^\/admin\/owner-watch$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const b = await readJson<{ kind?: unknown; off?: unknown }>(ctx.req);
      if (typeof b.kind !== "string" || typeof b.off !== "boolean" || !(await setWatchOff(ctx.db, b.kind, b.off))) return fail(400, "bad_request", "找不到這個項目");
      return watchPage(ctx.db);
    },
  ],
  [
    "POST",
    /^\/admin\/owner-watch\/run$/,
    // 立即檢查：全部重查一次（包含要他本人登入才查得到的）；通知照平常的規則，通知過的不會再發
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const live = s.kind === "central" && !s.viewAs ? { session: s, token: s.token } : {};
      const sent = await runWatch({ env: ctx.env, db: ctx.db, force: true, ...live });
      return { sent, page: await watchPage(ctx.db) };
    },
  ],
];
