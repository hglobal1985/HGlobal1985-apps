/** 後台「雲端檔案」「LINE頻道」：誰能用、容量、誰用了多少、例外名單、推薦的規則。 */
import { type ChannelCard, HEAD_LABEL, type LockerAdmin, type LockerExceptions, type LockerStat, type LockerStats, type PersonRow, iso, quotaByRank, twDay } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import { cleaned, loadSetting, saveSetting } from "../../kernel/setting.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { personRow } from "../admin/people.ts";
import { everyMember } from "../chat/broadcast-who.ts";
import { tryTune } from "./feed.ts";

/** GET /admin/locker：設定、有哪些獎銜可以選、現在一共用了多少。 */
export async function lockerAdmin(c: Ctx): Promise<LockerAdmin> {
  const [{ value, ver }, ranks, sum] = await Promise.all([
    loadSetting(c, "locker"), ranksOf(c),
    row<{ people: number; files: number; bytes: number }>(c.db, "SELECT COUNT(DISTINCT owner_id) AS people, COUNT(*) AS files, COALESCE(SUM(bytes), 0) AS bytes FROM locker_files WHERE deleted_at IS NULL AND owner_id <> 'depot'"),
  ]);
  return { set: value, ver, ranks: ranks.map(({ code, name, level }) => ({ code, name, level })), used: sum ?? { people: 0, files: 0, bytes: 0 } };
}
/** 後台設定頁都送 { change, ver }；直接把要改的寫在外面也收。 */
async function changeOf(c: Ctx): Promise<{ ver: number | undefined; change: object }> {
  const { ver, change, ...rest } = await c.body<{ ver?: number; change?: object }>();
  return { ver, change: change ?? rest };
}
/** PUT /admin/locker { change, ver } */
export async function saveLocker(c: Ctx): Promise<LockerAdmin & { undo: UndoInfo }> {
  const { ver, change } = await changeOf(c);
  const { undo } = await saveSetting(c, "locker", change, ver, "雲端檔案設定已儲存");
  return { ...(await lockerAdmin(c)), undo };
}
export const channelAdmin = async (c: Ctx) => loadSetting(c, "channel");
/** POST /admin/channel/look：還沒發布的規則，先看排起來長什麼樣子（用自己的身分）。 */
export const lookChannel = async (c: Ctx): Promise<{ items: ChannelCard[] }> => ({ items: await tryTune(c, cleaned("channel", await c.body<object>())) });
export async function saveChannel(c: Ctx) {
  const { ver, change } = await changeOf(c);
  return saveSetting(c, "channel", change, ver, `${HEAD_LABEL.cloud}的推薦規則已儲存`);
}

/** GET /admin/locker/stats：每一位用了多少，用最多的在前面。 */
export async function lockerStats(c: Ctx): Promise<LockerStats> {
  const [[list, own, bound, inbox], set, steps] = await Promise.all([
    many<[{ id: string; n: number; photos: number; videos: number; links: number; bytes: number; last: string }, { id: string; quota_gb: number | null; quota_note: string }, { id: string }, { wait: number | null; fail: number | null }]>(
      c.db,
      st(c.db, `SELECT owner_id AS id, COUNT(*) AS n, SUM(kind = 'image') AS photos, SUM(kind = 'video') AS videos, SUM(file_key IS NULL) AS links, SUM(bytes) AS bytes, MAX(created_at) AS last
                FROM locker_files WHERE deleted_at IS NULL AND owner_id <> 'depot' GROUP BY owner_id ORDER BY bytes DESC LIMIT 2000`),
      st(c.db, "SELECT member_id AS id, quota_gb, quota_note FROM lockers"),
      st(c.db, "SELECT DISTINCT member_id AS id FROM line_binds"),
      st(c.db, "SELECT SUM(state IN ('wait', 'doing', 'hold')) AS wait, SUM(state = 'fail') AS fail FROM line_inbox WHERE created_at >= ?", iso(c.ms - 7 * 86_400_000)),
    ),
    c.settings("locker"), ranksOf(c),
  ]);
  const [mine, line, today] = [new Map(own.map((x) => [x.id, x])), new Set(bound.map((x) => x.id)), twDay(c.ms)];
  const levelOf = (code: string) => steps.find((s) => s.code === code)?.level;
  const cards = await c.roster.cards(list.map((x) => x.id));
  const out = list.flatMap((x): LockerStat[] => {
    const [card, own] = [cards.get(x.id), mine.get(x.id)];
    // 名冊剛好沒有的也要列出來：空間真的有人在用。
    const person: PersonRow = card ? personRow(card) : { id: x.id, code: null, name: "（暫時看不到名字）", avatar: null, kind: "outsider", rank: "", rankName: "", center: "", since: null, registered: true };
    const quota = !card ? { from: "unknown" as const, gb: null } : card.founder ? { from: "founder" as const, gb: 0 } : own?.quota_gb != null ? { from: "given" as const, gb: own.quota_gb } : quotaByRank(set.tiers, set.bonus, levelOf, { level: card.rankLevel, since: card.since, today });
    return [{ person, n: x.n, photos: x.photos, videos: x.videos, links: x.links, files: x.n - x.photos - x.videos - x.links, bytes: x.bytes, quota, note: own?.quota_note ?? "", line: line.has(x.id), last: x.last }];
  });
  return { rows: out, bytes: list.reduce((n, x) => n + x.bytes, 0), inbox: { wait: inbox[0]?.wait ?? 0, fail: inbox[0]?.fail ?? 0 } };
}
/** PUT /admin/locker/quota { member, gb, note? }：個別指定容量；gb＝null 取消、0＝不限。 */
export async function giveQuota(c: Ctx): Promise<{ undo: UndoInfo }> {
  const b = await c.body<{ member?: unknown; gb?: unknown; note?: unknown }>();
  const card = (typeof b.member === "string" && (await c.roster.card(b.member))) || notFound("這位會員");
  if (card.founder) return fail(400, "founder", "寰宇系統創辦人的容量固定不限");
  const gb = b.gb === null ? null : typeof b.gb === "number" && b.gb >= 0 && b.gb <= 1_048_576 ? b.gb : fail(400, "bad_gb", "請填 0 以上的數字（0＝不限）");
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 100) : "";
  const was = await row<{ quota_gb: number | null; quota_note: string }>(c.db, "SELECT quota_gb, quota_note FROM lockers WHERE member_id = ?", card.id);
  const u = undoable(c, "locker.quota", "已改容量", { member: card.id, gb: was?.quota_gb ?? null, note: was?.quota_note ?? "" });
  await write(c.db, [...setQuota(c, card.id, gb, note), u.stmt, audit(c, "locker.quota", "member", card.id, gb === null ? "取消個別指定" : gb === 0 ? "不限" : `${gb} GB`)]);
  return { undo: u.undo };
}
const setQuota = (c: Ctx, member: string, gb: number | null, note: string) => [
  st(c.db, "INSERT OR IGNORE INTO lockers (member_id, created_at) VALUES (?, ?)", member, c.now),
  st(c.db, "UPDATE lockers SET quota_gb = ?, quota_note = ? WHERE member_id = ?", gb, note, member),
];
export const undoQuota = async (c: Ctx, d: { member: string; gb: number | null; note: string }): Promise<void> => void (await write(c.db, setQuota(c, d.member, d.gb, d.note)));

/** GET /admin/locker/exceptions：和一般規則不一樣的人。創辦人的固定不能改；個別指定容量的可以在這裡改。 */
export async function exceptions(c: Ctx): Promise<LockerExceptions> {
  const given = await rows<{ id: string; gb: number; note: string }>(c.db, "SELECT member_id AS id, quota_gb AS gb, quota_note AS note FROM lockers WHERE quota_gb IS NOT NULL ORDER BY quota_gb DESC");
  const [cards, all] = await Promise.all([c.roster.cards(given.map((x) => x.id)), everyMember(c)]);
  return { founders: all.filter((x) => x.founder).map(personRow), given: given.flatMap((x) => (cards.has(x.id) ? [{ person: personRow(cards.get(x.id)!), gb: x.gb, note: x.note }] : [])) };
}
