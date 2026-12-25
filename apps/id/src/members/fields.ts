/**
 * 會員資料的每一欄只在這裡定義一次：叫什麼、怎麼填、存在哪裡、一開始公不公開、哪一種身分才有。
 * 前台、後台、舊接法 /v1 都讀這一份。鍵名沿用舊會員中心的，繳作業和點餐才不用改。
 */
import type { D1Database } from "../../../../packages/shared/src/cloud.ts";
import type { Ctx } from "../env.ts";
import { rows } from "../lib/db.ts";

export type Identity = "business" | "consumer" | "non_amway";
export const IDENTITY_LABEL: Record<Identity, string> = { business: "安麗事業經營者", consumer: "安麗會員消費者", non_amway: "非安麗會員" };
export type UplineKind = "referrer" | "platinum" | "diamond" | "crown" | "meeting";
export type Group = "basic" | "education" | "contact" | "birthday" | "amway" | "custom";
export type FieldType = "text" | "textarea" | "tags" | "select" | "country" | "email" | "phone" | "date" | "url" | "system" | "center" | "rank" | "person";
/** person＝persons 的一欄；value＝field_values；private＝保險箱；upline＝uplines；own＝有自己的規則（系統、中心、獎銜）。 */
export type Where = "person" | "value" | "private" | "upline" | "own";
export type Option = { value: string; label: string };
export type Field = {
  key: string; group: Group; label: string; type: FieldType; where: Where;
  col?: string; kind?: UplineKind; help?: string; max?: number; items?: number; options?: Option[]; pool?: string;
  /** 只能從詞庫裡選。 */
  closed?: boolean;
  /** 沒有填時當作這個（介面語言＝繁體中文），不另外存。 */
  first?: string;
  /** 一開始公不公開；fixed＝一定公開，不能關；mine＝只有本人看得到，沒有開關。 */
  shown: boolean; fixed?: true; mine?: true;
  /** 哪一種身分才填；沒寫＝都可以。 */
  who?: Identity[];
  custom?: true; active?: boolean; pos?: number;
};

const AMWAY: Identity[] = ["business", "consumer"];
const OWNER: Identity[] = ["business"];
const TAGS = "可以填好幾個，打完一個按 Enter 或逗號";
export const LOCALES: Option[] = [{ value: "zh-TW", label: "繁體中文" }, { value: "zh-CN", label: "简体中文" }, { value: "en", label: "English" }, { value: "ja", label: "日本語" }, { value: "ko", label: "한국어" }];
export const REFERRALS: Option[] = [{ value: "friend", label: "朋友介紹" }, { value: "line_group", label: "Line群組" }, { value: "hglobal_site", label: "寰宇官網" }, { value: "app_store", label: "App Store" }, { value: "play_store", label: "Play 商店" }];
/** 選了這兩個，可以再寫是誰、哪一個群組。 */
export const REFERRAL_DETAIL: Record<string, { label: string; pool: string }> = { friend: { label: "哪一位朋友介紹？", pool: "app_referral_friend" }, line_group: { label: "哪一個Line群組看到？", pool: "app_referral_line_group" } };

/** 特別的答案：不是名字，也不是真的中心。 */
export const NONE = "無";
export const UNKNOWN = "不知道";
export const VARIES = "不固定";

const text = (key: string, group: Group, label: string, max: number, more: Partial<Field> = {}): Field => ({ key, group, label, type: "text", where: "value", max, shown: true, ...more });
export const FIELDS: Field[] = [
  text("legal_name", "basic", "名字", 50, { where: "person", col: "legal_name", help: "請填真實姓名，大家看到的就是這個名字", fixed: true }),
  { ...text("job_title", "basic", "職業/職稱", 50), type: "tags", items: 10, help: TAGS, where: "person", col: "titles_json", pool: "job_title" },
  text("motto", "basic", "座右銘", 100),
  text("bio", "basic", "自我介紹", 1000, { type: "textarea" }),
  { key: "occupation", group: "basic", label: "行業類別", type: "select", where: "value", pool: "occupation", closed: true, shown: true },
  { ...text("organization", "basic", "公司／單位", 80), type: "tags", items: 10, help: TAGS, pool: "organization" },
  { ...text("interests", "basic", "興趣與專長", 30), type: "tags", items: 30, help: TAGS, pool: "interests" },
  { key: "locale", group: "basic", label: "介面語言", type: "select", where: "value", options: LOCALES, first: "zh-TW", shown: false, mine: true },
  { key: "app_referral", group: "basic", label: "如何得知本App？", type: "select", where: "value", options: REFERRALS, shown: false, mine: true },
  text("app_referral_detail", "basic", "是誰介紹、哪一個群組", 50, { shown: false, mine: true }),

  { key: "education_system", group: "amway", label: "系統", type: "system", where: "own", max: 50, shown: true, who: OWNER },
  { key: "education_center", group: "amway", label: "中心", type: "center", where: "own", max: 50, shown: true, who: OWNER },
  { key: "rank", group: "amway", label: "我的獎銜", type: "rank", where: "own", shown: true, who: OWNER },
  { key: "join_date", group: "amway", label: "加入年份", type: "date", where: "person", col: "since", shown: false, who: AMWAY },
  { key: "upline_platinum", group: "amway", label: "上手白金", type: "person", where: "upline", kind: "platinum", max: 50, shown: true, who: AMWAY },
  { key: "upline_diamond", group: "amway", label: "上手鑽石", type: "person", where: "upline", kind: "diamond", max: 50, shown: true, who: AMWAY },
  { key: "after_meeting_group", group: "amway", label: "會後會小組白金領導人", type: "person", where: "upline", kind: "meeting", max: 50, shown: true, who: OWNER },
  { key: "upline_crown_ambassador", group: "amway", label: "皇冠大使", type: "person", where: "upline", kind: "crown", max: 50, shown: false, who: OWNER },
  { key: "referrer", group: "amway", label: "推薦人", type: "person", where: "upline", kind: "referrer", max: 50, shown: true, who: OWNER },

  text("university", "education", "大學", 100, { pool: "school" }),
  text("university_dept", "education", "大學科系", 100, { pool: "dept" }),
  text("grad_school", "education", "碩士", 100, { pool: "school" }),
  text("grad_dept", "education", "碩士系所", 100, { pool: "dept" }),
  text("phd_school", "education", "博士", 100, { pool: "school" }),
  text("phd_dept", "education", "博士系所", 100, { pool: "dept" }),

  { key: "country", group: "contact", label: "居住國家／地區", type: "country", where: "person", col: "country", shown: true, fixed: true },
  text("region", "contact", "縣市／州", 50, { shown: false }),
  text("city", "contact", "鄉鎮市區", 50, { shown: false }),
  text("contact_email", "contact", "聯絡信箱", 254, { type: "email", where: "private", help: "改了馬上生效，不影響登入", shown: false }),
  text("phone", "contact", "手機", 20, { type: "phone", where: "private", help: "可以加國碼，例如 +886912345678", shown: false }),
  { key: "birthday", group: "birthday", label: "生日", type: "date", where: "private", help: "星座、生命靈數會跟著生日一起公開或隱藏", shown: false },
];
/** 大區塊，照內建的順序。 */
export const BLOCKS: { key: string; label: string }[] = [
  { key: "avatar", label: "頭像" }, { key: "amway", label: "安麗資料（含會員編號）" }, { key: "basic", label: "基本資料" }, { key: "education", label: "學歷" }, { key: "contact", label: "聯絡與地區" }, { key: "birthday", label: "生日與生命靈數" }, { key: "custom", label: "其他資料" },
];
/** 後台可以排順序的幾組（學歷和生日固定）。 */
export const ORDERED = ["blocks", "basic", "contact", "amway", "custom"] as const;
export const BLOCK = "block.";

type FieldRow = { key: string; grp: string; pos: number | null; label: string | null; help: string | null; type: string | null; options_json: string | null; max_len: number | null; custom: number; active: number; shown: number | null };
export type FieldBook = { list: Field[]; map: Map<string, Field>; blocks: { key: string; label: string }[] };

const FRESH = 30_000;
const kept = new WeakMap<D1Database, { at: number; book: FieldBook }>();
export const forgetFields = (db: D1Database): void => void kept.delete(db);
/** 內建的欄位，加上後台改過的順序、名稱、收起來的，還有自己加的欄位。半分鐘重看一次。 */
export async function fieldBook(c: Pick<Ctx, "roster" | "now">): Promise<FieldBook> {
  const had = kept.get(c.roster);
  if (had && Math.abs(c.now.getTime() - had.at) < FRESH) return had.book;
  const book = makeBook(await rows<FieldRow>(c.roster, "SELECT key, grp, pos, label, help, type, options_json, max_len, custom, active, shown FROM fields ORDER BY grp, pos, key"));
  kept.set(c.roster, { at: c.now.getTime(), book });
  return book;
}
export function makeBook(saved: FieldRow[]): FieldBook {
  const by = new Map(saved.map((x) => [x.key, x]));
  const built = FIELDS.map((f, i) => {
    const x = by.get(f.key);
    return { ...f, label: x?.label ?? f.label, help: x?.help ?? f.help, active: x ? x.active === 1 : true, pos: x?.pos ?? (i + 1) * 10 } as Field;
  });
  const own = saved.filter((x) => x.custom === 1).map((x): Field => ({
    key: x.key, group: "custom", label: x.label ?? x.key, type: (x.type ?? "text") as FieldType, where: "value", max: x.max_len ?? 200, items: 20, shown: x.shown === 1, custom: true, active: x.active === 1, pos: x.pos ?? 1000,
    ...(x.help ? { help: x.help } : {}), ...(x.options_json ? { options: JSON.parse(x.options_json) as Option[] } : {}),
  }));
  const list = [...built, ...own].sort((a, b) => a.pos! - b.pos!);
  const place = (key: string, i: number) => by.get(BLOCK + key)?.pos ?? (i + 1) * 10;
  return { list, map: new Map(list.map((f) => [f.key, f])), blocks: BLOCKS.map((b, i) => ({ ...b, at: place(b.key, i) })).sort((a, b) => a.at - b.at).map(({ key, label }) => ({ key, label })) };
}
/** 這種身分要不要填這一欄。還沒選身分的人先全部照安麗事業經營者。 */
export const fits = (f: Field, identity: Identity | null): boolean => !f.who || f.who.includes(identity ?? "business");
