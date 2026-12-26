/** 照片上的字像不像課表、活動 EDM；像的話，管中心的人傳來時卡片上多一顆「上架」。 */
import { RosterDown } from "../../../../../packages/member-kit/src/types.ts";
import { type Card, type Viewer, monthText } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, inserts, row, rows, st, write } from "../../kernel/db.ts";
import { randomText } from "../../kernel/http.ts";
import { readPoster, forAi } from "../ai/pictures.ts";
import { saveImageRead } from "../albums/texts.ts";
import { reachOf } from "../catalog/access.ts";
import { bookOf, nameOf } from "../centers/data.ts";
import { canEditCenter } from "../centers/page.ts";
import { POSTER_TEXT } from "../locker/rows.ts";

const SCHEDULE = /課\s*程\s*表|課\s*表|行\s*事\s*曆|課\s*程\s*安\s*排|月\s*份\s*課\s*程/;
/** 相機壓在照片上的拍照時間（2026年11月27日 19:19），不是活動日期。 */
const CAMERA = /(?:20\d{2}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日|20\d{2}[/.-]\d{1,2}[/.-]\d{1,2})\s*(?:[（(][^)）]{1,3}[)）])?\s*(?:上午|下午|AM|PM)?\s*\d{1,2}[:：]\d{2}(?:[:：]\d{2})?/i;
/** 活動才會有的字眼。 */
const EVENT = /[（(][一二三四五六日天][)）]|星期[一二三四五六日天]|週[一二三四五六日]|報名|地點|地址|教室|場館|會場|時間|主持|主講|講師|分享|歡迎|說明會|講座|課程|會議|活動|研習|免費|入場|名額|邀請|聚餐|餐敘|球敘/;

export type Kind = "schedule" | "poster";
/**
 * 課表＝寫著「課表、行事曆…」而且看得出是哪個月（沒寫年份就取離現在最近的）；
 * 活動 EDM＝有還沒過很久的活動日期、有活動的字眼。都不像回 null，不多問。
 */
export function guess(text: string, on: string | null, at: Date): { kind: "schedule"; month: string } | { kind: "poster"; on: string } | null {
  const t = text.normalize("NFKC");
  if (!SCHEDULE.test(t)) return on && t.trim().length >= POSTER_TEXT && isEvent(t, on, at) ? { kind: "poster", on } : null;
  const m = /(?:(20\d{2})\s*年\s*)?(\d{1,2})\s*月/.exec(t);
  const month = Number(m?.[2] ?? 0);
  if (month < 1 || month > 12) return null;
  const tw = new Date(at.getTime() + 8 * 3600_000);
  const now = tw.getUTCFullYear() * 12 + tw.getUTCMonth();
  const far = (y: number): number => Math.abs(y * 12 + month - 1 - now);
  const near = [-1, 0, 1].map((d) => tw.getUTCFullYear() + d).sort((a, b) => far(a) - far(b))[0]!;
  return { kind: "schedule", month: `${m![1] ?? near}-${String(month).padStart(2, "0")}` };
}
/** 日期只出現在拍照時間裡的是普通照片；一個多禮拜以前的活動不用再問。 */
export function isEvent(text: string, on: string, at: Date): boolean {
  const lines = text.split("\n");
  const rest = lines.filter((l) => !CAMERA.test(l)).join("\n");
  const [, mm, dd] = on.split("-").map(Number);
  if (lines.some((l) => CAMERA.test(l)) && !new RegExp(`(?:^|[^\\d])0?${mm}\\s*[/月.]\\s*0?${dd}(?:[^\\d]|$)`).test(rest)) return false;
  return Date.parse(`${on}T23:59:59+08:00`) >= at.getTime() - 7 * 86_400_000 && EVENT.test(rest);
}

/** 可不可以管這個中心的課表、EDM：會長、音控、可以改別人內容的小編、總部。 */
export const mayPublish = async (b: Base, card: Card, unit: string): Promise<boolean> => canEditCenter(reachOf(await b.catalog(), card as Viewer, b.now), unit);
/** 他管的中心（自己的那一個）；沒有就是 null。會員中心沒回答會丟錯誤，不可以當成沒有。 */
export type Desk = { unit: string; name: string };
export async function deskOf(b: Base, member: string): Promise<Desk | null> {
  const card = await b.roster.card(member);
  if (!card) throw new RosterDown("這次查不到這位會員");
  return card.center && (await mayPublish(b, card, card.center.id)) ? { unit: card.center.id, name: nameOf(await bookOf(b), card.center) } : null;
}
export async function unitName(b: Base, unit: string): Promise<string> {
  const u = (await b.roster.units()).find((x) => x.id === unit);
  return u ? nameOf(await bookOf(b), u) : "中心";
}

export type Offer = { id: string; batch: string; line_id: string; member_id: string; file_id: string; kind: Kind; unit_id: string; month: string; happened_on: string | null; state: "offer" | "work" | "done" | "no"; created_at: string };
/** 「桃園中心 2026 年 12 月課表」「桃園中心 EDM（活動 12/20）」。 */
export const offerTitle = (o: Pick<Offer, "kind" | "month" | "happened_on">, center: string): string =>
  o.kind === "schedule" ? `${center} ${monthText(o.month)}課表` : `${center} EDM${o.happened_on ? `（活動 ${Number(o.happened_on.slice(5, 7))}/${Number(o.happened_on.slice(8))}）` : ""}`;
export async function newOffers(b: Base, o: { line: string; member: string; unit: string }, list: Pick<Offer, "file_id" | "kind" | "month" | "happened_on">[]): Promise<Offer[]> {
  const batch = randomText(12);
  const made = list.map((x): Offer => ({ ...x, id: randomText(16), batch, line_id: o.line, member_id: o.member, unit_id: o.unit, state: "offer", created_at: b.now }));
  await write(b.db, inserts(b.db, "line_offers", ["id", "batch", "line_id", "member_id", "file_id", "kind", "unit_id", "month", "happened_on", "state", "created_at"], made.map((x) => [x.id, x.batch, x.line_id, x.member_id, x.file_id, x.kind, x.unit_id, x.month, x.happened_on, x.state, x.created_at])));
  return made;
}

type Pic = { id: string; file_key: string; mime: string; created_at: string; state: string | null; text: string | null; on: string | null };
const PIC = "SELECT f.id, f.file_key, f.mime, f.created_at, t.state, t.text, t.happened_on AS \"on\" FROM locker_files f LEFT JOIN image_texts t ON t.image = f.file_key";
/** 圖上的字：讀過的直接用；還沒讀的現在讀，順便存起來，背景就不用再讀一次。 */
async function textOf(b: Base, x: Pic): Promise<{ text: string; on: string | null } | null> {
  if (x.state === "done") return { text: x.text ?? "", on: x.on };
  const obj = await b.env.MEDIA.get(x.file_key);
  if (!obj) return null;
  const got = await readPoster(b, await forAi(b, await obj.arrayBuffer(), x.mime, 1600), new Date(x.created_at));
  await saveImageRead(b, x.file_key, got);
  return { text: got.text, on: got.on ?? null };
}
/** 這幾張照片裡像課表、EDM 的（最多看 6 張）；until 之前沒讀完的就不問了，到雲端檔案點那張照片一樣可以上架。 */
export async function offersFor(b: Base, o: { line: string; member: string; files: readonly string[]; until: number }): Promise<{ desk: Desk; offers: Offer[] } | null> {
  const desk = await deskOf(b, o.member).catch(() => null);
  if (!desk) return null;
  const pics = await rows<Pic>(b.db, `${PIC} WHERE f.id IN (SELECT value FROM json_each(?)) AND f.kind = 'image' LIMIT 6`, JSON.stringify(o.files));
  const found = await Promise.all(pics.map(async (x) => {
    const got = await within(textOf(b, x).catch(() => null), o.until - Date.now());
    const g = got && guess(got.text, got.on, new Date(x.created_at));
    return g && { file_id: x.id, kind: g.kind, month: g.kind === "schedule" ? g.month : "", happened_on: g.kind === "poster" ? g.on : null };
  }));
  const list = found.filter((x) => !!x);
  return { desk, offers: list.length ? await newOffers(b, { ...o, unit: desk.unit }, list) : [] };
}
/** 最多等這麼久；來不及回 null（那件事自己繼續做完）。 */
export async function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  if (ms <= 0) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<null>((r) => (timer = setTimeout(() => r(null), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}
/** 已經在 App 裡上架了：LINE 卡片上那一顆按鈕不用再上架一次。 */
export const closeOffers = (b: Base, file: string, kind: Kind): Stmt => st(b.db, "UPDATE line_offers SET state = 'done' WHERE file_id = ? AND kind = ? AND state = 'offer'", file, kind);
/** 這張照片以前被認成哪一張課表、EDM。 */
export async function knownAs(b: Base, file: string): Promise<string | null> {
  const o = await row<Offer>(b.db, "SELECT * FROM line_offers WHERE file_id = ? ORDER BY state = 'done' DESC, created_at DESC LIMIT 1", file);
  return o && `這張${o.kind === "schedule" ? "課表" : " EDM "}和「${offerTitle(o, await unitName(b, o.unit_id))}」是同一張，所以不重複存。`;
}
