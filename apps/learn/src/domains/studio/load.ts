/** 一張卡現在的樣子。直接讀資料庫，不用記憶體裡的目錄：編輯一定要看到最新的。 */
import { centerTitle, codeOpen, isDownloadWho, type BlockDoc, type CourseFields, FULL, type FileDoc, type LessonDoc, type MediaInfo, type PersonDoc, type StudioDoc, unitText } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { many, parse, st } from "../../kernel/db.ts";

type Raw = Record<string, string | number | null>;
export type Loaded = {
  id: string;
  no: number;
  ver: number;
  by: string;
  doc: StudioDoc;
  media: Record<string, MediaInfo>;
  /** 區塊、教材現在排在第幾個。 */
  pos: Map<string, number>;
  /** 目前的網址（中心底下、系列底下）。 */
  urlName: string | null;
  matUrl: string | null;
  createdAt: string;
  editedBy: string;
  editedAt: string | null;
  trashed: boolean;
};
const S = (v: unknown): string => (v == null ? "" : String(v));
const N = (v: unknown): number => Number(v ?? 0);
const orNull = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const num = (v: unknown): number | null => (v == null ? null : Number(v));
const yes = (v: unknown): boolean => v === 1;

const courseFields = (r: Raw, hosts: Raw[], brands: string[]): CourseFields => ({
  kind: S(r.kind) as "course", head: S(r.head) as "courses", status: S(r.status) as "published", title: S(r.title), about: S(r.about), cats: parse<string[]>(r.cats_json, []), brands, series: S(r.series_id), seriesHidden: yes(r.series_hidden), inherit: yes(r.inherit), listType: S(r.list_type) as "mixed",
  hosts: hosts.map((h) => ({ unit: orNull(h.unit_id), name: centerTitle(unitText(S(h.name))) })), guidance: S(r.guidance_unit), scope: S(r.scope) as "all", minRank: S(r.min_rank) || "none", presidentOk: yes(r.president_ok), inviteOnly: yes(r.invite_only), enrollOn: yes(r.enroll_on), codeOn: codeOpen({ on: r.code_on == null ? null : yes(r.code_on), inviteOnly: yes(r.invite_only), code: S(r.invite_code) }), inviteCode: S(r.invite_code),
  price: N(r.price_twd), priceTba: yes(r.price_tba), early: r.early_price_twd != null && r.early_until ? { price: N(r.early_price_twd), until: S(r.early_until) } : null, diamondFree: yes(r.diamond_free), payNote: S(r.pay_note),
  starts: orNull(r.starts_on), ends: orNull(r.ends_on), location: S(r.location), noLocation: yes(r.no_location), online: yes(r.online), inDepot: yes(r.in_depot), ownFiles: yes(r.own_files), look: isDownloadWho(r.look_who) ? r.look_who : "", download: isDownloadWho(r.download_who) ? r.download_who : "", downloadEnrolled: yes(r.download_enrolled), chapterCovers: yes(r.chapter_covers), blockPhotos: yes(r.block_photos), showDates: yes(r.show_dates), sheetStrip: S(r.sheet_strip), tint: S(r.tint),
  // 自動取的網址（純數字）不算「自己取的」，畫面上顯示成自動。
  url: /^\d+(-\d+)?$/.test(S(r.mat_url)) ? "" : S(r.mat_url),
  edm: orNull(r.edm_key), cover: orNull(r.cover_key), posters: parse<string[]>(r.posters_json, []), rect: parse(r.cover_rect_json, null), viewY: N(r.edm_view_y),
});
export const mediaInfo = (r: Raw): MediaInfo => ({ id: S(r.id), type: S(r.type) as "youtube", ref: S(r.ref), seconds: N(r.seconds), ratio: num(r.ratio), title: S(r.title), poster: orNull(r.poster), hls: orNull(r.hls), dead: r.dead_at ? S(r.dead_why) || "這支影片打不開了" : null });
const group = (list: Raw[], key: string): ((id: string) => Raw[]) => {
  const m = new Map<string, Raw[]>();
  for (const r of list) m.set(S(r[key]), [...(m.get(S(r[key])) ?? []), r]);
  return (id) => m.get(id) ?? [];
};

/** 找不到回 null。 */
export async function loadCourse(b: Base, id: string): Promise<Loaded | null> {
  const mine = "(SELECT id FROM lessons WHERE course_id = ?)";
  const [head, hosts, brands, blocks, blockBrands, lessons, people, files, media] = await many<Raw[]>(
    b.db,
    st(b.db, "SELECT * FROM courses WHERE id = ?", id),
    st(b.db, "SELECT unit_id, name FROM course_hosts WHERE course_id = ? ORDER BY pos", id),
    st(b.db, "SELECT brand_id FROM course_brands WHERE course_id = ? ORDER BY pos", id),
    st(b.db, "SELECT * FROM blocks WHERE course_id = ? ORDER BY pos", id),
    st(b.db, "SELECT block_id, brand_id FROM block_brands WHERE block_id IN (SELECT id FROM blocks WHERE course_id = ?) ORDER BY block_id, pos", id),
    st(b.db, "SELECT * FROM lessons WHERE course_id = ? ORDER BY pos", id),
    st(b.db, `SELECT l.lesson_id, l.person_id, p.name, l.role, l.rank, l.title, l.face FROM lesson_people l JOIN people p ON p.id = l.person_id WHERE l.lesson_id IN ${mine} ORDER BY l.lesson_id, l.pos`, id),
    st(b.db, `SELECT * FROM attachments WHERE lesson_id IN ${mine} ORDER BY lesson_id, main DESC, pos`, id),
    st(b.db, "SELECT * FROM media WHERE id IN (SELECT media_id FROM lessons WHERE course_id = ?)", id),
  );
  const c = head![0];
  if (!c) return null;
  const brandsOf = group(blockBrands!, "block_id");
  const peopleOf = group(people!, "lesson_id");
  const filesOf = group(files!, "lesson_id");
  const pos = new Map<string, number>();
  const inside = new Map<string, string[]>([["", []]]);
  const full: string[] = [];
  const docBlocks: Record<string, BlockDoc> = {};
  for (const r of blocks!) {
    const bid = S(r.id);
    pos.set(`#${bid}`, N(r.pos));
    inside.set(bid, []);
    docBlocks[bid] = { id: bid, title: S(r.title), inSheet: yes(r.in_sheet), cats: parse<string[]>(r.cats_json, []), brands: brandsOf(bid).map((x) => S(x.brand_id)), link: orNull(r.link_block_id), cover: orNull(r.cover_key), poster: orNull(r.poster_key) };
  }
  const docLessons: Record<string, LessonDoc> = {};
  for (const r of lessons!) {
    const lid = S(r.id);
    pos.set(lid, N(r.pos));
    (yes(r.is_full) ? full : (inside.get(S(r.block_id)) ?? inside.get("")!)).push(lid);
    docLessons[lid] = {
      id: lid, title: S(r.title), media: orNull(r.media_id), start: num(r.start_sec), end: num(r.end_sec), minutes: N(r.minutes), on: orNull(r.happened_on), fullMark: yes(r.full_mark), asFile: yes(r.as_file), save: isDownloadWho(r.save_who) ? r.save_who : "", isLead: yes(r.is_lead), isTopic: yes(r.is_topic), isSummary: yes(r.is_summary),
      short: yes(r.short_manual) ? yes(r.is_short) : null, openNew: r.open_new == null ? null : yes(r.open_new), cover: orNull(r.cover_key), thumbSec: num(r.thumb_sec),
      people: peopleOf(lid).map((p): PersonDoc => ({ id: S(p.person_id), name: S(p.name), role: S(p.role) as "speaker", rank: S(p.rank), title: S(p.title), face: yes(p.face) })),
      files: filesOf(lid).map((a): FileDoc => ({ id: S(a.id), main: yes(a.main), name: S(a.name), kind: S(a.kind) as "file", type: S(a.type), key: orNull(a.file_key), hash: orNull(a.hash), url: orNull(a.url), size: N(a.size), mime: S(a.content_type), ...(a.look_who && isDownloadWho(a.look_who) ? { look: a.look_who } : {}), ...(a.save_who && isDownloadWho(a.save_who) ? { save: a.save_who } : {}) })),
      sys: { play: S(r.play_id), still: orNull(r.still_key), stillSrc: orNull(r.still_src), aiSec: num(r.ai_sec), made: S(r.created_at), short: yes(r.is_short) },
    };
  }
  const order = [...inside].flatMap(([bid, list]) => [...(bid ? [`#${bid}`] : []), ...list]);
  return {
    id, no: N(c.no), ver: N(c.ver), by: S(c.by_id), pos, urlName: orNull(c.url_name), matUrl: orNull(c.mat_url), createdAt: S(c.created_at), editedBy: S(c.edited_by), editedAt: orNull(c.edited_at), trashed: !!c.trashed_at,
    doc: { course: courseFields(c, hosts!, brands!.map((x) => S(x.brand_id))), blocks: docBlocks, lessons: docLessons, order: full.length ? [...order, `#${FULL}`, ...full] : order },
    media: Object.fromEntries(media!.map((r) => [S(r.id), mediaInfo(r)])),
  };
}
