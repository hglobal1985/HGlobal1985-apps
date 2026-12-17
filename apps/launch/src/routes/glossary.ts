/** 行動大學 API 路由：逐字稿詞庫（杜杜龍 2026-12-17，後台「逐字稿詞庫」頁；規則見 docs/rules/media-transcribe.md）。 */
import type { Handler } from "../api-core.ts";
import { glossaryFix, glossaryRules } from "../contract/glossary.ts";
import { readJson, requireSuperAdmin } from "../core/base.ts";
import { deleteGlossary, importGlossary, listGlossary, saveGlossary } from "../core/glossary.ts";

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
];
