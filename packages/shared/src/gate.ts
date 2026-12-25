/**
 * 誰看得到（docs/new/06-誰看得到.md）：全站唯一的判斷，伺服器和前台都用這一支。
 * 不要在別的地方自己判斷「能不能看」。
 */
import { UPGRADING_MSG } from "./errors.ts";
import { KINDS, type MemberKind, type Viewer, isHq, kindOf } from "./member.ts";

/** 找課最上面的十列。 */
export const HEADS = ["mine", "courses", "centers", "amway", "brands", "albums", "recipes", "files", "cloud", "homework"] as const;
export type HeadKey = (typeof HEADS)[number];
export const HEAD_LABEL: Record<HeadKey, string> = {
  mine: "我的上台",
  courses: "寰宇課程",
  centers: "寰宇教育中心",
  amway: "安麗官方資源",
  brands: "安麗品牌館",
  albums: "相簿",
  recipes: "皇后鍋食譜",
  files: "課程檔案下載",
  cloud: "Line雲端頻道",
  homework: "繳作業",
};
/** 課程只會放在這四列。 */
export type CourseHead = "courses" | "centers" | "amway" | "brands";

export const CONTENT_KINDS = ["video", "audio", "file", "photo", "link", "recipe"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];
export const CONTENT_KIND_LABEL: Record<ContentKind, string> = { video: "影片", audio: "聲音", file: "檔案", photo: "照片", link: "連結", recipe: "食譜" };

/** 一種身分看得到什麼。 */
export type AudienceRule = {
  heads: Record<HeadKey, boolean>;
  /** `series:編號`、`brand:編號` → 看不看得到。沒寫過＝新的，只有事業經營者看得到。 */
  bands: Record<string, boolean>;
  kinds: Record<ContentKind, boolean>;
  /** 額外可看：`course:編號`、`block:編號`、`lesson:編號`。 */
  extra: string[];
  /** 排除（最優先）。 */
  deny: string[];
};
export type Audience = Record<MemberKind, AudienceRule>;

const all = <K extends string>(keys: readonly K[], v: boolean): Record<K, boolean> => Object.fromEntries(keys.map((k) => [k, v])) as Record<K, boolean>;
export const openRule = (): AudienceRule => ({ heads: all(HEADS, true), bands: {}, kinds: all(CONTENT_KINDS, true), extra: [], deny: [] });
/** 還沒設定過時用的：事業經營者全部，其他兩種只看得到相簿以外的公開區，系列與品牌一律先關著。 */
export const DEFAULT_AUDIENCE: Audience = {
  partner: openRule(),
  consumer: { ...openRule(), heads: { ...all(HEADS, true), mine: false, centers: false, homework: false } },
  outsider: { ...openRule(), heads: { ...all(HEADS, true), mine: false, centers: false, homework: false, cloud: false } },
};

/** 整理後台送來的設定：缺的補預設、認不得的丟掉。 */
export function cleanAudience(v: unknown): Audience {
  const src = (v && typeof v === "object" ? v : {}) as Record<string, Partial<AudienceRule> | undefined>;
  const strs = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === "string" && /^(course|block|lesson):.{1,80}$/.test(s)))].slice(0, 2000) : []);
  return Object.fromEntries(
    KINDS.map((k) => {
      const d = DEFAULT_AUDIENCE[k];
      const s = src[k] ?? {};
      const flags = <K extends string>(keys: readonly K[], dv: Record<K, boolean>, sv: unknown) =>
        Object.fromEntries(keys.map((x) => [x, typeof (sv as Record<string, unknown> | undefined)?.[x] === "boolean" ? ((sv as Record<string, boolean>)[x] as boolean) : dv[x]])) as Record<K, boolean>;
      const bands: Record<string, boolean> = {};
      for (const [key, on] of Object.entries((s.bands ?? {}) as Record<string, unknown>)) if (/^(series|brand):.{1,80}$/.test(key) && typeof on === "boolean") bands[key] = on;
      return [k, { heads: flags(HEADS, d.heads, s.heads), bands, kinds: flags(CONTENT_KINDS, d.kinds, s.kinds), extra: strs(s.extra), deny: strs(s.deny) } satisfies AudienceRule];
    }),
  ) as Audience;
}

/** 這一堂自己的設定：誰可以看。link_＝私密連結，不出現在清單，有連結的人才打得開。 */
export const VIEW_SCOPES = ["all", "members", "hglobal", "center", "link_login", "link_guest"] as const;
export type ViewScope = (typeof VIEW_SCOPES)[number];
export const VIEW_SCOPE_LABEL: Record<ViewScope, string> = { all: "所有人含訪客", members: "所有會員", hglobal: "寰宇夥伴", center: "中心會員", link_login: "私密連結（需登入）", link_guest: "私密連結（訪客可）" };

/** 判斷一堂課要用到的資料（目錄裡的課程就有這些欄位）。 */
export type GateCourse = {
  id: string;
  status: "draft" | "published" | "archived";
  head: CourseHead;
  series: string | null;
  brands: readonly string[];
  scope: ViewScope;
  /** 主辦的中心編號。 */
  units: readonly string[];
  minLevel: number;
  minRankName: string | null;
  presidentOk: boolean;
  /** 要報名通過才打得開（有日期、有費用、指定邀請）。 */
  needsEnroll: boolean;
};
/** 教材自己的部分（沒有就只看課程）。 */
export type GateLesson = { id: string; blockId: string | null; kind: ContentKind; scope: ViewScope | null };
/** 這個人和這一堂的關係。 */
export type GateFacts = {
  /** 可以編這一堂的人（總部以外：中心的會長、課務、音控、小編）、這一堂的幫手。 */
  staff?: boolean;
  /** 自己上台分享的。 */
  mine?: boolean;
  /** 報名通過了；paid＝是繳費換來的（改嚴以後照樣保留）。 */
  enrolled?: boolean;
  paid?: boolean;
  /** 是從連結直接打開的（私密連結要看這個）。 */
  byLink?: boolean;
};
export type GateWhy = "draft" | "audience" | "login" | "partner" | "center" | "link" | "rank" | "enroll" | "busy";
export type GateResult = {
  /** 會不會出現在清單、搜尋、短影音。 */
  see: boolean;
  /** 能不能播放、下載、放大看。 */
  open: boolean;
  why: GateWhy | null;
  /** 鎖住時給會員看的一句話。 */
  text: string;
};

const OPEN: GateResult = { see: true, open: true, why: null, text: "" };
export const GATE_TEXT: Record<GateWhy, string> = {
  draft: "這份內容還沒有上架",
  audience: "這份內容目前沒有開放給你的身分",
  login: "請先登入",
  partner: "本內容只限寰宇夥伴瀏覽",
  center: "本內容只限主辦中心的會員瀏覽",
  link: "要有私密連結才能打開",
  rank: "你的獎銜還不能觀看",
  enroll: "報名通過後就能觀看",
  busy: UPGRADING_MSG,
};
const lock = (why: GateWhy, see: boolean, text = GATE_TEXT[why]): GateResult => ({ see, open: false, why, text });

/** 這種身分看不看得到這一堂（後台「三種身分看得到什麼」）。 */
export function audienceAllows(kind: MemberKind, c: GateCourse, l: GateLesson | null, a: Audience): boolean {
  const r = a[kind];
  const keys = [`course:${c.id}`, ...(l?.blockId ? [`block:${l.blockId}`] : []), ...(l ? [`lesson:${l.id}`] : [])];
  if (keys.some((k) => r.deny.includes(k))) return false;
  if (keys.some((k) => r.extra.includes(k))) return true;
  if (!r.heads[c.head]) return false;
  if (l && !r.kinds[l.kind]) return false;
  const bands = c.head === "brands" && c.brands.length ? c.brands.map((b) => `brand:${b}`) : c.series ? [`series:${c.series}`] : c.brands.map((b) => `brand:${b}`);
  if (!bands.length) return true;
  return bands.some((b) => r.bands[b] ?? kind === "partner");
}
/** 只開了某個區塊或某一支教材時（額外可看），課程本身也要出現，不然沒有地方可以點。 */
function extraInside(kind: MemberKind, c: GateCourse, a: Audience, inside: ReadonlySet<string> | null): boolean {
  return !!inside && a[kind].extra.some((k) => inside.has(k)) && !a[kind].deny.includes(`course:${c.id}`);
}

type Who = Pick<Viewer, "id" | "kind" | "rankLevel" | "center" | "roles" | "unsure">;

/**
 * 看不看得到、打不打得開。
 * inside＝這門課裡面所有區塊與教材的代碼（`block:…`、`lesson:…`）；判斷整門課時給，判斷單一教材時不用。
 */
export function gate(v: Who | null, c: GateCourse, l: GateLesson | null, f: GateFacts, a: Audience, inside: ReadonlySet<string> | null = null): GateResult {
  if (v && isHq(v)) return OPEN;
  if (f.staff) return OPEN;
  if (c.status !== "published") return lock("draft", false);
  if (f.mine || (f.enrolled && f.paid)) return OPEN;
  const r = check(v, c, l, f, a, inside);
  // 會員中心沒回答：不知道不等於沒有權限，原因一律說網站忙。
  return !r.open && v?.unsure && r.why !== "login" ? { ...r, why: "busy", text: GATE_TEXT.busy } : r;
}

function check(v: Who | null, c: GateCourse, l: GateLesson | null, f: GateFacts, a: Audience, inside: ReadonlySet<string> | null): GateResult {
  const kind = kindOf(v);
  if (!audienceAllows(kind, c, l, a) && !(l === null && extraInside(kind, c, a, inside))) return lock(v ? "audience" : "login", false);
  const scoped = scopeCheck(v, c, l?.scope && l.scope !== "all" ? l.scope : c.scope, f) ?? (l?.scope && l.scope !== "all" ? scopeCheck(v, c, c.scope, f) : null);
  if (scoped) return scoped;
  const hidden = isLink(c.scope) || isLink(l?.scope);
  if (c.minLevel > 0 && (v?.rankLevel ?? 0) < c.minLevel && !f.enrolled && !(c.presidentOk && v?.roles.some((r) => r.role === "president")))
    return v ? lock("rank", !hidden, c.minRankName ? `${c.minRankName}以上才能觀看` : GATE_TEXT.rank) : lock("login", !hidden);
  if (c.needsEnroll && !f.enrolled) return lock("enroll", !hidden);
  return hidden ? { ...OPEN, see: false } : OPEN;
}
const isLink = (s: ViewScope | null | undefined): boolean => s === "link_login" || s === "link_guest";

function scopeCheck(v: Who | null, c: GateCourse, scope: ViewScope, f: GateFacts): GateResult | null {
  switch (scope) {
    case "all":
      return null;
    case "members":
      return v ? null : lock("login", true);
    case "hglobal":
      return !v ? lock("login", true) : v.kind === "partner" ? null : lock("partner", true);
    case "center":
      return !v ? lock("login", true) : v.center && c.units.includes(v.center.id) ? null : lock("center", false);
    case "link_login":
      return !f.byLink && !f.enrolled ? lock("link", false) : v ? null : lock("login", false);
    case "link_guest":
      return !f.byLink && !f.enrolled ? lock("link", false) : null;
  }
}
