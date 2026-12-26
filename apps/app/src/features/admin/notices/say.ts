/** 通知設定頁的說法（純計算，測試在 tests/admin-talk.test.ts）。 */
import { mailOf, noticeDef, type NoticeMail, type NoticePush } from "@shared/notice-types/index.ts";
import { ringAt } from "@shared/ring.ts";
import type { NoticeRules } from "@shared/talk.ts";

export const PUSH_LOOK: Record<NoticePush, { label: string; tone: "accent" | "muted" }> = {
  ring: { label: "馬上響", tone: "accent" },
  quiet: { label: "白天才響", tone: "muted" },
  none: { label: "手機不響", tone: "muted" },
};
export const MAIL_LOOK: Record<NoticeMail, { label: string; short: string }> = {
  off: { label: "不寄信", short: "" },
  now: { label: "馬上寄", short: "會寄信" },
  daily: { label: "每天早上合成一封", short: "每天一封信" },
};
export type RuleBook = Pick<NoticeRules, "push" | "mail">;
/** 這一種通知在草稿上怎麼響、寄不寄信。 */
export function ruleOf(v: RuleBook, type: string): { push: NoticePush; mail: NoticeMail; fixed: boolean } {
  const d = noticeDef(type)!;
  const fixed = d.push === "none";
  return { push: fixed ? "none" : (v.push[type] ?? d.push), mail: v.mail[type] ?? mailOf(d), fixed };
}
/** 改一種；改回預設就不用存（只存和預設不一樣的）。 */
export function withRule(v: RuleBook, type: string, x: { push?: NoticePush; mail?: NoticeMail }): RuleBook {
  const d = noticeDef(type)!;
  const put = <T,>(book: Record<string, T>, now: T | undefined, def: T): Record<string, T> => {
    if (now === undefined) return book;
    const { [type]: _old, ...rest } = book;
    return now === def ? rest : { ...rest, [type]: now };
  };
  return { push: put(v.push, x.push, d.push), mail: put(v.mail, x.mail, mailOf(d)) };
}
/** 一天二十四格：那個小時，一般的、重要的各響不響（和伺服器用同一份規則）。 */
export type HourCell = "all" | "ring" | "none";
export function hourCells(v: Pick<NoticeRules, "quietFrom" | "quietTo" | "nightFrom">): HourCell[] {
  return Array.from({ length: 24 }, (_, h) => {
    const at = Date.UTC(2026, 0, 5, h) - 8 * 3600_000;
    return ringAt(v, "quiet", at) === at ? "all" : ringAt(v, "ring", at) === at ? "ring" : "none";
  });
}
export const VENDOR: Record<string, string> = { apple: "iPhone、iPad、Mac（Apple）", google: "Android、Chrome（Google）", mozilla: "Firefox", windows: "Windows（Edge）", other: "其他" };
export const MAIL_KIND: Record<string, string> = { notice: "重要的通知（一則一封）", digest: "每天早上合成一封的", monthly: "每月學習報告" };
