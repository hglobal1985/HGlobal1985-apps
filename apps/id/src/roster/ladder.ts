/** 獎銜階梯和獎章圖。一百多筆、很少改，記在記憶體一分鐘。 */
import type { D1Database, D1PreparedStatement, D1Result } from "../../../../packages/shared/src/cloud.ts";
import type { Badge, RankStep } from "../../../../packages/shared/src/member.ts";
import type { BadgeLook } from "../../../../packages/shared/src/walk/me.ts";
import { shortRank } from "../members/rank-names.ts";

type RankRow = { code: string; name: string; level: number; active: number };
type SetRow = { id: string; name: string; is_default: number; display: number };
export type BadgeRow = {
  set_id: string; rank: string; image_of: string | null; version: number; width: number; height: number;
  art_left: number; art_top: number; art_right: number; art_bottom: number; plate: number;
  full_left: number; full_top: number; full_right: number; full_bottom: number;
};
export type Ladder = {
  ranks: RankRow[];
  sets: SetRow[];
  /** 沒有自己挑樣式的人用哪一套。 */
  base: string;
  badges: Map<string, BadgeRow>;
  /** 每一套裡最高那張的高度：畫面用它換算，不同獎銜放在一起才不會忽大忽小。 */
  tallest: Map<string, number>;
};

export const ladderQueries = (db: D1Database): D1PreparedStatement[] => [
  db.prepare("SELECT code, name, level, active FROM ranks ORDER BY level, code"),
  db.prepare("SELECT id, name, is_default, display FROM badge_sets ORDER BY pos, id"),
  db.prepare("SELECT set_id, rank, image_of, version, width, height, art_left, art_top, art_right, art_bottom, plate, full_left, full_top, full_right, full_bottom FROM badges ORDER BY set_id, rank"),
];
export function readLadder(r: D1Result<unknown>[]): Ladder {
  const ranks = r[0]!.results as RankRow[];
  const sets = r[1]!.results as SetRow[];
  const badges = new Map<string, BadgeRow>();
  const tallest = new Map<string, number>();
  for (const b of r[2]!.results as BadgeRow[]) {
    badges.set(`${b.set_id} ${b.rank}`, b);
    tallest.set(b.set_id, Math.max(tallest.get(b.set_id) ?? 0, b.height));
  }
  return { ranks, sets, base: (sets.find((s) => s.is_default) ?? sets[0])?.id ?? "", badges, tallest };
}

/** 這個人看到哪一套：自己挑的還在就用，不在就用預設的。 */
export const setOf = (l: Ladder, chosen: string | null | undefined): string => (chosen && l.sets.some((s) => s.id === chosen) ? chosen : l.base);
/** 某一套裡某個獎銜的圖；那一套沒有就用預設那一套的。 */
export const badgeRow = (l: Ladder, set: string, rank: string | null): BadgeRow | null => (rank ? (l.badges.get(`${set} ${rank}`) ?? l.badges.get(`${l.base} ${rank}`) ?? null) : null);
/** 圖換了版本就加一，網址跟著變，手機裡的舊圖才不會一直出現。 */
export const badgeUrl = (issuer: string, b: Pick<BadgeRow, "set_id" | "rank" | "version">): string => `${issuer}/badges/${b.set_id}/${b.rank}.png?v=${b.version}`;

export function badgeOf(issuer: string, l: Ladder, chosen: string | null | undefined, rank: string | null): Badge | null {
  const b = badgeRow(l, setOf(l, chosen), rank);
  if (!b) return null;
  const measured = b.full_left >= 0;
  return {
    url: badgeUrl(issuer, b), width: b.width, height: b.height, top: b.art_top, bottom: b.art_bottom, left: b.art_left, right: b.art_right,
    plate: b.plate > 0 ? b.plate : b.art_right - b.art_left,
    display: l.sets.find((s) => s.id === b.set_id)?.display ?? 48,
    full: measured ? { left: b.full_left, top: b.full_top, right: b.full_right, bottom: b.full_bottom } : { left: b.art_left, top: b.art_top, right: b.art_right, bottom: b.art_bottom },
    ref: l.tallest.get(b.set_id) ?? b.height,
  };
}

export const rankSteps = (issuer: string, l: Ladder): RankStep[] =>
  l.ranks.filter((r) => r.active).map((r) => ({ code: r.code, name: r.name, short: shortRank(r.name), level: r.level, badge: badgeOf(issuer, l, null, r.code) }));
/** 每一套樣式的每一張圖：會員挑「我看到的獎章」時看，挑了別套的人也靠它把看到的圖換掉。 */
export const looksOf = (issuer: string, l: Ladder): BadgeLook[] =>
  l.sets.map((s) => ({
    id: s.id, name: s.name, main: s.id === l.base,
    badges: Object.fromEntries(l.ranks.flatMap((r) => {
      const b = badgeOf(issuer, l, s.id, r.code);
      return b ? [[r.code, b] as const] : [];
    })),
  }));
