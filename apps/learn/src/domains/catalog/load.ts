/** 把目錄讀進記憶體：一趟資料庫，照版本號 catalog 存在記憶體和 KV；改過課程的地方要 bump("catalog")。 */
import { centerTitle, codeOpen, type DownloadWho, followsSeries, lessonTitle, numberFulls, googleFile, isDownloadWho, mustEnroll, type SeriesRules, type ViewScope, urlNames, unitText, withRules } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { parse, st } from "../../kernel/db.ts";
import type { Attach, Block, Brand, Catalog, Course, Lesson, Media, Person, Rect, Series } from "./types.ts";

type Raw = Record<string, Record<string, string | number | null>[]>;
/** 讀哪些表、哪些欄位（只讀目錄要用的；課程說明的長文字也在裡面，全部加起來不到 1 MB）。 */
const READ: Record<string, string> = {
  brands: "SELECT id, name, pos, cats_json, logo_key, bg_key, bg_color, bg_color_dark, art_ver FROM brands ORDER BY pos, id",
  series: "SELECT id, name, shown_name, pos, list_type, sheet_title, sheet_order, sheet_strip, url_mode, show_in_all, guidance_unit, host_name, host_unit_id, edm_key, cover_key, posters_json, cover_rect_json, edm_view_y, art_ver, rules_json FROM series ORDER BY pos, name",
  courses: "SELECT * FROM courses WHERE trashed_at IS NULL ORDER BY pos, created_at, rowid",
  hosts: "SELECT course_id, unit_id, name FROM course_hosts ORDER BY course_id, pos",
  courseBrands: "SELECT course_id, brand_id FROM course_brands ORDER BY course_id, pos",
  blocks: "SELECT id, course_id, title, pos, in_sheet, cats_json, link_block_id, cover_key, poster_key, art_ver FROM blocks ORDER BY course_id, pos",
  blockBrands: "SELECT block_id, brand_id FROM block_brands ORDER BY block_id, pos",
  lessons: "SELECT id, course_id, block_id, pos, title, play_id, media_id, start_sec, end_sec, minutes, happened_on, is_full, full_mark, as_file, save_who, is_lead, is_topic, is_summary, is_short, open_new, cover_key, still_key, thumb_sec, ai_sec, art_ver, created_at FROM lessons ORDER BY course_id, pos",
  nos: "SELECT course_id, kind, no, target_id FROM share_nos",
  media: "SELECT id, type, ref, seconds, ratio, hls, poster, dead_at FROM media",
  attachments: "SELECT id, lesson_id, main, name, kind, type, file_key, url, size, content_type, created_at, look_who, save_who FROM attachments ORDER BY lesson_id, main DESC, pos",
  drive: "SELECT id, bytes FROM drive_files WHERE bytes > 0",
  people: "SELECT id, name, code, member_id, rank, title, ask_off FROM people",
  names: "SELECT key, person_id FROM person_names",
  photos: "SELECT id, person_id, cover_key, art_ver FROM person_photos WHERE hidden = 0 ORDER BY person_id, updated_at",
  speakers: "SELECT lesson_id, person_id, role, rank, title, face FROM lesson_people ORDER BY lesson_id, pos",
  // 併過的詞換成主要的寫法，不要的不拿；同一支影片放在好幾門課共用（照播放編號）。
  words: "SELECT p.play_id, group_concat(COALESCE(w.into_word, p.word), '|') AS words FROM (SELECT play_id, word, src, pos FROM play_words ORDER BY play_id, src DESC, pos) p LEFT JOIN words w ON w.word = p.word LEFT JOIN words m ON m.word = w.into_word WHERE COALESCE(m.state, w.state, 'new') <> 'off' GROUP BY p.play_id",
  editors: "SELECT unit_id, member_id, can_create, can_edit_others, can_delete_others FROM course_editors",
  helpers: "SELECT course_id, member_id, can_review, can_edit FROM course_helpers",
  slugs: "SELECT slug, kind, target_id, moved FROM slugs",
  courseSlugs: "SELECT scope_id, name, course_id, moved FROM course_slugs",
};

const built = new WeakMap<object, Catalog>();
export async function catalogOf(b: Base): Promise<Catalog> {
  const raw = await b.snapshot<Raw>("catalog", ["catalog"], async () => {
    const names = Object.keys(READ);
    const res = await b.db.batch<Raw[string][number]>(names.map((n) => st(b.db, READ[n]!)));
    return Object.fromEntries(names.map((n, i) => [n, res[i]!.results]));
  });
  let cat = built.get(raw);
  if (!cat) built.set(raw, (cat = build(raw)));
  return cat;
}

const S = (v: unknown): string => (v == null ? "" : String(v));
const N = (v: unknown): number => Number(v ?? 0);
const orNull = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const numOrNull = (v: unknown): number | null => (v == null ? null : Number(v));
const whoIs = (v: unknown): DownloadWho => (isDownloadWho(v) ? v : "");
const yes = (v: unknown): boolean => v === 1;
const art = (r: Raw[string][number]) => ({ edm: orNull(r.edm_key), cover: orNull(r.cover_key), posters: parse<string[]>(r.posters_json ?? null, []), rect: parse<Rect | null>(r.cover_rect_json, null), viewY: N(r.edm_view_y), ver: N(r.art_ver) });
/** 網址比對不分大小寫。 */
export const slugKey = (s: string): string => s.toLowerCase();

export function build(raw: Raw): Catalog {
  const slugs: Catalog["slugs"] = new Map();
  const slugOf = new Map<string, string>();
  for (const r of raw.slugs!) {
    slugs.set(slugKey(S(r.slug)), { kind: S(r.kind), id: S(r.target_id), moved: yes(r.moved) });
    if (!yes(r.moved)) slugOf.set(`${S(r.kind)}:${S(r.target_id)}`, S(r.slug));
  }
  const brands = new Map<string, Brand>(raw.brands!.map((r) => [S(r.id), { id: S(r.id), name: S(r.name), pos: N(r.pos), cats: parse<string[]>(r.cats_json, []), logo: orNull(r.logo_key), bg: orNull(r.bg_key), bgColor: S(r.bg_color), bgDark: S(r.bg_color_dark), ver: N(r.art_ver), slug: slugOf.get(`brand:${S(r.id)}`) ?? null }]));
  const series = new Map<string, Series>(
    raw.series!.map((r) => [
      S(r.id),
      {
        id: S(r.id), name: S(r.name), title: S(r.shown_name) || S(r.name), pos: N(r.pos), listType: S(r.list_type), sheetTitle: S(r.sheet_title), sheetOrder: S(r.sheet_order), sheetStrip: S(r.sheet_strip), urlMode: S(r.url_mode), showInAll: yes(r.show_in_all),
        guidanceUnit: S(r.guidance_unit), host: r.host_name ? { unit: orNull(r.host_unit_id), name: centerTitle(unitText(S(r.host_name))) } : null, art: art(r), slug: slugOf.get(`series:${S(r.id)}`) ?? null, rules: parse<SeriesRules>(S(r.rules_json) || "{}", {}), courses: [],
      },
    ]),
  );
  const group = (name: string, key: string) => {
    const m = new Map<string, Raw[string]>();
    for (const r of raw[name]!) {
      const k = S(r[key]);
      const at = m.get(k);
      if (at) at.push(r);
      else m.set(k, [r]);
    }
    return (k: string) => m.get(k) ?? [];
  };
  const hostsOf = group("hosts", "course_id");
  const brandsOf = group("courseBrands", "course_id");
  const blockBrandsOf = group("blockBrands", "block_id");
  const pickBrands = (list: Raw[string]) => list.map((r) => brands.get(S(r.brand_id))).filter((x): x is Brand => !!x);

  const courses = new Map<string, Course>();
  const list: Course[] = [];
  for (const r of raw.courses!) {
    const id = S(r.id);
    const s = series.get(S(r.series_id)) ?? null;
    const hosts = hostsOf(id).map((h) => ({ unit: orNull(h.unit_id), name: centerTitle(unitText(S(h.name))) }));
    const price = N(r.price_twd);
    const paid = price > 0 || yes(r.price_tba);
    const inviteOnly = yes(r.invite_only);
    const codeOn = codeOpen({ on: r.code_on == null ? null : yes(r.code_on), inviteOnly, code: S(r.invite_code) });
    const starts = orNull(r.starts_on);
    const ends = orNull(r.ends_on);
    const kind = S(r.kind) as Course["kind"];
    const hostSlug = hosts[0]?.unit && r.url_name ? slugOf.get(`center:${hosts[0].unit}`) : undefined;
    const follows = followsSeries(yes(r.inherit), s);
    const own = { scope: S(r.scope) as ViewScope, minRank: S(r.min_rank), presidentOk: yes(r.president_ok), look: whoIs(r.look_who), download: whoIs(r.download_who), downloadEnrolled: yes(r.download_enrolled), location: S(r.location), noLocation: yes(r.no_location), online: yes(r.online), showDates: yes(r.show_dates) };
    const at = withRules(own, follows ? s?.rules : null);
    const c: Course = {
      ...at, id, no: N(r.no), kind, head: S(r.head) as Course["head"], status: S(r.status) as Course["status"], title: S(r.title), about: S(r.about), cats: parse<string[]>(r.cats_json, []), series: s, seriesHidden: yes(r.series_hidden), follows, inDepot: yes(r.in_depot), listType: S(r.list_type), pos: N(r.pos),
      inviteOnly, codeOn, freeTo: paid && !inviteOnly ? orNull(r.free_to) : null, price, priceTba: yes(r.price_tba), early: r.early_price_twd != null && r.early_until ? { price: N(r.early_price_twd), until: S(r.early_until) } : null, diamondFree: yes(r.diamond_free),
      needsEnroll: mustEnroll({ kind, paid, inviteOnly, codeOn, enrollOn: yes(r.enroll_on) }), paid,
      starts, ends, place: at.online || at.noLocation ? "" : at.location, guidanceUnit: S(r.guidance_unit),
      chapterCovers: yes(r.chapter_covers), blockPhotos: yes(r.block_photos), sheetStrip: S(r.sheet_strip), tint: S(r.tint), art: art(r), ver: N(r.ver), by: S(r.by_id), createdAt: S(r.created_at), updatedAt: S(r.updated_at),
      hosts, brands: pickBrands(brandsOf(id)),
      path: hostSlug ? `/${hostSlug}/${S(r.url_name)}` : s?.slug && r.mat_url ? `/${s.slug}/${S(r.mat_url)}` : `/course/${N(r.no)}`,
      blocks: [], lessons: [], items: [], nos: new Map(), byNo: new Map(), full: [], learn: [], minutes: 0, lead: null,
    };
    courses.set(id, c);
    list.push(c);
    s?.courses.push(c);
  }

  const blockNo = new Map<string, number>();
  for (const r of raw.nos!) {
    if (r.kind === "l") {
      const c = courses.get(S(r.course_id));
      const [no, id] = [N(r.no), S(r.target_id)];
      c?.byNo.set(no, id);
      if (c && (c.nos.get(id) ?? Infinity) > no) c.nos.set(id, no);
    } else blockNo.set(S(r.target_id), N(r.no));
  }
  const blocks = new Map<string, Block>();
  for (const r of raw.blocks!) {
    const course = courses.get(S(r.course_id));
    if (!course) continue;
    const b: Block = { id: S(r.id), course, no: blockNo.get(S(r.id)) ?? null, title: S(r.title), pos: N(r.pos), inSheet: yes(r.in_sheet), cats: parse<string[]>(r.cats_json, []), brands: pickBrands(blockBrandsOf(S(r.id))), link: null, cover: orNull(r.cover_key), poster: orNull(r.poster_key), ver: N(r.art_ver), lessons: [] };
    blocks.set(b.id, b);
    course.blocks.push(b);
  }
  for (const r of raw.blocks!) if (r.link_block_id && blocks.has(S(r.id))) blocks.get(S(r.id))!.link = blocks.get(S(r.link_block_id)) ?? null;

  const people = new Map<string, Person>(raw.people!.map((r) => [S(r.id), { id: S(r.id), name: S(r.name), code: orNull(r.code), member: orNull(r.member_id), rank: S(r.rank), title: S(r.title), askOff: yes(r.ask_off), photos: [], lessons: [] }]));
  for (const r of raw.photos!) people.get(S(r.person_id))?.photos.push({ id: S(r.id), key: S(r.cover_key), ver: N(r.art_ver) });
  const media = new Map<string, Media>(raw.media!.map((r) => [S(r.id), { id: S(r.id), type: S(r.type) as Media["type"], ref: S(r.ref), seconds: N(r.seconds), ratio: numOrNull(r.ratio), hls: orNull(r.hls), poster: orNull(r.poster), dead: !!r.dead_at }]));
  const speakersOf = group("speakers", "lesson_id");
  // 換版那一刻，雲端快取裡可能還是舊版存的（沒有這一張表）。
  const sizes = new Map((raw.drive ?? []).map((r) => [S(r.id), N(r.bytes)]));
  const sizeOf = (r: Raw[string][number]): number => (r.kind === "link" ? (sizes.get(googleFile(orNull(r.url))?.id ?? "") ?? 0) : N(r.size));
  const filesOf = group("attachments", "lesson_id");

  const wordsOf = new Map(raw.words!.map((r) => [S(r.play_id), [...new Set(S(r.words).split("|"))]]));
  const lessons = new Map<string, Lesson>();
  const plays = new Map<string, Lesson[]>();
  for (const r of raw.lessons!) {
    const course = courses.get(S(r.course_id));
    if (!course) continue;
    const id = S(r.id);
    const block = blocks.get(S(r.block_id)) ?? null;
    const l: Lesson = {
      id, course, block, no: course.nos.get(id) ?? null, pos: N(r.pos), title: S(r.title), counts: true, made: S(r.created_at), play: S(r.play_id), media: media.get(S(r.media_id)) ?? null, start: numOrNull(r.start_sec), end: numOrNull(r.end_sec), minutes: N(r.minutes), on: orNull(r.happened_on),
      isFull: yes(r.is_full) || yes(r.full_mark), fullMark: yes(r.full_mark), asFile: yes(r.as_file), save: whoIs(r.save_who), isLead: yes(r.is_lead), isTopic: yes(r.is_topic) || course.listType === "theme", isSummary: yes(r.is_summary), isShort: yes(r.is_short) || (course.listType === "shorts" && !!r.media_id), openNew: r.open_new == null ? null : yes(r.open_new), cover: orNull(r.cover_key), still: orNull(r.still_key), thumbSec: numOrNull(r.thumb_sec), aiSec: numOrNull(r.ai_sec), ver: N(r.art_ver),
      people: speakersOf(id).flatMap((p) => {
        const person = people.get(S(p.person_id));
        return person ? [{ person, role: S(p.role) as "speaker" | "host", rank: S(p.rank), title: S(p.title), face: yes(p.face) }] : [];
      }),
      files: filesOf(id).map((a): Attach => ({ id: S(a.id), main: yes(a.main), name: S(a.name), kind: S(a.kind) as Attach["kind"], type: S(a.type), key: orNull(a.file_key), url: orNull(a.url), size: sizeOf(a), contentType: S(a.content_type), at: S(a.created_at), look: whoIs(a.look_who), save: whoIs(a.save_who) })),
      words: wordsOf.get(S(r.play_id)) ?? [],
    };
    lessons.set(id, l);
    for (const p of l.people) p.person.lessons.push(l);
    const same = plays.get(l.play);
    if (same) same.push(l);
    else plays.set(l.play, [l]);
    if (l.isFull) course.full.push(l);
    else {
      course.lessons.push(l);
      block?.lessons.push(l);
    }
  }
  for (const c of list) nameFulls(c.full);
  for (const c of list) {
    // 完整版和其他幾堂重複，不算堂數；整門課只有完整版的照樣算，不然永遠學不完。
    // 放在「附件」的影片是補充，不算堂數也不算時數（杜杜龍 2027-01-01）。
    const can = (l: Lesson): boolean => !l.asFile && (!!l.media || l.minutes > 0);
    for (const l of c.lessons) if (l.asFile) l.counts = false;
    const parts = c.lessons.filter(can);
    c.learn.push(...(parts.length ? parts : c.full.filter(can)));
    if (parts.length) for (const l of c.full) l.counts = false;
    c.minutes = c.learn.reduce((n, l) => n + l.minutes, 0);
    c.lead = c.lessons.find((l) => l.isLead && l.people.length) ?? c.lessons.find((l) => l.people.length) ?? null;
  }
  // 連結區塊：內容就是來源那一塊的教材（來源改了自動跟著變）。來源那門課還沒上架、封存了，就當作沒有內容。
  for (const b of blocks.values()) if (b.link) b.lessons = b.link.course.status === "published" ? b.link.lessons : [];
  for (const c of list) {
    const inBlocks = c.blocks.flatMap((b) => (b.link ? b.lessons : []));
    c.items = inBlocks.length ? [...c.lessons, ...inBlocks] : c.lessons;
  }
  // 連過來的那一塊有完整版的，也跟著來（先算好每一門自己的，再加別門的，才不會一層帶一層）。
  const linked = list.map((c) => c.blocks.flatMap((b) => (b.link?.course.status === "published" && b.link.course !== c ? b.link.course.full.filter((l) => l.block === b.link) : [])));
  for (const [i, c] of list.entries()) c.full.push(...linked[i]!);

  const speakers = new Map<string, Person[]>();
  for (const p of people.values()) if (p.member) speakers.set(p.member, [...(speakers.get(p.member) ?? []), p]);
  return {
    courses, list, blocks, lessons, plays, sizes, series, brands, people, speakers, slugs, slugOf,
    names: new Map(raw.names!.flatMap((r) => (people.has(S(r.person_id)) ? [[S(r.key), people.get(S(r.person_id))!] as const] : []))),
    editors: raw.editors!.map((r) => ({ unit: S(r.unit_id), member: S(r.member_id), create: yes(r.can_create), editOthers: yes(r.can_edit_others), deleteOthers: yes(r.can_delete_others) })),
    helpers: raw.helpers!.map((r) => ({ course: S(r.course_id), member: S(r.member_id), review: yes(r.can_review), edit: yes(r.can_edit) })),
    courseSlugs: new Map(raw.courseSlugs!.flatMap((r) => (courses.has(S(r.course_id)) ? [[`${S(r.scope_id)}/${slugKey(S(r.name))}`, { course: courses.get(S(r.course_id))!, moved: yes(r.moved) }] as const] : []))),
    heldSlugs: new Set(raw.courseSlugs!.filter((r) => !courses.has(S(r.course_id))).map((r) => `${S(r.scope_id)}/${slugKey(S(r.name))}`)),
  };
}
/** 完整版影片的標題：「區塊名稱 完整版」。 */
function nameFulls(list: readonly Lesson[]): void {
  const titles = numberFulls(list.map((l) => lessonTitle(l, true, l.block?.title)));
  for (const [i, l] of list.entries()) l.title = titles[i]!;
}
/** 網址 /中心或系列/名稱 是哪一門課。 */
export function courseAt(cat: Catalog, first: string, second: string): { course: Course; moved: boolean } | null {
  const s = cat.slugs.get(slugKey(first));
  const hit = s && urlNames(second).map((n) => cat.courseSlugs.get(`${s.id}/${slugKey(n)}`)).find(Boolean);
  return hit ? { course: hit.course, moved: hit.moved || s.moved } : null;
}
