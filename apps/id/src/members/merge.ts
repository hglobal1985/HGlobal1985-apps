/**
 * 合併兩個帳號（dropped 併進 kept）和拆回。只有超級管理員可以做。
 * - 兩邊的登入方式都留著、正在登入的不會被登出；公開代碼、名片網址兩邊的都打得開。
 * - 兩邊不一樣的欄位一欄一欄選要留哪一邊；kept 沒有、dropped 有的自動帶過來。
 * - 職務不會因為合併而多出來：dropped 的職務拿掉。
 * - 每一筆動過的都留底（保險箱 merge_rows，30 天）；七天內可以拆回，之後又改過的欄位不動。
 */
import type { MergeField, MergePerson as Small, MergePlan, MergeRow } from "../../../../packages/shared/src/id-api.ts";
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import type { Ctx } from "../env.ts";
import { backAll, cardsChanged, type Logged, type Row, type Who, Work } from "../lib/changes.ts";
import { newUuid } from "../lib/crypto.ts";
import { both, event, note, row, rows, type Stmt, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { KEYS, TABLES } from "../tables.ts";
import { codesWork } from "./codes.ts";
import { codeInput, moveCouple, numbersWork } from "./couples.ts";
import { type FieldBook, fieldBook } from "./fields.ts";
import { hookWork } from "./hooks.ts";
import { isNoName, namesWork, noNameMark } from "./names.ts";
import { type NumberEntry, publicCode } from "./number.ts";
import { loadPeople, mustPerson, type Person } from "./person.ts";
import { type Book, placeBook } from "./place.ts";
import { refresh } from "./undo.ts";
import { numberText, valueOf } from "./view.ts";
export type { MergePlan };

const DAYS = 7;

/** 編號一樣、各自填了不一樣的本名：是夫妻那樣的兩位會員，不是一個人開了兩個帳號（杜杜龍 2026-12-27）。 */
const twoMembers = (x: Person, y: Person): boolean => {
  const [a, b] = [x, y].map((p) => (p.p.registered === 1 ? (p.p.legal_name ?? "").replace(/\s/g, "") : ""));
  return !!a && !!b && a !== b && x.numbers.some((n) => y.numbers.some((m) => publicCode(m) === publicCode(n)));
};
/** 不能這樣合併的原因；null＝可以。 */
function whyNot(me: string | null, kept: Person, dropped: Person): string | null {
  if (kept.p.id === dropped.p.id) return "不能把帳號和自己合併。";
  if (kept.p.state !== "ok" || dropped.p.state !== "ok") return "有一個帳號停用中，請先恢復再合併。";
  if (dropped.p.id === me) return "不能把正在操作的管理員帳號併掉，請改成保留這個帳號。";
  if (kept.mate && dropped.mate) return "兩個帳號都有夫妻綁定：請先解除其中一個的綁定，再合併。";
  if (dropped.mate?.id === kept.p.id) return "這兩位是夫妻，是兩個人，不能合併。";
  // 人名簿的人（還沒註冊）的綁定會跟著搬到留下的帳號（couples.ts moveCouple）
  if (dropped.mate && dropped.p.registered) return "要併掉的帳號有夫妻綁定：請改成保留這個帳號（夫妻關係才會留著），或先解除綁定。";
  if (twoMembers(kept, dropped)) return "兩位的會員編號一樣、本名不一樣：是兩位會員，不能合併。是夫妻的話，請到「夫妻」綁定。";
  if (!kept.p.registered && dropped.p.registered) return "人名簿的人不能當主帳號：請改成保留已經註冊的這個帳號。";
  return null;
}

/** 兩邊不一樣的欄位。keep＝指定保留哪一個；沒指定就保留先註冊的，那個方向不行就換另一個。 */
export async function mergePlan(c: Ctx, a: string, b: string, keep: string | null, me: string | null): Promise<MergePlan> {
  const [x, y] = await twoPeople(c, a, b);
  const older = x.p.registered !== y.p.registered ? (x.p.registered ? x : y) : x.p.created_at <= y.p.created_at ? x : y;
  let [kept, dropped] = (keep ? keep === y.p.id : older === y) ? [y, x] : [x, y];
  if (!keep && whyNot(me, kept, dropped) && !whyNot(me, dropped, kept)) [kept, dropped] = [dropped, kept];
  const [book, f, logins] = await Promise.all([
    placeBook(c), fieldBook(c),
    rows<{ member_id: string; provider: string }>(c.vault, "SELECT member_id, provider FROM identities WHERE member_id IN (?, ?) ORDER BY provider", x.p.id, y.p.id),
  ]);
  const small = (p: Person): Small => ({ id: p.p.id, name: p.p.display, ...noNameMark(isNoName(p.p)), avatar: p.p.avatar, registered: p.p.registered === 1, code: p.code?.code ?? null, since: p.p.created_at, logins: logins.filter((l) => l.member_id === p.p.id).map((l) => l.provider), roles: p.roles.length, couple: p.mate?.display ?? null });
  const notes = [
    ...(dropped.roles.length ? [`${dropped.p.display}的 ${dropped.roles.length} 個職務會拿掉。需要的話，合併後再指派給保留的帳號。`] : []),
    ...(dropped.mate ? [`${dropped.p.display}和${dropped.mate.display}的夫妻綁定會一起搬到留下的帳號，獎銜照夫妻取高的。`] : []),
    ...(Object.keys(dropped.waiting).length ? ["要併掉的帳號有等待中的審核，合併後會取消，請本人用保留的帳號再送一次。"] : []),
  ];
  return { kept: small(kept), dropped: small(dropped), blocked: whyNot(me, kept, dropped), fields: differences(book, f, kept, dropped), notes };
}
/** 每一欄兩邊的字；一樣的、兩邊都沒有的不列。 */
function differences(b: Book, f: FieldBook, kept: Person, dropped: Person): MergeField[] {
  const list: MergeField[] = [];
  const add = (key: string, label: string, k: string | null, d: string | null, locked?: string) => {
    if (d !== null && k !== d) list.push({ key, label, kept: k, dropped: d, pick: k === null && !locked ? "dropped" : "kept", ...(locked ? { locked } : {}) });
  };
  add("avatar", "頭像", kept.p.avatar, dropped.p.avatar);
  add("identity", "身分", kept.p.identity, dropped.p.identity);
  add("member_number", "會員編號（兩邊的都會留，選的排第一）", numbersText(kept.numbers), numbersText(dropped.numbers));
  for (const d of f.list) {
    // 綁定要搬過去時，獎銜照夫妻的規則自己取高的，不用人選
    if (!d.active || (d.key === "rank" && dropped.mate)) continue;
    const text = (x: Person) => (d.key === "legal_name" && x.p.registered === 1 ? x.p.legal_name : valueOf(d, x, b).text);
    add(d.key, d.label, text(kept), text(dropped), d.key === "rank" && kept.mate ? "保留的帳號和配偶共用獎銜，不能用另一邊的" : undefined);
  }
  return list;
}
const numbersText = (l: NumberEntry[]): string | null => (l.length ? l.map(numberText).join("、") : null);

async function twoPeople(c: Ctx, a: string, b: string): Promise<[Person, Person]> {
  const found = await loadPeople(c, [a, b], { secret: true });
  const pick = (id: string) => found.get(id) ?? fail(404, "no_member", "找不到這位會員");
  return [pick(a), pick(b)];
}

type Rows = Record<string, SqlValue>[];
/** 兩張資料庫裡，和這兩個人有關的每一筆（合併時要搬的）。 */
async function readAll(c: Ctx, db: "roster" | "vault", kept: string, dropped: string): Promise<Map<string, Rows>> {
  const list = Object.entries(TABLES[db]).flatMap(([tbl, rule]) =>
    Object.entries(rule.members ?? {}).flatMap(([col, m]) => (m.merge === "stay" || !KEYS[tbl] ? [] : [{ tbl, col, who: dropped }, ...(KEYS[tbl]!.includes(col) ? [{ tbl, col, who: kept }] : [])])),
  );
  const got = await c[db].batch<Rows[number]>(list.map((x) => c[db].prepare(`SELECT * FROM ${x.tbl} WHERE ${x.col} = ?`).bind(x.who)));
  return new Map(list.map((x, i) => [`${x.tbl}.${x.col}.${x.who === kept ? "kept" : "dropped"}`, got[i]!.results]));
}

/** 真的合併。picks＝畫面上選的（沒選的照 mergePlan 的預設）。 */
export async function merge(c: Ctx, keptId: string, droppedId: string, picks: Record<string, unknown>, who: Who): Promise<{ merge: string; members: string[] }> {
  const [kept, dropped] = await twoPeople(c, keptId, droppedId);
  const no = whyNot(who.by, kept, dropped);
  if (no) return fail(409, "cannot_merge", no);
  const [b, f] = await Promise.all([placeBook(c), fieldBook(c)]);
  const diff = differences(b, f, kept, dropped);
  /** 這一欄用 dropped 的嗎。 */
  const take = (key: string): boolean => {
    const d = diff.find((x) => x.key === key);
    return !!d && !d.locked && (picks[key] === "dropped" || (picks[key] !== "kept" && d.pick === "dropped"));
  };
  const [roster, vault] = await Promise.all([readAll(c, "roster", keptId, droppedId), readAll(c, "vault", keptId, droppedId)]);
  const [w, v] = [new Work(c, "merge", who), new Work(c, "merge", who)];
  const fieldOf = (kind: SqlValue) => f.list.find((x) => x.kind === kind)?.key ?? "";
  for (const [work, data, db] of [[w, roster, "roster"], [v, vault, "vault"]] as const) moveTables(work, data, db, { kept, dropped, take, fieldOf });
  await personWork(c, w, v, kept, dropped, take, vault.get("logins.member_id.dropped") ?? []);
  w.settled(`review:${droppedId}`);
  // 把人名簿上的一筆認回自己不算「兩個帳號」：他本來就只有一個，不用打擾他
  if (dropped.p.registered) w.tell(keptId, "merged", { title: "你的兩個帳號合在一起了", body: "以前的登入方式、名片網址都可以繼續用。不是你要的話，請聯絡你的上手或中心的窗口。", link: "/me/settings/account" });
  const id = newUuid(c.now.getTime());
  const [r, s] = [w.parts, v.parts];
  await both(
    c, "merge",
    [...s.work, ...keepRows(c, id, keptId, droppedId, picks, who, [...r.logs.map((x) => ({ ...x, db: "roster" as const })), ...s.logs.map((x) => ({ ...x, db: "vault" as const }))]), st("DELETE FROM codes WHERE member_id = ?", droppedId), st("DELETE FROM oauth_codes WHERE member_id = ?", droppedId)],
    [
      ...r.work,
      // 通知兩邊都已經送去行動大學了，搬過來只是怕剛好有還沒拿走的；拆回時不用還
      st("UPDATE OR IGNORE notices SET member_id = ? WHERE member_id = ?", keptId, droppedId), st("DELETE FROM notices WHERE member_id = ?", droppedId),
      st("DELETE FROM person_parts WHERE member_id = ?", droppedId),
      ...r.derived, ...cardsChanged(c, [keptId], ["legal_name", "member_number", "rank", "education_center", "avatar"], who.app), event(c, "merged", droppedId, keptId),
      ...hookWork(c, [keptId, droppedId], "member.merged", { kept: keptId, dropped: droppedId }), note(c, "merge", keptId, who.by, who.app, { merge: id, dropped: droppedId, name: dropped.p.display }), ...r.last,
    ],
  );
  await pairDone(c, keptId, droppedId, who);
  return { merge: id, members: [keptId, droppedId] };
}
/** 留底：動過的每一筆，合併前、合併後的樣子。 */
const keepRows = (c: Ctx, id: string, kept: string, dropped: string, picks: Record<string, unknown>, who: Who, logs: (Logged & { db: string })[]): Stmt[] => [
  st("INSERT INTO merges (id, kept, dropped, takes_json, at, by_id) VALUES (?, ?, ?, ?, ?, ?)", id, kept, dropped, JSON.stringify(picks), c.at, who.by),
  st(
    "INSERT INTO merge_rows (merge, pos, db, tbl, key_json, old_json, new_json) SELECT ?, x.key, json_extract(x.value, '$.db'), json_extract(x.value, '$.t'), json_extract(x.value, '$.k'), json_extract(x.value, '$.o'), json_extract(x.value, '$.n') FROM json_each(?) x",
    id, JSON.stringify(logs),
  ),
];

type Plan = { kept: Person; dropped: Person; take: (key: string) => boolean; fieldOf: (kind: SqlValue) => string };
/** 照 tables.ts 登記的做法，一張表一張表搬。 */
function moveTables(w: Work, data: Map<string, Rows>, db: "roster" | "vault", p: Plan): void {
  const [kept, dropped] = [p.kept.p.id, p.dropped.p.id];
  for (const [tbl, rule] of Object.entries(TABLES[db]))
    for (const [col, m] of Object.entries(rule.members ?? {})) {
      const mine = data.get(`${tbl}.${col}.dropped`);
      if (!mine?.length) continue;
      const pk = KEYS[tbl]!;
      const keyOf = (x: Rows[number]): Row => Object.fromEntries(pk.map((k) => [k, x[k]!]));
      if (m.merge === "drop") {
        for (const x of mine) w.drop(null, tbl, keyOf(x), without(x, pk));
        continue;
      }
      if (!pk.includes(col)) {
        for (const [patch, list] of patches(w.c, tbl, col, kept, mine)) w.setAll(tbl, pk[0]!, list, patch, () => null);
        continue;
      }
      const has = data.get(`${tbl}.${col}.kept`) ?? [];
      for (const x of mine) {
        w.drop(null, tbl, keyOf(x), without(x, pk));
        // 上手不能是自己或配偶
        if (tbl === "uplines" && (x.target_id === kept || x.target_id === p.kept.mate?.id)) continue;
        const key = { ...keyOf(x), [col]: kept };
        const same = has.find((y) => pk.every((k) => y[k] === (key as Row)[k]));
        if (!same) w.add(null, tbl, key, without(x, pk));
        else if (tbl === "app_members") w.set(null, tbl, key, same, { first_at: least(same.first_at!, x.first_at!), last_at: most(same.last_at!, x.last_at!) });
        else if (p.take(tbl === "uplines" ? p.fieldOf(x.kind!) : String(x.key ?? ""))) w.set(null, tbl, key, same, without(x, pk));
      }
    }
  // 保留的這個人，上手剛好填了被併掉的帳號：拿掉
  if (db === "roster") for (const x of data.get("uplines.member_id.kept") ?? []) if (x.target_id === dropped) w.drop(null, "uplines", { member_id: kept, kind: x.kind! }, without({ ...x, target_id: dropped }, KEYS.uplines!));
}
const without = (x: Rows[number], cols: string[]): Row => Object.fromEntries(Object.entries(x).filter(([k]) => !cols.includes(k)));
const least = (a: SqlValue, b: SqlValue): SqlValue => (String(a) < String(b) ? a : b);
const most = (a: SqlValue, b: SqlValue): SqlValue => (String(a) > String(b) ? a : b);
/** 換成 kept 的；有幾張表要順便改別的欄位。 */
function patches(c: Ctx, tbl: string, col: string, kept: string, list: Rows): [Row, Rows][] {
  const plain = { [col]: kept };
  if (tbl === "person_codes") return [[{ ...plain, now: 0, kind: "old" }, list]];
  if (tbl === "requests") return [[{ ...plain, state: "replaced", decided_at: c.at }, list.filter((x) => x.state === "waiting")], [plain, list.filter((x) => x.state !== "waiting")]];
  // 自己邀請自己、自己的上手是自己：清空
  if (tbl === "persons") return [[{ invited_by: null }, list.filter((x) => x.id === kept)], [plain, list.filter((x) => x.id !== kept)]];
  if (tbl === "uplines" && col === "target_id") return [[plain, list.filter((x) => x.member_id !== kept)]];
  return [[plain, list]];
}

/** 兩個人自己那一筆、編號、獎銜、名字。 */
async function personWork(c: Ctx, w: Work, v: Work, kept: Person, dropped: Person, take: (key: string) => boolean, logins: Rows): Promise<void> {
  const [id, gone] = [kept.p.id, dropped.p.id];
  const d = dropped.p;
  const patch: Row = {};
  const carry = (key: string, more: Row) => take(key) && Object.assign(patch, more);
  carry("legal_name", { [kept.p.registered ? "legal_name" : "name"]: d.registered ? d.legal_name : d.name });
  carry("avatar", { avatar: d.avatar, avatar_key: d.avatar_key, avatar_from: d.avatar_from });
  carry("identity", { identity: d.identity, ...(d.passed ? { passed: 1, passed_by: d.passed_by } : {}) });
  carry("education_system", { system: d.system, system_text: d.system_text });
  carry("education_center", { unit: d.unit, unit_text: d.unit_text, ...(d.passed || !d.registered ? { passed: 1, passed_by: "staff" } : {}) });
  carry("join_date", { since: d.since });
  carry("job_title", { titles_json: d.titles_json });
  carry("country", { country: d.country });
  if (!kept.p.invited_by && d.invited_by && d.invited_by !== id) patch.invited_by = d.invited_by;
  if (!kept.p.setup_at && d.setup_at) patch.setup_at = d.setup_at;
  if (!kept.p.badge_set && d.badge_set) patch.badge_set = d.badge_set;
  if (d.founder) patch.founder = 1;
  if (kept.p.signed_out_before || d.signed_out_before) await keepSignedOut(c, w, kept, dropped, logins, patch);
  const numbers = joined(take("member_number") ? [dropped.numbers, kept.numbers] : [kept.numbers, dropped.numbers]);
  if (numbers.length) patch.number_unknown = 0;
  w.set(id, "persons", { id }, kept.p as unknown as Row, patch);
  w.set(gone, "persons", { id: gone }, dropped.p as unknown as Row, { state: "gone", merged_into: id });
  // 以前併到 dropped 的，直接改指到 kept，不留一長串
  const chained = await rows<{ id: string; merged_into: string }>(c.roster, "SELECT id, merged_into FROM persons WHERE merged_into = ?", gone);
  w.setAll("persons", "id", chained, { merged_into: id }, () => null);
  if (dropped.mate) await moveCouple(w, await placeBook(c), kept, dropped, numbers);
  else {
    numbersWork(w, gone, dropped.dist.id, dropped.numbers, []);
    numbersWork(w, id, kept.dist.id, kept.numbers, numbers);
  }
  if (kept.own.id !== kept.dist.id) numbersWork(w, id, kept.own.id, kept.ownNumbers, joined([kept.ownNumbers, dropped.numbers]));
  if (take("rank") && !kept.mate) w.set(id, "dists", { id: kept.dist.id }, kept.dist, { rank: dropped.p.rank_own ?? dropped.dist.rank });
  for (const [key, value] of dropped.secret) if (take(key)) kept.secret.set(key, value);
  // 以前那個帳號的名字、人名簿的其他寫法，都還找得到人
  const names = await rows<{ norm: string; member_id: string; kind: string; name: string }>(c.roster, "SELECT norm, member_id, kind, name FROM person_names WHERE member_id IN (?, ?) AND kind <> 'couple'", id, gone);
  const has = new Set(names.filter((n) => n.member_id === id).map((n) => n.norm));
  for (const n of names) {
    // 會員的暱稱不拿來找人
    if (n.member_id === id || has.has(n.norm) || (d.registered && n.kind === "name")) continue;
    has.add(n.norm);
    w.add(null, "person_names", { norm: n.norm, member_id: id, kind: d.registered || n.kind === "old" ? "old" : "alias" }, { name: n.name });
  }
  const mate = kept.mate ? [await mustPerson(c, kept.mate.id)] : [];
  // 剛搬過來的綁定，代碼 moveCouple 算過了
  w.derive(...namesWork(kept.p), ...(dropped.mate ? [] : await codesWork(c, [codeInput(numbers, [kept, ...mate])])));
}
const joined = (lists: NumberEntry[][]): NumberEntry[] => [...new Map(lists.flat().map((x) => [publicCode(x), x])).values()].slice(0, 50);

/**
 * 有一邊以前按過「登出全部」：那個時間點只管自己以前的登入，不能拿來管另一邊的。
 * 換成一筆一筆寫「這個登入編號登出了」，再把時間點清掉，兩邊正在用的登入都不會被登出。
 */
async function keepSignedOut(c: Ctx, w: Work, kept: Person, dropped: Person, moved: Rows, patch: Row): Promise<void> {
  const mine = await rows<{ id: string; kind: string; ended_at: string | null }>(c.vault, "SELECT id, kind, ended_at FROM logins WHERE member_id = ? AND ended_at IS NOT NULL", kept.p.id);
  const ended = [...mine, ...(moved as { id: string; kind: string; ended_at: string | null }[]).filter((x) => x.ended_at)].filter((x) => x.kind === "new").map((x) => x.id);
  if (ended.length) w.derive(st("INSERT OR IGNORE INTO signed_out (sid, member_id, at) SELECT value, ?, ? FROM json_each(?)", kept.p.id, c.at, JSON.stringify(ended.slice(-400))));
  patch.signed_out_before = null;
}
const pairDone = (c: Ctx, a: string, b: string, who: Who): Promise<unknown> => c.roster.prepare("DELETE FROM dup_pairs WHERE a IN (?, ?) AND b IN (?, ?)").bind(a, b, a, b).run().catch(() => who);

/** 最近合併過的（30 天）。 */
export async function mergeList(c: Ctx): Promise<MergeRow[]> {
  const list = await rows<{ id: string; kept: string; dropped: string; at: string; by_id: string | null; undone_at: string | null; copy: number }>(c.vault, "SELECT id, kept, dropped, at, by_id, undone_at, EXISTS (SELECT 1 FROM merge_rows r WHERE r.merge = merges.id) AS copy FROM merges WHERE at > ? ORDER BY at DESC LIMIT 100", ago(c, 30));
  const ids = [...new Set(list.flatMap((x) => [x.kept, x.dropped, x.by_id ?? ""]))].filter(Boolean);
  const names = new Map((ids.length ? await rows<{ id: string; display: string }>(c.roster, "SELECT id, display FROM persons WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(ids)) : []).map((p) => [p.id, p.display]));
  return list.map((x) => ({ id: x.id, kept: { id: x.kept, name: names.get(x.kept) ?? "" }, dropped: { id: x.dropped, name: names.get(x.dropped) ?? "" }, at: x.at, by: names.get(x.by_id ?? "") ?? null, undoneAt: x.undone_at, canUndo: !x.undone_at && x.copy === 1 && x.at > ago(c, DAYS) }));
}
const ago = (c: Ctx, days: number): string => new Date(c.now.getTime() - days * 86_400_000).toISOString();

/** 拆回：每一筆退回合併前的樣子（合併以後又改過的不動）。 */
export async function split(c: Ctx, id: string, who: Who): Promise<{ members: string[] }> {
  const m = (await row<{ kept: string; dropped: string; at: string; undone_at: string | null }>(c.vault, "SELECT kept, dropped, at, undone_at FROM merges WHERE id = ?", id)) ?? fail(404, "not_found", "找不到這一次合併");
  if (m.undone_at) return fail(409, "undone", "這一次已經拆回了");
  if (m.at <= ago(c, DAYS) && !who.again) return fail(409, "too_late", `合併超過 ${DAYS} 天，不能拆回了`);
  const logs = await rows<{ db: "roster" | "vault"; tbl: string; row_json: string; old_json: string | null; new_json: string | null }>(c.vault, "SELECT db, tbl, key_json AS row_json, old_json, new_json FROM merge_rows WHERE merge = ? ORDER BY pos DESC", id);
  if (!logs.length) return fail(409, "no_copy", "這一次是搬家前合併的，沒有留底，不能拆回");
  const of = (db: string) => backAll(logs.filter((x) => x.db === db));
  c.news.add("soon");
  await both(
    c, "split",
    [...of("vault"), st("UPDATE merges SET undone_at = ?, undone_by = ? WHERE id = ?", c.at, who.by, id)],
    [
      ...of("roster"),
      event(c, "split", m.dropped, m.kept), note(c, "split", m.kept, who.by, who.app, { merge: id, dropped: m.dropped }),
      ...(who.again ? [] : [m.kept, m.dropped]).map((x) => st("INSERT INTO notices (member_id, type, payload_json, at) VALUES (?, 'merged', ?, ?)", x, JSON.stringify({ title: "你的帳號拆回來了", body: "資料回到合併以前的樣子。", link: "/me/settings/account" }), c.at)), event(c, "notice", m.kept),
    ],
  );
  await refresh(c, [m.kept, m.dropped], who.app, true);
  return { members: [m.kept, m.dropped] };
}
