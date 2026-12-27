/** 後台的夫妻名單。 */
import type { CoupleHalf as Half, Couple } from "../../../../packages/shared/src/id-api.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import type { Ctx } from "../env.ts";
import { rows } from "../lib/db.ts";
import { coupleLabel } from "./couples.ts";
import { isNoName, noNameMark } from "./names.ts";
import { placeBook, rankName } from "./place.ts";


export async function couplesList(c: Ctx, q: { recent: boolean; text: string }): Promise<{ list: Couple[] }> {
  const since = q.recent ? new Date(c.now.getTime() - 30 * 86_400_000).toISOString() : "";
  const [b, list] = await Promise.all([
    placeBook(c),
    rows<{ id: string; rank: string | null; rank_mode: "shared" | "separate"; first_id: string | null; label: string | null; bound_at: string; bound_by: Couple["by"]; people: string }>(
      c.roster,
      `SELECT d.id, d.rank, d.rank_mode, d.first_id, d.label, d.bound_at, d.bound_by,
         (SELECT json_group_array(json_object('id', p.id, 'display', p.display, 'short', p.short, 'legal_name', p.legal_name, 'avatar', p.avatar, 'registered', p.registered, 'rank', p.rank_own, 'unit', p.unit, 'code', (SELECT x.code FROM person_codes x WHERE x.member_id = p.id AND x.now = 1 AND x.kind = 'number'))) FROM persons p WHERE p.dist = d.id AND p.state <> 'gone') AS people
       FROM dists d WHERE d.bound_at IS NOT NULL AND d.bound_at > ? ORDER BY d.bound_at DESC LIMIT 1000`,
      since,
    ),
  ]);
  const text = norm(q.text);
  const couples = list.map((d): Couple => {
    const raw = JSON.parse(d.people) as { id: string; display: string; short: string | null; legal_name: string | null; avatar: string | null; registered: number; rank: string | null; unit: string | null; code: string | null }[];
    const people = raw
      .map((p): Half => ({ id: p.id, name: p.display, ...noNameMark(isNoName(p)), display: p.display, short: p.short, avatar: p.avatar, registered: p.registered === 1, code: p.code, rank: rankName(b, d.rank_mode === "separate" ? p.rank : d.rank), center: p.unit ? (b.units.get(p.unit)?.name ?? null) : null }))
      .sort((x, y) => Number(y.id === d.first_id) - Number(x.id === d.first_id) || x.id.localeCompare(y.id));
    return { id: d.id, people, label: raw.length === 2 ? coupleLabel(d, raw[0]!, raw[1]!) : null, custom: d.label, first: d.first_id, mode: d.rank_mode, rank: rankName(b, d.rank), at: d.bound_at, by: d.bound_by };
  });
  return { list: text ? couples.filter((x) => x.people.some((p) => norm(p.name).includes(text)) || norm(x.label ?? "").includes(text)) : couples };
}
