/** 把一張卡新的樣子寫進資料庫：只寫有變的，做成一批（要嘛全部成功、要嘛全部沒改）。這裡不檢查權限。 */
import { type BlockDoc, type CourseFields, type Edits, FULL, type LessonDoc, type SqlValue, type StudioDoc, describe, diff, groupsOf, iso, isStudioId, mustEnroll, same, twDay } from "../../shared.ts";
import { auditBy } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, st } from "../../kernel/db.ts";
import { newId } from "../../kernel/http.ts";
import { bump } from "../../kernel/versions.ts";
import type { Catalog } from "../catalog/types.ts";
import { keepFiles } from "../media/store.ts";
import { deleteAll, insertAll, updateAll } from "./bulk.ts";
import { type Derived, type Places, type Sys, placesOf } from "./derive.ts";
import type { Loaded } from "./load.ts";
import { audioKey } from "./proof.ts";
import { shortsStmt } from "./shorts.ts";
import type { UrlPlan } from "./urls.ts";

type Row = Record<string, SqlValue | boolean>;
const courseRow = (c: CourseFields, url: Pick<UrlPlan, "urlName" | "matUrl">): Row => ({
  kind: c.kind, head: c.head, status: c.status, title: c.title, about: c.about, cats_json: JSON.stringify(c.cats), series_id: c.series || null, series_hidden: c.seriesHidden, inherit: c.inherit, list_type: c.listType,
  scope: c.scope, min_rank: c.minRank, president_ok: c.presidentOk, invite_only: c.inviteOnly, enroll_on: c.enrollOn, code_on: c.codeOn, invite_code: c.inviteCode, price_twd: c.price, price_tba: c.priceTba, early_price_twd: c.early?.price ?? null, early_until: c.early?.until ?? null, diamond_free: c.diamondFree, pay_note: c.payNote,
  starts_on: c.starts, ends_on: c.ends, location: c.location, no_location: c.noLocation, online: c.online, guidance_unit: c.guidance, chapter_covers: c.chapterCovers, block_photos: c.blockPhotos, show_dates: c.showDates, sheet_strip: c.sheetStrip, tint: c.tint, in_depot: c.inDepot, own_files: c.ownFiles, look_who: c.look, download_who: c.download, download_enrolled: c.downloadEnrolled,
  edm_key: c.edm, cover_key: c.cover, posters_json: JSON.stringify(c.posters), cover_rect_json: c.rect && JSON.stringify(c.rect), edm_view_y: c.viewY, url_name: url.urlName, mat_url: url.matUrl,
});
const blockRow = (b: BlockDoc, course: string, pos: number): Row => ({ id: b.id, course_id: course, title: b.title, pos, in_sheet: b.inSheet, cats_json: JSON.stringify(b.cats), link_block_id: b.link, cover_key: b.cover, poster_key: b.poster });
type Place = { pos: number; block: string | null; full: boolean };
const lessonRow = (l: LessonDoc, course: string, at: Place): Row => ({
  id: l.id, course_id: course, block_id: at.block, pos: at.pos, title: l.title, play_id: l.sys!.play, media_id: l.media, start_sec: l.start, end_sec: l.end, minutes: l.minutes, happened_on: l.on, is_full: at.full, full_mark: l.fullMark, as_file: l.asFile, save_who: l.save, is_lead: l.isLead, is_topic: l.isTopic, is_summary: l.isSummary,
  is_short: l.short ?? l.sys!.short, short_manual: l.short !== null, open_new: l.openNew, cover_key: l.cover, still_key: l.sys!.still, still_src: l.sys!.stillSrc, thumb_sec: l.thumbSec, ai_sec: l.sys!.aiSec, created_at: l.sys!.made,
});
/** 這張卡現在用到的圖片、檔案、聲音。 */
export const keysOf = (d: StudioDoc): string[] =>
  [d.course.edm, d.course.cover, ...d.course.posters, ...Object.values(d.blocks).flatMap((b) => [b.cover, b.poster]), ...Object.values(d.lessons).flatMap((l) => [l.cover, l.sys?.still, audioKey(l.media), ...l.files.map((f) => f.key)])].filter((k): k is string => !!k);

const placesNow = (cur: Loaded): Places => ({
  blocks: new Map(Object.keys(cur.doc.blocks).map((id) => [id, cur.pos.get(`#${id}`)!])),
  lessons: new Map(groupsOf(cur.doc.order).flatMap((g) => g.lessons.map((id) => [id, { pos: cur.pos.get(id)!, block: g.block && g.block !== FULL ? g.block : null, full: g.block === FULL }] as const))),
});

export type SaveIn = {
  id: string;
  cur: Loaded | null;
  got: Derived;
  url: UrlPlan;
  /** 影片「多長算短片」（設定 shorts）。 */
  shortMax: number;
  by: string;
  note: string;
};
export type SaveOut = { list: Stmt[]; edits: Edits; ver: number; lines: string[]; /** 不再用到的檔案（存好以後交給 dropFiles）。 */ gone: string[]; /** 有新放進來的檔案：可以開始做封面和文字了。 */ filed: boolean; /** 要馬上抓縮圖的教材。 */ takes: string[] };
/** edits 是空的＝沒有任何改變，不用存。before＝要先做的（新增的人）。 */
export function saveStmts(b: Base, cat: Catalog, x: SaveIn, before: (Stmt | null)[] = []): SaveOut {
  const { db } = b;
  const { id, cur } = x;
  const next = withFileIds(cat, id, cur?.doc ?? null, x.got.doc);
  const edits = cur ? diff(cur.doc, next) : {};
  const was = cur ? placesNow(cur) : { blocks: new Map<string, number>(), lessons: new Map<string, Place>() };
  const at = placesOf(next, cur?.pos ?? new Map());
  const ver = cur ? cur.ver + 1 : 1;
  const lines = cur ? describe(edits, cur.doc) : ["新增這張卡"];
  const [oldB, oldL] = [cur?.doc.blocks ?? {}, cur?.doc.lessons ?? {}];
  const list: (Stmt | null)[] = [];
  const note = insertAll(db, "course_edits", [{ course_id: id, ver, edits_json: JSON.stringify(edits), lines_json: JSON.stringify(lines), note: x.note, by_id: x.by, at: b.now }]);
  const stamp = { ver, updated_at: b.now, edited_by: x.by, edited_at: b.now };

  // 課程
  const row = courseRow(next.course, x.url);
  if (cur) {
    // 有人同時發布：這一句會撞號，整批都不算，外面再合一次。
    list.push(note);
    const old = courseRow(cur.doc.course, cur);
    const set = Object.entries({ ...Object.fromEntries(Object.entries(row).filter(([k, v]) => old[k] !== v)), ...stamp });
    list.push(st(db, `UPDATE courses SET ${set.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`, ...set.map(([, v]) => (typeof v === "boolean" ? Number(v) : v)), id));
  } else {
    const first = { id, ...row, ...stamp, by_id: x.by, created_at: b.now };
    const cols = Object.keys(first);
    list.push(st(db, `INSERT INTO courses (no, pos, ${cols.join(", ")}) SELECT COALESCE(MAX(no), 0) + 1, COALESCE(MAX(pos), 0) + 1, ${cols.map((_, i) => `?${i + 1}`).join(", ")} FROM courses`, ...Object.values(first).map((v) => (typeof v === "boolean" ? Number(v) : v))), note);
  }
  const c = next.course;
  // 不用報名就能看的課改成收費：這一刻已經在的會員照樣直接看（杜杜龍 2026-12-27）。剛建好不到一小時、或一小時內按錯又改回來的，不算開放過。
  const [paid, old] = [(x: CourseFields) => x.price > 0 || x.priceTba, cur?.doc.course];
  if (old && paid(old) && !paid(c)) list.push(st(db, "UPDATE courses SET free_at = ? WHERE id = ?", b.now, id));
  if (old?.status === "published" && paid(c) && !mustEnroll({ ...old, paid: paid(old) })) list.push(st(db, "UPDATE courses SET free_to = ? WHERE id = ? AND COALESCE(free_at, created_at) < ?", twDay(b.ms), id, iso(b.ms - 3_600_000)));
  if (!same(c.hosts, cur?.doc.course.hosts ?? [])) list.push(st(db, "DELETE FROM course_hosts WHERE course_id = ?", id), insertAll(db, "course_hosts", c.hosts.map((h, pos) => ({ course_id: id, pos, unit_id: h.unit, name: h.name }))));
  if (!same(c.brands, cur?.doc.course.brands ?? [])) list.push(st(db, "DELETE FROM course_brands WHERE course_id = ?", id), insertAll(db, "course_brands", c.brands.map((brand_id, pos) => ({ course_id: id, pos, brand_id }))));
  list.push(...x.url.stmts, ...before);

  // 區塊、教材：先放新的，再改，最後才刪（教材要先離開區塊，區塊才刪得掉）。
  const split = <T extends { id: string }>(now: Record<string, T>, old: Record<string, T>, make: (t: T, fresh: boolean) => Row): [Row[], Row[], string[]] => {
    const [add, change]: [Row[], Row[]] = [[], []];
    for (const t of Object.values(now)) {
      const r = make(t, true);
      const o = old[t.id];
      if (!o) add.push(r);
      else if (JSON.stringify(make(o, false)) !== JSON.stringify(r)) change.push(r);
    }
    return [add, change, Object.keys(old).filter((k) => !now[k])];
  };
  const [addB, setB, delB] = split(next.blocks, oldB, (t, fresh) => blockRow(t, id, (fresh ? at : was).blocks.get(t.id)!));
  const [addL, setL, delL] = split(next.lessons, oldL, (t, fresh) => lessonRow(t, id, (fresh ? at : was).lessons.get(t.id)!));
  list.push(insertAll(db, "blocks", addB), updateAll(db, "blocks", setB));
  const branded = Object.values(next.blocks).filter((t) => !same(t.brands, oldB[t.id]?.brands ?? []));
  list.push(deleteAll(db, "block_brands", "block_id", branded.filter((t) => oldB[t.id]).map((t) => t.id)), insertAll(db, "block_brands", branded.flatMap((t) => t.brands.map((brand_id, pos) => ({ block_id: t.id, pos, brand_id })))));
  list.push(insertAll(db, "lessons", addL), updateAll(db, "lessons", setL));
  const spoken = Object.values(next.lessons).filter((l) => !same(l.people, oldL[l.id]?.people ?? []));
  list.push(
    deleteAll(db, "lesson_people", "lesson_id", spoken.filter((l) => oldL[l.id]).map((l) => l.id)),
    insertAll(db, "lesson_people", spoken.flatMap((l) => l.people.map((p, pos) => ({ lesson_id: l.id, pos, person_id: p.id, role: p.role, rank: p.rank, title: p.title, face: p.face })))),
  );
  const filed = Object.values(next.lessons).filter((l) => !same(l.files, oldL[l.id]?.files ?? []));
  const files = filed.flatMap((l) => l.files.map((f, pos) => ({ id: f.id, lesson_id: l.id, main: f.main, pos, name: f.name, kind: f.kind, type: f.type, file_key: f.key, hash: f.hash, url: f.url, size: f.size, content_type: f.mime, look_who: f.look ?? "", save_who: f.save ?? "", by_id: x.by, created_at: b.now })));
  const dropped = filed.flatMap((l) => (oldL[l.id]?.files ?? []).filter((f) => !files.some((n) => n.id === f.id)).map((f) => f.id));
  list.push(deleteAll(db, "attachments", "id", dropped));
  list.push(insertAll(db, "attachments", files, { tail: "ON CONFLICT(id) DO UPDATE SET lesson_id = excluded.lesson_id, main = excluded.main, pos = excluded.pos, name = excluded.name, kind = excluded.kind, type = excluded.type, file_key = excluded.file_key, hash = excluded.hash, url = excluded.url, size = excluded.size, content_type = excluded.content_type, look_who = excluded.look_who, save_who = excluded.save_who" }));
  list.push(deleteAll(db, "lessons", "id", delL), deleteAll(db, "blocks", "id", delB));

  // 分享編號、短片、縮圖、讚和留言
  if (addL.length || setL.length || addB.length || setB.length) list.push(...shareNos(b, id));
  const media = new Set([...addL, ...setL].map((r) => r.media_id).concat([...Object.values(oldL)].filter((l) => !same([l.media, l.start, l.end], [next.lessons[l.id]?.media, next.lessons[l.id]?.start, next.lessons[l.id]?.end])).map((l) => l.media)).filter((m): m is string => !!m));
  if (media.size) list.push(shortsStmt(db, x.shortMax, [...media]));
  const takes = [...x.got.sys].filter(([, s]: [string, Sys]) => s.take).map(([k]) => k);
  if (takes.length) list.push(st(db, "UPDATE lessons SET still_due = ?, still_tries = 0 WHERE id IN (SELECT value FROM json_each(?))", b.now, JSON.stringify(takes)));
  for (const m of x.got.moves) list.push(...movePlay(b, m.from, m.to));

  const keys = keysOf(next);
  const kept = new Set(keys);
  const had = new Set(cur ? keysOf(cur.doc) : []);
  list.push(keepFiles(b, keys.filter((k) => !had.has(k)))); // 復原、恢復舊版本：已經丟進回收桶的拿回來
  list.push(auditBy(b, x.by, cur ? "course.update" : "course.create", "course", id, cur ? lines.join("；") : c.title), bump(db, "catalog"));
  return { list: list.filter((s): s is Stmt => !!s), edits, ver, lines, gone: [...had].filter((k) => !kept.has(k)), filed: files.some((f) => f.hash), takes };
}

/** 新的檔案編號在瀏覽器就取好（重送不會變成兩份）；撞到別張卡的才換新的。 */
function withFileIds(cat: Catalog, id: string, cur: StudioDoc | null, next: StudioDoc): StudioDoc {
  const mine = new Set(Object.values(cur?.lessons ?? {}).flatMap((l) => l.files.map((f) => f.id)));
  let taken: Set<string> | null = null;
  const seen = new Set<string>();
  const lessons = Object.fromEntries(
    Object.entries(next.lessons).map(([k, l]) => {
      if (l.files.every((f) => mine.has(f.id) && !seen.has(f.id) && seen.add(f.id))) return [k, l];
      taken ??= new Set([...cat.lessons.values()].filter((x) => x.course.id !== id).flatMap((x) => x.files.map((f) => f.id)));
      const used = new Set<string>();
      return [k, { ...l, files: l.files.map((f) => {
        const ok = (mine.has(f.id) || isStudioId("f", f.id)) && !taken!.has(f.id) && !used.has(f.id);
        const fid = ok ? f.id : newId("f");
        used.add(fid);
        return fid === f.id ? f : { ...f, id: fid };
      }) }];
    }),
  );
  return { ...next, lessons };
}

/** 補分享編號（網址後面的 ?5、?b=2）：這張卡的教材和區塊、連過來的區塊帶進來的教材、別張卡連到這裡的。給過的不動。 */
export function shareNos(b: Base, id: string): Stmt[] {
  const give = (kind: "l" | "b", from: string) =>
    st(
      b.db,
      `INSERT OR IGNORE INTO share_nos (course_id, kind, no, target_id)
       SELECT x.c, '${kind}', COALESCE((SELECT MAX(no) FROM share_nos s WHERE s.course_id = x.c AND s.kind = '${kind}'), 0) + ROW_NUMBER() OVER (PARTITION BY x.c ORDER BY x.o1, x.o2), x.t
         FROM (${from}) x WHERE NOT EXISTS (SELECT 1 FROM share_nos s WHERE s.course_id = x.c AND s.kind = '${kind}' AND s.target_id = x.t)`,
      id,
    );
  return [
    give("b", "SELECT course_id c, id t, pos o1, 0 o2 FROM blocks WHERE course_id = ?1"),
    give(
      "l",
      `SELECT course_id c, id t, 0 o1, pos o2 FROM lessons WHERE course_id = ?1
       UNION ALL SELECT k.course_id, l.id, 1 + k.pos, l.pos FROM blocks k JOIN lessons l ON l.block_id = k.link_block_id WHERE k.course_id = ?1
       UNION ALL SELECT k.course_id, l.id, 1 + k.pos, l.pos FROM blocks o JOIN blocks k ON k.link_block_id = o.id JOIN lessons l ON l.block_id = o.id WHERE o.course_id = ?1`,
    ),
  ];
}
/** 兩個播放編號併成一個：讚、留言搬過去，數字重新數。 */
export function movePlay(b: Base, from: string, to: string): Stmt[] {
  const { db } = b;
  return [
    st(db, "UPDATE OR IGNORE likes SET target_id = ? WHERE kind = 'play' AND target_id = ?", to, from),
    st(db, "DELETE FROM likes WHERE kind = 'play' AND target_id = ?", from),
    // 置頂的留言一支影片最多一則：那邊已經有了，搬過去的就取消置頂。
    st(db, "UPDATE comments SET pinned_at = NULL, pinned_by = NULL WHERE kind = 'play' AND target_id = ?2 AND pinned_at IS NOT NULL AND EXISTS (SELECT 1 FROM comments k WHERE k.kind = 'play' AND k.target_id = ?1 AND k.pinned_at IS NOT NULL)", to, from),
    st(db, "UPDATE comments SET target_id = ? WHERE kind = 'play' AND target_id = ?", to, from),
    st(db, "INSERT INTO counts (kind, target_id, likes, guest_likes, comments, shares, views) SELECT kind, ?, likes, guest_likes, comments, shares, views FROM counts WHERE kind = 'play' AND target_id = ? ON CONFLICT(kind, target_id) DO UPDATE SET guest_likes = guest_likes + excluded.guest_likes, comments = comments + excluded.comments, shares = shares + excluded.shares, views = views + excluded.views", to, from),
    st(db, "DELETE FROM counts WHERE kind = 'play' AND target_id = ?", from),
    st(db, "UPDATE counts SET likes = (SELECT COUNT(*) FROM likes WHERE kind = 'play' AND target_id = ?1) WHERE kind = 'play' AND target_id = ?1", to),
  ];
}
