/** GET /faces：有兩張以上大頭照的人，每一位的全部照片。前台的頭像照網址找到自己那一組，每秒換一張。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { facesFor, facesOf } from "../../kernel/faces.ts";
import type { Card } from "../../shared.ts";

export async function faceGroups(c: Ctx): Promise<{ list: string[][] }> {
  const f = await facesOf(c);
  // 名冊剛好沒有回答：只少了「自己上傳的那一張」，照片照樣輪流換。
  const cards = await c.roster.cards([...f.member.keys()]).catch(() => new Map<string, Card>());
  const out = new Map<string, string[]>();
  for (const x of f.list) out.set(x.m ?? x.p, facesFor(f, cards.get(x.m ?? x.p) ?? null, x.p));
  return { list: [...out.values()].filter((g) => g.length > 1) };
}
