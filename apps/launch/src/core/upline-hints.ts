/**
 * 會員資料面板的「聰明關聯詞」（杜杜龍 2026-12-13）：
 * - 上手鑽石：一點欄位就建議「所選上手白金那位會員自己填的上手鑽石」（只有上手白金是已註冊／已綁定的會員才有；查不到就不建議）。
 * - 會後會小組白金領導人：關聯詞裡和「本人所選中心」相同中心的白金名單排最前面。
 * - 職稱：一點欄位就先列最熱門的職稱。
 * 名字對到會員：已綁定的分享者（sharer_links）＋用過行動大學的會員本名（member_profiles.name＝本名）；夫妻 display「甲&乙」拆開各查。
 * **會員資料（上手鑽石、中心、職稱）只放記憶體快取，不寫資料庫、不寫日誌、不記搜尋字**。
 */
import type { D1Database, Env } from "../d1.ts";
import { cached, memo } from "../central-base.ts";
import { lookupCenterLabels, lookupPeople, lookupUplines, prefetchMemberFields } from "../central.ts";
import { nameKey } from "./sharers.ts";

const SKIP = new Set(["無", "不固定", "同上"]);
/** 一格上手名字拆成人名（夫妻 display「甲&乙」拆成兩個）。 */
const parts = (s: string): string[] => [...new Set(s.split(/[&＆、，,]/).map((x) => x.trim()).filter((x) => x && !SKIP.has(x)))];

/** 名字 → 對得到的會員（已綁定分享者＋本名完全相同的本站會員）。 */
async function subsByNames(db: D1Database, names: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const uniq = [...new Set(names.map((n) => n.trim()).filter(Boolean))].slice(0, 200);
  const add = (name: string, sub: string) => {
    const k = nameKey(name);
    const l = out.get(k) ?? [];
    if (!l.includes(sub)) l.push(sub);
    out.set(k, l);
  };
  for (let i = 0; i < uniq.length; i += 40) {
    const chunk = uniq.slice(i, i + 40);
    const keys = chunk.map(nameKey);
    const q = (n: number) => Array.from({ length: n }, () => "?").join(",");
    const [links, profs] = await Promise.all([
      db.prepare(`SELECT name_key, sharer_name, member_sub FROM sharer_links WHERE name_key IN (${q(keys.length)})`).bind(...keys).all<{ name_key: string; sharer_name: string; member_sub: string }>(),
      db.prepare(`SELECT sub, name FROM member_profiles WHERE name IN (${q(chunk.length)})`).bind(...chunk).all<{ sub: string; name: string }>(),
    ]);
    for (const r of links.results) add(r.sharer_name, r.member_sub);
    for (const r of profs.results) add(r.name, r.sub);
  }
  return out;
}

/** 上手白金（可能是夫妻 display）那位會員自己填的上手鑽石；不是會員、沒填、讀不到都回空陣列。 */
export async function diamondHintsFor(db: D1Database, env: Env, plat: string): Promise<string[]> {
  const names = parts(plat.slice(0, 100));
  if (!names.length) return [];
  const map = await subsByNames(db, names);
  const subs = [...new Set(names.flatMap((n) => map.get(nameKey(n)) ?? []))].slice(0, 20);
  if (!subs.length) return [];
  const ups = await lookupUplines(env.CENTRAL_SERVICE_SECRET, subs).catch(() => undefined);
  const out: string[] = [];
  for (const sub of subs) {
    const d = ups?.get(sub)?.diamond?.trim() ?? "";
    if (d && !SKIP.has(d) && !out.includes(d)) out.push(d);
  }
  return out;
}

/** 把關聯詞裡「和 center 同中心」的名字排到最前面（其餘順序不變）。center 空白就原樣回傳。 */
export async function rankBySameCenter(db: D1Database, env: Env, list: string[], center: string, onlySame = false): Promise<string[]> {
  const ctr = center.trim();
  if (!ctr || SKIP.has(ctr) || !list.length) return onlySame ? [] : list;
  const names = [...new Set(list.flatMap(parts))];
  const map = await subsByNames(db, names);
  const subs = [...new Set([...map.values()].flat())].slice(0, 100);
  const [labels, people] = await Promise.all([
    subs.length ? lookupCenterLabels(env.CENTRAL_SERVICE_SECRET, subs).catch(() => new Map<string, string>()) : Promise.resolve(new Map<string, string>()),
    // 沒註冊的人（中央人名簿）也有中心。
    lookupPeople(env.CENTRAL_SERVICE_SECRET, names.filter((n) => !map.has(nameKey(n)))).catch(() => new Map()),
  ]);
  const peopleCenter = new Map<string, string>();
  for (const p of people.values()) {
    for (const n of [p.displayName, ...p.aliases]) if (p.center) peopleCenter.set(nameKey(n), p.center);
  }
  const same = (n: string) => (map.get(nameKey(n)) ?? []).some((s) => (labels.get(s) ?? "").trim() === ctr) || peopleCenter.get(nameKey(n))?.trim() === ctr;
  const first = list.filter((x) => parts(x).some(same));
  if (onlySame) return first; // 還沒打字：只給同中心的（杜杜龍 2026-12-13：沒有同中心就不跳）
  return [...first, ...list.filter((x) => !first.includes(x))];
}

/** 最熱門的職稱（本站會員在中央填的職稱＋教材上手動填的職稱，依人數排序），記憶體快取 10 分鐘。 */
export async function popularJobTitles(db: D1Database, env: Env): Promise<string[]> {
  return cached("pop-job-titles", 600_000, async () => {
    const count = new Map<string, { name: string; n: number }>();
    const add = (raw: string) => {
      for (const t of raw.split(/[、，,]/).map((x) => x.trim()).filter((x) => x && x.length <= 50)) {
        const k = nameKey(t);
        const e = count.get(k) ?? { name: t, n: 0 };
        e.n++;
        count.set(k, e);
      }
    };
    const [profs, lessons] = await Promise.all([
      db.prepare("SELECT sub FROM member_profiles ORDER BY updated_at DESC LIMIT 1000").all<{ sub: string }>(),
      db.prepare("SELECT sharer, sharer_title FROM lessons WHERE sharer_title <> '' GROUP BY sharer, sharer_title").all<{ sharer: string; sharer_title: string }>().catch(() => ({ results: [] as { sharer: string; sharer_title: string }[] })),
    ]);
    const subs = profs.results.map((r) => r.sub);
    await prefetchMemberFields(env.CENTRAL_SERVICE_SECRET, subs, ["job_title"]).catch(() => undefined);
    const now = Date.now();
    for (const sub of subs) {
      const hit = memo.get(`jtall:${sub}`);
      if (hit && hit.until > now && typeof hit.value === "string") add(hit.value);
    }
    for (const r of lessons.results) add(r.sharer_title);
    return [...count.values()].sort((a, b) => b.n - a.n).map((x) => x.name).slice(0, 30);
  });
}

/** 「你是指 X 嗎？」比對用的正規化：全形半形統一、去空白、小寫（杜杜龍 2026-12-13）。 */
export const nearNorm = (x: string) => x.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

/** 兩個字串是否只差一個字（換一個、多一個或少一個；以字元算，中文一字一格）；完全一樣也算。 */
export function editWithin1(a: string, b: string): boolean {
  const x = [...a];
  const y = [...b];
  if (Math.abs(x.length - y.length) > 1) return false;
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  if (x.length === y.length) return x.slice(i + 1).join("") === y.slice(i + 1).join("");
  return x.length > y.length ? x.slice(i + 1).join("") === y.slice(i).join("") : x.slice(i).join("") === y.slice(i + 1).join("");
}
