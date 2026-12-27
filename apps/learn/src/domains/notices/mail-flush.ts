/**
 * 把通知寄成信（排程 notices.mail）。原則：只有重要的才寄，而且不重複打擾。
 * - 重要（now）：等 10 分鐘，這段時間在 App 看過就不寄；同一個人一小時最多一封，期間又有新的就併到下一封；最多補到一天。
 * - 每天一封（daily）：每天早上 digestHour 點 30 分，把還沒讀的合併成一封。
 * - 寄信服務忙、會員中心沒回答＝還沒寄，晚點再寄；先標記再寄，兩個排程同時跑也只會寄一次。
 */
import { type Stmt, rows, run, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { NOTICE_TYPES, type NoticeMail, type NoticeRules, iso, mailOf, noticeDef, twDay, twHour } from "../../shared.ts";
import { noticeHome } from "./helper.ts";
import { type Mail, digestMail, mailLog, mailOpen, mailsOf, noticeMail, sendMail } from "./mail.ts";
import { mailOff } from "./prefs.ts";

const MIN = 60_000;
const H = 60 * MIN;
const IN = "(SELECT value FROM json_each(?))";

/** 現在用這種方式寄信的種類：後台改過就用改的。 */
export const mailTypes = (r: Pick<NoticeRules, "mail">, how: NoticeMail): string[] =>
  Object.keys(NOTICE_TYPES).filter((k) => {
    const d = noticeDef(k)!;
    return !d.old && (r.mail[k] ?? mailOf(d)) === how;
  });

type Row = { id: string; member_id: string; type: string; group_key: string; title: string; body: string; link: string; n: number };
type Letter = { member: string; ids: string[]; mail: Mail; kind: "notice" | "digest"; n: number };

/** 先佔住（標成寄過）→ 問信箱 → 寄；沒寄成的把記號拿掉，之後再寄。回寄出幾封；stop＝今天不要再寄了。 */
async function deliver(j: Job, list: Letter[]): Promise<{ sent: number; stop: boolean }> {
  const off = await mailOff(j, list.map((x) => x.member));
  const want = list.filter((x) => !off.has(x.member));
  const mails = await mailsOf(j, want.map((x) => x.member));
  // 會員中心沒有回答：關掉 Email 的人先標記，其他人下一輪再問。
  const now = mails ? list : list.filter((x) => off.has(x.member));
  const at = iso();
  const mine = new Set((await rows<{ id: string }>(j.db, `UPDATE notices SET mailed_at = ? WHERE mailed_at IS NULL AND id IN ${IN} RETURNING id`, at, JSON.stringify(now.flatMap((x) => x.ids)))).map((r) => r.id));
  let sent = 0;
  let stop = !mails;
  const undo: string[] = [];
  const log: Stmt[] = [];
  for (const x of now) {
    const to = off.has(x.member) ? undefined : mails?.get(x.member);
    if (!to || !x.ids.some((id) => mine.has(id))) continue; // 關掉了、沒有信箱：標記過就不再查
    const r = stop ? "full" : await sendMail(j, to, x.mail);
    if (!stop) log.push(mailLog(j, x.member, x.kind, r, x.n));
    if (r === "ok") sent++;
    else if (r !== "fail") undo.push(...x.ids);
    if (r === "full") stop = true;
  }
  if (undo.length) await run(j.db, `UPDATE notices SET mailed_at = NULL WHERE id IN ${IN}`, JSON.stringify(undo));
  await write(j.events, log);
  return { sent, stop };
}
/** 一個人一疊；沒有寫要去哪裡的，信裡的按鈕帶到他那位 AI助理。 */
const group = (list: Row[]): Map<string, Row[]> => {
  const per = new Map<string, Row[]>();
  for (const r of list) per.set(r.member_id, [...(per.get(r.member_id) ?? []), { ...r, link: r.link || noticeHome([r.type]) }]);
  return per;
};

/** 重要通知。一次最多 100 人，沒寄完的五分鐘後接著寄。 */
export async function flushMail(j: Job, now = Date.now()): Promise<number> {
  const types = mailTypes(await j.settings("notices"), "now");
  if (!types.length || !(await mailOpen(j))) return 0;
  const busy = (await rows<{ m: string }>(j.events, "SELECT DISTINCT member_id AS m FROM mail_log WHERE at > ? AND kind IN ('notice', 'digest')", iso(now - H))).map((r) => r.m);
  const list = await rows<Row>(
    j.db,
    `SELECT id, member_id, type, group_key, title, body, link, n FROM notices WHERE mailed_at IS NULL AND read_at IS NULL AND type IN (${types.map(() => "?").join(",")}) AND created_at >= ? AND created_at <= ? AND member_id NOT IN ${IN} ORDER BY created_at LIMIT 400`,
    ...types, iso(now - 24 * H), iso(now - 10 * MIN), JSON.stringify(busy),
  );
  const letters = [...group(list)].slice(0, 100).map(([member, mine]): Letter => ({ member, ids: mine.map((r) => r.id), mail: noticeMail(mine), kind: "notice", n: mine.length }));
  let sent = 0;
  for (let i = 0; i < letters.length && j.left() > 30_000; i += 20) {
    const r = await deliver(j, letters.slice(i, i + 20));
    sent += r.sent;
    if (r.stop) break;
  }
  return sent;
}

/** 今天早上幾點幾分開始（毫秒）。 */
export const digestAt = (now: number, hour: number): number => Date.parse(`${twDay(now)}T00:00:00Z`) + (hour - 8) * H + 30 * MIN;
/** 每天一封：36 小時內、還沒讀、還沒寄的；待辦只用早上那一則總結，不逐則列。 */
export async function dailyMail(j: Job, now = Date.now()): Promise<number> {
  const rules = await j.settings("notices");
  const from = digestAt(now, rules.digestHour);
  const types = mailTypes(rules, "daily");
  if (now < from || twHour(now) >= 21 || !types.length || !(await mailOpen(j))) return 0;
  const today = `todo:${twDay(now)}`;
  let sent = 0;
  while (j.left() > 30_000) {
    const list = await rows<Row>(
      j.db,
      `SELECT id, member_id, type, group_key, title, body, link, n FROM notices WHERE mailed_at IS NULL AND read_at IS NULL AND type IN (${types.map(() => "?").join(",")}) AND created_at >= ? AND (created_at < ? OR group_key = ?) ORDER BY member_id, created_at DESC LIMIT 1000`,
      ...types, iso(from - 36 * H), iso(from), today,
    );
    if (!list.length) break;
    const letters: Letter[] = [];
    const quiet: string[] = [];
    // 最後一位可能還沒讀完：除非這次讀到底，不然留給下一輪。
    const people = [...group(list)].slice(0, list.length === 1000 ? -1 : undefined).slice(0, 25);
    for (const [member, mine] of people) {
      const todo = mine.find((r) => r.group_key === today) ?? null;
      const items = mine.filter((r) => r.type !== "task").slice(0, 60);
      if (todo || items.length) letters.push({ member, ids: mine.map((r) => r.id), mail: digestMail(todo, items), kind: "digest", n: items.length || 1 });
      else quiet.push(...mine.map((r) => r.id));
    }
    if (quiet.length) await write(j.db, [st(j.db, `UPDATE notices SET mailed_at = ? WHERE id IN ${IN}`, iso(), JSON.stringify(quiet))]);
    const r = await deliver(j, letters);
    sent += r.sent;
    if (r.stop || !people.length) break;
  }
  return sent;
}
