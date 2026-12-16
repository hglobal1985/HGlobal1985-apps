/**
 * 一次性：把「完全不在中央人名簿、也沒綁定會員」的上台者名字搬進人名簿，系統填寰宇（串接指令 2026-12-16.4 三、29 第 (3) 點，杜杜龍 2026-12-16）。
 * 原因：非寰宇只看中央的 hglobal（系統是寰宇＝true），不在人名簿的名字沒有系統資料，一律當作非寰宇、相簿與人物清單都不顯示；
 * 這些都是 2026-12-15「全部設成寰宇」那次之前就有的舊上台者（當時只有已在人名簿的人被改到），所以照同一個決定填寰宇。
 * 只有超級管理員本人能做（人名簿只接受他的 Token）。中央人名簿讀不到就整個停下、不新增任何人（避免重複建立）。
 * 結果存在 ui_settings 的 people_import_rest；之後若又出現不在人名簿的新名字，可以再按一次（只會補還沒有的人）。
 */
import { allPeople, forgetPeople, peopleCall, personKey } from "../central.ts";
import type { Ctx } from "./base.ts";
import { lessonTitles, personBody } from "./people-registry.ts";
import { rememberPerson } from "./sharers.ts";

export const IMPORT_REST_KEY = "people_import_rest";
export type ImportRestResult = { at: string; system: string; total: number; created: string[]; failed: string[] };

export async function importRestStatus(ctx: Ctx): Promise<ImportRestResult | null> {
  const r = await ctx.db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(IMPORT_REST_KEY).first<{ value: string }>().catch(() => null);
  try {
    return r?.value ? (JSON.parse(r.value) as ImportRestResult) : null;
  } catch {
    return null;
  }
}

/** 教材上出現過、沒綁定會員、中央人名簿（含其他寫法）也找不到的上台者名字。people＝中央人名簿全部（讀不到時是 undefined，呼叫端要停下）。 */
export async function namesOutsideRegistry(ctx: Ctx): Promise<string[] | undefined> {
  forgetPeople();
  const people = await allPeople(ctx.env.CENTRAL_SERVICE_SECRET);
  if (!people) return undefined;
  const known = new Set<string>();
  for (const p of people) for (const n of [p.displayName, p.legal, ...p.aliases]) if (n?.trim()) known.add(personKey(n));
  const [names, links] = await Promise.all([
    ctx.db.prepare("SELECT trim(sharer) AS name FROM lessons WHERE trim(sharer) <> '' UNION SELECT trim(json_extract(j.value, '$.name')) FROM lessons, json_each(CASE WHEN json_valid(lessons.extra_sharers) THEN lessons.extra_sharers ELSE '[]' END) j WHERE lessons.extra_sharers NOT IN ('', '[]')").all<{ name: string | null }>(),
    ctx.db.prepare("SELECT name_key, sharer_name FROM sharer_links").all<{ name_key: string; sharer_name: string }>(),
  ]);
  const bound = new Set(links.results.flatMap((l) => [l.name_key, personKey(l.sharer_name ?? "")]));
  const out = new Map<string, string>();
  for (const r of names.results) {
    const n = (r.name ?? "").trim();
    if (!n) continue;
    const k = personKey(n);
    if (known.has(k) || bound.has(k) || out.has(k)) continue;
    out.set(k, n);
  }
  return [...out.values()];
}

export async function runImportRest(ctx: Ctx, s: { token: string; sub: string }, system: string): Promise<ImportRestResult> {
  const names = await namesOutsideRegistry(ctx);
  if (!names) throw new Error("讀不到會員中心的人名簿，沒有新增任何人，請稍後再試");
  const res: ImportRestResult = { at: new Date().toISOString(), system, total: names.length, created: [], failed: [] };
  const titles = await lessonTitles(ctx);
  for (let i = 0; i < names.length; i += 200) {
    const chunk = names.slice(i, i + 200);
    const items = chunk.map((n) => personBody(n, { system }, { titles: titles.get(personKey(n))?.titles ?? [] }));
    const r = await peopleCall(s.token, "/import", { method: "POST", body: JSON.stringify({ items }) }, 30_000);
    if (r.status < 200 || r.status >= 300) {
      res.failed.push(...chunk.map((n) => `${n}（${r.status}）`));
      continue;
    }
    const b = (r.body ?? {}) as { results?: { index?: unknown; person_id?: unknown }[]; failed?: { index?: unknown; message?: unknown }[] };
    const stmts = [];
    for (const x of b.results ?? []) {
      const n = chunk[Number(x.index)];
      if (!n || typeof x.person_id !== "string" || !x.person_id) continue;
      stmts.push(rememberPerson(ctx.db, n, x.person_id));
      res.created.push(n);
    }
    for (const f of b.failed ?? []) res.failed.push(`${chunk[Number(f.index)] ?? ""}（${String(f.message ?? "")}）`);
    for (let j = 0; j < stmts.length; j += 80) await ctx.db.batch(stmts.slice(j, j + 80));
  }
  await ctx.db.prepare("INSERT INTO ui_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2").bind(IMPORT_REST_KEY, JSON.stringify(res)).run();
  return res;
}
