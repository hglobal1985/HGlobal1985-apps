/** 行動大學 API 路由：逐字稿詞庫（杜杜龍 2026-12-17，後台「逐字稿詞庫」頁；規則見 docs/rules/media-transcribe.md）。 */
import type { Handler } from "../api-core.ts";
import { glossaryFix, glossaryRules } from "../contract/glossary.ts";
import { readJson, requireMember, requireSuperAdmin } from "../core/base.ts";
import { deleteGlossary, deleteMyGlossary, importGlossary, listGlossary, listMyGlossary, saveGlossary, saveMyGlossary } from "../core/glossary.ts";

export const glossaryRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/admin\/glossary$/, async (ctx) => (requireSuperAdmin(ctx), { entries: await listGlossary(ctx.db, true) })],
  ["POST", /^\/admin\/glossary$/, async (ctx) => ({ entry: await saveGlossary(ctx.db, "", await readJson(ctx.req), requireSuperAdmin(ctx).sub) })],
  // 整批貼上
  [
    "POST",
    /^\/admin\/glossary\/import$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ text?: unknown; kind?: unknown }>(ctx.req);
      return { count: await importGlossary(ctx.db, typeof b.text === "string" ? b.text.slice(0, 40000) : "", b.kind, s.sub) };
    },
  ],
  // 試一段文字：看詞庫會把它改成什麼
  [
    "POST",
    /^\/admin\/glossary\/try$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const b = await readJson<{ text?: unknown }>(ctx.req);
      const text = typeof b.text === "string" ? b.text.slice(0, 4000) : "";
      return { text: glossaryFix(text, glossaryRules(await listGlossary(ctx.db, true))) };
    },
  ],
  ["PUT", /^\/admin\/glossary\/([\w-]+)$/, async (ctx, [id]) => ({ entry: await saveGlossary(ctx.db, id!, await readJson(ctx.req), requireSuperAdmin(ctx).sub) })],
  ["DELETE", /^\/admin\/glossary\/([\w-]+)$/, async (ctx, [id]) => (requireSuperAdmin(ctx), await deleteGlossary(ctx.db, id!), { ok: true })],
  // 我的關鍵字庫（杜杜龍 2026-12-20）：每位會員自己的，只有本人看得到、改得到、刪得掉；只套用在他自己上傳的檔案。
  ["GET", /^\/my\/glossary$/, async (ctx) => ({ entries: await listMyGlossary(ctx.db, requireMember(ctx).sub, true) })],
  ["POST", /^\/my\/glossary$/, async (ctx) => ({ entry: await saveMyGlossary(ctx.db, requireMember(ctx).sub, "", await readJson(ctx.req)) })],
  ["PUT", /^\/my\/glossary\/([\w-]+)$/, async (ctx, [id]) => ({ entry: await saveMyGlossary(ctx.db, requireMember(ctx).sub, id!, await readJson(ctx.req)) })],
  ["DELETE", /^\/my\/glossary\/([\w-]+)$/, async (ctx, [id]) => (await deleteMyGlossary(ctx.db, requireMember(ctx).sub, id!), { ok: true })],
];
