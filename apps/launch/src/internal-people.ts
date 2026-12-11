/**
 * 人名網址（中央串接指令 2026-12-11.4，三、21、檢查清單 71）：中央的夫妻名字關聯詞會來問「行動大學自己保存、還沒註冊的人名」。
 * GET /api/v2/internal/people?q=<文字>&limit=10，Authorization: Bearer <APP_BRIDGE_SECRET>（常數時間比對，沒設或不對一律 401）。
 * 只回「還沒綁定會員的上台者」名字＋簡短說明「上台者」：不回獎銜、中心、聯絡方式等其他資料；已綁定會員的不回（中央用會員資料列出）。
 * q 空白回最常出現的。中央不保存這些名字（只有超級管理員綁定時選到的那個會存進夫妻名單）；行動大學這邊也不另存任何東西。
 * 非會員人名簿（串接指令 2026-12-11.7）上線後：已經在人名簿的上台者（sharer_people 有對照）不再列出——中央的關聯詞已經用人名簿列他們（「人名簿」標籤＋person_id）；
 * 這個網址只補「還沒進人名簿」的上台者名字。全部都進人名簿後，可請杜杜龍在中央後台「App › 平台設定 › 人名網址」清空停用。
 */
import { bridgeAuthorized } from "../../../packages/server-shared/src/app-bridge.ts";
import { fail } from "./api-core.ts";
import type { Ctx } from "./api-core.ts";
import { nameKey } from "./core/sharers.ts";

export async function internalPeople(ctx: Ctx): Promise<{ items: { name: string; note: string }[] }> {
  if (!bridgeAuthorized(ctx.env.APP_BRIDGE_SECRET, ctx.req.headers.get("authorization"))) return fail(401, "unauthorized", "未授權");
  const q = (ctx.url.searchParams.get("q") ?? "").trim().slice(0, 30);
  const limit = Math.min(10, Math.max(1, Number(ctx.url.searchParams.get("limit")) || 10));
  const [names, linked, inRegistry] = await Promise.all([
    ctx.db
      .prepare(
        `SELECT name, COUNT(*) AS n FROM (
           SELECT trim(sharer) AS name FROM lessons WHERE kind IN ('chapter', 'material') AND sharer <> ''
           UNION ALL SELECT trim(json_extract(j.value, '$.name')) FROM lessons, json_each(CASE WHEN json_valid(lessons.extra_sharers) THEN lessons.extra_sharers ELSE '[]' END) j WHERE lessons.extra_sharers NOT IN ('', '[]')
         ) WHERE name IS NOT NULL AND name <> '' AND instr(name, ?) > 0 GROUP BY name ORDER BY n DESC, name LIMIT 60`,
      )
      .bind(q)
      .all<{ name: string }>(),
    ctx.db.prepare("SELECT name_key FROM sharer_links").all<{ name_key: string }>(),
    ctx.db.prepare("SELECT name_key FROM sharer_people").all<{ name_key: string }>().catch(() => ({ results: [] as { name_key: string }[] })),
  ]);
  const bound = new Set([...linked.results, ...inRegistry.results].map((r) => r.name_key));
  const seen = new Set<string>();
  const items: { name: string; note: string }[] = [];
  for (const r of names.results) {
    const k = nameKey(r.name);
    if (!k || bound.has(k) || seen.has(k)) continue;
    seen.add(k);
    items.push({ name: [...r.name].slice(0, 50).join(""), note: "上台者" });
    if (items.length >= limit) break;
  }
  return { items };
}
