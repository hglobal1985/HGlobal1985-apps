/**
 * 人名簿管理頁（杜杜龍 2026-12-16：設定裡集中管理所有人的基本資料）。資料正本仍在中央「非會員人名簿」，這裡只是管理窗口，不另存一份。
 * - GET /admin/people-book：人名簿全部的人（沒綁定會員的），畫面再和「分享者與會員綁定」的清單（教材數、照片、綁定）合併。
 * - POST /admin/people-book/import：試算表批次匯入（一次最多 200 筆）。有這個人就只改有填的欄位，沒有就新增；
 *   空白欄位＝不改；已綁定會員的跳過（會員資料以會員中心為準）。寫入用超級管理員本人的 Token（同基本資料面板）。
 */
import { allPeople, peopleCall, peopleError, rankOptionList, toPerson } from "../central.ts";
import { changedFields, cleanAliases, personBody, requirePeopleWriter } from "../core/people-registry.ts";
import { emptySharerDefaults, rememberPerson, SHARER_DEFAULT_KEYS, sharerDefaultsOf, soundCacheReset, type SharerDefaults } from "../core/sharers.ts";
import { audit, fail, nameKey, readJson, requireSuperAdmin } from "../api-core.ts";
import type { Handler } from "../api-core.ts";

const MAX_ROWS = 200;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

export type PeopleImportResult = { name: string; status: "created" | "updated" | "unchanged" | "skipped" | "failed"; message?: string };

export const peopleBookRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/admin\/people-book$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const people = await allPeople(ctx.env.CENTRAL_SERVICE_SECRET);
      if (!people) fail(503, "central_unavailable", "會員中心暫時連不上，請稍後再試");
      const canWrite = s.kind === "central" && s.roles.includes("super_admin");
      return {
        canWrite,
        people: people!.map((p) => ({ personId: p.personId, name: p.displayName, aliases: p.aliases, legal: p.legal, title: p.title, rank: p.rank, rankLabel: p.rankLabel, system: p.system, center: p.center, plat: p.plat, diam: p.diam, amg: p.amg, join: p.join, nonAmway: p.nonAmway, hglobal: p.hglobal })),
      };
    },
  ],
  [
    "POST",
    /^\/admin\/people-book\/import$/,
    async (ctx) => {
      const s = requirePeopleWriter(requireSuperAdmin(ctx));
      const b = await readJson<{ rows?: unknown }>(ctx.req);
      const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, MAX_ROWS + 1) as Record<string, unknown>[];
      if (!rows.length) fail(400, "invalid_input", "沒有要匯入的資料");
      if (rows.length > MAX_ROWS) fail(400, "too_many", `一次最多匯入 ${MAX_ROWS} 筆，請分批`);
      const names = rows.map((r) => str(r.name).slice(0, 60)).filter(Boolean);
      const keys = [...new Set(names.map(nameKey))];
      const [cur, linked, opts] = await Promise.all([
        sharerDefaultsOf(ctx.db, ctx.env, names, true),
        keys.length ? ctx.db.prepare(`SELECT name_key FROM sharer_links WHERE name_key IN (${keys.map(() => "?").join(",")})`).bind(...keys).all<{ name_key: string }>() : Promise.resolve({ results: [] as { name_key: string }[] }),
        rankOptionList(s.token).catch(() => [] as { value: string; label: string }[]),
      ]);
      const bound = new Set(linked.results.map((r) => r.name_key));
      // 獎銜：試算表可以填名稱（例：鑽石）或代碼。
      const rankOf = (v: string) => opts.find((o) => o.value === v || o.label === v)?.value ?? v;
      const out: PeopleImportResult[] = [];
      const seen = new Set<string>();
      for (const r of rows) {
        const name = str(r.name).slice(0, 60);
        if (!name) continue;
        const k = nameKey(name);
        if (seen.has(k)) {
          out.push({ name, status: "skipped", message: "同一個名字出現兩次，只處理第一筆" });
          continue;
        }
        seen.add(k);
        if (bound.has(k)) {
          out.push({ name, status: "skipped", message: "已綁定會員，請改用會員資料（以會員中心為準）" });
          continue;
        }
        const c = cur.get(k);
        const next: SharerDefaults = c ? { ...emptySharerDefaults(), ...Object.fromEntries(SHARER_DEFAULT_KEYS.map((x) => [x, c[x] ?? ""])), nonAmway: !!c.nonAmway } : emptySharerDefaults();
        for (const x of SHARER_DEFAULT_KEYS) {
          const v = str(r[x]);
          if (v) next[x] = x === "rank" ? rankOf(v) : v; // 空白＝不改
        }
        const na = str(r.nonAmway);
        if (na) next.nonAmway = /^(是|y|yes|true|1|v|✓)$/i.test(na);
        const aliasText = str(r.aliases);
        const aliases = aliasText ? cleanAliases(aliasText.split(/[,，、\n]+/), c?.displayName || name) : undefined;
        let res;
        if (c?.personId) {
          const body = changedFields(c, next, aliases ? [...new Set([...(c.aliases ?? []), ...aliases])] : undefined);
          if (!Object.keys(body).length) {
            out.push({ name, status: "unchanged" });
            continue;
          }
          res = await peopleCall(s.token, `/${encodeURIComponent(c.personId)}`, { method: "PUT", body: JSON.stringify(body) });
        } else {
          res = await peopleCall(s.token, "", { method: "POST", body: JSON.stringify(personBody(name, next, { aliases: aliases ?? [] })) });
        }
        if (res.status < 200 || res.status >= 300) {
          const e = await peopleError(ctx.env.CENTRAL_SERVICE_SECRET, res);
          out.push({ name, status: "failed", message: e.message });
          continue;
        }
        const pid = toPerson((res.body?.person as unknown) ?? res.body)?.personId ?? c?.personId ?? null;
        if (pid) await rememberPerson(ctx.db, name, pid).run();
        out.push({ name, status: c?.personId ? "updated" : "created" });
      }
      const count = (st: PeopleImportResult["status"]) => out.filter((x) => x.status === st).length;
      await audit(ctx.db, s.sub, "people.import", "people", "", JSON.stringify({ created: count("created"), updated: count("updated"), failed: count("failed") })).run();
      soundCacheReset();
      return { results: out };
    },
  ],
];
