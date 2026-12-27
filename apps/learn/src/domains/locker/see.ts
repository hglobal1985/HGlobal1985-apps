/**
 * 「這個人看不看得到這個檔案」：全站只有這一份。
 * 檔案頁、清單、搜尋、動態牆、分享預覽卡、按讚留言都問它，不可以在別的地方另外寫判斷。
 */
import { DEPOT, GATE_TEXT, type LevelChoice, type LockerLevel, type LockerRule, type Viewer, canPage, cleanRule, isSuper } from "../../shared.ts";
import { awayOf } from "../../kernel/away.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse } from "../../kernel/db.ts";
import { busy, fail } from "../../kernel/http.ts";
import { ranksOf, teamOf } from "../../kernel/org.ts";
import type { DropWhy } from "../media/store.ts";

/** 每一種等級要多近的關係才看得到。私密和自訂只有主人；自訂另外看條件。 */
const NEED: Record<LockerLevel, number> = { public: 0, link: 1, team: 2, platinum: 3, private: 4, custom: 4 };
/** 看的人和這一櫃的主人：其他人和訪客 0、主人的上線下線 2、寰宇白金以上 3、主人 4（課程檔案下載沒有主人：可以整理的人都算）。 */
export type Tier = 0 | 2 | 3 | 4;
export type Lock = { owner_id: string; level: string; rule_json: string | null };
export const ruleOf = (x: Pick<Lock, "rule_json">): LockerRule => cleanRule(parse(x.rule_json, null));

/** 課程檔案下載放東西時沒選誰看得到：跟著那個資料夾，最外層是全部會員。 */
export const levelIn = (folder?: Pick<Lock, "level" | "rule_json">): LevelChoice =>
  folder ? { level: folder.level as LockerLevel, ...(folder.level === "custom" ? { rule: ruleOf(folder) } : {}) } : { level: "custom", rule: { members: true } };

export type Eyes = {
  tier: (owner: string) => Tier;
  /** direct＝拿著這個檔案自己的網址來的（「有連結的人」才看得到）。 */
  can: (x: Lock, direct?: boolean) => boolean;
  /** 會不會列出來（找課的 LINE頻道、檔案下載）：打不開的人也看得到有這個檔案，寫原因（杜杜龍 2026-12-27）。私密、只給連結、只給指定的人的，只列給打得開的人。 */
  listed: (x: Lock) => boolean;
  /** 會員中心沒回答，不確定他是不是團隊、什麼獎銜：看不到的可能其實看得到，不可以說他沒有權限。 */
  unsure: boolean;
};

/** 每個人都知道有這個檔案，也不會洩漏主人不想講的事：公開、團隊、白金、全部會員；課程檔案下載除了「只有管理員」都算。 */
const openly = (x: Lock): boolean => (x.owner_id === DEPOT ? x.level !== "private" : ["public", "team", "platinum"].includes(x.level) || (x.level === "custom" && !!ruleOf(x).members));

/** 白金以上、超級管理員、創辦人：看得到所有人的（私密、自訂除外），不用再問團隊。 */
export async function seesAll(b: Base, v: Viewer | null): Promise<boolean> {
  if (!v) return false;
  if (isSuper(v) || v.founder) return true;
  const at = (await ranksOf(b)).find((r) => r.code === "Platinum")?.level;
  return v.kind === "partner" && at !== undefined && v.rankLevel >= at;
}
/**
 * list＝等一下要判斷的檔案、資料夾：先看需要問什麼，一次問好。
 * near＝已經知道和誰是上下線（一次要替很多人判斷時，問主人的團隊一次就夠）。
 */
export async function eyesFor(b: Base, who: { viewer: Viewer | null; unknown?: boolean; viewing?: boolean }, list: readonly Lock[], near?: ReadonlySet<string>): Promise<Eyes> {
  const v = who.viewer;
  // 主人刪除帳號了（還在可以回來的期限內）：檔案都留著，但誰都看不到
  const away = await awayOf(b);
  // 超級管理員用別人的身分看時，不算是主人本人：私密的一樣看不到。
  const own: Tier = who.viewing ? 3 : 4;
  const keeper = mayEdit(v, DEPOT);
  const others = list.filter((x) => x.owner_id !== v?.id && x.level !== "public");
  let unsure = !!who.unknown && others.length > 0;
  if (!v || !others.length) {
    const tier = (owner: string): Tier => (v && owner === v.id ? own : keeper && owner === DEPOT ? 4 : 0);
    const can: Eyes["can"] = (x, direct = false) => !away.has(x.owner_id) && (tier(x.owner_id) >= (NEED[x.level as LockerLevel] ?? 4) || (direct && x.level === "link"));
    return { tier, unsure, can, listed: (x) => can(x) || (!away.has(x.owner_id) && openly(x)) };
  }
  const high = await seesAll(b, v);
  const rules = new Map(others.filter((x) => x.level === "custom").map((x) => [x, ruleOf(x)]));
  const quiet = (e: unknown): null => ((unsure = true), console.error("看不看得到：會員中心沒回答", (e as Error).message), null);
  const [team, cards, steps] = await Promise.all([
    (!near && !high && others.some((x) => x.level === "team" || x.level === "link")) || [...rules.values()].some((r) => r.sameGroup) ? teamOf(b, v.id).catch(quiet) : null,
    [...rules.values()].some((r) => r.sameCenter) ? b.roster.cards([...rules].filter(([, r]) => r.sameCenter).map(([x]) => x.owner_id)).catch(quiet) : null,
    ranksOf(b),
  ]);
  const mine = near ?? new Set([...(team?.up ?? []), ...(team?.down ?? []), ...(team?.all ?? [])]);
  const group = new Set(team?.group ?? []);
  const tier = (owner: string): Tier => (owner === v.id ? own : keeper && owner === DEPOT ? 4 : high ? 3 : mine.has(owner) ? 2 : 0);
  const allows = (r: LockerRule, owner: string): boolean => {
    if (r.members || r.people?.includes(v.id)) return true;
    if (r.rank && v.rankLevel > 0 && v.rankLevel >= (steps.find((s) => s.code === r.rank)?.level ?? Infinity)) return true;
    if (v.center && (r.units?.includes(v.center.id) || (r.sameCenter && cards?.get(owner)?.center?.id === v.center.id))) return true;
    return !!r.sameGroup && group.has(owner);
  };
  const can: Eyes["can"] = (x, direct = false) =>
    !away.has(x.owner_id) && (tier(x.owner_id) >= (NEED[x.level as LockerLevel] ?? 4) || (direct && x.level === "link") || (x.level === "custom" && allows(rules.get(x) ?? ruleOf(x), x.owner_id)));
  return { tier, unsure, can, listed: (x) => can(x) || (!away.has(x.owner_id) && openly(x)) };
}
export const eyesOf = (c: Ctx, list: readonly Lock[]): Promise<Eyes> => eyesFor(c, c, list);

/**
 * 後台的清單（逐字稿、文件封面、AI 挑封面、備份比對、提醒）提到會員的檔案時用：私密、自訂的連超級管理員也看不到，
 * 不寫檔名、不給內容。開放給所有會員的不算；會員中心不用回答，背景工作也能用。
 */
export const SHUT_NAME = "會員的私密檔案";
export const isShut = (x: Lock): boolean => x.owner_id !== DEPOT && (x.level === "private" || (x.level === "custom" && !ruleOf(x).members));
/** 同一件事寫成 SQL；t＝那一句裡 locker_files 的名字。 */
export const shutSql = (t: string): string => `(${t}.owner_id <> '${DEPOT}' AND (${t}.level = 'private' OR (${t}.level = 'custom' AND instr(COALESCE(${t}.rule_json, ''), '"members":true') = 0)))`;

/** 換掉、刪掉的內容進檔案的回收桶時怎麼記：會員自己的，後台看不到也打不開。 */
export const dropWhy = (owner: string): DropWhy => (owner === DEPOT ? "replaced" : "own");

/** 看不到的時候怎麼說。 */
export function whyNot(level: string, signedIn: boolean, owner = ""): string {
  const login = signedIn ? "" : "，請先登入";
  if (owner === DEPOT) return level === "private" ? "這個檔案目前只有管理員看得到" : level === "platinum" ? `這個檔案只開放給寰宇白金以上的夥伴${login}` : signedIn ? "這個檔案只開放給指定的對象" : "登入就可以打開這個檔案";
  if (level === "private") return "這是主人的私密檔案，只有他自己看得到";
  if (level === "custom") return `這個檔案只開放給主人指定的對象${login}`;
  if (level === "platinum") return `這個檔案只開放給寰宇白金以上的夥伴${login}`;
  return signedIn ? "這個檔案只開放給他的團隊上線與下線" : "這個檔案只開放給他的團隊，請先登入";
}
/** 列出來但是打不開的那一句原因；打得開的是空字串。 */
export const lockText = (c: Pick<Ctx, "viewer">, eyes: Eyes, x: Lock): string =>
  eyes.can(x) ? "" : eyes.unsure ? GATE_TEXT.busy : !c.viewer && x.level === "custom" ? (ruleOf(x).members ? "登入就可以打開這個檔案" : "這個檔案只開放給指定的對象，請先登入") : whyNot(x.level, !!c.viewer, x.owner_id);
/** 看不到就擋下來並說原因；不確定的時候說「請稍後再試」，不可以說他沒有權限。 */
export async function mustSee(c: Ctx, x: Lock, direct = false): Promise<Eyes> {
  const eyes = await eyesOf(c, [x]);
  if (eyes.can(x, direct)) return eyes;
  if ((await awayOf(c)).has(x.owner_id)) return fail(410, "gone", "這個檔案的主人已經刪除帳號");
  if (eyes.unsure) return busy();
  return fail(c.viewer ? 403 : 401, "locked", whyNot(x.level, !!c.viewer, x.owner_id), { level: x.level });
}
/** 可以整理這一櫃的人：主人自己、超級管理員（只能動他看得到的；會員中心沒回答時不算）。課程檔案下載＝有那一頁後台的人。 */
export const mayEdit = (v: Viewer | null, owner: string): boolean => !!v && (v.id === owner || (!v.unsure && (owner === DEPOT ? canPage(v, "files") : isSuper(v))));
