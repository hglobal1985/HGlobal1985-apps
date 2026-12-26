/**
 * 假的 D1：用 Node 內建的 SQLite，但守 D1 的規矩（一句最多 100 個參數、最多 5 段 UNION），
 * 並且記下「掃過整張表」的查詢，本機和測試才會在上線前就發現慢的地方。
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { D1Database, D1PreparedStatement, D1Result, SqlValue } from "../../shared/src/cloud.ts";

export type FakeD1 = D1Database & {
  raw: DatabaseSync;
  /** 掃過整張表的查詢：SQL → 掃了哪些表。 */
  scans: Map<string, string[]>;
  /** 做了幾次來回（batch 算一次）。 */
  trips: number;
};
type Exec = D1PreparedStatement & { exec(): D1Result };

const value = (v: SqlValue): string | number | null | Uint8Array => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v instanceof ArrayBuffer ? new Uint8Array(v) : v);

/** folders＝建表檔的資料夾（照檔名順序套用）；file＝要不要存成檔案（預設只放記憶體）。 */
export function openD1(opts: { folders?: (string | URL)[]; file?: string; foreignKeys?: boolean } = {}): FakeD1 {
  const fresh = !opts.file || !existsSync(opts.file);
  const db = new DatabaseSync(opts.file ?? ":memory:");
  db.exec("PRAGMA journal_mode=WAL");
  db.exec(`PRAGMA foreign_keys=${opts.foreignKeys === false ? "OFF" : "ON"}`);
  const done = new Set<string>();
  db.exec("CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT PRIMARY KEY)");
  if (!fresh) for (const r of db.prepare("SELECT name FROM d1_migrations").all() as { name: string }[]) done.add(r.name);
  for (const dir of opts.folders ?? []) {
    const base = typeof dir === "string" ? dir : dir.pathname;
    if (!existsSync(base)) continue;
    for (const f of readdirSync(base).filter((x) => x.endsWith(".sql")).sort()) {
      if (done.has(f)) continue;
      try {
        db.exec(readFileSync(`${base.replace(/\/$/, "")}/${f}`, "utf8"));
      } catch (e) {
        throw new Error(`建表檔 ${f} 有錯：${(e as Error).message}`);
      }
      db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run(f);
    }
  }
  return wrapD1(db);
}

export function wrapD1(db: DatabaseSync): FakeD1 {
  const scans = new Map<string, string[]>();
  const planned = new Set<string>();
  const inspect = (sql: string) => {
    if (planned.has(sql) || !/^\s*(SELECT|WITH|UPDATE|DELETE|INSERT)/i.test(sql)) return;
    planned.add(sql);
    try {
      const plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(Array(params(sql)).fill(null) as never[])) as { detail: string }[];
      // WITH 開頭自己取名字的暫時清單不是資料表，掃過去是正常的
      const own = new Set([...sql.matchAll(/(?:\bWITH(?:\s+RECURSIVE)?|,)\s*(\w+)\s*(?:\([^)]*\))?\s+AS\s*\(/gi)].map((m) => m[1]!.toLowerCase()));
      const hit = plan.map((p) => /^SCAN (\w+)\b(?! USING (?:COVERING )?INDEX)/.exec(p.detail)?.[1]).filter((x): x is string => !!x && !own.has(x.toLowerCase()) && !/^(json_each|json_tree|value|const|subquery|\d+)/i.test(x));
      if (hit.length) scans.set(sql, hit);
    } catch {
      /* 有些語法不能先看計畫，略過 */
    }
  };
  const statement = (sql: string, values: SqlValue[] = []): Exec => {
    if ((sql.match(/\bUNION\b/gi)?.length ?? 0) > 4) throw new Error("D1_ERROR: too many terms in compound SELECT（一個查詢最多 5 段 UNION）");
    if (values.length > 100) throw new Error(`D1_ERROR: too many SQL variables（一句最多 100 個參數，這一句有 ${values.length} 個）`);
    if (sql.length > 100_000) throw new Error("D1_ERROR: statement too long（一句最多 10 萬字）");
    const wide = fatCall(sql);
    if (wide) throw new Error(`D1_ERROR: too many arguments on function ${wide}（一個函式最多 32 個參數）`);
    if (/\b(LIKE|GLOB)\s*\?/i.test(sql) && values.some((v) => typeof v === "string" && /^%|%$/.test(v) && Buffer.byteLength(v) > 50)) throw new Error("D1_ERROR: LIKE or GLOB pattern too complex（比對的字最多 50 個位元組，中文約 16 個字；用 likeText()）");
    const args = () => values.map(value) as never[];
    const exec = (): D1Result => {
      inspect(sql);
      const st = db.prepare(sql);
      if (/^\s*(SELECT|WITH|PRAGMA|EXPLAIN)/i.test(sql) || /\bRETURNING\b/i.test(sql)) {
        const results = st.all(...args()).map((r) => ({ ...(r as object) }));
        // 真的 D1 每次都附上資料庫多大；這裡只有專門問大小的那一句才算（算一次要多問兩句）。
        const size = sql === "SELECT 1" ? { size_after: Number((db.prepare("SELECT (SELECT page_count FROM pragma_page_count) * (SELECT page_size FROM pragma_page_size) AS n").get() as { n: number }).n) } : {};
        return { results, meta: { changes: /^\s*(SELECT|WITH|PRAGMA|EXPLAIN)/i.test(sql) ? 0 : results.length, ...size } };
      }
      const r = st.run(...args());
      return { results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    };
    const once = <T,>(f: () => T): Promise<T> => {
      api.trips++;
      return new Promise((ok, no) => {
        try {
          ok(f());
        } catch (e) {
          no(new Error(`D1_ERROR: ${(e as Error).message}\n${sql.slice(0, 400)}`));
        }
      });
    };
    return {
      bind: (...v) => statement(sql, v),
      first: <T,>() => once(() => (exec().results[0] as T | undefined) ?? null),
      all: <T,>() => once(() => exec() as D1Result<T>),
      run: () => once(exec),
      exec,
    };
  };
  const api: FakeD1 = {
    raw: db,
    scans,
    trips: 0,
    prepare: (sql) => statement(sql),
    batch: async <T,>(list: D1PreparedStatement[]) => {
      api.trips++;
      db.exec("BEGIN");
      try {
        const out = list.map((s) => (s as Exec).exec() as D1Result<T>);
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw new Error(`D1_ERROR: ${(e as Error).message}`);
      }
    },
  };
  return api;
}
/** 這一句有幾個參數（? 或 ?1）。 */
function params(sql: string): number {
  const bare = sql.replace(/'(?:[^']|'')*'/g, "''");
  const nums = [...bare.matchAll(/\?(\d+)/g)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : (bare.match(/\?/g)?.length ?? 0);
}
/** 參數超過 32 個的函式（D1 的上限）；沒有就回 null。 */
const known = new Map<string, string | null>();
function fatCall(sql: string): string | null {
  const had = known.get(sql);
  if (had !== undefined) return had;
  let out: string | null = null;
  const bare = sql.replace(/'(?:[^']|'')*'/g, "''");
  if (/json_object|json_array|coalesce|printf|format|concat|\bmax|\bmin|\bchar\b/i.test(bare)) {
    const stack: { name: string; n: number }[] = [];
    for (const m of bare.matchAll(/(\w*)\s*\(|\)|,/g)) {
      if (m[0] === ")") {
        const f = stack.pop();
        if (f && f.n >= 32 && /^(json_object|json_array|coalesce|printf|format|concat|max|min|char)$/i.test(f.name)) out ??= f.name;
      } else if (m[0] === ",") {
        const top = stack.at(-1);
        if (top) top.n++;
      } else stack.push({ name: m[1] ?? "", n: 0 });
    }
  }
  known.set(sql, out);
  return out;
}
