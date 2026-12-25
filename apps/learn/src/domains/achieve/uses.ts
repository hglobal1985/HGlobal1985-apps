/**
 * 記下「做過了」：用過哪個功能（徽章用）、今天做了什麼（三件小事用），接著看有沒有新的徽章。
 * 別區要記的時候叫 track(c, "功能代碼")；看完一支、報名、留言這種有自己資料表的，叫 checkBadges(b, 會員) 就好。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, st, write } from "../../kernel/db.ts";
import { type Job, queued } from "../../kernel/jobs.ts";
import { notified } from "../../kernel/notify.ts";
import { type Feature, twDay } from "../../shared.ts";
import { badgeBook } from "./data.ts";
import { factsOf } from "./facts.ts";

const useStmt = (b: Base, member: string, f: Feature): Stmt => st(b.db, "INSERT INTO feature_uses (member_id, feature, n, at) VALUES (?, ?, 1, ?) ON CONFLICT(member_id, feature) DO UPDATE SET n = n + 1", member, f, b.now);
/** 今天做了一次什麼。 */
export const didStmt = (b: Base, member: string, what: string): Stmt => st(b.db, "INSERT INTO day_done (member_id, day, what, n, at) VALUES (?, ?, ?, 1, ?) ON CONFLICT(member_id, day, what) DO UPDATE SET n = n + 1", member, twDay(b.ms), what, b.now);

/** 過一下再算徽章：一口氣做了好幾件事只算一次、通知也只有一則。 */
const later = (b: Base, member: string) => queued(b, { kind: "achieve.check", key: `achieve:${member}`, payload: { member }, delay: 10 });
export async function checkBadges(b: Base, member: string): Promise<void> {
  const job = later(b, member);
  await write(b.db, [job.stmt]);
  await job.wake();
}
/** 回應送出以後才記，不讓會員等。幫別人看畫面（切換檢視）時不記。 */
export function track(c: Ctx, ...what: Feature[]): void {
  const me = c.viewer?.id;
  if (!me || c.viewing) return;
  const job = later(c, me);
  c.after(write(c.db, [...what.map((f) => useStmt(c, me, f)), ...what.map((f) => didStmt(c, me, f)), job.stmt]).then(() => job.wake()), "記下用過的功能");
}

/** 算一次有沒有新的徽章；拿到了就通知（一天的合成一則）。 */
export async function check(j: Job, d: { member: string }): Promise<void> {
  const [book, had] = await Promise.all([badgeBook(j), rows<{ id: string }>(j.db, "SELECT badge_id AS id FROM member_badges WHERE member_id = ?", d.member)]);
  const mine = new Set(had.map((r) => r.id));
  const left = book.filter((x) => !mine.has(x.id));
  if (!left.length) return;
  const now = await factsOf(j, d.member);
  const got = left.filter((x) => now(x) >= x.goal);
  if (!got.length) return;
  const day = twDay(j.ms);
  // 一枚寫一次、放在同一組：通知清單上合成一則「獲得 3 枚學習徽章」。
  const tell = got.map((x) => notified(j, { type: "badge", to: d.member, title: `獲得徽章「${x.title}」`, body: x.title, link: "/me/achievements", group: `badge:${d.member}:${day}`, add: true }));
  await write(j.db, [...got.map((x) => st(j.db, "INSERT OR IGNORE INTO member_badges (member_id, badge_id, at) VALUES (?, ?, ?)", d.member, x.id, j.now)), ...tell.flatMap((t) => t.list)]);
  await tell[0]!.wake();
}
