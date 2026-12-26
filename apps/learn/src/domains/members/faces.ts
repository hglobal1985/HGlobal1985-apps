/** 會員中心直接回給畫面的名單（後台的會員清單、邀請的夥伴…）：上過台的人換成他的人物照，和全站其他地方的頭像一樣。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { facesOf } from "../../kernel/faces.ts";
import { uniq } from "../../shared.ts";

type Seen = { id: string; avatar: string | null };
/** 本人的資料頁要看會員中心存的那一張，不換。 */
const OWN = new Set(["me/profile"]);

export async function facesIn<T>(c: Ctx, path: string, body: T): Promise<T> {
  if (OWN.has(path)) return body;
  const { member } = await facesOf(c);
  const hit: Seen[] = [];
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== "object") return;
    if ("id" in x && "avatar" in x && typeof x.id === "string" && member.has(x.id)) hit.push(x as Seen);
    Object.values(x).forEach(walk);
  };
  if (member.size) walk(body);
  if (!hit.length) return body;
  // 名冊窗口給的名片已經換好了；問不到就照會員中心給的，不擋這一頁。
  const cards = await c.roster.cards(uniq(hit.map((x) => x.id))).catch(() => null);
  for (const x of hit) x.avatar = cards?.get(x.id)?.avatar ?? x.avatar;
  return body;
}
