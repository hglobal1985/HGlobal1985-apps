/**
 * 記下「做過了」：用過哪個功能（徽章用）、今天做了什麼（三件小事用），接著看有沒有新的徽章。
 * 別區要記的時候叫 track(c, "功能代碼")；看完一支、報名成功、留言、下載這種有自己資料表的，叫 checkBadges(b, 會員) 就好。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type Job, queued } from "../../kernel/jobs.ts";
import { notified } from "../../kernel/notify.ts";
import { APP_FEATURES, type BadgeKind, type Feature, addDays, isFeature, twDay } from "../../shared.ts";
import { badgeBook } from "./data.ts";
import { factsOf } from "./facts.ts";

/** 用到這些功能時，別種條件的徽章也可能到了。 */
const ALSO: Partial<Record<Feature, readonly BadgeKind[]>> = { list_create: ["lists"], list_copy: ["lists"], subscribe: ["centers", "series", "follows"] };
/** 這些都算「分享給朋友」。 */
const SHARES: readonly Feature[] = ["share", "copy_link", "list_share"];
const useStmt = (b: Base, member: string, f: Feature): Stmt => st(b.db, "INSERT INTO feature_uses (member_id, feature, n, at) VALUES (?, ?, 1, ?) ON CONFLICT(member_id, feature) DO UPDATE SET n = n + 1 RETURNING n", member, f, b.now);
/** 今天做了一次什麼。 */
export const didStmt = (b: Base, member: string, what: string): Stmt => st(b.db, "INSERT INTO day_done (member_id, day, what, n, at) VALUES (?, ?, ?, 1, ?) ON CONFLICT(member_id, day, what) DO UPDATE SET n = n + 1", member, twDay(b.ms), what, b.now);

/** 過一下再算徽章：一口氣做了好幾件事只算一次。 */
export async function checkBadges(b: Base, member: string): Promise<void> {
  const job = queued(b, { kind: "achieve.check", key: `achieve:${member}`, payload: { member }, delay: 10 });
  await write(b.db, [job.stmt]);
  await job.wake();
}
/** 回應送出以後才記，不讓會員等。幫別人看畫面（切換檢視）時不記。 */
export function track(c: Ctx, ...what: Feature[]): void {
  const me = c.viewer?.id;
  if (!me || c.viewing || !what.length) return;
  const save = async () => {
    const did = await c.db.batch<{ n: number }>([...what.map((f) => useStmt(c, me, f)), ...(what.some((f) => SHARES.includes(f)) ? [didStmt(c, me, "share")] : [])]);
    // 剛好用到第幾次、有徽章在等，才需要去算；平常用功能不多做事。
    const book = await badgeBook(c);
    const near = what.some((f, i) => book.some((x) => (x.kind === "feature" && x.target === f && x.goal === did[i]?.results[0]?.n) || ALSO[f]?.includes(x.kind)));
    if (near) await checkBadges(c, me);
  };
  c.after(save, "記下用過的功能");
}
/** POST /did { what }：前台回報用過的功能，或今天看了課表、打開了任務裡的網址。 */
export async function did(c: Ctx) {
  const { what } = await c.body<{ what?: unknown }>();
  if (isFeature(what) && APP_FEATURES.includes(what)) track(c, what);
  else if (typeof what === "string" && (what === "schedule" || /^task:[\w-]{1,24}$/.test(what))) {
    if (!c.viewing) c.after(write(c.db, [didStmt(c, c.me.id, what)]), "記下今天做的事");
  } else return fail(400, "bad_input", "不認得這件事");
  return { ok: true };
}

/** 算一次有沒有新的徽章；拿到了就通知（一天的合成一則）。quiet＝只補上、不通知。 */
export async function check(j: Job, d: { member: string; quiet?: boolean }): Promise<void> {
  const [book, had] = await Promise.all([badgeBook(j), rows<{ id: string }>(j.db, "SELECT badge_id AS id FROM member_badges WHERE member_id = ?", d.member)]);
  const mine = new Set(had.map((r) => r.id));
  const left = book.filter((x) => !mine.has(x.id));
  if (!left.length) return;
  const now = await factsOf(j, d.member);
  const got = left.filter((x) => now(x) >= x.goal);
  if (!got.length) return;
  const save = got.map((x) => st(j.db, "INSERT OR IGNORE INTO member_badges (member_id, badge_id, at) VALUES (?, ?, ?)", d.member, x.id, j.now));
  if (d.quiet) return void (await write(j.db, save));
  const day = twDay(j.ms);
  // 一枚寫一次、放在同一組：通知清單上合成一則「獲得 3 枚學習徽章」。
  const tell = got.map((x) => notified(j, { type: "badge", to: d.member, title: `獲得徽章「${x.title}」`, body: x.title, link: "/me/achievements", group: `badge:${d.member}:${day}`, add: true }));
  await write(j.db, [...save, ...tell.flatMap((t) => t.list)]);
  await tell[0]!.wake();
}
/** 開站後做一次（工作是搬家時放好的）：以前就做到、舊網站沒發的徽章，全部靜靜補上。不然會員第一次進來會一口氣收到十幾枚。 */
export async function fill(j: Job): Promise<{ note: string }> {
  let after = "";
  let n = 0;
  do {
    const p = await j.roster.filter({ limit: 500, ...(after ? { after } : {}) });
    for (const x of p.cards) if (x.state === "ok") { await check(j, { member: x.id, quiet: true }); n++; }
    after = p.next ?? "";
  } while (after);
  return { note: `看過 ${n} 位會員` };
}
/** 每天晚上把今天有學習、有下載的人補算一次：平常漏算的（當機、剛改過條件）不會等太久。 */
export async function sweep(j: Job): Promise<void> {
  const day = twDay(j.ms);
  const [learned, loaded] = await Promise.all([
    rows<{ m: string }>(j.watch, "SELECT member_id AS m FROM watch_days WHERE day = ?", day),
    rows<{ m: string }>(j.db, "SELECT DISTINCT member_id AS m FROM downloads WHERE at >= ?", `${addDays(day, -1)}T16:00:00.000Z`),
  ]);
  for (const m of new Set([...learned, ...loaded].map((r) => r.m))) await check(j, { member: m });
}
