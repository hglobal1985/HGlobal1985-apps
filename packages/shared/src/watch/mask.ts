/**
 * 還不能看的課，封面上那一塊寫什麼（規則：docs/old-rules/registration-access.md）。
 * App（features/play/course/join.tsx）和伺服器先畫的第一個畫面用同一份。
 */
import type { CourseCard } from "../content.ts";
import { GATE_TEXT } from "../gate.ts";
import { priceText } from "../text.ts";

/** 差的只是報名或獎銜（不是身分不合）：報名的按鈕要留在這裡。 */
export const canAsk = ({ gate: { why, text } }: Pick<CourseCard, "gate">): boolean => why === "enroll" || why === "rank" || (why === "login" && text !== GATE_TEXT.login);
/** 要報名的課一律「報名後才能觀看」；身分不合、還沒登入的寫真正的原因。 */
export function maskTitle(x: Pick<CourseCard, "gate" | "needsEnroll">): string {
  if (x.gate.why === "pending") return "審核通過後才能觀看";
  return x.needsEnroll && canAsk(x) ? "報名後才能觀看" : x.gate.text;
}
/** 一列膠囊：費用、誰可以報名、報名以後會怎樣。 */
export function maskTerms(x: CourseCard): string[] {
  if (!x.needsEnroll || x.gate.why === "busy") return [];
  const who = x.inviteOnly ? "邀請制" : x.rank ? `限${x.rank.name}以上${x.presidentOk ? "或會長" : ""}` : "所有會員可報名";
  return x.priceTba ? ["費用公布後開放", who] : [priceText(x.price), who, x.needsReview ? "審核後開通" : "有更新會通知"].filter(Boolean);
}
