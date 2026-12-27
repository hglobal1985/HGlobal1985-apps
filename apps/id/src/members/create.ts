/** 開一個新帳號（第一次登入的人）。資料之後由本人在第一頁填。 */
import { NEW_NAME } from "../../../../packages/shared/src/member.ts";
import type { Ctx } from "../env.ts";
import { event, type Stmt, st } from "../lib/db.ts";
import { nameWork, partsWork } from "./names.ts";
import { autoCodeWork } from "./number.ts";

export type NewMember = { id: string; name?: string | null; avatar?: string | null; country: string; app: string | null };
/** 登入方式帶來的名稱：填本名以前先顯示它；沒有給的時候先寫這個。真正的名字由本人在第一頁填。 */
export const NO_NAME = NEW_NAME;

/** 名字：去掉換行和看不見的字，最多 50 個字。 */
export const cleanName = (s: unknown): string => (typeof s === "string" ? [...s.replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim()].slice(0, 50).join("").trim() : "");

export function createWork(c: Ctx, v: NewMember): Stmt[] {
  const name = cleanName(v.name) || NO_NAME;
  return [
    st("INSERT INTO dists (id, created_at, updated_at) VALUES (?, ?, ?)", v.id, c.at, c.at),
    st("INSERT INTO persons (id, registered, name, avatar, avatar_from, country, dist, source, created_at, updated_at) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)", v.id, name, v.avatar ?? null, v.avatar ? "login" : null, v.country, v.id, v.app, c.at, c.at),
    autoCodeWork(c, v.id, v.country),
    nameWork(v.id, "name", name),
    ...partsWork(v.id),
    event(c, "card", v.id),
  ];
}
