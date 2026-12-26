/** 連雲端的 D1（只有帶頭的人用）：找資料庫、建資料庫、查、寫。帳號編號從環境變數讀，鑰匙由雲端環境代換。 */
import { waitIfBlocked } from "../../../apps/learn/scripts/cloud.mjs";

const acc = process.env.CLOUDFLARE_ACCOUNT_ID;
const base = `https://api.cloudflare.com/client/v4/accounts/${acc}/d1/database`;
const head = { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? "dummy"}`, "content-type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** safe＝重送一次也不會重複（只讀、或寫了兩次結果一樣）；不安全的只在「確定沒送到」時重送。 */
async function api(url, init = {}, { safe = true, tries = 6 } = {}) {
  if (!acc) throw new Error("少了環境變數 CLOUDFLARE_ACCOUNT_ID");
  for (let n = 0, waits = 0; ; n++) {
    let said = false;
    try {
      const r = await fetch(url, { ...init, headers: head, signal: AbortSignal.timeout(120_000) });
      if (await waitIfBlocked(r, waits)) {
        waits++;
        n--;
        continue;
      }
      const text = await r.text();
      const j = JSON.parse(text);
      if (j.success) return j.result;
      said = true;
      const e = new Error(JSON.stringify(j.errors).slice(0, 600));
      // 句子本身有錯：重送也沒有用
      if (r.status === 400 && !/overloaded|timeout|reset|too many requests|long-running/i.test(e.message)) throw Object.assign(e, { final: true });
      throw e;
    } catch (e) {
      if (e.final || n >= tries - 1 || (!safe && !said)) throw e;
      await sleep(800 * 2 ** n);
    }
  }
}
export async function findDb(name) {
  if (/^[0-9a-f-]{36}$/.test(name)) return name;
  return (await api(`${base}?name=${encodeURIComponent(name)}&per_page=100`)).find((d) => d.name === name)?.uuid ?? null;
}
/** 建在亞太（會員都在台灣）。 */
export const createDb = async (name) => (await api(base, { method: "POST", body: JSON.stringify({ name, primary_location_hint: "apac" }) }, { safe: false })).uuid;

export function cloudDb(uuid) {
  const post = (path, body, o) => api(`${base}/${uuid}/${path}`, { method: "POST", body: JSON.stringify(body) }, o);
  return {
    uuid,
    /** 資料庫現在的時間點記號（時光回溯用的）：兩次一樣＝中間沒有人寫過。 */
    bookmark: async () => (await api(`${base}/${uuid}/time_travel/bookmark`, {}, { tries: 2 }))?.bookmark ?? null,
    /** 查：回 { columns, rows }（rows 是一格一格的陣列）。 */
    raw: async (sql, params = []) => (await post("raw", { sql, params }))[0].results,
    /** 一次查好幾句：每一句各回 { columns, rows }。 */
    many: async (sqls, o) => (await post("raw", { sql: sqls.join(";\n") }, o)).map((x) => x.results),
    /** 一次送好幾句（同一個交易）。 */
    exec: (sql, o) => post("query", { sql }, o),
    run: (sql, params, o) => post("query", { sql, params }, o),
  };
}
export const q = (s) => `"${s.replace(/"/g, '""')}"`;
/** 這幾張表各有幾筆：很多句一次問，一來一回就好。回 Map。 */
export async function counts(db, names) {
  const got = new Map();
  for (let i = 0; i < names.length; i += 60) {
    const part = names.slice(i, i + 60);
    const said = await db.many(part.map((n) => `SELECT COUNT(*) FROM ${q(n)}`));
    part.forEach((n, k) => got.set(n, said[k].rows[0][0]));
  }
  return got;
}
const isBlob = (c) => /BLOB/i.test(c.type);
/** 抄一張表的句子（BLOB 先變成文字；空的還是空的，hex 會把它變成零個字）。照編號排；沒有編號的表（WITHOUT ROWID）照主鍵排。 */
const select = (t, where, tail) => `SELECT ${[...t.cols.map((c) => (isBlob(c) ? `CASE WHEN ${q(c.name)} IS NOT NULL THEN hex(${q(c.name)}) END` : q(c.name))), ...(t.noRowid ? [] : ["rowid"])].join(", ")} FROM ${q(t.name)} ${where}ORDER BY ${t.noRowid ? t.cols.filter((c) => c.pk).map((c) => q(c.name)).join(", ") : "rowid"} LIMIT ${tail}`;
const tidy = (t, rows) => rows.map((r) => t.cols.map((c, i) => (isBlob(c) && typeof r[i] === "string" ? new Uint8Array(Buffer.from(r[i], "hex")) : typeof r[i] === "boolean" ? Number(r[i]) : r[i])));
/** 整張表抄回來，一頁一頁給；BLOB 變成 Uint8Array。t＝{ name, cols, noRowid }。 */
export async function* pages(db, t, size = 1000) {
  let last = null, off = 0, page = size;
  for (;;) {
    let rows;
    try {
      rows = (await db.raw(select(t, t.noRowid || last === null ? "" : `WHERE rowid > ${last} `, t.noRowid ? `${page} OFFSET ${off}` : page))).rows;
    } catch (e) {
      // 一頁太大：分小一點再抄
      if (page > 10) { page = Math.max(10, Math.floor(page / 4)); continue; }
      throw e;
    }
    off += rows.length;
    if (!t.noRowid && rows.length) last = rows.at(-1)[t.cols.length];
    yield tidy(t, rows);
    if (rows.length < page) return;
  }
}
const FEW = 500;
/**
 * 很多張表一起抄，同時 at 張；take(t, rows) 一頁叫一次，同一張表照順序。list 的 n＝大約幾筆。
 * 小的表湊在一起一次問（最多 40 張、合計 1,000 筆）：三百張表一張問一次的話，光是抄下來、放上去、再抄回來比，
 * 就快把 Cloudflare 五分鐘 1,200 次的額度用光，停機到一半會整個被擋住。
 */
export async function readAll(db, list, at, take) {
  const packs = [];
  for (const t of [...list].sort((a, b) => b.n - a.n)) {
    const p = packs.at(-1);
    if (t.n < FEW && p?.small && p.tables.length < 40 && p.n + t.n <= 1000) p.tables.push(t), (p.n += t.n);
    else packs.push({ small: t.n < FEW, tables: [t], n: t.n });
  }
  await pool(packs, at, async ({ tables }) => {
    const got = tables.length > 1 ? await db.many(tables.map((t) => select(t, "", FEW * 2)), { tries: 2 }).catch(() => null) : null;
    for (const [i, t] of tables.entries()) {
      const rows = got?.[i]?.rows;
      if (rows && rows.length < FEW * 2) await take(t, tidy(t, rows));
      // 湊在一起問不到、或這張表剛好變大了：自己一頁一頁抄
      else for await (const page of pages(db, t)) await take(t, page);
    }
  });
}
/** 同時最多做 n 件。 */
export async function pool(list, n, run) {
  const left = [...list.entries()];
  await Promise.all(Array.from({ length: Math.min(n, left.length) }, async () => {
    for (let x = left.shift(); x; x = left.shift()) await run(x[1], x[0]);
  }));
}
