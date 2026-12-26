/**
 * 備份和還原真正讀寫的部分。只給伺服器用（不從 index.ts 匯出，App 用不到）；每一款 App 的資料庫都可以用同一份。
 * - 一張表照主鍵順序一段一段讀，每一段存成一份壓縮檔：第一行是欄位，之後一行一筆。
 * - 放回去一律先改、再補，不用 REPLACE（會把掛在底下的資料一起刪掉）；它所屬的那一筆已經不在的，跳過不放。
 * - 資料用一個 JSON 參數送進去，一句可以處理幾千筆（D1 一句最多 100 個參數、一個參數最多 2 MB）。
 */
import type { D1Database, SqlValue } from "./cloud.ts";

export type Cell = string | number | null;
export type Shape = { cols: string[]; pk: string[]; types: string[]; must: boolean[]; /** 指到哪一張表：自己的欄位、那張表、它的欄位。 */ refs: { from: string; table: string; to: string }[] };
const q = (name: string): string => `"${name.replace(/"/g, "")}"`;
const all = async <T,>(db: D1Database, sql: string, ...v: SqlValue[]): Promise<T[]> => (await (v.length ? db.prepare(sql).bind(...v) : db.prepare(sql)).all<T>()).results;

/** 這張表長什麼樣子；沒有這張表是 null。 */
export async function shapeOf(db: D1Database, table: string): Promise<Shape | null> {
  const info = await all<{ name: string; type: string; notnull: number; pk: number }>(db, `SELECT name, type, "notnull", pk FROM pragma_table_info('${table}')`);
  if (!info.length) return null;
  const links = await all<{ table: string; from: string; to: string | null }>(db, `SELECT "table", "from", "to" FROM pragma_foreign_key_list('${table}')`);
  const pk = info.filter((c) => c.pk).sort((a, b) => a.pk - b.pk).map((c) => c.name);
  return { cols: info.map((c) => c.name), pk, types: info.map((c) => c.type), must: info.map((c) => !!c.notnull), refs: links.map((l) => ({ from: l.from, table: l.table, to: l.to ?? "id" })) };
}
/** 從 after 後面接著讀一段。 */
export async function readPage(db: D1Database, table: string, s: Pick<Shape, "cols" | "pk">, after: readonly Cell[] | undefined, limit: number): Promise<Cell[][]> {
  const key = s.pk.map(q).join(", ");
  const where = after ? ` WHERE ${s.pk.length > 1 ? `(${key}) > (${s.pk.map(() => "?").join(", ")})` : `${key} > ?`}` : "";
  const list = await all<Record<string, Cell>>(db, `SELECT ${s.cols.map(q).join(", ")} FROM ${q(table)}${where} ORDER BY ${key} LIMIT ${limit}`, ...(after ?? []));
  return list.map((r) => s.cols.map((c) => r[c] ?? null));
}

const zip = (data: BodyInit, how: CompressionStream | DecompressionStream): Response => new Response(new Response(data).body!.pipeThrough(how as unknown as ReadableWritablePair<Uint8Array, Uint8Array>));
/** 幾筆資料 → 一份壓縮檔。 */
export const pack = (table: string, cols: readonly string[], rows: readonly Cell[][]): Promise<ArrayBuffer> => zip([JSON.stringify({ t: table, cols }), ...rows.map((r) => JSON.stringify(r))].join("\n"), new CompressionStream("gzip")).arrayBuffer();
/** 解開來的文字：第一行是欄位，之後一行一筆。只是要找裡面有沒有某個字，不用再一筆一筆拆。 */
export const textOf = (file: ArrayBuffer): Promise<string> => zip(file, new DecompressionStream("gzip")).text();
export function rowsOf(text: string): { t: string; cols: string[]; rows: Cell[][] } {
  const [head, ...lines] = text.split("\n");
  return { ...(JSON.parse(head!) as { t: string; cols: string[] }), rows: lines.filter(Boolean).map((l) => JSON.parse(l) as Cell[]) };
}
export const unpack = async (file: ArrayBuffer): Promise<ReturnType<typeof rowsOf>> => rowsOf(await textOf(file));

/** 一個參數最多放多少字（中文一個字三個位元組，2 MB 要留餘裕）。 */
const PARAM = 500_000;
function* parts<T>(list: readonly T[]): Generator<string> {
  let buf: string[] = [];
  let size = 0;
  for (const x of list) {
    const s = JSON.stringify(x);
    if (size + s.length > PARAM && buf.length) {
      yield `[${buf.join(",")}]`;
      [buf, size] = [[], 0];
    }
    buf.push(s);
    size += s.length + 1;
  }
  if (buf.length) yield `[${buf.join(",")}]`;
}
/** 備份裡有、現在的表也有的欄位，和它在備份裡排第幾。 */
const shared = (s: Shape, cols: readonly string[]): { name: string; at: number }[] => cols.flatMap((name, at) => (s.cols.includes(name) ? [{ name, at }] : []));

/** 把資料放回去。added＝補回來幾筆、changed＝換回幾筆、left＝放不回去幾筆（它所屬的那一筆不在了，或現在已經有一筆同名的）。 */
export async function putRows(db: D1Database, table: string, s: Shape, cols: readonly string[], rows: readonly Cell[][], mode: "missing" | "all"): Promise<{ added: number; changed: number; left: number }> {
  const use = shared(s, cols);
  if (!s.pk.length || !s.pk.every((k) => cols.includes(k))) return { added: 0, changed: 0, left: rows.length };
  const from = `(SELECT ${use.map((c) => `json_extract(value, '$[${c.at}]') AS ${q(c.name)}`).join(", ")} FROM json_each(?))`;
  const alive = s.refs.filter((r) => use.some((c) => c.name === r.from)).map((r) => `(j.${q(r.from)} IS NULL OR EXISTS (SELECT 1 FROM ${q(r.table)} p WHERE p.${q(r.to)} = j.${q(r.from)}))`);
  const names = use.map((c) => q(c.name)).join(", ");
  const rest = use.filter((c) => !s.pk.includes(c.name));
  const same = s.pk.map((k) => `${q(table)}.${q(k)} = j.${q(k)}`);
  const differs = rest.map((c) => `${q(table)}.${q(c.name)} IS NOT j.${q(c.name)}`).join(" OR ");
  const swap = mode === "all" && !!rest.length;
  const out = { added: 0, changed: 0, left: 0 };
  for (const json of parts(rows)) {
    if (swap) {
      const r = await db.prepare(`UPDATE OR IGNORE ${q(table)} SET ${rest.map((c) => `${q(c.name)} = j.${q(c.name)}`).join(", ")} FROM ${from} AS j WHERE ${[...same, `(${differs})`, ...alive].join(" AND ")}`).bind(json).run();
      out.changed += r.meta.changes;
    }
    const r = await db.prepare(`INSERT OR IGNORE INTO ${q(table)} (${names}) SELECT ${use.map((c) => `j.${q(c.name)}`).join(", ")} FROM ${from} AS j WHERE ${["1", ...alive].join(" AND ")}`).bind(json).run();
    out.added += r.meta.changes;
    out.left += (await all<{ n: number }>(db, `SELECT COUNT(*) n FROM ${from} AS j LEFT JOIN ${q(table)} ON ${same.join(" AND ")} WHERE ${q(table)}.${q(s.pk[0]!)} IS NULL${swap ? ` OR ${differs}` : ""}`, json))[0]!.n;
  }
  return out;
}
/** 和現在的表比：第幾筆不見了、第幾筆不一樣。 */
export async function compareRows(db: D1Database, table: string, s: Shape, cols: readonly string[], rows: readonly Cell[][]): Promise<{ missing: number[]; changed: number[] }> {
  const use = shared(s, cols);
  const at = s.pk.map((k) => cols.indexOf(k));
  const keyOf = (r: readonly Cell[]) => JSON.stringify(at.map((i) => r[i]));
  const now = new Map<string, string>();
  for (const json of parts(rows.map((r) => at.map((i) => r[i]!)))) {
    const list = await all<Record<string, Cell>>(db, `SELECT ${use.map((c) => `t.${q(c.name)}`).join(", ")} FROM json_each(?) j CROSS JOIN ${q(table)} t ON ${s.pk.map((k, i) => `t.${q(k)} = json_extract(j.value, '$[${i}]')`).join(" AND ")}`, json);
    for (const r of list) now.set(JSON.stringify(s.pk.map((k) => r[k] ?? null)), JSON.stringify(use.map((c) => r[c.name] ?? null)));
  }
  const out = { missing: [] as number[], changed: [] as number[] };
  rows.forEach((r, i) => {
    const had = now.get(keyOf(r));
    if (had === undefined) out.missing.push(i);
    else if (had !== JSON.stringify(use.map((c) => r[c.at] ?? null))) out.changed.push(i);
  });
  return out;
}
/** 演練用的空表：欄位、型別、不可以空白、主鍵都和原本一樣，不連到別張表。 */
export const emptyCopy = (name: string, s: Shape): string => `CREATE TABLE ${q(name)} (${s.cols.map((c, i) => `${q(c)} ${s.types[i] ?? ""}${s.must[i] ? " NOT NULL" : ""}`).join(", ")}, PRIMARY KEY (${s.pk.map(q).join(", ")}))`;
