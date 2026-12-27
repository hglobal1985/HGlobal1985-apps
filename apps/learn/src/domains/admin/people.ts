/** 後台找人：給名字或編號的一部分，或直接給會員編號。 */
import type { Card, PersonRow } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";

export const personRow = (x: Card): PersonRow => ({ id: x.id, code: x.code ?? null, name: x.name, ...(x.noName ? { noName: true as const } : {}), avatar: x.avatar, kind: x.kind, rank: x.rank ?? "", rankName: x.rankName ?? "", center: x.center?.name ?? "", since: x.since, registered: x.registered });

/** all=1＝還沒註冊、只在人名簿裡的也要。 */
export async function findPeople(c: Ctx): Promise<{ items: PersonRow[] }> {
  const ids = (c.q("ids") ?? "").split(",").filter(Boolean).slice(0, 50);
  const text = (c.q("q") ?? "").trim().slice(0, 40);
  if (!ids.length && !text) return { items: [] };
  const list = await c.roster.people(ids.length ? { ids } : { text, limit: 30 });
  return { items: list.filter((x) => c.q("all") === "1" || x.registered).map(personRow) };
}
