/**
 * 示範內容：本機預設的資料，也是測試用的資料（全部是假的人、假的課）。
 * 人用 packages/member-kit/src/fake.ts 的代號（super、president、partner…），中心用 u1、u2、u3。
 */
import type { D1Database, SqlValue } from "../../../packages/shared/src/cloud.ts";
import { norm } from "../../../packages/shared/src/text.ts";

export const AT = "2026-12-01T02:00:00.000Z";
type Row = Record<string, SqlValue>;
export const put = (db: D1Database, table: string, r: Row) => db.prepare(`INSERT INTO ${table} (${Object.keys(r).join(", ")}) VALUES (${Object.keys(r).map(() => "?").join(", ")})`).bind(...Object.values(r));

export type SeedLesson = { id: string; title: string; /** yt:編號、mux:編號、r2:鑰匙；null＝只有附件。 */ media?: string | null; seconds?: number; ratio?: number; start?: number; end?: number; play?: string; block?: string; who?: string[]; row?: Row; file?: { name: string; type: string; key?: string; url?: string } };
export type SeedCourse = { id: string; no: number; title: string; kind?: "course" | "list"; head?: "courses" | "amway" | "brands"; series?: string; brands?: string[]; cats?: string[]; host?: { unit?: string; name: string }; url?: string; blocks?: { id: string; title: string; link?: string; row?: Row }[]; lessons?: SeedLesson[]; row?: Row };

export const BRANDS = [
  { id: "b-food", name: "示範營養品", cats: ["營養"] },
  { id: "b-home", name: "示範居家", cats: ["居家"] },
  { id: "b-skin", name: "示範保養", cats: ["保養"] },
];
export const SERIES = [
  { id: "s-night", name: "成功之夜", slug: "night", list_type: "mixed" },
  { id: "s-new", name: "新人教室", slug: "new", list_type: "mixed" },
  { id: "s-good", name: "公益活動", slug: "good", list_type: "theme" },
  { id: "s-short", name: "一分鐘短片", slug: "short", list_type: "shorts" },
];
export const PEOPLE = [
  { id: "p1", name: "林示範", code: "speaker001", member: "partner" },
  { id: "p2", name: "會長範例", code: "speaker002", member: "president" },
  { id: "p3", name: "外部講師範例", code: "speaker003", member: null },
];
/** 11 個字的假 YouTube 編號（播不出來，只用來排版）。 */
const yt = (n: number) => `yt:demoVideo${String(n).padStart(2, "0")}`;

export const COURSES: SeedCourse[] = [
  {
    id: "c-night", no: 1, title: "成功之夜 2026", kind: "list", series: "s-night", cats: ["成功之夜"], url: "2026",
    blocks: [{ id: "bk-n1", title: "十二月" }, { id: "bk-n2", title: "十一月" }],
    lessons: [
      { id: "l-n1", block: "bk-n1", title: "從一個決定開始", media: yt(1), seconds: 1860, ratio: 16 / 9, who: ["p1"], row: { is_lead: 1, happened_on: "2026-12-05" } },
      { id: "l-n2", block: "bk-n1", title: "團隊的力量", media: yt(2), seconds: 2400, ratio: 16 / 9, start: 60, end: 1500, who: ["p2"], row: { happened_on: "2026-12-05", is_topic: 1 } },
      { id: "l-n3", block: "bk-n2", title: "堅持的理由", media: yt(3), seconds: 900, ratio: 9 / 16, who: ["p3"], row: { happened_on: "2026-11-07" } },
      { id: "l-n4", block: "bk-n2", title: "活動講義", media: null, file: { name: "十一月講義.pdf", type: "pdf", key: "file/demo/nov.pdf" } },
    ],
  },
  { id: "c-new", no: 2, title: "新人第一課", kind: "list", series: "s-new", cats: ["新人"], url: "1", blocks: [{ id: "bk-new", title: "第一章" }], lessons: [{ id: "l-new1", block: "bk-new", title: "認識寰宇", media: yt(4), seconds: 600, ratio: 16 / 9, who: ["p1"] }, { id: "l-new2", block: "bk-new", title: "聲音導讀", media: "r2:audio/demo/intro.mp3", seconds: 300, who: ["p1"] }] },
  {
    id: "c-class", no: 3, title: "示範一中心 領導力課程", host: { unit: "u1", name: "示範一中心" }, series: "s-new", url: "9", cats: ["領導"],
    row: { starts_on: "2027-01-10", ends_on: "2027-01-11", location: "示範一中心教室", price_twd: 800 },
    lessons: [{ id: "l-class1", title: "課前影片", media: yt(5), seconds: 1200, ratio: 16 / 9, who: ["p2"] }],
  },
  { id: "c-free", no: 4, title: "示範二中心 免費說明會", host: { unit: "u2", name: "示範二中心" }, url: "1", row: { starts_on: "2027-01-20", online: 1, enroll_on: 1 }, lessons: [] },
  { id: "c-invite", no: 5, title: "幹部培訓（指定邀請）", host: { unit: "u1", name: "示範一中心" }, url: "8", row: { invite_only: 1, invite_code: "DEMO5678", starts_on: "2027-02-01" }, lessons: [{ id: "l-inv1", title: "行前說明", media: yt(6), seconds: 700, ratio: 16 / 9 }] },
  { id: "c-rank", no: 6, title: "白金以上才能看", kind: "list", series: "s-new", url: "6", row: { min_rank: "Platinum", president_ok: 1 }, lessons: [{ id: "l-rank1", title: "白金研討", media: yt(7), seconds: 1500, ratio: 16 / 9, who: ["p2"] }] },
  { id: "c-brand", no: 7, title: "示範營養品 產品介紹", kind: "list", head: "brands", brands: ["b-food"], cats: ["營養"], blocks: [{ id: "bk-b1", title: "" }], lessons: [{ id: "l-b1", block: "bk-b1", title: "蛋白素怎麼吃", media: yt(8), seconds: 420, ratio: 16 / 9, who: ["p3"] }, { id: "l-b2", block: "bk-b1", title: "型錄", media: null, file: { name: "產品型錄", type: "link", url: "https://example.com/catalog" } }] },
  { id: "c-good", no: 8, title: "偏鄉愛心活動", kind: "list", series: "s-good", cats: ["公益"], url: "1", blocks: [{ id: "bk-g1", title: "連結成功之夜", link: "bk-n1" }], lessons: [{ id: "l-g1", title: "送書到偏鄉", media: yt(9), seconds: 240, ratio: 16 / 9, who: ["p1"] }] },
  { id: "c-short", no: 9, title: "一分鐘短片集", kind: "list", series: "s-short", url: "1", row: { list_type: "shorts" }, lessons: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `l-s${n}`, title: `一分鐘短片 ${n}`, media: yt(20 + n), seconds: 58, ratio: 9 / 16, who: [n % 2 ? "p1" : "p2"], row: { is_short: 1 } })) },
  { id: "c-link", no: 10, title: "私密連結（要登入）", kind: "list", series: "s-new", url: "10", row: { scope: "link_login" }, lessons: [{ id: "l-k1", title: "內部討論", media: yt(10), seconds: 800, ratio: 16 / 9 }] },
  { id: "c-hg", no: 11, title: "寰宇夥伴限定", kind: "list", series: "s-new", url: "11", row: { scope: "hglobal" }, lessons: [{ id: "l-h1", title: "夥伴分享", media: yt(11), seconds: 800, ratio: 16 / 9 }] },
  { id: "c-amway", no: 12, title: "官方活動資料", kind: "list", head: "amway", cats: ["官方"], lessons: [{ id: "l-a1", title: "活動簡章", media: null, file: { name: "活動簡章.pdf", type: "pdf", key: "file/demo/a.pdf" } }] },
  { id: "c-old", no: 13, title: "已下架的舊課", series: "s-new", url: "13", row: { status: "archived", price_twd: 100, starts_on: "2025-01-01", ends_on: "2025-01-01" }, lessons: [{ id: "l-o1", title: "舊影片", media: yt(12), seconds: 500, ratio: 16 / 9 }] },
  { id: "c-draft", no: 14, title: "還沒上架", series: "s-new", url: "14", row: { status: "draft" }, lessons: [] },
];

/** 把一門課寫進資料庫（測試要加自己的課時也用它）。 */
export function courseRows(db: D1Database, c: SeedCourse) {
  const out = [
    put(db, "courses", {
      id: c.id, no: c.no, kind: c.kind ?? "course", head: c.head ?? "courses", title: c.title, cats_json: JSON.stringify(c.cats ?? []), series_id: c.series ?? null, pos: c.no, by_id: "super", created_at: AT, updated_at: AT,
      url_name: c.host?.unit && c.url ? c.url : null, mat_url: c.series && c.url && !c.host ? c.url : null, ...(c.row ?? {}),
    }),
  ];
  const scope = c.host?.unit ?? c.series;
  if (scope && c.url) out.push(put(db, "course_slugs", { scope_id: scope, name: c.url, course_id: c.id }));
  if (c.host) out.push(put(db, "course_hosts", { course_id: c.id, pos: 0, unit_id: c.host.unit ?? null, name: c.host.name }));
  for (const [i, b] of (c.brands ?? []).entries()) out.push(put(db, "course_brands", { course_id: c.id, pos: i, brand_id: b }));
  for (const [i, b] of (c.blocks ?? []).entries()) {
    out.push(put(db, "blocks", { id: b.id, course_id: c.id, title: b.title, pos: i, link_block_id: b.link ?? null, ...(b.row ?? {}) }));
    out.push(put(db, "share_nos", { course_id: c.id, kind: "b", no: i + 1, target_id: b.id }));
  }
  for (const [i, l] of (c.lessons ?? []).entries()) {
    const m = l.media ?? null;
    if (m) {
      const [t, ref] = [m.slice(0, m.indexOf(":")), m.slice(m.indexOf(":") + 1)];
      out.push(db.prepare("INSERT OR IGNORE INTO media (id, type, ref, seconds, ratio, title, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(m, { yt: "youtube", mux: "mux", gj: "gj", r2: "audio" }[t] ?? "clip", ref, l.seconds ?? 0, l.ratio ?? null, l.title, AT));
    }
    out.push(put(db, "lessons", { id: l.id, course_id: c.id, block_id: l.block ?? null, pos: i, title: l.title, play_id: l.play ?? l.id, media_id: m, start_sec: l.start ?? null, end_sec: l.end ?? null, minutes: Math.round(((l.end ?? l.seconds ?? 0) - (l.start ?? 0)) / 60), created_at: AT, ...(l.row ?? {}) }));
    out.push(put(db, "share_nos", { course_id: c.id, kind: "l", no: i + 1, target_id: l.id }));
    for (const [n, p] of (l.who ?? []).entries()) out.push(put(db, "lesson_people", { lesson_id: l.id, pos: n, person_id: p, rank: "Platinum", title: "" }));
    if (l.file) out.push(put(db, "attachments", { id: `f-${l.id}`, lesson_id: l.id, main: 1, name: l.file.name, kind: l.file.key ? "file" : "link", type: l.file.type, file_key: l.file.key ?? null, url: l.file.url ?? null, size: l.file.key ? 120_000 : 0, by_id: "super", created_at: AT }));
  }
  return out;
}

export async function seedDemo(db: D1Database): Promise<void> {
  await db.batch([
    ...["catalog", "settings", "people", "centers", "reels"].map((k) => db.prepare("INSERT OR REPLACE INTO versions (k, n) VALUES (?, 1)").bind(k)),
    ...BRANDS.map((b, i) => put(db, "brands", { id: b.id, name: b.name, pos: i, cats_json: JSON.stringify(b.cats), created_at: AT })),
    ...SERIES.map((s, i) => put(db, "series", { id: s.id, name: s.name, pos: i, list_type: s.list_type, created_at: AT, updated_at: AT })),
    ...SERIES.map((s) => put(db, "slugs", { slug: s.slug, kind: "series", target_id: s.id, created_at: AT })),
    ...["u1", "u2", "u3"].map((u, i) => put(db, "slugs", { slug: `90${i + 1}`, kind: "center", target_id: u, created_at: AT })),
    ...PEOPLE.flatMap((p) => [
      put(db, "people", { id: p.id, name: p.name, code: p.code, member_id: p.member, created_at: AT, updated_at: AT }),
      put(db, "person_names", { key: norm(p.name), person_id: p.id, name: p.name }),
      put(db, "slugs", { slug: p.code, kind: "person", target_id: p.id, created_at: AT }),
    ]),
    ...COURSES.flatMap((c) => courseRows(db, c)),
    db.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('audience', ?, ?)").bind(
      JSON.stringify({
        partner: { bands: {} },
        consumer: { bands: { "series:s-good": true, "series:s-new": true, "series:s-short": true, "brand:b-food": true, "brand:b-home": true, "brand:b-skin": true } },
        outsider: { bands: { "series:s-good": true, "series:s-short": true } },
      }),
      AT,
    ),
  ]);
}
