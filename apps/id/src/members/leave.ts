/**
 * 刪除帳號、回來、永久清除（杜杜龍 2026-12-27）。
 * 刪除：馬上登出，名單、搜尋都沒有他；資料先鎖起來（hold.ts，留多久在後台設定，預設不限天數），這段時間用同一個登入方式回來就全部恢復。
 * 永久清除：有設天數而且過了、他自己選了「立刻永久刪除」、或管理員按了，鎖著的整批刪掉。只剩三樣：
 * 一列空殼（編號和名字：以前聊過的對話要看得出是誰）、刪除名單（備份還原以後照著再刪一次）、每一種登入方式的單向記號（auth/marks.ts）。
 */
import { GONE_NAME, KEEP_DAYS, KEEP_GONE_NAME, NO_END } from "../../../../packages/shared/src/member.ts";
import type { GonePerson } from "../../../../packages/shared/src/id-api.ts";
import { endAll } from "../auth/logins.ts";
import { markWork } from "../auth/marks.ts";
import { rememberBack, rememberGone, rememberLeave } from "../backup/store.ts";
import { type Ctx, later } from "../env.ts";
import { cardsChanged, type Who, Work } from "../lib/changes.ts";
import { newUuid } from "../lib/crypto.ts";
import { batch, both, event, note, row, rows, type Stmt, st } from "../lib/db.ts";
import { fail, safeText } from "../lib/errors.ts";
import { codesWork } from "./codes.ts";
import { bindWork, codeInput, pairCodes, setCouple, unbindWork } from "./couples.ts";
import { appsOfHeld, backWork, codesOf, type CoupleNote, coupleOf, dropHeld, filesOf, heldNow, heldOf, holdWork, idsOf } from "./hold.ts";
import { hookTo, hookWork } from "./hooks.ts";
import { namesWork } from "./names.ts";
import { loadPeople, mustPerson, type Person, rankOf } from "./person.ts";
import { higherRank, placeBook } from "./place.ts";
import { settingsOf } from "./settings.ts";
import { BLANK_PERSON, goneWork, isSuperAdmin, keepOneSuper, other } from "./state.ts";

const DAY = 86_400;
/** 空殼的名字最後怎麼辦：留著，或（以後哪一天決定不留）換成「已刪除的會員」。只有這裡和 KEEP_GONE_NAME 決定。 */
const lastName = (id: string): Stmt[] => (KEEP_GONE_NAME ? [] : [st("UPDATE persons SET name = ?, legal_name = NULL, ver = ver + 1 WHERE id = ? AND state = 'gone'", GONE_NAME, id)]);
/** 還在、而且沒有別人先動過：不成立就整批不做。 */
const guard = (sql: string, ...args: string[]): Stmt => st(`SELECT json(CASE WHEN EXISTS (${sql}) THEN '1' ELSE 'changed' END)`, ...args);

/** now＝立刻永久刪除，不留寬限期；until＝還原備份以後照著再刪一次，資料鎖到原本說好的那一刻。 */
export type LeaveHow = { now?: boolean; until?: string };
/** 刪除帳號。until＝什麼時候永久清除（NO_END＝不限天數）；null＝已經清除了。 */
export async function erase(c: Ctx, id: string, who: Who, how: LeaveHow = {}): Promise<{ members: string[]; until: string | null }> {
  const x = who.by === id ? await mustPerson(c, id) : await other(c, id, who);
  if (who.by === id && isSuperAdmin(x)) await keepOneSuper(c, id);
  // 人名簿的人沒有登入過，不會回來，不用鎖
  const days = how.now || who.again || !x.p.registered ? 0 : (await settingsOf(c)).keep_days;
  const until = how.until && how.until > c.at ? how.until : days === KEEP_DAYS.forever ? NO_END : days ? later(c, days * DAY) : null;
  const couple = await uncouple(c, x, who);
  // 以前併進來的空殼一起刪
  const all = [id, ...(await rows<{ id: string }>(c.roster, "SELECT id FROM persons WHERE merged_into = ?", id)).map((p) => p.id)];
  const end = endAll(c, id, "deleted");
  const marks = await markWork(c, id, all, { off: x.p.state === "off", again: !!who.again });
  // 照名單再刪一次的：鎖著的那一份本來就在，不可以用現在的蓋掉
  const held = until && !(who.again && (await heldOf(c, id)).length) ? await heldNow(c, all, couple.note) : [];
  const files = until ? [] : (await rows<{ k: string | null }>(c.roster, "SELECT avatar_key AS k FROM persons WHERE id = ? UNION SELECT icon_key FROM social_links WHERE member_id = ?", id, id)).flatMap((f) => (f.k ? [f.k] : []));
  await both(
    c, "gone",
    [
      ...marks, ...end.vault, ...goneWork("vault", all), ...(held.length ? [dropHeld([id]), ...holdWork(id, held)] : until ? [] : [dropHeld(all)]),
      ...all.map((m) => st("INSERT INTO deletions (id, member_id, state, at, due_at, done_at, by_id, app) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE NOT EXISTS (SELECT 1 FROM deletions WHERE member_id = ?2 AND state IN ('waiting', 'done') AND back_at IS NULL)", newUuid(c.now.getTime()), m, until ? "waiting" : "done", c.at, until ?? c.at, until ? null : c.at, who.by, who.app)),
    ],
    [
      // 舊接法的 App（繳作業…）收到「刪除」會把他的東西整個清掉：等真的清除那一刻才說，回來才接得上。要排在「用過哪款 App」刪掉以前
      ...(until ? [] : hookWork(c, [id], "member.deleted")), ...end.roster,
      ...goneWork("roster", all), st("DELETE FROM persons WHERE merged_into = ?", id), st(`UPDATE persons SET ${BLANK_PERSON} WHERE id = ?`, c.at, id), ...(until ? [] : lastName(id)),
      until ? event(c, "off", id, "leave") : event(c, "deleted", id), note(c, who.by === id ? "me.gone" : "person.gone", id, who.by, who.app),
    ],
  );
  // 刪除名單在檔案桶另外留一份：哪一天從舊備份放回來，照這份再刪一次
  if (c.env.FILES) c.after(until ? rememberLeave(c, all, until) : rememberGone(c, all));
  if (files.length && c.env.FILES) c.after(c.env.FILES.delete(files));
  return { members: couple.note ? [id, couple.note.mate] : [id], until };
}
/** 先解除夫妻：配偶的獎銜、編號回到自己的，配偶會收到通知。回原本是什麼樣子，回來時照著接回去。 */
async function uncouple(c: Ctx, x: Person, who: Who): Promise<{ note: CoupleNote | null }> {
  if (!x.mate) return { note: null };
  const note: CoupleNote = { mate: x.mate.id, dist: { ...x.dist }, rankOwn: x.p.rank_own };
  const w = new Work(c, "me.uncouple", who);
  await unbindWork(w, x, await mustPerson(c, x.mate.id));
  await w.save();
  return { note };
}

/**
 * 他在期限內回來了：鎖著的一筆一筆放回去，和刪除以前一模一樣。沒有鎖著的資料就回 false（已經永久清除，照新會員處理）。
 * 管理員刪掉的人：職務、協助窗口、後台的通行金鑰不恢復，要重新給。刪除以前的登入一樣作廢，停用中的還是停用。
 */
export async function comeBack(c: Ctx, id: string, app: string | null): Promise<boolean> {
  const held = await heldOf(c, id);
  if (!held.length) return false;
  const gone = await row<{ by_id: string | null }>(c.vault, "SELECT by_id FROM deletions WHERE member_id = ? AND state = 'waiting' ORDER BY at DESC LIMIT 1", id);
  const [ids, own] = [idsOf(id, held), gone?.by_id === id];
  const work = await backWork(c, id, held, own);
  await both(
    c, "back",
    [
      guard("SELECT 1 FROM held_rows WHERE member_id = ?", id), ...work.vault, dropHeld([id]), st("UPDATE login_marks SET used_at = ? WHERE member_id = ?", c.at, id),
      st("UPDATE deletions SET state = 'cancelled', back_at = ? WHERE state = 'waiting' AND member_id IN (SELECT value FROM json_each(?))", c.at, JSON.stringify(ids)),
    ],
    [...work.roster, event(c, "on", id, own ? "back" : "bare"), note(c, "member.back", id, null, app, { kept: true, powers: own })],
  );
  // 搜尋用的寫法重算；公開代碼這段時間給了別人（多半是配偶），才重新配一個
  const x = await mustPerson(c, id);
  const lost = !x.code && codesOf(held).length > 0;
  await batch(c.roster, [...namesWork(x.p), ...(lost ? await codesWork(c, [codeInput(x.numbers, [x])]) : []), ...cardsChanged(c, [id], ["member_number", "rank", "legal_name", "education_center", "spouse"], app)]);
  const couple = coupleOf(held);
  if (couple) await rebind(c, id, couple, app).catch((e: unknown) => console.error("原本的夫妻沒有接回去，兩個人維持單身：", safeText((e as Error).message)));
  if (c.env.FILES) c.after(rememberBack(c, ids, true));
  return true;
}
/** 原本的配偶還單身、也還在：接回去，獎銜、簡稱、誰排前面都照原本的（通知配偶一次）。 */
async function rebind(c: Ctx, id: string, was: CoupleNote, app: string | null): Promise<void> {
  const pair = async (): Promise<[Person | undefined, Person | undefined]> => {
    const m = await loadPeople(c, [id, was.mate]);
    return [m.get(id), m.get(was.mate)];
  };
  const book = await placeBook(c);
  let [a, b] = await pair();
  if (!a || !b || a.mate || b.mate || b.p.state !== "ok") return;
  const w = new Work(c, "couple.bind", { by: null, app });
  await bindWork(w, book, a, b, "member", was.dist.first_id ? { first: was.dist.first_id } : {});
  await w.save();
  [a, b] = await pair();
  if (!a || !b || a.mate?.id !== b.p.id) return;
  const more = new Work(c, "couple.set", { by: null, app }, w.batch);
  const rank = higherRank(book, was.dist.rank, rankOf(a));
  if (rank !== a.dist.rank) more.set(id, "dists", { id: a.dist.id }, a.dist, { rank });
  const one = was.dist.code_first && pairCodes(a) ? was.dist.code_first : undefined;
  await setCouple(more, book, a, b, { mode: was.dist.rank_mode, label: was.dist.label ?? undefined, one });
  if (was.dist.rank_mode === "separate" && was.rankOwn) more.set(id, "persons", { id }, a.p, { rank_own: was.rankOwn });
  await more.save();
}

/** 永久清除：鎖著的整批刪掉，這一刻才通知用過的 App。回 false＝他剛好回來了，或已經清除過了。 */
export async function purge(c: Ctx, id: string, who: Who): Promise<boolean> {
  const held = await heldOf(c, id);
  const ids = idsOf(id, held);
  const list = JSON.stringify(ids);
  if (!(await row(c.vault, "SELECT 1 FROM deletions WHERE member_id = ? AND state = 'waiting'", id))) return false;
  await both(
    c, "purge",
    [
      guard("SELECT 1 FROM deletions WHERE member_id = ? AND state = 'waiting'", id), dropHeld([id]),
      st("UPDATE deletions SET state = 'done', due_at = ?1, done_at = ?1 WHERE state = 'waiting' AND member_id IN (SELECT value FROM json_each(?2))", c.at, list),
    ],
    [...hookTo(c, appsOfHeld(held), id, "member.deleted"), ...lastName(id), event(c, "deleted", id), note(c, "person.purge", id, who.by, who.app)],
  );
  if (c.env.FILES) c.after(Promise.all([rememberGone(c, ids), c.env.FILES.delete([...new Set(filesOf(held))])]));
  return true;
}

/** 一次最多清幾位；做超過這麼久就停，剩的明天接著做。 */
const [MOST, SECONDS] = [200, 20];
/** 每天一次：期限到了的，永久清除。有哪一位清不掉，其他人照樣做完，再讓排程記下失敗（最多再試兩次）。 */
export async function purgeDue(c: Ctx): Promise<object> {
  const list = await rows<{ id: string }>(c.vault, "SELECT member_id AS id FROM deletions d WHERE state = 'waiting' AND due_at <= ? AND EXISTS (SELECT 1 FROM held_rows h WHERE h.member_id = d.member_id) ORDER BY due_at LIMIT ?", c.at, MOST);
  const [end, bad] = [Date.now() + SECONDS * 1000, [] as string[]];
  let n = 0;
  for (const x of list) {
    if (Date.now() > end) break;
    await purge(c, x.id, { by: null, app: null }).then((ok) => { if (ok) n++; }, (e: unknown) => bad.push(safeText((e as Error).message)));
  }
  // 跟著刪的空殼（以前併進來的）沒有自己的一份：本人清掉時就一起改了，漏掉的晚一天補
  await batch(c.vault, [st("UPDATE deletions SET state = 'done', done_at = ? WHERE state = 'waiting' AND due_at <= ? AND NOT EXISTS (SELECT 1 FROM held_rows h WHERE h.member_id = deletions.member_id)", c.at, later(c, -DAY))]);
  if (bad.length) throw new Error(`有 ${bad.length} 位沒有清掉：${[...new Set(bad)].join("、").slice(0, 200)}`);
  return { purged: n };
}

/** 後台「已刪除、還沒永久清除」的名單：快到期的在前面，不限天數的照刪除的時間新到舊。 */
export async function leavingList(c: Ctx): Promise<GonePerson[]> {
  const list = await rows<{ id: string; at: string; until: string; by_id: string | null }>(c.vault, "SELECT member_id AS id, at, due_at AS until, by_id FROM deletions WHERE state = 'waiting' ORDER BY due_at, at DESC LIMIT 500");
  const names = new Map((await rows<{ id: string; name: string }>(c.roster, "SELECT p.id, p.display AS name FROM json_each(?) j JOIN persons p ON p.id = j.value AND p.state = 'gone'", JSON.stringify(list.map((x) => x.id)))).map((p) => [p.id, p.name]));
  return list.flatMap((x) => (names.has(x.id) ? [{ id: x.id, name: names.get(x.id)!, at: x.at, until: x.until, self: x.by_id === x.id }] : []));
}
/** 他刪除以前是不是超級管理員：只有超級管理員可以清掉他。 */
export const wasSuper = async (c: Ctx, id: string): Promise<boolean> => (await heldOf(c, id)).some((h) => h.tbl === "roles" && h.list.some((r) => r.role === "super_admin"));
export const mustLeaving = async (c: Ctx, id: string): Promise<void> =>
  void ((await row(c.vault, "SELECT 1 FROM deletions WHERE member_id = ? AND state = 'waiting'", id)) ?? fail(409, "not_waiting", "這位已經永久清除，或他已經回來了"));
