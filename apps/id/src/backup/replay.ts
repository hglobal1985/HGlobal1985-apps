/**
 * 還原以後：把那之後發生過的合併、拆回、刪除、停用、強制登出照樣再做一次，不再通知任何人。
 * 這些紀錄自己（merges、deletions、suspensions、events）還原時只補不換，所以現在的才是對的。
 */
import type { Ctx } from "../env.ts";
import type { Who } from "../lib/changes.ts";
import { batch, both, row, rows, type Stmt, st } from "../lib/db.ts";
import { safeText } from "../lib/errors.ts";
import { merge, split } from "../members/merge.ts";
import { dropHeld } from "../members/hold.ts";
import { comeBack, erase } from "../members/leave.ts";
import { goneWork } from "../members/state.ts";
import { type DbName, KEYS, TABLES } from "../tables.ts";
import { backList, goneList, leaveList, rememberGone } from "./store.ts";

const AGAIN: Who = { by: null, app: null, again: true };

/**
 * back＝會員的資料整個回到那一天了；empty＝放進一個空的資料庫。回幾句給人看的結果。
 * late＝那一份備份以後，永久清除過又回來的人，而且回來以後的資料已經不在了：照樣刪一次，他下次登入會再用記號接回原本的編號。
 */
export async function replay(c: Ctx, since: string, how: { back: boolean; empty: boolean; late: string[] }): Promise<string[]> {
  const out: string[] = [];
  if (how.back) out.push(...(await mergesAgain(c, since)));
  await tidyMerged(c);
  const gone = await goneAgain(c, how.late);
  const back = await backAgain(c);
  if (back) out.push(`${back} 個刪除以後又回來的帳號照樣恢復了`);
  if (gone) out.push(`${gone} 個已經刪除的帳號照樣刪掉了`);
  const off = await offAgain(c, since);
  if (off) out.push(`${off} 個停用或恢復照樣`);
  await signOutAgain(c, since);
  // 版本往上跳一大步：手機裡存的那一份名片才看得出來已經不一樣了；通知的編號也跳過用過的，App 才不會漏看
  await batch(c.roster, [
    ...(how.back ? [st("UPDATE persons SET ver = ver + 1000")] : []),
    ...(how.empty ? [st("INSERT INTO notices (seq, member_id, type, payload_json, at) SELECT COALESCE(MAX(seq), 0) + 100000, '', 'done', '{\"group\":\"\"}', ? FROM notices", c.at)] : []),
  ]);
  return out;
}

/** 那之後合併或拆回過的：現在應該是什麼樣子，就再做一次。 */
async function mergesAgain(c: Ctx, since: string): Promise<string[]> {
  const list = await rows<{ id: string; kept: string; dropped: string; takes_json: string; at: string; by_id: string | null; undone_at: string | null; undone_by: string | null }>(c.vault, "SELECT id, kept, dropped, takes_json, at, by_id, undone_at, undone_by FROM merges WHERE at > ?1 OR undone_at > ?1 ORDER BY at", since);
  const [gone, back] = [new Set(await goneList(c)), await backList(c)];
  let done = 0;
  const bad: string[] = [];
  for (const m of list) {
    const p = await row<{ into: string | null }>(c.roster, "SELECT merged_into AS \"into\" FROM persons WHERE id = ?", m.dropped);
    // 併進來以後本人刪除過、又回來了：那是他以前的資料，不可以再併進現在的帳號
    if (!p || !!p.into === !m.undone_at || (gone.has(m.dropped) && back.get(m.kept)?.all === false)) continue;
    try {
      if (m.undone_at) {
        await batch(c.vault, [st("UPDATE merges SET undone_at = NULL WHERE id = ?", m.id)]);
        await split(c, m.id, AGAIN);
        await batch(c.vault, [st("UPDATE merges SET undone_at = ?, undone_by = ? WHERE id = ?", m.undone_at, m.undone_by, m.id)]);
      } else {
        const r = await merge(c, m.kept, m.dropped, JSON.parse(m.takes_json) as Record<string, unknown>, AGAIN);
        // 新的留底取代舊的；時間照原本的，七天內一樣可以拆回
        await batch(c.vault, [st("DELETE FROM merge_rows WHERE merge = ?", m.id), st("DELETE FROM merges WHERE id = ?", m.id), st("UPDATE merges SET at = ?, by_id = ? WHERE id = ?", m.at, m.by_id, r.merge)]);
      }
      done++;
    } catch (e) {
      bad.push(safeText((e as Error).message));
    }
  }
  return [done ? `${done} 組合併或拆回照樣做好了` : "", bad.length ? `有 ${bad.length} 組合併或拆回沒辦法自動再做（${[...new Set(bad)].join("、").slice(0, 200)}），請到「重複的人」看一下` : ""].filter(Boolean);
}

/** 已經併走的帳號，身上不可以又多出資料：搬得過去的歸給留下的那位，搬不過去的（他已經有了）拿掉。 */
async function tidyMerged(c: Ctx): Promise<void> {
  const list = await rows<{ id: string; to: string }>(c.roster, "SELECT id, merged_into AS \"to\" FROM persons WHERE merged_into IS NOT NULL");
  if (!list.length) return;
  const [ids, pairs] = [JSON.stringify(list.map((x) => x.id)), JSON.stringify(Object.fromEntries(list.map((x) => [x.id, x.to])))];
  const work = (db: DbName): Stmt[] =>
    Object.entries(TABLES[db]).flatMap(([tbl, rule]) =>
      Object.entries(rule.members ?? {}).flatMap(([col, m]) => {
        if (m.merge === "stay") return [];
        const hit = `${col} IN (SELECT value FROM json_each(?))`;
        const moves = m.merge === "move" && KEYS[tbl] && !KEYS[tbl].includes(col);
        return [...(moves ? [st(`UPDATE OR IGNORE ${tbl} SET ${col} = json_extract(?, '$."' || ${col} || '"') WHERE ${hit}`, pairs, ids)] : []), ...(moves && tbl === "persons" ? [] : [st(`DELETE FROM ${tbl} WHERE ${hit}`, ids)])];
      }),
    );
  await both(c, "tidy", work("vault"), [...work("roster"), st("DELETE FROM dist_numbers WHERE dist IN (SELECT value FROM json_each(?))", ids)]);
}

/** 刪除名單上的人：又跑回來的再刪一次；人沒回來、資料回來了的也清掉。還在期限內的，資料照樣鎖著。 */
async function goneAgain(c: Ctx, late: readonly string[]): Promise<number> {
  const [gone, back, leaving] = [[...new Set([...(await goneList(c)), ...late])], await backList(c), await leaveList(c)];
  // 名單沒有寫進檔案桶的（那時候剛好忙），資料庫裡還有
  const more = await rows<{ id: string; until: string }>(c.vault, "SELECT member_id AS id, due_at AS until FROM deletions WHERE state = 'waiting'");
  for (const x of more) if (!leaving.has(x.id) && !back.has(x.id) && !gone.includes(x.id)) leaving.set(x.id, x.until);
  const ids = [...gone, ...leaving.keys()];
  if (!ids.length) return 0;
  const alive = await rows<{ id: string }>(c.roster, "SELECT p.id FROM json_each(?) j JOIN persons p ON p.id = j.value AND p.merged_into IS NULL AND p.state <> 'gone'", JSON.stringify(ids));
  for (const x of alive) await erase(c, x.id, AGAIN, { until: leaving.get(x.id) });
  const list = JSON.stringify(gone);
  await both(c, "gone", [...goneWork("vault", ids), dropHeld(gone), st("UPDATE deletions SET state = 'done', done_at = COALESCE(done_at, ?) WHERE state = 'waiting' AND member_id IN (SELECT value FROM json_each(?))", c.at, list)], goneWork("roster", ids));
  await rememberGone(c, late);
  return alive.length;
}
/** 期限內回來過、備份裡卻還鎖著的人：再恢復一次。現在的資料就是他的，只是鎖著的那一份又跑回來的，拿掉就好。 */
async function backAgain(c: Ctx): Promise<number> {
  const back = [...(await backList(c))].filter(([, x]) => x.all).map(([id]) => id);
  const list = await rows<{ id: string }>(c.vault, "SELECT DISTINCT member_id AS id FROM held_rows WHERE member_id IN (SELECT value FROM json_each(?))", JSON.stringify(back));
  let n = 0;
  for (const { id } of list) {
    const p = await row<{ state: string }>(c.roster, "SELECT state FROM persons WHERE id = ?", id);
    if (p?.state === "gone") n += Number(await comeBack(c, id, null));
    else await batch(c.vault, [dropHeld([id])]);
  }
  return n;
}
/** 停用中的還是停用；那之後恢復的還是恢復。 */
async function offAgain(c: Ctx, since: string): Promise<number> {
  const list = await rows<{ id: string; off: number }>(c.vault, "SELECT member_id AS id, MAX(ended_at IS NULL) AS off FROM suspensions WHERE ended_at IS NULL OR ended_at > ? GROUP BY member_id", since);
  if (!list.length) return 0;
  const [off, on] = [1, 0].map((v) => JSON.stringify(list.filter((x) => x.off === v).map((x) => x.id)));
  const r = await batch(c.roster, [
    st("UPDATE persons SET state = 'off' WHERE state = 'ok' AND id IN (SELECT value FROM json_each(?))", off!),
    st("UPDATE persons SET state = 'ok' WHERE state = 'off' AND id IN (SELECT value FROM json_each(?))", on!),
  ]);
  return r.reduce((a, x) => a + x.meta.changes, 0);
}
/** 按過「登出全部」或被強制登出的時間點。後來合併過帳號的不算：那時候已經改成一台一台記（signed_out），再寫時間點會連另一個帳號的手機一起登出。 */
async function signOutAgain(c: Ctx, since: string): Promise<void> {
  await batch(c.roster, [
    st(
      `UPDATE persons SET signed_out_before = j.at FROM (SELECT member_id, MAX(at) AS at FROM events e WHERE kind = 'signout' AND other IS NULL AND at > ?
         AND NOT EXISTS (SELECT 1 FROM events m WHERE m.kind = 'merged' AND m.other = e.member_id AND m.seq > e.seq) GROUP BY member_id) AS j
       WHERE persons.id = j.member_id AND persons.state <> 'gone' AND (persons.signed_out_before IS NULL OR persons.signed_out_before < j.at)`,
      since,
    ),
  ]);
}
