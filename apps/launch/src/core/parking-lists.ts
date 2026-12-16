/**
 * 停車場清單（杜杜龍 2026-12-16）：附近好幾個中心（例如台北民權西路一帶）共用同一批停車場。
 * 清單只存「名稱｜網址」；中心選了清單，停車資訊＝清單的每一筆＋這個中心自己填的步行分鐘（「名稱｜網址｜分鐘」）。
 * 清單改了，用它的中心自動更新名稱與網址，原本填的分鐘依名稱（或網址）對回去保留。規則見 docs/rules/center-page.md。
 */
import type { D1Database } from "../d1.ts";

/** centers＝使用中的中心名稱（中心標籤，和畫面上傳的 center 參數同一種）。 */
export type ParkingList = { id: string; name: string; entries: string[]; centers: string[] };
export const PARKING_LIST_MAX = 10;

/** 一行停車資訊 → 名稱、網址、步行分鐘（和前端 splitWalk／toRow 同一套格式）。 */
export function splitParking(line: string): { name: string; url: string; walk: string } {
  const parts = line.split("｜");
  let walk = "";
  if (parts.length >= 2 && /^\d{1,2}$/.test((parts.at(-1) ?? "").trim())) walk = (parts.pop() ?? "").trim();
  const a = (parts[0] ?? "").trim();
  const rest = parts.slice(1).join("｜").trim();
  if (!rest && /^https?:\/\//i.test(a)) return { name: "", url: a, walk };
  return { name: a, url: rest, walk };
}
export function joinParking(p: { name: string; url: string; walk: string }): string {
  const base = p.name && p.url ? `${p.name}｜${p.url}` : p.name || p.url;
  if (!base || !p.walk) return base;
  return p.url ? `${base}｜${p.walk}` : `${base}｜｜${p.walk}`;
}
/** 清單內容套到中心：名稱與網址用清單的，步行分鐘照中心原本的（依名稱，再依網址對回去）。 */
export function applyList(entries: string[], current: string): string {
  const old = current.split("\n").map((x) => x.trim()).filter(Boolean).map(splitParking);
  return entries
    .map((e) => {
      const p = splitParking(e);
      const hit = old.find((o) => o.name && o.name === p.name) ?? old.find((o) => o.url && o.url === p.url);
      return joinParking({ name: p.name, url: p.url, walk: hit?.walk ?? "" });
    })
    .filter(Boolean)
    .join("\n");
}
/** 清理一筆清單項目：只留「名稱｜網址」，網址只收 https。 */
export function cleanEntry(v: unknown): string {
  if (typeof v === "string") v = splitParking(v);
  const o = (v ?? {}) as { name?: unknown; url?: unknown };
  const name = (typeof o.name === "string" ? o.name : "").replace(/[｜\n]/g, " ").trim().slice(0, 60);
  const url0 = (typeof o.url === "string" ? o.url : "").trim().slice(0, 300);
  const url = /^https:\/\/\S+$/i.test(url0) ? url0 : "";
  return joinParking({ name, url, walk: "" });
}

export async function parkingLists(db: D1Database): Promise<ParkingList[]> {
  const [lists, used] = await Promise.all([
    db.prepare("SELECT id, name, entries FROM parking_lists ORDER BY sort, name").all<{ id: string; name: string; entries: string }>(),
    db.prepare("SELECT center_label, parking_list FROM center_info WHERE parking_list <> ''").all<{ center_label: string; parking_list: string }>(),
  ]);
  return lists.results.map((l) => ({ id: l.id, name: l.name, entries: l.entries.split("\n").filter(Boolean), centers: used.results.filter((u) => u.parking_list === l.id).map((u) => u.center_label) }));
}
