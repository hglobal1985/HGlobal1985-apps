/** 把一個人（或一批人）的完整資料一次拿齊：名冊一趟、保險箱一趟。改資料、後台、舊接法都從這裡拿。 */
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import type { MemberKind, Role } from "../../../../packages/shared/src/member.ts";
import type { Ctx } from "../env.ts";
import { inChunks, marks, rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import type { Identity, UplineKind } from "./fields.ts";
import type { NumberEntry } from "./number.ts";

export type PersonRow = {
  id: string; registered: number; state: "ok" | "off" | "gone"; merged_into: string | null; name: string; short: string | null; legal_name: string | null; display: string;
  avatar: string | null; avatar_key: string | null; avatar_from: string | null; country: string | null; identity: Identity | null; passed: number; passed_by: string | null; kind: MemberKind;
  system: string | null; system_text: string | null; unit: string | null; unit_text: string | null; dist: string; rank_own: string | null; badge_set: string | null; titles_json: string; founder: number;
  since: string | null; number_unknown: number; indexable: number; invited_by: string | null; setup_at: string | null; notice_ver: string | null; signed_out_before: string | null; source: string | null; ver: number; created_at: string; updated_at: string;
};
export type DistRow = { id: string; rank: string | null; rank_mode: "shared" | "separate"; first_id: string | null; label: string | null; bound_at: string | null; bound_by: string | null; /** 誰的對外編號是 -1；空的＝沒有人改過，照原本給的。 */ code_first: string | null };
export type UplineRow = { member_id: string; kind: UplineKind; target_id: string | null; text: string | null; norm: string | null; state: "linked" | "text" | "none" | "unknown" | "varies" | "refused"; target_name: string | null; target_label: string | null };
export type RequestRow = { id: string; member_id: string; field: "center" | "rank" | "consumer"; value: string | null; text: string | null; state: string; unit: string | null; app: string | null; created_at: string };
export type Mate = { id: string; registered: number; state: string; display: string; short: string | null; legal_name: string | null; avatar: string | null; dist: string; rank_own: string | null; created_at: string; /** 現在的對外編號（系統配的不算）。 */ code: string | null };
export type Person = {
  p: PersonRow;
  /** 現在用的直銷權（夫妻是共用的那一筆）。 */
  dist: DistRow;
  numbers: NumberEntry[];
  /** 自己原本那一筆：解除夫妻就回到這裡。單身時和 dist 是同一筆。 */
  own: DistRow;
  ownNumbers: NumberEntry[];
  /** 同一筆直銷權的另一位（通常最多一位）。 */
  mate: Mate | null;
  values: Map<string, unknown>;
  shown: Map<string, boolean>;
  uplines: Partial<Record<UplineKind, UplineRow>>;
  waiting: Partial<Record<RequestRow["field"], RequestRow>>;
  roles: Role[];
  /** 現在的公開代碼。 */
  code: { code: string; kind: string } | null;
  /** 只有要的時候才拿。 */
  secret: Map<string, string>;
};

const DIST = "d.id, d.rank, d.rank_mode, d.first_id, d.label, d.bound_at, d.bound_by, d.code_first";
/** 上手寫在一起的名字：對方是夫妻就用「甲&乙」。 */
const byKey = <T>(list: T[], key: (x: T) => string): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
};

/** 一次最多 40 位（有幾句要把編號放兩次，D1 一句最多 100 個參數）。 */
export async function loadPeople(c: Ctx, ids: readonly string[], more: { secret?: boolean } = {}): Promise<Map<string, Person>> {
  const list = await inChunks([...new Set(ids)].filter(Boolean), 40, (part) => loadSome(c, part, !!more.secret));
  return new Map(list.map((x) => [x.p.id, x]));
}
export async function loadPerson(c: Ctx, id: string, more: { secret?: boolean } = {}): Promise<Person | null> {
  return id ? ((await loadPeople(c, [id], more)).get(id) ?? null) : null;
}
/** 一定要有這個人（停用的也可以；刪除、併掉的不行）。 */
export async function mustPerson(c: Ctx, id: unknown, more: { secret?: boolean } = {}): Promise<Person> {
  const x = typeof id === "string" ? await loadPerson(c, id, more) : null;
  return x && x.p.state !== "gone" ? x : fail(404, "no_member", "找不到這位會員");
}

async function loadSome(c: Ctx, ids: string[], secret: boolean): Promise<Person[]> {
  const q = marks(ids.length);
  const ask = (sql: string, ...args: SqlValue[]) => c.roster.prepare(sql).bind(...args);
  const [people, dists, numbers, mates, values, shown, uplines, waiting, roles, codes, hidden] = await Promise.all([
    c.roster.batch<unknown>([
      ask(`SELECT * FROM persons WHERE id IN (${q})`, ...ids),
      ask(`SELECT ${DIST} FROM dists d WHERE d.id IN (SELECT dist FROM persons WHERE id IN (${q})) OR d.id IN (${q})`, ...ids, ...ids),
      ask(`SELECT n.dist, n.country, n.number FROM dist_numbers n WHERE n.dist IN (SELECT dist FROM persons WHERE id IN (${q})) OR n.dist IN (${q}) ORDER BY n.dist, n.pos`, ...ids, ...ids),
      ask(`SELECT id, registered, state, display, short, legal_name, avatar, dist, rank_own, created_at, (SELECT x.code FROM person_codes x WHERE x.member_id = persons.id AND x.now = 1 AND x.kind = 'number') AS code FROM persons WHERE dist IN (SELECT dist FROM persons WHERE id IN (${q})) AND state <> 'gone' ORDER BY id`, ...ids),
      ask(`SELECT member_id, key, value_json FROM field_values WHERE member_id IN (${q})`, ...ids),
      ask(`SELECT member_id, key, shown FROM field_shown WHERE member_id IN (${q})`, ...ids),
      ask(
        `SELECT u.member_id, u.kind, u.target_id, u.text, u.norm, u.state, t.display AS target_name,
           (SELECT n.name FROM person_names n WHERE n.member_id = u.target_id AND n.kind = 'couple' LIMIT 1) AS target_label
         FROM uplines u LEFT JOIN persons t ON t.id = u.target_id WHERE u.member_id IN (${q})`,
        ...ids,
      ),
      ask(`SELECT id, member_id, field, value, text, state, unit, app, created_at FROM requests WHERE member_id IN (${q}) AND state = 'waiting'`, ...ids),
      ask(`SELECT member_id, role, NULLIF(unit, '') AS unit FROM roles WHERE member_id IN (${q}) ORDER BY role, unit`, ...ids),
      ask(`SELECT member_id, code, kind FROM person_codes WHERE member_id IN (${q}) AND now = 1`, ...ids),
    ]),
    secret ? rows<{ member_id: string; key: string; value: string }>(c.vault, `SELECT member_id, key, value FROM private_values WHERE member_id IN (${q})`, ...ids) : Promise.resolve([]),
  ]).then(([r, s]) => [...r.map((x) => x.results), s] as unknown as [PersonRow[], DistRow[], (NumberEntry & { dist: string })[], Mate[], { member_id: string; key: string; value_json: string }[], { member_id: string; key: string; shown: number }[], UplineRow[], RequestRow[], (Role & { member_id: string })[], { member_id: string; code: string; kind: string }[], { member_id: string; key: string; value: string }[]]);
  const dist = new Map(dists.map((d) => [d.id, d]));
  const nums = byKey(numbers, (n) => n.dist);
  const [val, vis, up, ask2, role, priv] = [byKey(values, (x) => x.member_id), byKey(shown, (x) => x.member_id), byKey(uplines, (x) => x.member_id), byKey(waiting, (x) => x.member_id), byKey(roles, (x) => x.member_id), byKey(hidden, (x) => x.member_id)];
  const entries = (id: string): NumberEntry[] => (nums.get(id) ?? []).map(({ country, number }) => ({ country, number }));
  return people.map((p): Person => {
    const now = dist.get(p.dist)!;
    const code = codes.find((x) => x.member_id === p.id);
    return {
      p, dist: now, numbers: entries(p.dist), own: dist.get(p.id) ?? now, ownNumbers: entries(p.id),
      mate: mates.find((m) => m.dist === p.dist && m.id !== p.id) ?? null,
      values: new Map((val.get(p.id) ?? []).map((x) => [x.key, JSON.parse(x.value_json) as unknown])),
      shown: new Map((vis.get(p.id) ?? []).map((x) => [x.key, x.shown === 1])),
      uplines: Object.fromEntries((up.get(p.id) ?? []).map((x) => [x.kind, x])),
      waiting: Object.fromEntries((ask2.get(p.id) ?? []).map((x) => [x.field, x])),
      roles: (role.get(p.id) ?? []).map((r) => ({ role: r.role, unit: r.unit })),
      code: code ? { code: code.code, kind: code.kind } : null,
      secret: new Map((priv.get(p.id) ?? []).map((x) => [x.key, x.value])),
    };
  });
}

/** 這個人現在算數的獎銜（夫妻共用、或各自維持自己的）；沒有是 null。 */
export const rankOf = (x: Person): string | null => {
  const r = x.p.rank_own ?? x.dist.rank;
  return r === "none" ? null : r;
};
export const titlesOf = (x: Person): string[] => JSON.parse(x.p.titles_json) as string[];
