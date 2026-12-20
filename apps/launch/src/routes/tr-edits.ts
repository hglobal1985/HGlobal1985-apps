/** 行動大學 API 路由：逐字稿改錯字（杜杜龍 2026-12-18；會員建議、杜杜龍審核、自動進詞庫。規則見 docs/rules/media-transcribe.md）。 */
import type { Handler } from "../api-core.ts";
import { TR_SUGGEST_PENDING_MAX } from "../contract/tr-edits.ts";
import { fail, readJson, requireMember, requireSuperAdmin } from "../core/base.ts";
import { FM_OWNER } from "../contract/files.ts";
import { canSeeRow, ITEM_COLS, levelDeniedText, lockerAccess, lockerRowOf } from "../core/locker.ts";
import { transcriptOf } from "../core/locker-transcribe.ts";
import { analyzeEdit, applyPara, decideEdit, editOf, listEdits, notifyWatchers, recordEdit, watchEdits } from "../core/tr-edits.ts";

type ItemRow = { id: string; owner_sub: string; created_by: string | null; level: string | null; level_rule?: string | null };
const oneLine = (v: unknown) => (typeof v === "string" ? v.replace(/\r/g, "").replace(/\n+/g, " ").trim() : "");

export const trEditRoutes: [string, RegExp, Handler][] = [
  [
    "POST",
    /^\/locker\/items\/([\w-]+)\/transcript\/suggest$/,
    // 幫忙改逐字稿的一個小段落（登入會員、看得到這個檔案就可以）：
    // 超級管理員、上傳者本人＝直接生效；其他會員＝只是建議，杜杜龍審核通過才更新（不可立即生效，杜杜龍 2026-12-18）。
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const it = (await ctx.db.prepare(`SELECT ${ITEM_COLS} FROM locker_items WHERE id = ?`).bind(id).first<ItemRow>()) ?? fail(404, "not_found", "找不到這個檔案");
      const row = (await lockerRowOf(ctx.db, it.owner_sub)) ?? fail(404, "not_found", "找不到這個檔案");
      const access = await lockerAccess(ctx, row);
      if (!access.view || !canSeeRow(access, it, true)) fail(403, "forbidden", levelDeniedText(it.level, true));
      const b = await readJson<{ part?: unknown; before?: unknown; after?: unknown }>(ctx.req);
      const part = typeof b.part === "number" && Number.isInteger(b.part) && b.part >= 0 ? b.part : fail(400, "bad_request", "找不到這一段");
      const before = oneLine(b.before);
      const after = oneLine(b.after);
      if (!before || !after) fail(400, "bad_request", "請填修改後的文字");
      if (after.length > 5000) fail(400, "bad_request", "這一段太長了（最多 5000 字）");
      if (before === after) fail(400, "bad_request", "文字沒有改變");
      const tr = (await transcriptOf(ctx.db, it.id)) ?? fail(404, "not_found", "這個檔案沒有逐字稿");
      const mine = it.owner_sub === FM_OWNER ? access.edit : s.sub === (it.created_by || it.owner_sub) || s.sub === it.owner_sub;
      if (!tr.enabled && !mine) fail(404, "not_found", "這個檔案沒有逐字稿");
      const cur = tr.parts?.find((p) => p.n === part)?.text ?? "";
      if (!cur.split(/\n+/).some((x) => x.trim() === before)) fail(409, "changed", "這一段已經被改過了，請重新整理後再試");
      const boss = s.roles.includes("super_admin");
      if (boss || mine) {
        if (!(await applyPara(ctx.db, it.id, part, before, after))) fail(409, "changed", "這一段已經被改過了，請重新整理後再試");
        const editId = await recordEdit(ctx.db, { itemId: it.id, part, kind: boss ? "auto" : "owner", before, after, by: s.sub, byName: s.name });
        if (boss) await watchEdits(ctx.db, s.sub);
        const work = analyzeEdit(ctx.env, ctx.db, editId).catch(() => undefined);
        if (ctx.defer) ctx.defer(work);
        else await work;
        return { ok: true, applied: true, editId, transcript: await transcriptOf(ctx.db, it.id) };
      }
      const n = await ctx.db.prepare("SELECT COUNT(*) AS n FROM tr_edits WHERE by_sub = ? AND status = 'pending'").bind(s.sub).first<{ n: number }>();
      if ((n?.n ?? 0) >= TR_SUGGEST_PENDING_MAX) fail(429, "too_many", `你已經有 ${TR_SUGGEST_PENDING_MAX} 筆建議在等審核，請等審核後再繼續`);
      const dup = await ctx.db.prepare("SELECT 1 AS x FROM tr_edits WHERE item_id = ? AND part = ? AND before = ? AND after = ? AND status = 'pending'").bind(it.id, part, before, after).first();
      if (dup) return { ok: true, applied: false };
      const editId = await recordEdit(ctx.db, { itemId: it.id, part, kind: "member", before, after, by: s.sub, byName: s.name });
      const work = analyzeEdit(ctx.env, ctx.db, editId)
        .catch(() => undefined)
        .then(() => notifyWatchers(ctx.db, s.sub))
        .catch(() => undefined);
      if (ctx.defer) ctx.defer(work);
      else await work;
      return { ok: true, applied: false };
    },
  ],
  [
    "GET",
    /^\/locker\/tr-edits\/([\w-]+)$/,
    // 改完之後問「AI 找到哪些詞、加進詞庫了沒」（只有改的人自己可以問）。
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const e = await editOf(ctx.db, id!);
      if (!e || e.bySub !== s.sub) return { ai: "done", added: [], mine: false };
      // mine＝加進的是他自己的關鍵字庫（上傳者改自己的檔案）；否則是全網共用詞庫（超級管理員）。
      return { ai: e.ai, added: e.added, mine: e.kind === "owner" };
    },
  ],
  [
    "GET",
    /^\/admin\/tr-edits$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      if (s.roles.includes("super_admin")) await watchEdits(ctx.db, s.sub);
      return listEdits(ctx.db, ctx.url.searchParams.get("tab") === "done" ? "done" : "pending", ctx.url.searchParams.get("cursor") ?? "");
    },
  ],
  [
    "POST",
    /^\/admin\/tr-edits\/([\w-]+)\/decide$/,
    async (ctx, [id]) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ ok?: unknown; text?: unknown; terms?: unknown }>(ctx.req);
      return { edit: await decideEdit(ctx.db, id!, s.sub, { ok: b.ok === true, text: b.text !== false, terms: b.terms }) };
    },
  ],
  [
    "POST",
    /^\/admin\/tr-edits\/([\w-]+)\/analyze$/,
    // AI 上次沒分析成功：再請 AI 分析一次。
    async (ctx, [id]) => {
      requireSuperAdmin(ctx);
      await analyzeEdit(ctx.env, ctx.db, id!, true);
      return { edit: await editOf(ctx.db, id!) };
    },
  ],
];
