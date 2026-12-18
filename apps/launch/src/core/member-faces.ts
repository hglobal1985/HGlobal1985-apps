import type { D1Database } from "../d1.ts";
import { sharerPhotos } from "./sharers.ts";

/**
 * 全站會員頭像的唯一來源（杜杜龍 2026-12-18 永久指示）：會員有「手動上傳的頭像庫」（綁定的分享者人物照）就優先用它、每秒輪播一張；
 * 沒有才用他登入註冊時的預設頭像（那一張由各畫面原本的資料提供）。
 * 這裡回傳：會員代號 → 人物照網址（只列有人物照的會員）。整份對照表放記憶體 60 秒（人物照剛上傳最晚一分鐘生效）。
 */
let memo: { at: number; map: Map<string, string[]> } | null = null;
export const clearMemberFaces = () => void (memo = null);
export async function memberFaceMap(db: D1Database): Promise<Map<string, string[]>> {
  if (memo && Date.now() - memo.at < 60_000) return memo.map;
  const [links, photos] = await Promise.all([db.prepare("SELECT member_sub, name_key FROM sharer_links WHERE member_sub <> ''").all<{ member_sub: string; name_key: string }>(), sharerPhotos(db)]);
  const map = new Map<string, string[]>();
  for (const l of links.results) {
    const urls = photos.get(l.name_key)?.urls ?? [];
    if (!urls.length) continue;
    map.set(l.member_sub, [...new Set([...(map.get(l.member_sub) ?? []), ...urls])]);
  }
  memo = { at: Date.now(), map };
  return map;
}
/** 一批會員的人物照（沒有人物照的不在結果裡）。 */
export async function memberFaces(db: D1Database, subs: string[]): Promise<Record<string, string[]>> {
  const map = await memberFaceMap(db);
  const out: Record<string, string[]> = {};
  for (const s of subs) {
    const u = map.get(s);
    if (u) out[s] = u;
  }
  return out;
}
