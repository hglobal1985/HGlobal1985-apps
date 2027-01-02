/** 每天整理：回收桶裡放滿 30 天的真的刪掉、太久以前的觀看紀錄清掉；下載不了的視頻號提醒管理的人。 */
import { DEPOT, iso } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { rows, run, st, write } from "../../kernel/db.ts";
import type { Watch } from "../../kernel/sources.ts";
import { keepTrashed } from "../depot/nas-trash.ts";
import { forgetFiles } from "../depot/versions.ts";
import { dropFiles } from "../media/store.ts";
import { dropForFiles } from "../speech/work.ts";
import { forget } from "../social/forget.ts";
import { AWAY } from "./edit.ts";
import { type Lock, SHUT_NAME, isShut } from "./see.ts";

export const BIN_DAYS = 30;
const SEEN_DAYS = 90;
const DAY = 86_400_000;
const PER = 300;

export type Gone = { id: string; owner_id: string; file_key: string | null; thumb_key: string | null };
/** 真的刪掉這些檔案。分享編號留著（永遠不會再發給別的檔案，舊網址不會打開別人的東西）。 */
export async function erase(b: Base, list: readonly Gone[], by: string): Promise<void> {
  if (!list.length) return;
  const ids = list.map((x) => x.id);
  const depot = await forgetFiles(b, ids);
  await write(b.db, [st(b.db, "DELETE FROM locker_files WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(ids)), ...forget(b, "file", ids), ...depot.list, ...keepTrashed(b, list.map((x) => x.file_key))]);
  await dropForFiles(b, ids);
  // 同一份內容還有別人、別的地方在用的不會動；沒人用的再進一次檔案的回收桶。
  const keys = (hq: boolean) => list.flatMap((x) => ((x.owner_id === DEPOT) === hq ? [x.file_key, x.thumb_key] : []));
  await dropFiles(b, keys(false), "own", by);
  await dropFiles(b, [...keys(true), ...depot.keys], "deleted", by);
}
export async function clean(b: Base & { left?: () => number }): Promise<{ note: string }> {
  const old = iso(b.ms - BIN_DAYS * DAY);
  let n = 0;
  for (let round = 0; round < 10; round++) {
    const list = await rows<Gone>(b.db, `SELECT id, owner_id, file_key, thumb_key FROM locker_files WHERE deleted_at IS NOT NULL AND deleted_at < ? AND deleted_by IS NOT '${AWAY}' ORDER BY deleted_at LIMIT ${PER}`, old);
    await erase(b, list, "");
    n += list.length;
    if (list.length < PER) break;
  }
  const seen = await run(b.events, "DELETE FROM channel_seen WHERE at < ?", iso(b.ms - SEEN_DAYS * DAY)).catch(() => 0);
  return { note: `清掉 ${n} 個檔案、${seen} 筆觀看紀錄` };
}

export const lockerWatches: Watch[] = [
  {
    kind: "sph", group: "error", label: "視頻號沒有下載成影片", desc: "視頻號連結試了三次都沒有下載成影片（維持連結，檔案頁可以按「重新下載」）", link: "/admin/locker", gapH: 12,
    title: (n) => `有 ${n} 個視頻號沒有下載成影片`,
    run: async (b) =>
      (await rows<Lock & { id: string; name: string; grab_note: string }>(b.db, "SELECT id, name, grab_note, owner_id, level, rule_json FROM locker_files WHERE grab = 'fail' AND deleted_at IS NULL AND created_at > ? ORDER BY created_at DESC LIMIT 60", iso(b.ms - 7 * DAY)))
        .map((x) => ({ k: x.id, label: `${isShut(x) ? SHUT_NAME : x.name}：${x.grab_note}`.slice(0, 80) })),
  },
];
