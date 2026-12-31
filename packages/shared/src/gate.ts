/**
 * 誰看得到（docs/new/06-誰看得到.md）：全站唯一的判斷，伺服器和前台都用這一支。
 * 不要在別的地方自己判斷「能不能看」。
 */
import { UPGRADING_MSG } from "./errors.ts";
import { KINDS, type Viewer, isHq, WATCH_KINDS, WATCH_LABEL, type WatchKind, watchKindOf } from "./member.ts";

/** 找課的每一區，照這個順序排（杜杜龍 2026-12-28 定的：寰宇明星最上面，檔案下載、LINE頻道最下面）。後台「找課的標題列」可以改名稱和順序；相簿要在那一頁打開才會出現。 */
export const HEADS = ["people", "courses", "centers", "amway", "brands", "recipes", "files", "cloud", "albums"] as const;
export type HeadKey = (typeof HEADS)[number];
/** 每一區叫什麼：左邊的選單、那一區的整頁、搜尋結果、後台都讀這一份。名稱最多四、五個字，左邊那一欄才窄得下來。 */
export const HEAD_LABEL: Record<HeadKey, string> = {
  courses: "寰宇課程",
  centers: "教育中心",
  people: "寰宇明星",
  files: "檔案下載",
  cloud: "LINE頻道",
  amway: "安麗資源",
  brands: "安麗品牌",
  recipes: "食譜",
  albums: "相簿",
};
/** 課程只會放在這三區（中心主辦的課看它自己的系列）。每一種身分的開關也只有這三個：八區每個人都看得到（杜杜龍 2026-12-27），開關決定裡面的課打不打得開。 */
export const COURSE_HEADS = ["courses", "amway", "brands"] as const satisfies readonly HeadKey[];
export type CourseHead = (typeof COURSE_HEADS)[number];

/** 一種身分看得到什麼。 */
export type AudienceRule = {
  /** 只有 COURSE_HEADS 那三區有作用；其他幾區每個人都看得到。 */
  heads: Record<HeadKey, boolean>;
  /** `series:編號`、`brand:編號` → 看不看得到。沒寫過＝新的，只有事業經營者看得到。 */
  bands: Record<string, boolean>;
  /** 內容種類（topics.ts 的分色：公益、品牌產品、培訓事業…）→ false＝看不到。沒寫過＝看得到。 */
  topics: Record<string, boolean>;
  /** 額外可看：`course:編號`、`block:編號`、`lesson:編號`；`series:編號`＝在系列卡上按開的，只管繼承它的清單。 */
  extra: string[];
  /** 排除（最優先）。 */
  deny: string[];
};
export type Audience = Record<WatchKind, AudienceRule>;

const all = <K extends string>(keys: readonly K[], v: boolean): Record<K, boolean> => Object.fromEntries(keys.map((k) => [k, v])) as Record<K, boolean>;
export const openRule = (): AudienceRule => ({ heads: all(HEADS, true), bands: {}, topics: {}, extra: [], deny: [] });
/** 還沒設定過時用的：事業經營者全部；其他幾種的系列與品牌一律先關著。 */
export const DEFAULT_AUDIENCE: Audience = {
  partner: openRule(),
  consumer: openRule(),
  outsider: openRule(),
  guest: openRule(),
};

/** 整理後台送來的設定：缺的補預設、認不得的丟掉。2026-12-30 以前存的沒有「公開免登入」這一份：那時候還沒登入的人和「無安麗會員」看到的一樣，照抄過來，誰看得到什麼不會變。 */
export function cleanAudience(v: unknown): Audience {
  const src = (v && typeof v === "object" ? v : {}) as Record<string, Partial<AudienceRule> | undefined>;
  const strs = (x: unknown, ok: RegExp) => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === "string" && ok.test(s)))].slice(0, 2000) : []);
  const flags = (x: unknown, ok: RegExp): Record<string, boolean> => Object.fromEntries(Object.entries((x ?? {}) as Record<string, unknown>).filter((e): e is [string, boolean] => ok.test(e[0]) && typeof e[1] === "boolean").slice(0, 2000));
  return Object.fromEntries(
    WATCH_KINDS.map((k) => {
      const d = DEFAULT_AUDIENCE[k];
      const s = src[k] ?? (k === "guest" ? src["outsider"] : undefined) ?? {};
      const heads = Object.fromEntries(HEADS.map((h) => [h, typeof s.heads?.[h] === "boolean" ? s.heads[h] : d.heads[h]])) as Record<HeadKey, boolean>;
      return [k, { heads, bands: flags(s.bands, /^(series|brand):.{1,80}$/), topics: flags(s.topics, /^[\w-]{1,24}$/), extra: strs(s.extra, /^(series|course|block|lesson):.{1,80}$/), deny: strs(s.deny, /^(course|block|lesson):.{1,80}$/) } satisfies AudienceRule];
    }),
  ) as Audience;
}

/** 這一堂自己的設定：誰可以看。link_＝私密連結，不出現在清單，有連結的人才打得開。 */
export const VIEW_SCOPES = ["all", "members", "hglobal", "center", "link_login", "link_guest"] as const;
export type ViewScope = (typeof VIEW_SCOPES)[number];
export const VIEW_SCOPE_LABEL: Record<ViewScope, string> = { all: "所有人（免登入）", members: "所有會員", hglobal: "寰宇夥伴", center: "中心會員", link_login: "私密連結（需登入）", link_guest: "私密連結（免登入）" };

/** 判斷一堂課要用到的資料（目錄裡的課程就有這些欄位）。 */
export type GateCourse = {
  id: string;
  /** draft＝還沒上架；archived＝下架封存（報過名、學過的人照常看）。 */
  status: "draft" | "published" | "archived";
  head: CourseHead;
  series: string | null;
  brands: readonly string[];
  /** 屬於哪幾種內容（topics.ts 的 topicsOf）。 */
  topics: readonly string[];
  scope: ViewScope;
  /** 最低獎銜的高度；0＝不限（指定邀請制一律 0，不看獎銜）。 */
  minLevel: number;
  minRankName: string | null;
  presidentOk: boolean;
  /** 要報名通過才打得開：有定價、指定邀請、打開了邀請碼、或手動設成一定要報名（杜杜龍 2026-12-27）；其他的符合身分和獎銜就直接看。 */
  needsEnroll: boolean;
  /** 有原價或費用待定：報名是審核換來的，之後改嚴也照樣保留。 */
  paid: boolean;
  /** 免費改成收費的那一天：那天（含）以前就加入的會員，之後一樣直接看，不用報名。 */
  freeTo?: string | null;
  /** 勾了「繼承系列卡的設定」：四種身分只看系列的開關，這門課另外指定的先不算（取消打勾就回來）。 */
  follows?: boolean;
};
/** 有沒有開邀請碼：自己設過的照設的；沒設過的，指定邀請而且有一組碼的才算（以前就是這樣）。 */
export const codeOpen = (x: { on: boolean | null; inviteOnly: boolean; code: string }): boolean => x.on ?? (x.inviteOnly && !!x.code.trim());
/**
 * 要不要報名（杜杜龍 2026-12-27）：有定價（或費用還沒公布）、指定邀請、打開了邀請碼、手動設成「一定要報名」。
 * 有沒有日期、限不限獎銜都沒有關係；教材清單只有指定邀請的才要。
 */
export const mustEnroll = (x: { kind: string; paid: boolean; inviteOnly: boolean; codeOn: boolean; enrollOn: boolean }): boolean => x.inviteOnly || (x.kind !== "list" && (x.paid || x.codeOn || x.enrollOn));
/** 教材自己的部分（沒有就只看課程）。 */
export type GateLesson = { id: string; blockId: string | null; brands: readonly string[]; topics: readonly string[] };
/** 這個人和這一堂的關係。 */
export type GateFacts = {
  /** 可以編這一堂的人（總部以外：中心的會長、音控、小編）、這一堂的幫手。 */
  staff?: boolean;
  /** 自己上台分享的。 */
  mine?: boolean;
  /** 報名通過了。 */
  enrolled?: boolean;
  /** 報名審核中。 */
  pending?: boolean;
  /** 學過（播放過）。 */
  started?: boolean;
  /** 是從連結直接打開的（私密連結要看這個）。 */
  byLink?: boolean;
};
export type GateWhy = "draft" | "audience" | "login" | "partner" | "center" | "link" | "rank" | "enroll" | "pending" | "busy";
export type GateResult = {
  /** 會不會出現在清單、搜尋（上架的課每個人都看得到，杜杜龍 2026-12-27；短影音另外看 reelAllows）。 */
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
  partner: "限寰宇夥伴觀看",
  center: "限中心會員觀看",
  link: "要有私密連結才能打開",
  rank: "你的獎銜還不能觀看",
  enroll: "報名後才能觀看",
  pending: "報名審核中",
  busy: UPGRADING_MSG,
};
const lock = (why: GateWhy, see: boolean, text = GATE_TEXT[why]): GateResult => ({ see, open: false, why, text });

/** 這種身分看不看得到這一堂（後台「四種身分看得到什麼」）。短影音只看這一關（試看不看獎銜和報名）。 */
export function audienceAllows(kind: WatchKind, c: GateCourse, l: GateLesson | null, a: Audience): boolean {
  const r = a[kind];
  const keys = [...(c.follows ? [] : [`course:${c.id}`]), ...(l?.blockId ? [`block:${l.blockId}`] : []), ...(l ? [`lesson:${l.id}`] : [])];
  if (keys.some((k) => r.deny.includes(k))) return false;
  if (keys.some((k) => r.extra.includes(k))) return true;
  // 系列卡自己按開的（pointBand）：繼承它的清單整份跟著開，不再被那一區、內容種類擋掉；總表把系列關掉就一起關。
  const series = c.follows && c.series ? `series:${c.series}` : null;
  if (series && r.bands[series] && r.extra.includes(series)) return true;
  if (!r.heads[c.head]) return false;
  if ([...c.topics, ...(l?.topics ?? [])].some((t) => r.topics[t] === false)) return false;
  const bands = bandsOf(c, l);
  return !bands.length || bands.some((b) => r.bands[b] ?? kind === "partner");
}
/** 這一堂算在哪幾張卡（系列卡、品牌卡）底下：有一張開著就看得到。 */
export function bandsOf(c: GateCourse, l: GateLesson | null): string[] {
  const brands = (l?.brands.length ? l.brands : c.brands).map((b) => `brand:${b}`);
  return c.head === "brands" && brands.length ? brands : c.series ? [`series:${c.series}`] : brands;
}
/** 某一堂自己的設定：另外開放、另外不給看、照平常（系列卡、專區的開關）。 */
export type KindTo = "show" | "hide" | "plain";
export type KindPick = Partial<Record<WatchKind, KindTo>>;
export const KIND_TO_SAY: Record<KindTo, string> = { show: "給看", hide: "不給看", plain: "照平常" };
export const KIND_LIST_MAX = 2000;
/** 把這幾個內容（`course:編號`…）放進或移出「另外開放」「另外不給看」。後台「內容」和課程設定改的是同一份。 */
export function pointKinds(a: Audience, keys: readonly string[], pick: KindPick): Audience {
  const on = new Set(keys);
  const rest = (list: readonly string[]) => list.filter((x) => !on.has(x));
  const next = { ...a };
  for (const k of WATCH_KINDS) {
    const to = pick[k];
    if (to) next[k] = { ...a[k], extra: [...rest(a[k].extra), ...(to === "show" ? keys : [])], deny: [...rest(a[k].deny), ...(to === "hide" ? keys : [])] };
  }
  return next;
}
/** 課程設定的「四種身分」：現在看不看得到、是不是自己另外設的、照平常會是怎樣。 */
export type KindState = { on: boolean; own: boolean; plain: boolean };
export function kindStates(c: GateCourse, a: Audience): Record<WatchKind, KindState> {
  const key = `course:${c.id}`;
  if (c.follows) return Object.fromEntries(WATCH_KINDS.map((k) => [k, ((on) => ({ on, own: false, plain: on }))(audienceAllows(k, c, null, a))])) as Record<WatchKind, KindState>;
  const usual = pointKinds(a, [key], { partner: "plain", consumer: "plain", outsider: "plain", guest: "plain" });
  return Object.fromEntries(WATCH_KINDS.map((k) => [k, { on: audienceAllows(k, c, null, a), own: a[k].extra.includes(key) || a[k].deny.includes(key), plain: audienceAllows(k, c, null, usual) }])) as Record<WatchKind, KindState>;
}
/** 一張系列卡的四種身分：沒設過的只有事業經營者看得到。改的時候寫進 bands；打開的同時記進 extra，底下繼承的清單才會真的都開。 */
export const bandStates = (key: string, a: Audience): Record<WatchKind, KindState> => Object.fromEntries(WATCH_KINDS.map((k) => [k, ((on) => ({ on, own: false, plain: on }))(a[k].bands[key] ?? k === "partner")])) as Record<WatchKind, KindState>;
export const pointBand = (a: Audience, key: string, pick: KindPick): Audience => Object.fromEntries(WATCH_KINDS.map((k) => [k, pick[k] === "show" || pick[k] === "hide" ? { ...a[k], bands: { ...a[k].bands, [key]: pick[k] === "show" }, extra: [...a[k].extra.filter((x) => x !== key), ...(pick[k] === "show" ? [key] : [])] } : a[k]])) as Audience;
/** 這兩種範圍沒登入也打得開；其他的都要先登入，「公開免登入」開著也沒有用。 */
export const scopeNoLogin = (scope: ViewScope): boolean => scope === "all" || scope === "link_guest";
/**
 * 按了其中一個身分的開關，實際要改哪幾個：打開「公開免登入」＝每個人都看得到，其他三種一起打開；關掉任何一種身分，就不算公開了，「公開免登入」一起關。
 * 不連動的話，會變成沒登入看得到、登入以後反而看不到。改回和系列一樣的寫 plain，不用另外記一筆。
 */
export function kindSwitch(now: Record<WatchKind, KindState>, k: WatchKind, on: boolean): KindPick {
  const also = WATCH_KINDS.filter((x) => x === k || (now[x].on !== on && (k === "guest" ? on : x === "guest" && !on)));
  return Object.fromEntries(also.map((x) => [x, on === now[x].plain ? "plain" : on ? "show" : "hide"]));
}
/** 只開了某個區塊或某一支教材時（額外可看），課程本身也要出現，不然沒有地方可以點。 */
export function extraInside(kind: WatchKind, c: GateCourse, a: Audience, inside: ReadonlySet<string> | null): boolean {
  return !!inside && a[kind].extra.some((k) => inside.has(k)) && (!!c.follows || !a[kind].deny.includes(`course:${c.id}`));
}
/** 可不可以出現在短影音：上架的、不是私密連結、這種身分看得到。 */
export const reelAllows = (kind: WatchKind, c: GateCourse, l: GateLesson, a: Audience): boolean => c.status === "published" && !isLink(c.scope) && audienceAllows(kind, c, l, a);

type Who = Pick<Viewer, "kind" | "rankLevel" | "center" | "roles" | "unsure" | "founder" | "joined">;

/**
 * 看不看得到、打不打得開。
 * inside＝這門課裡面所有區塊與教材的代碼（`block:…`、`lesson:…`）；判斷整門課時給，判斷單一教材時不用。
 */
export function gate(v: Who | null, c: GateCourse, l: GateLesson | null, f: GateFacts, a: Audience, inside: ReadonlySet<string> | null = null): GateResult {
  // 自己上台分享的、寰宇系統創辦人：一律直接看，不用報名。
  if (f.mine || v?.founder) return OPEN;
  const r = check(v, c, l, f, a, inside);
  // 會員中心沒回答：不知道不等於沒有權限，原因一律說網站忙；還沒上架的照樣當作沒有這一堂。
  return !r.open && v?.unsure && !["draft", "login", "enroll", "pending"].includes(r.why!) ? { ...r, why: "busy", text: GATE_TEXT.busy } : r;
}

function check(v: Who | null, c: GateCourse, l: GateLesson | null, f: GateFacts, a: Audience, inside: ReadonlySet<string> | null): GateResult {
  const manages = !!f.staff || (!!v && isHq(v));
  const known = !!f.enrolled || !!f.pending || !!f.started;
  const listed = c.status === "published" && !isLink(c.scope);
  if (!manages) {
    if (c.status === "draft" || (c.status === "archived" && !known)) return lock("draft", false);
    // 付費課的報名是審核換來的：身分、瀏覽範圍、獎銜之後怎麼改都照樣保留。
    if (!(c.paid && f.enrolled)) {
      const kind = watchKindOf(v);
      if (!audienceAllows(kind, c, l, a) && !(l === null && extraInside(kind, c, a, inside))) return lock(v ? "audience" : "login", listed, v ? audienceText(c, l, a) : GATE_TEXT.login);
      const scoped = c.paid && known ? null : scopeCheck(v, c.scope, f, listed);
      if (scoped) return scoped;
      if (c.minLevel > 0 && (v?.rankLevel ?? 0) < c.minLevel && !presidentPass(v, c)) {
        const need = c.minRankName ? `${c.minRankName}以上${c.presidentOk ? "（會長也可以）" : ""}才能觀看` : GATE_TEXT.rank;
        return v ? lock("rank", listed, need) : lock("login", listed, `登入後${need}`);
      }
    }
  }
  // 可以管理這一堂的人不用報名（杜杜龍 2026-12-27，取代 2026-11-22）；免費改成收費以前就加入的會員也照樣直接看。
  if (c.needsEnroll && !f.enrolled && !manages && !keeps(v, c)) return lock(f.pending ? "pending" : "enroll", listed);
  return manages || listed ? OPEN : { ...OPEN, see: false };
}
/** 中心自己的附件（放在中心頁、不屬於任何課程）可以選的範圍；不寫就是寰宇夥伴。 */
export const CENTER_FILE_SCOPES = ["hglobal", "center", "members"] as const satisfies readonly ViewScope[];
export type CenterFileScope = (typeof CENTER_FILE_SCOPES)[number];
/** 中心相簿的一張照片可以選給誰看：多一個「所有人」（平常就是它）和「限管理員」（杜杜龍 2026-12-31）。 */
export const PHOTO_SCOPES = ["all", "members", "hglobal", "center", "staff"] as const;
export type PhotoScope = (typeof PHOTO_SCOPES)[number];
/** 名稱和圖示：縮圖左上角的記號、選「誰看得到」的面板都用這一份；圖示和 LINE 雲頻道是同一套（locker.ts 的 LEVEL_TEXT）。 */
export const PHOTO_SCOPE_TEXT: Record<PhotoScope, { title: string; sub: string; icon: string }> = {
  all: { title: VIEW_SCOPE_LABEL.all, sub: "最上面的輪播、找課的小圖只用這一種", icon: "earth" },
  members: { title: VIEW_SCOPE_LABEL.members, sub: "登入的會員都看得到", icon: "people-circle" },
  hglobal: { title: VIEW_SCOPE_LABEL.hglobal, sub: "寰宇系統的夥伴", icon: "people" },
  center: { title: VIEW_SCOPE_LABEL.center, sub: "有加入中心的會員", icon: "business" },
  staff: { title: "限管理員", sub: "這個中心的會長、主編、音控、小編，和總部", icon: "lock-closed" },
};
/**
 * 中心自己的附件打不打得開（杜杜龍 2026-12-28）：只看上傳時選的「誰可以打開」，不看四種身分那張表（那是管課程的）。
 * 管這個中心的人（staff）、總部、寰宇系統創辦人直接打開。名稱每個人都看得到，打不開的寫原因。
 */
export function gateCenterFile(v: Who | null, scope: CenterFileScope | PhotoScope, staff: boolean): GateResult {
  if (staff || v?.founder || (v && isHq(v))) return OPEN;
  if (scope === "staff") return lock(v ? "audience" : "login", false);
  const r = scopeCheck(v, scope, {}, true);
  if (!r) return OPEN;
  return v?.unsure && r.why !== "login" ? { ...r, why: "busy", text: GATE_TEXT.busy } : r;
}

const isLink = (s: ViewScope): boolean => s === "link_login" || s === "link_guest";
/** 上架了，而且不是「只給網址」的：清單、搜尋、短影音只放這些。 */
export const isListed = (c: { status: string; scope: ViewScope }): boolean => c.status === "published" && !isLink(c.scope);
/** 這一堂勾了「會長也可以」，而他是會長。 */
export const presidentPass = (v: Pick<Viewer, "roles"> | null, c: GateCourse): boolean => c.presidentOk && !!v?.roles.some((r) => r.role === "president");

/** 這門課改成收費以前，他就已經有帳號了（還不知道哪天建立的，先當作有：不知道不等於沒有權限）。 */
export const keeps = (v: Pick<Viewer, "joined"> | null, c: Pick<GateCourse, "freeTo">): boolean => !!v && !!c.freeTo && (!v.joined || v.joined <= c.freeTo);
/** 這一堂開給哪幾種身分。 */
export const kindsOf = (c: GateCourse, l: GateLesson | null, a: Audience): WatchKind[] => WATCH_KINDS.filter((k) => audienceAllows(k, c, l, a));
/**
 * 「誰可以看」寫成一句話（課程頁的活動資訊）：身分、範圍、獎銜、報名合在一起，不會這一行說所有人、鎖頭又說只給事業經營者。
 * 四種都開＝所有人；沒有開「公開免登入」而會員三種都開＝登入的會員都可以。
 */
export function openText(c: GateCourse, a: Audience): string {
  const guest = c.scope === "all" || c.scope === "link_guest";
  const kinds = kindsOf(c, null, a).filter((k) => (c.scope !== "hglobal" || k === "partner") && (guest || k !== "guest"));
  if (!kinds.length) return "目前沒有開放";
  const members = KINDS.every((k) => kinds.includes(k));
  const every = members && kinds.includes("guest");
  const only = `只開放給${kinds.map((k) => (k === "guest" ? "還沒登入的人" : WATCH_LABEL[k])).join("、")}`;
  const link = isLink(c.scope) ? "，要有私密連結" : "";
  const who = c.scope === "hglobal" ? VIEW_SCOPE_LABEL.hglobal : c.scope === "center" ? (members ? VIEW_SCOPE_LABEL.center : `${only}，而且要有中心`) : every ? (link ? "拿到私密連結的人" : "所有人，沒登入也可以") : members ? `${VIEW_SCOPE_LABEL.members}${link}` : `${only}${link}`;
  const rank = c.minLevel > 0 ? `${c.minRankName ?? "指定獎銜"}以上${c.presidentOk ? "（會長也可以）" : ""}` : "";
  return [who, rank, c.needsEnroll ? "要報名通過" : ""].filter(Boolean).join("，");
}
/** 身分不合時寫清楚是開給誰的，越短越好（杜杜龍 2026-12-30）：「限安麗會員觀看」。說的對象已經登入，所以不提「公開免登入」。 */
function audienceText(c: GateCourse, l: GateLesson | null, a: Audience): string {
  const ok = kindsOf(c, l, a).filter((k) => k !== "guest");
  const amway = ok.length === 2 && !ok.includes("outsider");
  return ok.length ? `限${amway ? "安麗會員" : ok.map((k) => WATCH_LABEL[k]).join("、")}觀看` : GATE_TEXT.audience;
}
/**
 * 這一堂是不是開給他這種人的（身分、範圍都合；獎銜和報名不管）。
 * 清單上每個人都看得到全部的課；但是主動推薦給他的、通知他的，只挑這種的，不要拿他打不開的去打擾他。
 */
export function fits(v: Who | null, c: GateCourse, f: GateFacts, a: Audience, inside: ReadonlySet<string> | null = null): boolean {
  if (f.mine || v?.founder || f.staff || (v && isHq(v)) || (c.paid && f.enrolled)) return true;
  const kind = watchKindOf(v);
  return isListed(c) && (audienceAllows(kind, c, null, a) || extraInside(kind, c, a, inside)) && !scopeCheck(v, c.scope, f, true);
}

/** 不在範圍內的人：清單和搜尋看得到標題、封面和原因，內容打不開；私密連結的清單上不出現。 */
function scopeCheck(v: Who | null, scope: ViewScope, f: GateFacts, listed: boolean): GateResult | null {
  switch (scope) {
    case "all":
      return null;
    case "members":
      return v ? null : lock("login", listed);
    case "hglobal":
      return !v ? lock("login", listed) : v.kind === "partner" ? null : lock("partner", listed);
    case "center":
      return !v ? lock("login", listed) : v.center ? null : lock("center", listed);
    case "link_login":
      return !f.byLink && !f.enrolled ? lock("link", false) : v ? null : lock("login", false);
    case "link_guest":
      return !f.byLink && !f.enrolled ? lock("link", false) : null;
  }
}
