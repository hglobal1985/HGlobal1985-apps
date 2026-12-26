/** 連雲端的 D1（只有帶頭的人用）：找資料庫、建資料庫、查、寫。帳號編號從環境變數讀，鑰匙由雲端環境代換。 */
const acc = process.env.CLOUDFLARE_ACCOUNT_ID;
const base = `https://api.cloudflare.com/client/v4/accounts/${acc}/d1/database`;
const head = { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? "dummy"}`, "content-type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** safe＝重送一次也不會重複（只讀、或寫了兩次結果一樣）；不安全的只在「確定沒送到」時重送。 */
async function api(url, init = {}, { safe = true, tries = 6 } = {}) {
  if (!acc) throw new Error("少了環境變數 CLOUDFLARE_ACCOUNT_ID");
  for (let n = 0; ; n++) {
    let said = false;
    try {
      const r = await fetch(url, { ...init, headers: head, signal: AbortSignal.timeout(120_000) });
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
    many: async (sqls) => (await post("raw", { sql: sqls.join(";\n") })).map((x) => x.results),
    /** 一次送好幾句（同一個交易）。 */
    exec: (sql, o) => post("query", { sql }, o),
    run: (sql, params, o) => post("query", { sql, params }, o),
  };
}
export const q = (s) => `"${s.replace(/"/g, '""')}"`;
/** 整張表抄回來，一頁一頁給；BLOB 變成 Uint8Array。t＝{ name, cols, noRowid }。 */
export async function* pages(db, t, size = 1000) {
  const blobs = t.cols.map((c) => /BLOB/i.test(c.type));
  const list = t.cols.map((c, i) => (blobs[i] ? `hex(${q(c.name)})` : q(c.name))).join(", ");
  const pk = t.cols.filter((c) => c.pk).map((c) => q(c.name)).join(", ");
  let last = null, off = 0, page = size;
  for (;;) {
    let rows;
    try {
      rows = t.noRowid
        ? (await db.raw(`SELECT ${list} FROM ${q(t.name)} ORDER BY ${pk} LIMIT ${page} OFFSET ${off}`)).rows
        : (await db.raw(`SELECT ${list}, rowid FROM ${q(t.name)} ${last === null ? "" : `WHERE rowid > ${last}`} ORDER BY rowid LIMIT ${page}`)).rows;
    } catch (e) {
      // 一頁太大：分小一點再抄
      if (page > 10) { page = Math.max(10, Math.floor(page / 4)); continue; }
      throw e;
    }
    off += rows.length;
    if (!t.noRowid && rows.length) last = rows.at(-1)[t.cols.length];
    yield rows.map((r) => r.slice(0, t.cols.length).map((x, i) => (blobs[i] && typeof x === "string" ? new Uint8Array(Buffer.from(x, "hex")) : typeof x === "boolean" ? Number(x) : x)));
    if (rows.length < page) return;
  }
}
/** 同時最多做 n 件。 */
export async function pool(list, n, run) {
  const left = [...list.entries()];
  await Promise.all(Array.from({ length: Math.min(n, left.length) }, async () => {
    for (let x = left.shift(); x; x = left.shift()) await run(x[1], x[0]);
  }));
}
