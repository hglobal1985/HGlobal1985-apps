/**
 * 名冊窗口：每款 App 查會員都問這裡。只查、不改，也只接得到名冊（hg-roster），碰不到電話、生日、信箱、登入鑰匙。
 * POST https://roster/<函式名>，JSON 進出，標頭 x-hg-app 說自己是哪一款 App。格式見 packages/member-kit/src/types.ts。
 * 找不到的人一律不在回答裡（＝暫時不知道），不會說「沒有這個人」；只有 viewer 會明確回 null。
 */
import type { D1Database, D1PreparedStatement, SqlValue } from "../../../../packages/shared/src/cloud.ts";
import { KINDS, ROLE_CODES, type Card, type RoleCode, type Unit } from "../../../../packages/shared/src/member.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import { safeText } from "../lib/safe.ts";
import type { CodeAnswer, RosterEvent, RosterFilter, RosterPage, Team, ViewerAnswer } from "../../../../packages/member-kit/src/types.ts";
import { PLATINUM } from "../members/rank-names.ts";
import { CARD_COLUMNS, CARD_FROM, type CardRow, chiefHere, HAS_RANK, toCard, uplineJoin, uplineName } from "./card.ts";
import { type Ladder, ladderQueries, rankSteps, readLadder } from "./ladder.ts";

export type RosterEnv = { DB: D1Database; ISSUER: string };
const MAX_IDS = 100;
/** 獎銜階梯和 App 開關多久重看一次。 */
const FRESH_MS = 30_000;
const SIGNED_OUT_DAYS = 90;

type Warm = { ladder: Ladder; apps: Map<string, string>; until: number };
const warm = new WeakMap<D1Database, Warm>();

type Ctx = { db: D1Database; issuer: string; at: string; ladder: Ladder };
type Fn = (c: Ctx, b: Record<string, unknown>) => Promise<unknown>;

const cardsSql = (n: number) => `SELECT ${CARD_COLUMNS} FROM ${CARD_FROM} WHERE p.id IN (${Array(n).fill("?").join(",")})`;
const ids = (v: unknown, max = MAX_IDS): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 100))].slice(0, max) : []);
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 50) : []);
const whole = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);
/** 「示範」→ 從「示範」開始、到「示範」後面能接的最後一個字為止。 */
const range = (text: string): [string, string] => [text, `${text}\u{10FFFF}`];
const PART = "p.id IN (SELECT t.member_id FROM person_parts t WHERE t.part >= ? AND t.part < ?)";

/**
 * 併到別的帳號的人，回的是併過去的那個帳號：App 還沒處理到合併的那幾分鐘，才不會把他當成「帳號不見了」而登出。
 */
const viewer: Fn = (c, b) => viewerAnswer(c.db, c.issuer, c.ladder, String(b.id ?? ""), c.at);
/** 會員中心剛寫完資料時也用這個回答 App（session/redeem、session/check）。 */
export async function viewerAnswer(db: D1Database, issuer: string, ladder: Ladder, id: string, at: string): Promise<ViewerAnswer | null> {
  const since = new Date(Date.parse(at) - SIGNED_OUT_DAYS * 86_400_000).toISOString();
  const now = "(SELECT COALESCE(merged_into, id) FROM persons WHERE id = ?)";
  const [card, me, waiting, out] = await db.batch<unknown>([
    db.prepare(`SELECT ${CARD_COLUMNS} FROM ${CARD_FROM} WHERE p.id = ${now}`).bind(id),
    db.prepare(`SELECT registered, setup_at, signed_out_before, badge_set, EXISTS (SELECT 1 FROM helpers h WHERE h.member_id = persons.id) AS helper FROM persons WHERE id = ${now}`).bind(id),
    db.prepare(`SELECT field FROM requests WHERE member_id = ${now} AND state = 'waiting' ORDER BY field`).bind(id),
    db.prepare(`SELECT sid FROM signed_out WHERE member_id = ${now} AND at > ? ORDER BY at DESC LIMIT 500`).bind(id, since),
  ]);
  const row = card!.results[0] as CardRow | undefined;
  const p = me!.results[0] as { registered: number; setup_at: string | null; signed_out_before: string | null; badge_set: string | null; helper: number } | undefined;
  if (!row || !p || p.registered !== 1) return null;
  return {
    card: toCard(issuer, ladder, row), needsSetup: !p.setup_at, waiting: (waiting!.results as { field: string }[]).map((x) => x.field), badgeSet: p.badge_set, ...(p.helper ? { helper: true as const } : {}),
    signedOutBefore: p.signed_out_before, signedOut: (out!.results as { sid: string }[]).map((x) => x.sid), at,
  };
}

async function cardsOf(c: Ctx, sql: D1PreparedStatement): Promise<Card[]> {
  return (await sql.all<CardRow>()).results.map((x) => toCard(c.issuer, c.ladder, x));
}
const cards: Fn = async (c, b) => {
  const list = ids(b.ids);
  return { cards: list.length ? await cardsOf(c, c.db.prepare(cardsSql(list.length)).bind(...list)) : [], at: c.at };
};
const people: Fn = async (c, b) => {
  if (Array.isArray(b.ids)) return cards(c, b);
  const text = norm(typeof b.text === "string" ? b.text : "").slice(0, 40);
  if (!text) return { cards: [], at: c.at };
  const limit = Math.min(MAX_IDS, Math.max(1, whole(b.limit) ?? 30));
  return { cards: await cardsOf(c, c.db.prepare(`SELECT ${CARD_COLUMNS} FROM ${CARD_FROM} WHERE ${PART} AND p.state <> 'gone' ORDER BY p.registered DESC, p.id LIMIT ?`).bind(...range(text), limit)), at: c.at };
};

/** 把條件變成 SQL。條件互相都要成立；同一種條件裡有好幾個就任一個符合。 */
function where(f: RosterFilter & { minRank?: string }, l: Ladder): { sql: string; args: SqlValue[] } {
  const sql: string[] = ["p.state = 'ok'", f.unregistered ? "p.registered IN (0, 1)" : "p.registered = 1"];
  const args: SqlValue[] = [];
  const oneOf = (col: string, list: string[]) => {
    sql.push(list.length ? `${col} IN (${list.map(() => "?").join(",")})` : "0");
    args.push(...list);
  };
  if (f.kinds) oneOf("p.kind", texts(f.kinds).filter((k) => (KINDS as readonly string[]).includes(k)));
  const min = f.minRank ? (l.ranks.find((r) => r.code === f.minRank)?.level ?? null) : whole(f.minLevel);
  if (min !== null && min > 0) (sql.push("r.level >= ?"), args.push(min));
  const max = whole(f.maxLevel);
  if (max !== null) (sql.push("COALESCE(r.level, 0) <= ?"), args.push(max));
  if (f.units) (sql.push(HAS_RANK), oneOf("p.unit", texts(f.units)));
  if (f.roles) {
    const roles = texts(f.roles).filter((r) => (ROLE_CODES as readonly string[]).includes(r));
    sql.push(roles.length ? `p.id IN (SELECT x.member_id FROM roles x WHERE x.role IN (${roles.map(() => "?").join(",")}))` : "0");
    args.push(...roles);
  }
  const text = norm(f.text).slice(0, 40);
  if (text) (sql.push(PART), args.push(...range(text)));
  return { sql: sql.join(" AND "), args };
}
const filter: Fn = async (c, b): Promise<RosterPage> => {
  const f = b as RosterFilter & { minRank?: string };
  const limit = Math.min(500, Math.max(1, whole(f.limit) ?? 100));
  const w = where(f, c.ladder);
  const after = typeof f.after === "string" ? f.after : "";
  const list = c.db.prepare(`SELECT ${CARD_COLUMNS} FROM ${CARD_FROM} WHERE ${w.sql} AND p.id > ? ORDER BY p.id LIMIT ?`).bind(...w.args, after, limit + 1);
  // 總數只在第一頁算一次：翻頁時不用重數
  const asked = after ? [list] : [list, c.db.prepare(`SELECT COUNT(*) AS n FROM ${CARD_FROM} WHERE ${w.sql}`).bind(...w.args)];
  const [rows, total] = await c.db.batch<unknown>(asked);
  const got = rows!.results as CardRow[];
  const page = got.slice(0, limit);
  return { cards: page.map((x) => toCard(c.issuer, c.ladder, x)), next: got.length > limit ? (page.at(-1)?.id ?? null) : null, total: total ? ((total.results[0] as { n: number }).n ?? 0) : null, at: c.at };
};

const units: Fn = async (c) => {
  const r = await c.db.prepare("SELECT id, kind, name, parent, pos, active, merged_into AS into_id FROM units ORDER BY pos, id").all<Omit<Unit, "active" | "was"> & { active: number; into_id: string | null }>();
  return {
    units: r.results.flatMap(({ into_id, ...u }) => {
      const was = r.results.filter((x) => x.into_id === u.id).map((x) => x.id);
      return into_id ? [] : [{ ...u, active: u.active === 1, ...(was.length ? { was } : {}) }];
    }),
    at: c.at,
  };
};
const ranks: Fn = async (c) => ({ ranks: rankSteps(c.issuer, c.ladder), at: c.at });

/** 上手和帶人的關係。夫妻算同一組：帶的是先生或太太都一樣。推薦人不算團隊；自己還沒通過審核時，填的上手也還不算。 */
const TEAM_KINDS = "('platinum', 'diamond', 'crown', 'meeting')";
const LIVE = "u.state IN ('linked', 'text')";
// 下面用 CROSS JOIN＝照寫的順序查：先找「填他的人」再看那個人。讓資料庫自己排，它會先把全部會員看過一遍，會員多十倍就多讀一百倍。
const team: Fn = async (c, b): Promise<Team> => {
  const id = String(b.id ?? "");
  const [me, up, down, all, meeting, group] = await c.db.batch<unknown>([
    c.db.prepare("SELECT MAX(r.level) AS level FROM persons a JOIN persons p ON p.dist = a.dist JOIN dists d ON d.id = p.dist LEFT JOIN ranks r ON r.code = COALESCE(p.rank_own, d.rank) WHERE a.id = ?").bind(id),
    c.db
      .prepare(
        `WITH RECURSIVE up(id, step) AS (
           SELECT p.id, 0 FROM persons a JOIN persons p ON p.dist = a.dist WHERE a.id = ? AND a.passed = 1
           UNION SELECT u.target_id, up.step + 1 FROM up JOIN uplines u ON u.member_id = up.id WHERE u.kind IN ('platinum', 'diamond', 'crown') AND u.target_id IS NOT NULL AND ${LIVE} AND up.step < 8)
         SELECT up.id AS id, MIN(up.step) AS step, COALESCE(r.level, 0) AS level FROM up JOIN persons p ON p.id = up.id AND p.state <> 'gone' LEFT JOIN dists d ON d.id = p.dist LEFT JOIN ranks r ON r.code = COALESCE(p.rank_own, d.rank)
         WHERE up.id NOT IN (SELECT s.id FROM persons a JOIN persons s ON s.dist = a.dist WHERE a.id = ?) GROUP BY up.id ORDER BY step, level, up.id`,
      )
      .bind(id, id),
    c.db.prepare(`SELECT DISTINCT u.member_id AS id FROM persons a CROSS JOIN persons s ON s.dist = a.dist CROSS JOIN uplines u ON u.target_id = s.id CROSS JOIN persons m ON m.id = u.member_id WHERE a.id = ? AND u.kind IN ${TEAM_KINDS} AND ${LIVE} AND m.passed = 1 AND m.state = 'ok' AND m.dist <> a.dist ORDER BY u.member_id`).bind(id),
    c.db
      .prepare(
        `WITH RECURSIVE t(id) AS (
           SELECT p.id FROM persons a JOIN persons p ON p.dist = a.dist WHERE a.id = ?
           UNION SELECT u.member_id FROM t CROSS JOIN uplines u ON u.target_id = t.id CROSS JOIN persons m ON m.id = u.member_id WHERE u.kind IN ${TEAM_KINDS} AND ${LIVE} AND m.passed = 1 AND m.state = 'ok')
         SELECT t.id AS id FROM t WHERE t.id NOT IN (SELECT s.id FROM persons a JOIN persons s ON s.dist = a.dist WHERE a.id = ?) ORDER BY t.id`,
      )
      .bind(id, id),
    c.db.prepare(`SELECT u.target_id AS id FROM persons a JOIN uplines u ON u.member_id = a.id AND u.kind = 'meeting' AND ${LIVE} JOIN persons t ON t.id = u.target_id AND t.state = 'ok' WHERE a.id = ? AND a.passed = 1`).bind(id),
    c.db.prepare(GROUP).bind(id, id, id, id),
  ]);
  const list = (r: { results: unknown[] } | undefined) => (r!.results as { id: string }[]).map((x) => x.id);
  // 本人或配偶白金以上，才看得到自己帶的人（舊會員中心就是這樣）
  const need = c.ladder.ranks.find((r) => r.code === PLATINUM)?.level ?? 0;
  const leads = ((me!.results[0] as { level: number | null } | undefined)?.level ?? 0) >= need;
  return { up: list(up), down: leads ? list(down) : [], all: leads ? list(all) : [], meeting: list(meeting)[0] ?? null, group: list(group), at: c.at };
};
/**
 * 同一個會後會小組：填同一位上線的人，加上那一位（夫妻一起算）。自己就是別人的上線時，填自己的人也算。
 * 上線還沒有帳號、認不出是誰的，填一樣名字的人算同一組。不含自己；還沒通過審核的不算。
 */
const GROUP = `WITH head(id, boss) AS (
    SELECT s.id, 1 FROM persons a JOIN uplines u ON u.member_id = a.id AND u.kind = 'meeting' AND ${LIVE} JOIN persons t ON t.id = u.target_id JOIN persons s ON s.dist = t.dist WHERE a.id = ? AND a.passed = 1
    UNION SELECT s.id, 0 FROM persons a JOIN persons s ON s.dist = a.dist WHERE a.id = ?),
  found(id) AS (
    SELECT id FROM head WHERE boss = 1 OR EXISTS (SELECT 1 FROM head h CROSS JOIN uplines u ON u.target_id = h.id AND u.kind = 'meeting' AND ${LIVE} WHERE h.boss = 0)
    UNION SELECT u.member_id FROM head h CROSS JOIN uplines u ON u.target_id = h.id AND u.kind = 'meeting' AND ${LIVE}
    UNION SELECT u.member_id FROM persons a JOIN uplines m ON m.member_id = a.id AND m.kind = 'meeting' AND m.state = 'text' AND m.target_id IS NULL
      CROSS JOIN uplines u ON u.norm = m.norm AND u.state = 'text' AND u.kind = 'meeting' AND u.target_id IS NULL WHERE a.id = ? AND a.passed = 1)
  SELECT p.id FROM found f CROSS JOIN persons p ON p.id = f.id WHERE p.state = 'ok' AND p.registered = 1 AND p.passed = 1 AND p.id <> ? ORDER BY p.id`;

/** 一次查很多人的上手白金、上手鑽石（名單匯出用），回的是名字。只能給後台和審核的人看：哪些人能看由 App 把關，查了不留紀錄。 */
const LINES = 200;
const lines: Fn = async (c, b) => {
  const r = await c.db
    .prepare(`SELECT p.id, ${uplineName("1")} AS platinum, ${uplineName("2")} AS diamond FROM json_each(?) j CROSS JOIN persons p ON p.id = j.value ${uplineJoin("1", "platinum")} ${uplineJoin("2", "diamond")} WHERE p.state <> 'gone'`)
    .bind(JSON.stringify(ids(b.members, LINES)))
    .all<{ id: string; platinum: string | null; diamond: string | null }>();
  return { lines: Object.fromEntries(r.results.map((x) => [x.id, { platinum: x.platinum, diamond: x.diamond }])), at: c.at };
};

const roles: Fn = async (c, b) => {
  const role = typeof b.role === "string" ? b.role : null;
  const unit = typeof b.unit === "string" ? b.unit : null;
  const r = await c.db
    .prepare(`SELECT x.member_id AS member, x.role, NULLIF(x.unit, '') AS unit FROM roles x CROSS JOIN persons p ON p.id = x.member_id WHERE p.state = 'ok' AND ${chiefHere("x")} AND x.role IN (${role ? "?" : ROLE_CODES.map((k) => `'${k}'`).join(",")})${unit ? " AND x.unit = ?" : ""} ORDER BY x.role, x.unit, x.member_id`)
    .bind(...(role ? [role] : []), ...(unit ? [unit] : []))
    .all<{ member: string; role: RoleCode; unit: string | null }>();
  return { roles: r.results, at: c.at };
};
/**
 * 公開代碼（個人頁網址 /TW1234567）是誰的；以前用過的代碼也認得。
 * 夫妻共用同一個會員編號：不帶尾巴的回兩位，-1、-2 各是其中一位（照會員編號由小到大，永遠不變；
 * 解除以後再和別人綁，新的那一位往後排 -3，不會用到前一位的）。
 * code＝這個代碼換過了，網址要改成這一個；現在用的就是它時是 null。
 */
const code: Fn = async (c, b): Promise<CodeAnswer> => {
  const none = { members: [], code: null };
  const m = /^([A-Z]{2}\d{3,20})(-[1-9])?$/.exec(String(b.code ?? "").trim().toUpperCase());
  if (!m) return none;
  const [asked, base, tail] = [m[0], m[1]!, m[2]];
  // 這個代碼的主人，連同和他共用直銷權的配偶；shared＝這個編號是夫妻共用過的
  const find = async (x: string) =>
    (
      await c.db
        .prepare(
          `SELECT p.id, p.id = x.member_id AS own, (SELECT n.code FROM person_codes n WHERE n.member_id = p.id AND n.now = 1 LIMIT 1) AS now,
             EXISTS (SELECT 1 FROM person_codes s WHERE s.code = x.code || '-2') AS shared, d.code_first IS NOT NULL AS swapped
           FROM person_codes x JOIN persons a ON a.id = x.member_id JOIN persons p ON p.dist = a.dist AND p.state = 'ok' AND p.registered = 1 JOIN dists d ON d.id = p.dist WHERE x.code = ? ORDER BY p.id`,
        )
        .bind(x)
        .all<{ id: string; own: number; now: string | null; shared: number; swapped: number }>()
    ).results;
  const both = await find(asked);
  // 有登記的 -1、-2 就是那一位；沒登記過（剛綁成夫妻）照順序數
  const own = both.find((x) => x.own) ?? (tail ? (await find(base))[Number(tail[1]) - 1] : undefined);
  const plain = (x: string | null | undefined) => x?.replace(/-[1-9]$/, "") ?? null;
  const pair = !tail && both.length > 1 && !!both[0]!.shared && both.every((x) => plain(x.now) === plain(both[0]!.now));
  const list = pair ? both : own ? [own] : [];
  if (!list.length) return none;
  const now = pair ? plain(both[0]!.now) : list[0]!.now;
  const mate = tail && list[0]!.swapped ? both.find((x) => x.id !== list[0]!.id)?.id : undefined;
  return { members: list.map((x) => x.id), code: now && now !== asked ? now : null, ...(mate ? { mate } : {}) };
};
const events: Fn = async (c, b) => {
  const limit = Math.min(1000, Math.max(1, whole(b.limit) ?? 200));
  const r = await c.db.prepare("SELECT seq, kind, member_id AS member, other, at FROM events WHERE seq > ? ORDER BY seq LIMIT ?").bind(whole(b.after) ?? 0, limit).all<RosterEvent>();
  return { events: r.results, at: c.at };
};

const FUNCTIONS: Record<string, Fn> = { viewer, cards, people, filter, units, ranks, team, lines, roles, code, events };

const no = (status: number, code: string, message: string): Response => Response.json({ error: { code, message } }, { status });

/** 獎銜階梯和「哪些 App 開著」：半分鐘看一次就好，停用一款 App 最慢半分鐘就擋住。 */
export async function warmUp(db: D1Database): Promise<Warm> {
  const had = warm.get(db);
  if (had && had.until > Date.now()) return had;
  const r = await db.batch<unknown>([...ladderQueries(db), db.prepare("SELECT id, state FROM apps ORDER BY id")]);
  const w: Warm = { ladder: readLadder(r), apps: new Map((r[3]!.results as { id: string; state: string }[]).map((a) => [a.id, a.state])), until: Date.now() + FRESH_MS };
  warm.set(db, w);
  return w;
}
/** 測試用：忘掉記著的階梯和 App 開關。 */
export const forget = (db: D1Database): void => void warm.delete(db);

export async function rosterFetch(req: Request, env: RosterEnv): Promise<Response> {
  const name = new URL(req.url).pathname.slice(1);
  const fn = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : null;
  if (!fn || req.method !== "POST") return no(404, "not_found", "名冊窗口沒有這個功能");
  try {
    const w = await warmUp(env.DB);
    const state = w.apps.get(req.headers.get("x-hg-app") ?? "");
    if (!state) return no(403, "unknown_app", "這款 App 還沒有在會員中心登記");
    if (state === "off") return no(403, "app_off", "這款 App 已經停用");
    const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return Response.json(await fn({ db: env.DB, issuer: env.ISSUER, at: new Date().toISOString(), ladder: w.ladder }, body));
  } catch (e) {
    // 只記發生什麼事，不記是誰
    console.error("名冊窗口出錯：", safeText((e as Error).message));
    return no(503, "roster_down", "名冊暫時沒有回答");
  }
}
